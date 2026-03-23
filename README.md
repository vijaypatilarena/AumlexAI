# LexAI - Legal & Compliance RAG Application

LexAI is a complete, production-ready, full-stack Retrieval-Augmented Generation (RAG) application specifically designed for Legal and Compliance domains. It securely processes PDF documents, stores them in a local vector database, and uses state-of-the-art LLMs to provide factual, context-based answers with precise source citations.

## 🌟 Features

- **End-to-End RAG Workflows**: Ingest, embed, chunk, and retrieve answers strictly from your private documents.
- **Real-Time Streaming**: Token-by-token streaming chat interface powered by Server-Sent Events (SSE) for instantaneous responses.
- **Source Citation**: Precise page number and text snippet chunk citation for all generated answers.
- **Secure File Management**: Fast PyMuPDF-based text extraction with full CRUD capabilities over indexed documents.
- **Dynamic Frontend**: Modern, dark-mode focused UI built with Next.js 14, Tailwind CSS, and Framer Motion aesthetics.
- **Hybrid Local & Cloud AI**: Uses local `Ollama` embeddings to save costs and reduce data leakage, while relying on the lightning-fast `Groq` API for inference.

---

## 🛠️ Tech Stack & Architecture

### Backend (Python)
- **Framework**: FastAPI (High performance, async-first backend)
- **Orchestration**: LangChain (for prompt chains and vector operations)
- **Vector Database**: ChromaDB (stores embeddings locally)
- **Embeddings**: Ollama (`nomic-embed-text`) running locally for private embeddings.
- **LLM**: Groq API (`llama-3.1-8b-instant`) for blazing-fast inference speeds.
- **PDF Extraction**: PyMuPDF (`fitz`) for robust document parsing.

### Frontend (TypeScript)
- **Framework**: Next.js 14 (App Router)
- **Styling**: Tailwind CSS, PostCSS, Lucide React (Icons)
- **Components**: React Dropzone, React Markdown (with Tailwind Typography)

---

## 🚀 Setup & Installation (Local Development)

### Prerequisites
1. **Python 3.10+** installed
2. **Node.js 18+** installed
3. Install **Ollama** and run `ollama pull nomic-embed-text`.
4. Get a free **Groq API Key** at [console.groq.com](https://console.groq.com).

### 1. Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: .\\venv\\Scripts\\activate

# Install dependencies
pip install -r requirements.txt

# Setup Environment Variables
cp .env.example .env
```
Open `backend/.env` and replace `your_groq_api_key_here` with your actual Groq API key:
```env
GROQ_API_KEY=gsk_your_key...
OLLAMA_BASE_URL=http://localhost:11434
PORT=8000
FRONTEND_URL=http://localhost:3000
ENVIRONMENT=development
```

Start the FastAPI application:
```bash
python main.py
```
*API will run on http://localhost:8000. Interactive Swagger Docs available at http://localhost:8000/docs.*

### 2. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Setup Environment Variables
cp .env.example .env.local
```
Inside `.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api
```

Start the Next.js development server:
```bash
npm run dev
```
*The web app will run on http://localhost:3000.*

---

## 🌐 Deployment Guide

### Deploying the Backend to Render.com (Free Tier)

To deploy the Python FastAPI backend, we will use Render's Web Service.

1. **Push your code to GitHub**. Ensure `backend/` has `requirements.txt` and `main.py`. 
2. Go to **Render.com** and click **New > Web Service**.
3. Connect your GitHub repository.
4. Render Configuration:
   - **Root Directory**: `backend`
   - **Environment**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. **Environment Variables**:
   - `GROQ_API_KEY`: Your key
   - *(Note: Since Ollama runs locally, if you intend to run embeddings in the cloud on Render, you must use a cloud-hosted embedding API (like OpenAI's text-embedding-ada-002 or Cohere's embeddings) or deploy Ollama on a GPU server. If keeping the project strictly free, switch to `HuggingFaceEmbeddings` locally or adapt the embeddings layer.)*
6. Click **Create Web Service**.

### Deploying the Frontend to Vercel (Free Tier)

1. Go to **Vercel.com** and click **Add New > Project**.
2. Import your GitHub repository.
3. Vercel Configuration:
   - **Framework Preset**: Next.js
   - **Root Directory**: `frontend`
4. **Environment Variables**:
   - `NEXT_PUBLIC_API_URL`: `<YOUR_RENDER_BACKEND_URL>/api` (e.g. `https://lexai-backend.onrender.com/api`)
5. Click **Deploy**. Vercel will install dependencies and build the static output automatically.

---

## 📝 Usage Guide

1. Navigate to the **Knowledge Base (Documents)** section on the left sidebar.
2. Drag and drop any `.pdf` Legal or Compliance document. The application will break the document into 1000-character chunks with a 200-character overlap, create vector embeddings via Ollama, and index them into ChromaDB.
3. Navigate to **Chat Assistant**.
4. Ask specific questions about your ingested legal documents. LexAI will retrieve the 5 most semantically relevant chunks and inject them into Groq's prompt to synthesize a purely contextual answer while token-streaming the results back. Citations indicating source file and page are appended to the document source context snippet underneath. 
