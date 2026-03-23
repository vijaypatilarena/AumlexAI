from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from services.rag_service import RAGService

router = APIRouter()
def get_rag_service():
    return RAGService.get_instance()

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
        from fastapi.responses import StreamingResponse
        rag_service = get_rag_service()
        
        async def generator():
            # stream_query already yields correct SSE format `data: {...}\n\n`
            async for sse_message in rag_service.stream_query(request.query):
                yield sse_message
                
        return StreamingResponse(generator(), media_type="text/event-stream")

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
