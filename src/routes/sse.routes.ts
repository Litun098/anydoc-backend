import { Router, Response } from 'express';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { chatService } from '../services/chat.service.js';
import { ragService } from '../services/rag.service.js';

const router = Router();

/**
 * POST /api/chat/stream (or GET /api/chat/stream via query params)
 * Server-Sent Events (SSE) endpoint for token-by-token AI streaming responses.
 */
router.post('/stream', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { session_id, message, document_ids } = req.body;

  if (!message) {
    return res.status(400).json({ error: 'Message content is required' });
  }

  // Set SSE Headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  let activeSessionId = session_id;
  if (!activeSessionId) {
    const newSession = await chatService.createSession(userId, message.substring(0, 30), document_ids || []);
    activeSessionId = newSession.id;
  }

  // Save User Message
  await chatService.saveMessage(activeSessionId!, userId, 'user', message);

  // Fetch history context
  const existingMessages = await chatService.getSessionMessages(activeSessionId!, userId);
  const history = existingMessages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  let fullAnswer = '';

  try {
    const { sources } = await ragService.queryStream(
      {
        message,
        userId,
        documentIds: document_ids,
        chatHistory: history,
      },
      (chunk) => {
        fullAnswer += chunk;
        res.write(`data: ${JSON.stringify({ token: chunk, sessionId: activeSessionId })}\n\n`);
      }
    );

    // Save final assistant message
    await chatService.saveMessage(activeSessionId!, userId, 'assistant', fullAnswer, sources);

    // End event stream
    res.write(`data: ${JSON.stringify({ done: true, sessionId: activeSessionId, sources })}\n\n`);
    res.end();
  } catch (err: any) {
    res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
    res.end();
  }
});

export const sseRouter = router;
