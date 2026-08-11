import { Worker, Job } from 'bullmq';
import { getRedisConnection, DOCUMENT_QUEUE_NAME } from './documentQueue.js';
import { fileParserService } from '../services/fileParser.service.js';
import { chunkerService } from '../services/chunker.service.js';
import { embedderService } from '../services/embedder.service.js';
import { weaviateService } from '../services/weaviate.service.js';
import { supabaseAdmin } from '../config/supabase.js';

export interface DocumentJobData {
  documentId: string;
  userId: string;
  filePath: string;
  fileName: string;
}

export function initDocumentWorker() {
  const worker = new Worker<DocumentJobData>(
    DOCUMENT_QUEUE_NAME,
    async (job: Job<DocumentJobData>) => {
      const { documentId, userId, filePath, fileName } = job.data;
      console.log(`[BullMQ Worker] Processing job ${job.id} for document ${documentId}`);

      // Parse document
      const parsed = await fileParserService.parseFile(filePath, fileName);
      await job.updateProgress(30);

      // Chunk document
      const chunks = await chunkerService.chunkText(parsed.text, 1000, 200, {
        documentId,
        userId,
      });
      await job.updateProgress(60);

      // Generate Embeddings
      const texts = chunks.map((c) => c.text);
      const embeddings = await embedderService.getBatchEmbeddings(texts);
      await job.updateProgress(85);

      // Insert into Weaviate
      const chunkData = chunks.map((c, i) => ({
        text: c.text,
        chunkIndex: i,
        documentId,
        userId,
        fileName,
      }));
      await weaviateService.insertChunks(chunkData, embeddings);
      await job.updateProgress(100);

      // Update Database status
      await supabaseAdmin
        .from('documents')
        .update({
          status: 'completed',
          chunk_count: chunks.length,
        })
        .eq('id', documentId);

      console.log(`[BullMQ Worker] Successfully completed job ${job.id} for document ${documentId}`);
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
