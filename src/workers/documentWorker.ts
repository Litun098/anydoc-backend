import { Worker, Job } from 'bullmq';
import { getRedisConnection, DOCUMENT_QUEUE_NAME } from './documentQueue.js';
import { processDocumentJobData, DocumentJobData } from '../services/documentProcessor.service.js';
import { supabaseAdmin } from '../config/supabase.js';

export { DocumentJobData };

export function initDocumentWorker() {
  const worker = new Worker<DocumentJobData>(
    DOCUMENT_QUEUE_NAME,
    async (job: Job<DocumentJobData>) => {
      console.log(`[BullMQ Worker] Processing job ${job.id} for document ${job.data.documentId}`);
      await processDocumentJobData(job.data);
      await job.updateProgress(100);
      console.log(`[BullMQ Worker] Successfully completed job ${job.id} for document ${job.data.documentId}`);
    },
    {
      connection: getRedisConnection(),
      concurrency: 2,
    }
  );

  worker.on('failed', async (job, err) => {
    console.error(`[BullMQ Worker] Job ${job?.id} failed:`, err);
    if (job?.data?.documentId) {
      await supabaseAdmin.from('documents').update({ status: 'failed' }).eq('id', job.data.documentId);
    }
  });

  return worker;
}
