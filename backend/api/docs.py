from fastapi import APIRouter, File, UploadFile, HTTPException, Depends
from pydantic import BaseModel
from typing import List

from services.pdf_parser import PDFParser
from services.rag_service import RAGService

router = APIRouter()
rag_service = RAGService()

class DocumentResponse(BaseModel):
    filename: str
    total_pages: int

class DeleteResponse(BaseModel):
    message: str

@router.post("/upload", status_code=201)
async def upload_document(file: UploadFile = File(...)):
    """
    Endpoint for uploading a PDF document.
    Parses the document, chunks it, and adds it to the Chroma vector database.
    """
    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
        
    try:
        content = await file.read()
        documents = PDFParser.parse_pdf(content, file.filename)
        
        if not documents:
            raise HTTPException(status_code=400, detail="Document appears to be empty or unreadable.")
            
        chunks_added = rag_service.ingest_documents(documents)
        return {"message": f"Successfully ingested {file.filename}", "chunks": chunks_added}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/", response_model=List[DocumentResponse])
async def list_documents():
    """
    Returns a lists of all documents ingested.
    """
    try:
        docs = rag_service.list_documents()
        return docs
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/{filename}", response_model=DeleteResponse)
async def delete_document(filename: str):
    """
    Deletes a document and its associated chunks from the index.
    """
    try:
        deleted = rag_service.delete_document(filename)
        if deleted:
            return {"message": f"Document {filename} deleted successfully."}
        else:
            raise HTTPException(status_code=404, detail="Document not found.")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
