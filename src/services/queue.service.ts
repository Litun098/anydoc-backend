import { Client as QStashClient } from '@upstash/qstash';
import { documentQueue } from '../workers/documentQueue.js';
import { DocumentJobData } from './documentProcessor.service.js';

class QueueService {
  private qstashClient: QStashClient | null = null;

  constructor() {
    const qstashToken = process.env.QSTASH_TOKEN;
    if (qstashToken) {
      this.qstashClient = new QStashClient({ token: qstashToken });
    }
  }

  /**
   * Enqueue a document processing job.
   * Uses Upstash QStash HTTP webhooks when USE_QSTASH=true (or in production with QSTASH_TOKEN).
   * Fallback to BullMQ for local development / testing.
   */
  public async addDocumentJob(data: DocumentJobData): Promise<void> {
    const useQStash = process.env.USE_QSTASH === 'true' || (process.env.NODE_ENV === 'production' && !!process.env.QSTASH_TOKEN);

    if (useQStash && this.qstashClient) {
      const baseUrl = process.env.APP_BASE_URL || 'http://localhost:8000';
      const webhookUrl = `${baseUrl}/api/webhooks/queue/document`;

      console.log(`[QueueService] Publishing job to QStash for document ${data.documentId} -> ${webhookUrl}`);

      await this.qstashClient.publishJSON({
        url: webhookUrl,
        body: data,
        retries: 3,
      });
    } else {
      console.log(`[QueueService] Enqueuing job locally via BullMQ for document ${data.documentId}`);
      await documentQueue.add('process-document', data);
    }
  }
}

export const queueService = new QueueService();
