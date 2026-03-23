from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from services.rag_service import RAGService

router = APIRouter()
rag_service = RAGService()

class ChatRequest(BaseModel):
    query: str

@router.post("/query")
async def stream_chat_response(request: ChatRequest):
    """
    Takes a query, retrieves context from vector DB, and streams back the LLM response
    using Server-Sent Events (SSE).
    """
    if not request.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty.")
        
    try:
        # Pass the AsyncGenerator returned by stream_query directly to EventSourceResponse
        # EventSourceResponse automatically handles parsing chunks if they follow SSE spec.
        # But we format them ourselves in stream_query: yield "data: {...}\n\n",
        # so actually we just need to return a StreamingResponse, 
        # or we could let EventSourceResponse handle the formatting by yielding dictionaries.
        # Because we already format them as 'data: ...\n\n' inside RAGService,
        # we can just use normal StreamingResponse. Let's adapt it to use EventSourceResponse correctly,
        # or we'll simply stream the raw text string. Wait, if we use EventSourceResponse, 
        # it expects dicts like {"data": ...} or strings (which it wraps in "data: ").
        # Let's adjust stream_query to yield the raw SSE strings or just use standard Response streaming.
        
        # We will use fastapi.responses.StreamingResponse for raw string streaming.
        from fastapi.responses import StreamingResponse
        
        async def generator():
            # stream_query already yields correct SSE format `data: {...}\n\n`
            async for sse_message in rag_service.stream_query(request.query):
                yield sse_message
                
        return StreamingResponse(generator(), media_type="text/event-stream")

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
