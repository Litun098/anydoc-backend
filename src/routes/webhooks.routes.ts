import { Router, Request, Response } from 'express';
import { Receiver } from '@upstash/qstash';
import { processDocumentJobData, DocumentJobData } from '../services/documentProcessor.service.js';

const router = Router();

const qstashCurrentKey = process.env.QSTASH_CURRENT_SIGNING_KEY || '';
const qstashNextKey = process.env.QSTASH_NEXT_SIGNING_KEY || '';

const receiver = new Receiver({
  currentSigningKey: qstashCurrentKey,
  nextSigningKey: qstashNextKey,
});

/**
 * POST /api/webhooks/queue/document
 * Webhook endpoint triggered by Upstash QStash in production serverless setups.
 */
router.post('/queue/document', async (req: Request, res: Response) => {
  try {
    const signature = req.headers['upstash-signature'] as string;

    // Verify signature if signing keys are configured
    if (qstashCurrentKey) {
      if (!signature) {
        return res.status(401).json({ error: 'Missing Upstash signature header' });
      }

      const bodyText = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      const isValid = await receiver.verify({
        signature,
        body: bodyText,
      });

      if (!isValid) {
        return res.status(401).json({ error: 'Invalid QStash signature' });
      }
    }

    const jobData: DocumentJobData = req.body;
    console.log(`[QStash Webhook] Received validated webhook job for document ${jobData.documentId}`);

    await processDocumentJobData(jobData);

    return res.status(200).json({ success: true, message: 'Document processed successfully' });
  } catch (err: any) {
    console.error('[QStash Webhook Error]:', err);
    return res.status(500).json({ error: err.message || 'Failed to process document webhook' });
  }
});

export const webhooksRouter = router;
