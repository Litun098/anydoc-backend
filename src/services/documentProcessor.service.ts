import { fileParserService } from './fileParser.service.js';
import { chunkerService } from './chunker.service.js';
import { embedderService } from './embedder.service.js';
import { weaviateService } from './weaviate.service.js';
import { supabaseAdmin } from '../config/supabase.js';

export interface DocumentJobData {
  documentId: string;
  userId: string;
  filePath: string;
  fileName: string;
}

export async function processDocumentJobData(data: DocumentJobData): Promise<void> {
  const { documentId, userId, filePath, fileName } = data;
  console.log(`[DocumentProcessor] Starting job processing for document: ${documentId}`);

  try {
    // Parse document
    const parsed = await fileParserService.parseFile(filePath, fileName);

    // Chunk text
    const chunks = await chunkerService.chunkText(parsed.text, 1000, 200, {
      documentId,
      userId,
    });

    // Generate Embeddings
    const texts = chunks.map((c) => c.text);
    const embeddings = await embedderService.getBatchEmbeddings(texts);

    // Insert into Weaviate Vector DB
    const chunkData = chunks.map((c, i) => ({
      text: c.text,
      chunkIndex: i,
      documentId,
      userId,
      fileName,
    }));
    await weaviateService.insertChunks(chunkData, embeddings);

    // Update DB status to completed
    await supabaseAdmin
      .from('documents')
      .update({
        status: 'completed',
        chunk_count: chunks.length,
      })
      .eq('id', documentId);

    console.log(`[DocumentProcessor] Successfully completed processing for document: ${documentId}`);
  } catch (err: any) {
    console.error(`[DocumentProcessor] Error processing document ${documentId}:`, err);
    await supabaseAdmin.from('documents').update({ status: 'failed' }).eq('id', documentId);
    throw err;
  }
}
