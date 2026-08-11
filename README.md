# ⚡ AnyDocAI Node.js + TypeScript Backend

High-performance, production-grade **Node.js & TypeScript** backend service for **AnyDocAI** — Chat with all your documents (`.pdf`, `.docx`, `.xlsx`, `.pptx`, `.txt`, `.md`, `.json`) using OpenAI GPT-4, Weaviate Hybrid Vector Store, and Server-Sent Events (SSE) streaming.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue.svg)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-4.x-lightgrey.svg)](https://expressjs.com/)
[![Weaviate](https://img.shields.io/badge/Weaviate-v3_Cloud-green.svg)](https://weaviate.io/)
[![Redis](https://img.shields.io/badge/Redis-BullMQ_Cache-red.svg)](https://redis.io/)
[![License](https://img.shields.io/badge/License-MIT-purple.svg)](LICENSE)

---

## 🚀 Key Architectural Features

- 📑 **Multi-Format Document Ingestion**: Native parsing for `.pdf`, `.docx`, `.xlsx`, `.xls`, `.csv`, `.pptx`, `.txt`, `.md`, and `.json`.
- ☁️ **Wasabi S3 Cloud Storage**: Automatic upload of raw document binaries to S3-compatible Wasabi cloud storage (`@aws-sdk/client-s3`).
- ⚡ **BullMQ Async Job Dispatching**: Uploads **> 5MB** are automatically offloaded to BullMQ + Redis background workers to eliminate API HTTP gateway timeouts.
- 🔍 **Weaviate Hybrid Search**: Combines **75% Vector Similarity** + **25% BM25 Keyword Search** for exact code/number matching and semantic search accuracy.
- ⚡ **Redis MD5 Embedding Cache**: Dual-tier caching (In-Memory + Redis) using MD5 text hashes to prevent duplicate OpenAI API embedding calls and reduce API costs.
- 🌊 **Real-Time Token Streaming (SSE)**: Server-Sent Events endpoint (`POST /api/chat/stream`) for low-latency, token-by-token AI response streaming.
- 🤖 **Autonomous Agent Mode**: Advanced reasoning agent endpoint (`POST /api/agent/chat`) equipped to synthesize complex documents and output JSON visual chart specifications.
- 🎯 **Supabase Auth & JWT Validation**: Native Supabase user auth with Bearer token validation headers.

---

## 📁 Directory Structure

```
backend-node/
├── src/
│   ├── config/          # Environment variables & Supabase/Weaviate clients
│   ├── middleware/      # JWT auth guard, rate limiters, error handling
│   ├── routes/          # Express route controllers (auth, documents, chat, sse, agent)
│   ├── services/        # Business logic (RAG, Agent, Weaviate, Embedder, Chunker, Storage)
│   ├── workers/         # BullMQ queue definitions & background workers
│   ├── tests/           # Unit & integration test suites
│   └── server.ts        # Express entrypoint & Socket.IO server setup
├── API_DOCUMENTATION.md # Comprehensive REST & SSE API Reference
├── package.json
├── tsconfig.json
├── .env.example
└── README.md
```

---

## 🛠️ Quick Start

### 1. Prerequisites
- **Node.js**: v18.x or higher
- **npm** or **bun** / **yarn**
- **Redis Server**: Running locally or on cloud (for BullMQ queues & embedding caching)

### 2. Install Dependencies
```bash
cd backend-node
npm install
```

### 3. Setup Environment Variables
Copy `.env.example` to `.env` and fill in your keys:

```bash
cp .env.example .env
```

#### Required Environment Variables
```ini
# Server
PORT=8000
NODE_ENV=development
API_PREFIX=/api

# Supabase
SUPABASE_URL=https://your-supabase-project.supabase.co
SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

# OpenAI
OPENAI_API_KEY=sk-your-openai-api-key
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
OPENAI_CHAT_MODEL=gpt-4-turbo

# Weaviate Cloud Vector DB
WEAVIATE_URL=https://your-weaviate-cluster.weaviate.network
WEAVIATE_API_KEY=your-weaviate-api-key

# Redis (BullMQ & Cache)
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_URL=redis://localhost:6379

# Wasabi S3 Storage
S3_ENDPOINT=https://s3.us-east-1.wasabisys.com
S3_BUCKET_NAME=documents-storage
S3_ACCESS_KEY=your-s3-access-key
S3_SECRET_KEY=your-s3-secret-key
S3_REGION=us-east-1
```

### 4. Run Development Server
```bash
npm run dev
```

### 5. Production Build & Execution
```bash
# Type check & compile TypeScript
npm run build

# Start production server
npm start
```

---

## 📡 Complete API Reference

For detailed request/response examples, headers, and SSE payload schemas, see **[API_DOCUMENTATION.md](./API_DOCUMENTATION.md)**.

### Overview of Main Routes

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| **GET** | `/health` | Server health check |
| **POST** | `/api/auth/register` | Register new user account |
| **POST** | `/api/auth/login` | User login & obtain Bearer JWT |
| **GET** | `/api/auth/me` | Authenticated user profile |
| **POST** | `/api/documents/upload` | Upload & index file (Sync / Async BullMQ) |
| **GET** | `/api/documents` | List user documents |
| **DELETE** | `/api/documents/:id` | Delete document & vector store chunks |
| **POST** | `/api/chat/sessions` | Create chat session with attached documents |
| **GET** | `/api/chat/sessions/:id/messages` | Get message history for a session |
| **POST** | `/api/chat/stream` | Token-by-token SSE streaming response |
| **POST** | `/api/agent/chat` | Autonomous Agent reasoning & JSON chart generation |

---

## 🧪 Testing

Run type checking and tests:
```bash
# Type check TypeScript codebase
npm run lint

# Run test suite with Vitest
npx vitest run
```

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
