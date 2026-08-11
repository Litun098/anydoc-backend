import { Router, Response } from 'express';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { chatService } from '../services/chat.service.js';
import { ragService } from '../services/rag.service.js';
import { suggestionService } from '../services/suggestion.service.js';
import { documentService } from '../services/document.service.js';

const router = Router();

router.use(authMiddleware);

/**
 * GET /api/chat/sessions
 */
router.get('/sessions', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const sessions = await chatService.getUserSessions(userId);
    return res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/chat/sessions
 */
router.post('/sessions', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { name, title, document_ids } = req.body;
    const session = await chatService.createSession(userId, title || name || 'New Chat', document_ids || []);
    return res.status(201).json({ session, session_id: session.id, name: session.title });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/chat/sessions/:id
 */
router.get('/sessions/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const session = await chatService.getSessionById(req.params.id, userId);

    if (!session) {
      return res.status(404).json({ error: 'Chat session not found' });
    }

    return res.json({ session, session_id: session.id, name: session.title, document_ids: session.document_ids });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/chat/sessions/:id (Rename session)
 */
router.put('/sessions/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { name, title } = req.body;
    const session = await chatService.updateSession(req.params.id, userId, title || name || 'Updated Chat');
    return res.json({ session, session_id: session.id, name: session.title });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/chat/sessions/:id (Delete session)
 */
router.delete('/sessions/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    await chatService.deleteSession(req.params.id, userId);
    return res.json({ session_id: req.params.id, status: 'success', message: 'Session deleted successfully' });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/chat/sessions/:id/documents (Add documents to session)
 */
router.put('/sessions/:id/documents', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { document_ids } = req.body;
    const updatedSession = await chatService.addDocumentsToSession(req.params.id, userId, document_ids || []);
    return res.json({
      session_id: updatedSession.id,
      document_ids: updatedSession.document_ids,
      updated_at: updatedSession.updated_at,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/chat/sessions/:id/documents/:document_id (Remove document from session)
 */
router.delete('/sessions/:id/documents/:document_id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const updatedSession = await chatService.removeDocumentFromSession(req.params.id, userId, req.params.document_id);
    return res.json({
      session_id: updatedSession.id,
      document_ids: updatedSession.document_ids,
      removed_document_id: req.params.document_id,
      updated_at: updatedSession.updated_at,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/chat/sessions/:id/documents/details (Get document details in session)
 */
router.get('/sessions/:id/documents/details', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const session = await chatService.getSessionById(req.params.id, userId);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const docIds = session.document_ids || [];
    const documents = await Promise.all(docIds.map((id) => documentService.getDocumentById(id, userId)));
    return res.json({ documents: documents.filter(Boolean) });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/chat/sessions/:id/messages
 */
router.get('/sessions/:id/messages', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const messages = await chatService.getSessionMessages(req.params.id, userId);
    return res.json({ messages });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/chat/sessions/:id/messages (Clear messages)
 */
router.delete('/sessions/:id/messages', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    await chatService.clearSessionMessages(req.params.id, userId);
    return res.json({ message: 'Session history cleared' });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/chat/sessions/:id/suggestions (AI Query Suggestions)
 */
router.get('/sessions/:id/suggestions', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const session = await chatService.getSessionById(req.params.id, userId);
    const suggestions = await suggestionService.generateSuggestions(
      req.params.id,
      userId,
      session?.document_ids || []
    );
    return res.json({ session_id: req.params.id, suggestions });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/chat/message (Non-streamed single message response)
 */
router.post('/message', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { session_id, message, document_ids, model } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    let activeSessionId = session_id;
    if (!activeSessionId) {
      const newSession = await chatService.createSession(userId, message.substring(0, 30), document_ids || []);
      activeSessionId = newSession.id;
    }

    // Save User Message
    await chatService.saveMessage(activeSessionId!, userId, 'user', message);

    // Fetch existing messages for history context
    const existingMessages = await chatService.getSessionMessages(activeSessionId!, userId);
    const history = existingMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // Query RAG engine
    const ragResult = await ragService.query({
      message,
      userId,
      documentIds: document_ids,
      chatHistory: history,
      model,
    });

    // Save Assistant Response
    const assistantMsg = await chatService.saveMessage(
      activeSessionId!,
      userId,
      'assistant',
      ragResult.answer,
      ragResult.sources
    );

    return res.json({
      response: ragResult.answer,
      message: ragResult.answer,
      session_id: activeSessionId,
      file_ids: document_ids || [],
      user_id: userId,
      timestamp: new Date().toISOString(),
      sources: ragResult.sources,
      saved_message: assistantMsg,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/chat/sessions/:id/messages (API spec compliant endpoint)
 */
router.post('/sessions/:id/messages', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const sessionId = req.params.id;
    const { message, content, document_ids, model } = req.body;
    const promptMessage = message || content;

    if (!promptMessage) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    await chatService.saveMessage(sessionId, userId, 'user', promptMessage);
    const existingMessages = await chatService.getSessionMessages(sessionId, userId);
    const history = existingMessages.map((m) => ({ role: m.role, content: m.content }));

    const ragResult = await ragService.query({
      message: promptMessage,
      userId,
      documentIds: document_ids,
      chatHistory: history,
      model,
    });

    const assistantMsg = await chatService.saveMessage(sessionId, userId, 'assistant', ragResult.answer, ragResult.sources);

    return res.json({
      id: assistantMsg.id,
      role: 'assistant',
      content: ragResult.answer,
      response: ragResult.answer,
      session_id: sessionId,
      sources: ragResult.sources,
      created_at: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

export const chatRouter = router;
