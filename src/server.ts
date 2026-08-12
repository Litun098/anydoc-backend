import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config/env.js';
import { authRouter } from './routes/auth.routes.js';
import { documentsRouter } from './routes/documents.routes.js';
import { chatRouter } from './routes/chat.routes.js';
import { sseRouter } from './routes/sse.routes.js';
import { agentRouter } from './routes/agent.routes.js';
import { webhooksRouter } from './routes/webhooks.routes.js';
import { exportRouter } from './routes/export.routes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRateLimiter, authRateLimiter } from './middleware/rateLimiter.js';
import { weaviateService } from './services/weaviate.service.js';
import { initDocumentWorker } from './workers/documentWorker.js';

const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
const io = new SocketIOServer(server, {
  cors: {
    origin: config.corsOrigins,
    credentials: true,
  },
});

// Middleware
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Apply Rate Limiting
app.use(config.apiPrefix, apiRateLimiter);
app.use(`${config.apiPrefix}/auth`, authRateLimiter);

// Health Check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'AnyDocAI Node.js Backend' });
});

app.get('/', (_req, res) => {
  res.json({
    message: 'Welcome to AnyDocAI Node.js + TypeScript API',
    version: '1.0.0',
    documentation: '/api/docs',
  });
});

// API Routes
app.use(`${config.apiPrefix}/auth`, authRouter);
app.use(`${config.apiPrefix}/documents`, documentsRouter);
app.use(`${config.apiPrefix}/chat`, chatRouter);
app.use(`${config.apiPrefix}/chat/stream`, sseRouter);
app.use(`${config.apiPrefix}/agent`, agentRouter);
app.use(`${config.apiPrefix}/webhooks`, webhooksRouter);
app.use(`${config.apiPrefix}/export`, exportRouter);

// Centralized Error Handler
app.use(errorHandler);

// Socket.IO Connection Handler
io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client connected: ${socket.id}`);

  socket.on('join_session', (sessionId: string) => {
    socket.join(sessionId);
    console.log(`[Socket.IO] Socket ${socket.id} joined session ${sessionId}`);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
  });
});

// Startup Service Initialization
async function startServer() {
  try {
    // Ensure Weaviate Schema exists
    await weaviateService.ensureSchema();

    // Initialize BullMQ Queue Worker
    initDocumentWorker();
    console.log(`[BullMQ Worker] Document queue worker started.`);

    server.listen(config.port, () => {
      console.log(`====================================================`);
      console.log(`🚀 AnyDocAI Node.js + TS Server running on port ${config.port}`);
      console.log(`🌐 Health check: http://localhost:${config.port}/health`);
      console.log(`⚡ API Prefix: http://localhost:${config.port}${config.apiPrefix}`);
      console.log(`====================================================`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
