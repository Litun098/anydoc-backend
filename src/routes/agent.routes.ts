import { Router, Response } from 'express';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { agentService } from '../services/agent.service.js';
import { chatService } from '../services/chat.service.js';

const router = Router();

router.use(authMiddleware);

/**
 * POST /api/agent/chat
 */
router.post('/chat', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { session_id, message, document_ids, model } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message content is required' });
    }

    let activeSessionId = session_id;
    if (!activeSessionId) {
      const newSession = await chatService.createSession(userId, `Agent: ${message.substring(0, 25)}`, document_ids || []);
      activeSessionId = newSession.id;
    }

    // Save User Message
    await chatService.saveMessage(activeSessionId!, userId, 'user', message);

    // Fetch existing messages
    const existingMessages = await chatService.getSessionMessages(activeSessionId!, userId);
    const history = existingMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    // Process with Agent Service
    const agentResult = await agentService.processAgentQuery({
      message,
      userId,
      documentIds: document_ids,
      chatHistory: history,
      model,
    });

    // Save Assistant Response
    const savedMessage = await chatService.saveMessage(
      activeSessionId!,
      userId,
      'assistant',
      agentResult.answer,
      agentResult.sources
    );

    return res.json({
      status: 'success',
      mode: 'agent',
      response: agentResult.answer,
      session_id: activeSessionId,
      sources: agentResult.sources,
      actions: agentResult.agentActions,
      chart_data: agentResult.chartData,
      export_url: agentResult.exportUrl,
      export_filename: agentResult.exportFilename,
      saved_message: savedMessage,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/agent/process (API spec compliant endpoint alias)
 */
router.post('/process', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const { session_id, content, message, file_ids, document_ids, model } = req.body;
    const promptMessage = content || message;
    const docIds = file_ids || document_ids || [];

    if (!promptMessage) {
      return res.status(400).json({ error: 'Content is required' });
    }

    let activeSessionId = session_id;
    if (!activeSessionId) {
      const newSession = await chatService.createSession(userId, `Agent: ${promptMessage.substring(0, 25)}`, docIds);
      activeSessionId = newSession.id;
    }

    await chatService.saveMessage(activeSessionId!, userId, 'user', promptMessage);
    const existingMessages = await chatService.getSessionMessages(activeSessionId!, userId);
    const history = existingMessages.map((m) => ({ role: m.role, content: m.content }));

    const agentResult = await agentService.processAgentQuery({
      message: promptMessage,
      userId,
      documentIds: docIds,
      chatHistory: history,
      model,
    });

    const savedMessage = await chatService.saveMessage(activeSessionId!, userId, 'assistant', agentResult.answer, agentResult.sources);

    return res.json({
      id: savedMessage.id,
      role: 'assistant',
      content: agentResult.answer,
      response: agentResult.answer,
      created_at: new Date().toISOString(),
      file_ids: docIds,
      session_id: activeSessionId,
      agent_result: {
        response: agentResult.answer,
        sources: agentResult.sources,
        chart_data: agentResult.chartData,
        actions: agentResult.agentActions,
        export_url: agentResult.exportUrl,
        export_filename: agentResult.exportFilename,
      },
    });
  } catch (err) {
    next(err);
  }
});

export const agentRouter = router;
