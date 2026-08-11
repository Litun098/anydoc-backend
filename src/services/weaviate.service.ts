import weaviate, { WeaviateClient } from 'weaviate-client';
import { config } from '../config/env.js';

export interface VectorSearchResult {
  text: string;
  documentId: string;
  chunkIndex: number;
  score?: number;
  metadata?: any;
}

export class WeaviateService {
  private client: WeaviateClient | null = null;
  private collectionName = 'DocumentChunk';
  private connectionFailed = false;

  constructor() {
    this.initClient().catch(() => {});
  }

  private async initClient(): Promise<WeaviateClient | null> {
    if (this.client) return this.client;
    if (this.connectionFailed) return null;

    try {
      if (config.weaviateUrl && config.weaviateApiKey) {
        const cleanUrl = config.weaviateUrl.replace(/\/+$/, '');
        this.client = await weaviate.connectToWeaviateCloud(cleanUrl, {
          authCredentials: new weaviate.ApiKey(config.weaviateApiKey),
        });
        return this.client;
      }
    } catch (err: any) {
      this.connectionFailed = true;
      console.warn(`[Weaviate] Cloud instance offline or unreachable: ${err.message || err}`);
    }
    return null;
  }

  /**
   * Initializes the Weaviate collection if it doesn't already exist.
   */
  public async ensureSchema(): Promise<void> {
    const client = await this.initClient();
    if (!client) return;

    try {
      const exists = await client.collections.exists(this.collectionName);
      if (!exists) {
        await client.collections.create({
          name: this.collectionName,
          description: 'AnyDocAI Document Chunks',
          properties: [
            { name: 'documentId', dataType: 'text' },
            { name: 'userId', dataType: 'text' },
            { name: 'text', dataType: 'text' },
            { name: 'chunkIndex', dataType: 'int' },
            { name: 'fileName', dataType: 'text' },
          ],
        });
        console.log(`[Weaviate] Created collection: ${this.collectionName}`);
      }
    } catch (err: any) {
      console.warn(`[Weaviate] Schema creation notice: ${err.message || err}`);
    }
  }

  /**
   * Batch inserts document chunks with vectors into Weaviate.
   */
  public async insertChunks(
    chunks: { text: string; chunkIndex: number; documentId: string; userId: string; fileName: string }[],
    vectors: number[][]
  ): Promise<void> {
    const client = await this.initClient();
    if (!client) return;

    await this.ensureSchema();

    try {
      const collection = client.collections.get(this.collectionName);
      const objects = chunks.map((c, i) => ({
        properties: {
          documentId: c.documentId,
          userId: c.userId,
          text: c.text,
          chunkIndex: c.chunkIndex,
          fileName: c.fileName,
        },
        vectors: vectors[i],
      }));

      await collection.data.insertMany(objects as any);
    } catch (err) {
      console.error('[Weaviate] Error inserting chunks:', err);
    }
  }

  /**
   * Searches for top-K relevant chunks given a query vector and optional text query (Hybrid Search).
   */
  public async searchSimilar(
    queryVector: number[],
    limit = 5,
    documentIds?: string[],
    userId?: string,
    queryText?: string
  ): Promise<VectorSearchResult[]> {
    const client = await this.initClient();
    if (!client) return [];

    try {
      const collection = client.collections.get(this.collectionName);
      let res: any;

      if (queryText && queryText.trim()) {
        res = await collection.query.hybrid(queryText, {
          vector: queryVector,
          alpha: 0.75, // 75% vector, 25% BM25 keyword matching
          limit,
          returnMetadata: ['distance', 'score'],
        });
      } else {
        res = await collection.query.nearVector(queryVector, {
          limit,
          returnMetadata: ['distance'],
        });
      }

      let results: VectorSearchResult[] = res.objects.map((obj: any) => ({
        text: obj.properties.text as string,
        documentId: obj.properties.documentId as string,
        chunkIndex: (obj.properties.chunkIndex as number) || 0,
        score: obj.metadata?.distance ? 1 - obj.metadata.distance : obj.metadata?.score || 1.0,
        metadata: { fileName: obj.properties.fileName, userId: obj.properties.userId },
      }));

      // Filter by userId / documentIds if specified
      if (userId) {
        results = results.filter((r) => !r.metadata?.userId || r.metadata.userId === userId);
      }
      if (documentIds && documentIds.length > 0) {
        results = results.filter((r) => documentIds.includes(r.documentId));
      }

      return results;
    } catch (err) {
      console.error('[Weaviate] Hybrid search error, falling back to nearVector:', err);
      try {
        const collection = client.collections.get(this.collectionName);
        const res = await collection.query.nearVector(queryVector, {
          limit,
          returnMetadata: ['distance'],
        });
        return res.objects.map((obj: any) => ({
          text: obj.properties.text as string,
          documentId: obj.properties.documentId as string,
          chunkIndex: (obj.properties.chunkIndex as number) || 0,
          score: obj.metadata?.distance ? 1 - obj.metadata.distance : 1.0,
          metadata: { fileName: obj.properties.fileName },
        }));
      } catch {
        return [];
      }
    }
  }

  /**
   * Deletes chunks associated with a specific document.
   */
  public async deleteDocumentChunks(documentId: string): Promise<void> {
    const client = await this.initClient();
    if (!client) return;

    try {
      const collection = client.collections.get(this.collectionName);
      await collection.data.deleteMany(
        collection.filter.byProperty('documentId').equal(documentId)
      );
    } catch (err) {
      console.error('[Weaviate] Delete error:', err);
    }
  }
}

export const weaviateService = new WeaviateService();
