import { supabaseAdmin } from '../config/supabase.js';
import { fileParserService } from './fileParser.service.js';
import { chunkerService } from './chunker.service.js';
import { embedderService } from './embedder.service.js';
import { weaviateService } from './weaviate.service.js';
import { storageService } from './storage.service.js';
import { documentQueue } from '../workers/documentQueue.js';
import fs from 'fs/promises';

export interface DocumentRecord {
  id?: string;
  user_id: string;
  filename: string;
  original_filename?: string;
  file_path?: string;
  file_size?: number;
  mime_type?: string;
  file_type?: string;
  status?: 'pending' | 'processing' | 'completed' | 'failed';
  chunk_count?: number;
  created_at?: string;
}

export class DocumentService {
  /**
   * List files for a user.
   */
  public async getUserDocuments(userId: string): Promise<DocumentRecord[]> {
    const { data, error } = await supabaseAdmin
      .from('documents')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return data || [];
  }

  /**
   * Get single document details.
   */
  public async getDocumentById(documentId: string, userId: string): Promise<DocumentRecord | null> {
    const { data, error } = await supabaseAdmin
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .eq('user_id', userId)
      .single();

    if (error) return null;
    return data;
  }

  /**
   * Process and index an uploaded document synchronously or asynchronously.
   */
  public async processAndSaveDocument(
    userId: string,
    filePath: string,
    fileName: string,
    fileSize: number,
    mimeType: string
  ): Promise<DocumentRecord> {
    // Step 1: Upload file buffer to Wasabi / S3 Storage (if configured)
    let s3Key = filePath;
    try {
      const fileBuffer = await fs.readFile(filePath);
      const storageKey = `users/${userId}/documents/${Date.now()}-${fileName}`;
      s3Key = await storageService.uploadFile(fileBuffer, storageKey, mimeType);
    } catch (s3Err) {
      console.warn('[DocumentService] S3 Upload notice (falling back to local):', s3Err);
    }

    // Step 2: Create DB record with processing status
    const { data: docRecord, error: insertError } = await supabaseAdmin
      .from('documents')
      .insert({
        user_id: userId,
        filename: fileName,
        original_filename: fileName,
        file_path: s3Key || filePath,
        file_size: fileSize,
        mime_type: mimeType,
        file_type: fileName.split('.').pop() || 'unknown',
        status: 'processing',
      })
      .select()
      .single();

    if (insertError || !docRecord) {
      throw new Error(`Failed to create document record: ${insertError?.message}`);
    }

    // Step 3: Check if file > 5MB -> Dispatch to BullMQ worker queue asynchronously
    const LARGE_FILE_THRESHOLD = 5 * 1024 * 1024; // 5MB
    if (fileSize > LARGE_FILE_THRESHOLD) {
      console.log(`[DocumentService] File size (${(fileSize / (1024 * 1024)).toFixed(2)}MB) > 5MB. Dispatching to BullMQ queue...`);
      try {
        await documentQueue.add('process-document', {
          documentId: docRecord.id,
          userId,
          filePath,
          fileName,
        });
        return docRecord;
      } catch (queueErr) {
        console.warn('[DocumentService] BullMQ dispatch error, falling back to sync processing:', queueErr);
      }
    }

    // Step 4: Synchronous Processing for small files
    try {
      const parsed = await fileParserService.parseFile(filePath, fileName);

      const chunks = await chunkerService.chunkText(parsed.text, 1000, 100, {
        documentId: docRecord.id,
        userId,
      });

      const texts = chunks.map((c) => c.text);
      const embeddings = await embedderService.getBatchEmbeddings(texts);

      const chunkData = chunks.map((c, i) => ({
        text: c.text,
        chunkIndex: i,
        documentId: docRecord.id,
        userId,
        fileName,
      }));
      await weaviateService.insertChunks(chunkData, embeddings);

      const { data: updatedDoc, error: updateError } = await supabaseAdmin
        .from('documents')
        .update({
          status: 'completed',
          chunk_count: chunks.length,
        })
        .eq('id', docRecord.id)
        .select()
        .single();

      if (updateError) throw updateError;
      return updatedDoc;
    } catch (err: any) {
      console.error('[Document Processing Error]', err);
      await supabaseAdmin.from('documents').update({ status: 'failed' }).eq('id', docRecord.id);
      throw err;
    }
  }

  /**
   * Delete a document and remove its chunks from vector store.
   */
  public async deleteDocument(documentId: string, userId: string): Promise<boolean> {
    const doc = await this.getDocumentById(documentId, userId);
    if (!doc) return false;

    // Delete vector store chunks
    await weaviateService.deleteDocumentChunks(documentId);

    // Remove local file if exists
    if (doc.file_path) {
      try {
        await fs.unlink(doc.file_path);
      } catch (err) {
        console.warn('Could not delete local file:', err);
      }
    }

    // Delete DB record
    const { error } = await supabaseAdmin.from('documents').delete().eq('id', documentId).eq('user_id', userId);
    if (error) throw new Error(error.message);

    return true;
  }
}

export const documentService = new DocumentService();
