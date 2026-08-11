# AnyDocAI Production API Documentation

Welcome to the **AnyDocAI** API reference guide. This document provides complete technical specifications for all REST endpoints, Server-Sent Events (SSE) streaming APIs, authentication headers, error codes, and payload schemas.

---

## 🌐 Base URL & Protocol

All requests are served over HTTP/HTTPS with JSON request and response payloads (unless uploading multipart file binaries or consuming EventStreams).

```http
Base URL: http://localhost:8000/api
Content-Type: application/json
```

---

## 🔐 Authentication & Headers

AnyDocAI uses **JWT Bearer Token** authentication. 

### Request Header Format
For all protected endpoints, attach the JWT token in the `Authorization` request header:

```http
Authorization: Bearer <YOUR_JWT_ACCESS_TOKEN>
```

---

## 📋 Table of Endpoints

1. [Authentication APIs](#1-authentication-apis)
2. [Document Management APIs](#2-document-management-apis)
3. [Chat Session APIs](#3-chat-session-apis)
4. [RAG & SSE Streaming APIs](#4-rag--sse-streaming-apis)
5. [Autonomous Agent APIs](#5-autonomous-agent-apis)

---

## 1. Authentication APIs

### 1.1 Register User
Create a new user account.

- **Endpoint**: `POST /api/auth/register`
- **Auth**: None

#### Request Body
```json
{
  "email": "user@example.com",
  "password": "securepassword123",
  "full_name": "John Doe"
}
```

#### Response `201 Created`
```json
{
  "message": "Registration successful",
  "user": {
    "id": "usr_94a2b3c4-e29b-41d4-a716-446655440000",
    "email": "user@example.com",
    "user_metadata": {
      "full_name": "John Doe"
    }
  },
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh_token": "v1.mc83n12903..."
}
```

---

### 1.2 Login User
Authenticate an existing user and obtain Bearer access token.

- **Endpoint**: `POST /api/auth/login`
- **Auth**: None

#### Request Body
```json
{
  "email": "user@example.com",
  "password": "securepassword123"
}
```

#### Response `200 OK`
```json
{
  "message": "Login successful",
  "user": {
    "id": "usr_94a2b3c4-e29b-41d4-a716-446655440000",
    "email": "user@example.com"
  },
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh_token": "v1.mc83n12903...",
  "token_type": "bearer",
  "expires_in": 3600
}
```

---

### 1.3 Refresh Token
Exchange a refresh token for a fresh access token.

- **Endpoint**: `POST /api/auth/refresh-token`
- **Auth**: None

#### Request Body
```json
{
  "refresh_token": "v1.mc83n12903..."
}
```

---

### 1.4 Get Current User Profile
Fetch metadata for the authenticated user.

- **Endpoint**: `GET /api/auth/me`
- **Auth**: `Bearer Token`

#### Response `200 OK`
```json
{
  "id": "usr_94a2b3c4-e29b-41d4-a716-446655440000",
  "email": "user@example.com",
  "role": "authenticated",
  "subscription_tier": "free",
  "created_at": "2026-08-11T20:00:00.000Z"
}
```

---

### 1.5 User Logout
Invalidate current user session.

- **Endpoint**: `POST /api/auth/logout`
- **Auth**: `Bearer Token`

---

## 2. Document Management APIs

### 2.1 Upload & Index Document
Upload a document (`.pdf`, `.docx`, `.xlsx`, `.pptx`, `.txt`). 

> **Note**: Files **≤ 5MB** are processed synchronously. Files **> 5MB** are uploaded to S3/Wasabi, set to `processing` status, and offloaded to BullMQ background workers.

- **Endpoint**: `POST /api/documents/upload`
- **Auth**: `Bearer Token`
- **Content-Type**: `multipart/form-data`

#### Form Parameters
| Field | Type | Description |
| :--- | :--- | :--- |
| `file` | Binary | File buffer to upload |

#### Response `201 Created`
```json
{
  "message": "Document uploaded and processed successfully",
  "document": {
    "id": "doc_ec3fadb9-4d33-407b-b576-171f65e3056d",
    "user_id": "usr_94a2b3c4-e29b-41d4-a716-446655440000",
    "filename": "Q3_Financial_Report.pdf",
    "original_filename": "Q3_Financial_Report.pdf",
    "file_path": "users/usr_94a2b3c4.../documents/Q3_Financial_Report.pdf",
    "file_size": 2485760,
    "file_type": "pdf",
    "status": "completed",
    "chunk_count": 42,
    "created_at": "2026-08-11T20:15:00.000Z"
  }
}
```

---

### 2.2 List User Documents
Get all documents owned by the authenticated user.

- **Endpoint**: `GET /api/documents`
- **Auth**: `Bearer Token`

#### Response `200 OK`
```json
{
  "documents": [
    {
      "id": "doc_ec3fadb9-4d33-407b-b576-171f65e3056d",
      "filename": "Q3_Financial_Report.pdf",
      "file_size": 2485760,
      "status": "completed",
      "chunk_count": 42,
      "created_at": "2026-08-11T20:15:00.000Z"
    }
  ]
}
```

---

### 2.3 Delete Document
Delete a document from PostgreSQL DB, Wasabi S3 storage, and Weaviate vector store.

- **Endpoint**: `DELETE /api/documents/:id`
- **Auth**: `Bearer Token`

#### Response `200 OK`
```json
{
  "message": "Document deleted successfully"
}
```

---

## 3. Chat Session APIs

### 3.1 Create Chat Session
Initialize a new chat conversation with associated document context.

- **Endpoint**: `POST /api/chat/sessions`
- **Auth**: `Bearer Token`

#### Request Body
```json
{
  "title": "Financial Audit Q3",
  "document_ids": ["doc_ec3fadb9-4d33-407b-b576-171f65e3056d"]
}
```

#### Response `201 Created`
```json
{
  "session": {
    "id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "user_id": "usr_94a2b3c4-e29b-41d4-a716-446655440000",
    "title": "Financial Audit Q3",
    "document_ids": ["doc_ec3fadb9-4d33-407b-b576-171f65e3056d"],
    "created_at": "2026-08-11T20:30:00.000Z"
  },
  "session_id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6"
}
```

---

### 3.2 List User Chat Sessions
- **Endpoint**: `GET /api/chat/sessions`
- **Auth**: `Bearer Token`

---

### 3.3 Get Session Messages
Fetch full conversation message history for a session.

- **Endpoint**: `GET /api/chat/sessions/:id/messages`
- **Auth**: `Bearer Token`

#### Response `200 OK`
```json
{
  "messages": [
    {
      "id": "msg_01",
      "session_id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "role": "user",
      "content": "What was our revenue growth in Q3?",
      "created_at": "2026-08-11T20:31:00.000Z"
    },
    {
      "id": "msg_02",
      "session_id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "role": "assistant",
      "content": "According to page 4 of Q3_Financial_Report.pdf, revenue grew by 18.5%.",
      "sources": [
        {
          "text": "Quarterly revenue increased by 18.5% year-over-year...",
          "metadata": { "fileName": "Q3_Financial_Report.pdf" }
        }
      ],
      "created_at": "2026-08-11T20:31:02.000Z"
    }
  ]
}
```

---

### 3.4 Get AI Suggested Queries
Generate contextual follow-up questions based on documents attached to a session.

- **Endpoint**: `GET /api/chat/sessions/:id/suggestions`
- **Auth**: `Bearer Token`

#### Response `200 OK`
```json
{
  "session_id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "suggestions": [
    "What were the key financial metrics for Q3?",
    "List all major operating expenses.",
    "Summarize executive recommendations.",
    "Compare quarterly performance to budget."
  ]
}
```

---

## 4. RAG & SSE Streaming APIs

### 4.1 Server-Sent Events (SSE) Response Stream
Stream AI responses token-by-token in real time using Server-Sent Events over HTTP.

- **Endpoint**: `POST /api/chat/stream`
- **Auth**: `Bearer Token`
- **Response Header**: `Content-Type: text/event-stream`

#### Request Body
```json
{
  "session_id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "message": "Summarize the key conclusions from the report.",
  "document_ids": ["doc_ec3fadb9-4d33-407b-b576-171f65e3056d"]
}
```

#### EventStream Payloads
```http
data: {"token": "According ", "sessionId": "ses_3fa85f64..."}

data: {"token": "to the report, ", "sessionId": "ses_3fa85f64..."}

data: {"token": "the company achieved...", "sessionId": "ses_3fa85f64..."}

data: {"done": true, "sessionId": "ses_3fa85f64...", "sources": [{"text": "...", "metadata": {"fileName": "Q3_Financial_Report.pdf"}}]}
```

---

## 5. Autonomous Agent APIs

### 5.1 Process Agent Request
Execute autonomous multi-step reasoning, data comparison, and visual chart specification generation.

- **Endpoint**: `POST /api/agent/chat` (or `POST /api/agent/process`)
- **Auth**: `Bearer Token`

#### Request Body
```json
{
  "session_id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "message": "Compare quarterly revenue figures and generate a bar chart",
  "document_ids": ["doc_ec3fadb9-4d33-407b-b576-171f65e3056d"]
}
```

#### Response `200 OK`
```json
{
  "status": "success",
  "mode": "agent",
  "response": "Here is the quarterly revenue breakdown based on the document:",
  "session_id": "ses_3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "actions": [
    "Retrieved Document Context",
    "Executed Hybrid Vector Search",
    "Generated Visual Chart Spec"
  ],
  "chart_data": {
    "chartType": "bar",
    "title": "Quarterly Revenue Growth ($M)",
    "labels": ["Q1", "Q2", "Q3", "Q4"],
    "datasets": [
      {
        "label": "Revenue ($M)",
        "data": [12.5, 15.2, 18.5, 21.0]
      }
    ]
  },
  "sources": [
    {
      "text": "Q1: $12.5M, Q2: $15.2M, Q3: $18.5M...",
      "metadata": { "fileName": "Q3_Financial_Report.pdf" }
    }
  ]
}
```

---

## ⚠️ Standard Error Codes

| Status Code | Error Message | Solution |
| :--- | :--- | :--- |
| `400 Bad Request` | `Email and password are required` | Check request body parameters |
| `401 Unauthorized` | `Invalid JWT or expired session` | Re-authenticate at `/api/auth/login` |
| `404 Not Found` | `Document or Chat session not found` | Verify document or session ID |
| `429 Too Many Requests` | `Rate limit exceeded` | Slow down API request frequency |
| `500 Internal Error` | `Processing error` | Check server logs in `backend-node/logs` |
