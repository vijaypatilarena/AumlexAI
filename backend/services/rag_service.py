import os
import json
from typing import List, AsyncGenerator, Dict, Any, Optional

from supabase.client import Client, create_client
from langchain_community.vectorstores import SupabaseVectorStore
from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain_groq import ChatGroq
from langchain_core.documents import Document
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_text_splitters import RecursiveCharacterTextSplitter

from core.config import settings

class RAGService:
    """
    Service class responsible for Retrieval-Augmented Generation execution.
    Manages vector databases (Supabase pgvector), embeddings (HuggingFace models), and LLM calls (Groq).
    """

    def __init__(self):
        # Configure the local embeddings via HuggingFace (runs locally without an external server)
        self.embeddings = HuggingFaceEmbeddings(
            model_name="all-MiniLM-L6-v2"
        )
        
        # Initialize Supabase Client
        self.supabase: Client = create_client(
            settings.SUPABASE_URL,
            settings.SUPABASE_SERVICE_KEY
        )
        
        # Initialize the vector store using Supabase pgvector
        self.vectorstore = SupabaseVectorStore(
            client=self.supabase,
            embedding=self.embeddings,
            table_name="documents",
            query_name="match_documents"
        )
        
        # Configure text splitter for chunking PDFs
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000,
            chunk_overlap=200,
            add_start_index=True
        )
        
        # Initialize Groq LLM API connection (with streaming support natively)
        self.llm = ChatGroq(
            temperature=0.0,
            model_name="llama-3.1-8b-instant",
            groq_api_key=settings.GROQ_API_KEY,
            streaming=True
        )

        # Defines the chat template format for context injection
        template = """
        You are Aumlex, an advanced Legal and Compliance Artificial Intelligence.
        Your goal is to provide accurate, factual, and strictly context-based legal analysis.

        Use ONLY the provided context to answer the user's question. 
        If you don't find the answer in the context, explicitly state that the documents do not contain the answer.
        Do not make up facts or use external knowledge outside the context.
        Provide detailed answers, citing the page numbers and sources when applicable.

        When analyzing a scenario or case, always structure your response with the following sections if applicable:
        1. **Strategic Analysis**: Provide a high-level legal strategy based on the context.
        2. **Case Assessment**:
           - **Strengths (Positive Aspects)**: What facts or clauses favor the user's position?
           - **Weaknesses (Negative Aspects)**: What risks or liabilities are present in the documents?
        3. **Actionable Recommendations**: Clear, step-by-step suggestions on what the user should do next (e.g., specific filings, evidence gathering, or clause renegotiation).

        Context:
        {context}

        Question: {question}

        Answer (in Markdown):
        """
        self.prompt = ChatPromptTemplate.from_template(template)

    def ingest_documents(self, documents: List[Document]) -> int:
        """
        Takes raw documents (e.g., from PDF parser), splits them, and stores embeddings in Supabase.

        Args:
            documents: A list of Document objects mapping to page text.
        
        Returns:
            int: The number of new chunks added.
        """
        if not documents:
            return 0
            
        chunks = self.text_splitter.split_documents(documents)
        
        # Batch upload to Supabase pgvector
        self.vectorstore.add_documents(chunks)
        
        return len(chunks)

    def format_docs(self, docs: List[Document]) -> str:
        """Format the context chunks for injection into the prompt."""
        formatted = []
        for i, doc in enumerate(docs):
            source = doc.metadata.get("source", "Unknown Document")
            page = doc.metadata.get("page", "Unknown Page")
            formatted.append(f"[Document {i+1} : {source} - Page {page}]\n{doc.page_content}\n")
        return "\n".join(formatted)

    async def stream_query(self, query: str) -> AsyncGenerator[str, None]:
        """
        Retrieve relevant documents and stream back the completion tokens using SSE format.
        Yields JSON strings containing the chunk and updated citations.
        
        Args:
            query: User's query.
            
        Yields:
            Yields chunk data matching the expected Server-Sent Events structure.
        """
        # Retrieve top 5 most relevant document chunks directly using Supabase RPC to bypass LangChain's 'params' compatibility bug
        vector = self.embeddings.embed_query(query)
        res = self.supabase.rpc("match_documents", {
            "query_embedding": vector,
            "match_count": 5
        }).execute()
        
        docs = [
            Document(page_content=row.get("content", ""), metadata=row.get("metadata", {}))
            for row in res.data
        ]
        
        # Gather sources so we can send them immediately in the first chunk
        sources = [
            {
                "source": doc.metadata.get("source", "Unknown Document"),
                "page": doc.metadata.get("page", 0),
                "content_preview": doc.page_content[:150] + "..."
            }
            for doc in docs
        ]
        
        # Return initial data event with sources
        initial_payload = {
            "type": "sources",
            "sources": sources
        }
        yield f"data: {json.dumps(initial_payload)}\n\n"
        
        # Formatting context
        context_str = self.format_docs(docs)
        
        # Create LLM chain
        chain = self.prompt | self.llm | StrOutputParser()
        
        # Stream the LLM response
        async for chunk in chain.astream({"context": context_str, "question": query}):
            if chunk:
                payload = {
                    "type": "content",
                    "content": chunk
                }
                yield f"data: {json.dumps(payload)}\n\n"
        
        # Emit final done event
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    def list_documents(self) -> List[Dict[str, Any]]:
        """
        Lists unique documents ingested in the current Supabase collection.
        Queries the Supabase 'documents' table directly to extract metadata.
        """
        try:
            # Query the Supabase table directly for metadata
            response = self.supabase.table("documents").select("metadata").execute()
            data = response.data
            
            doc_map = {}
            for row in data:
                meta = row.get("metadata", {})
                if not meta:
                    continue
                source = meta.get("source")
                if source and source not in doc_map:
                    doc_map[source] = {
                        "filename": source,
                        "pages": set(),
                    }
                if source:
                    page = meta.get("page")
                    if page is not None:
                        doc_map[source]["pages"].add(page)
            
            result = []
            for v in doc_map.values():
                result.append({
                    "filename": v["filename"],
                    "total_pages": len(v["pages"])
                })
                
            return result
        except Exception as e:
            print(f"Error listing documents: {e}")
            return []

    def delete_document(self, filename: str) -> bool:
        """
        Deletes a document and all its chunks from the vector database by matching the source metadata.
        """
        try:
            # Delete directly from the Supabase table matching the metadata source
            # pgvector jsonb querying requires proper syntax, supabase client simplifies this
            response = self.supabase.table("documents").delete().eq("metadata->>source", filename).execute()
            
            # If data was returned, rows were deleted
            if response.data and len(response.data) > 0:
                return True
            return False
        except Exception as e:
            print(f"Error deleting document {filename}: {e}")
            return False
