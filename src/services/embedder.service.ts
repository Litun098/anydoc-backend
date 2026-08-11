import OpenAI from 'openai';
import crypto from 'crypto';
import { config } from '../config/env.js';
import { getRedisConnection } from '../workers/documentQueue.js';

export class EmbedderService {
  private openai: OpenAI;
  private model: string;
  private memoryCache: Map<string, number[]> = new Map();

  constructor() {
    this.openai = new OpenAI({
      apiKey: config.openaiApiKey,
    });
    this.model = config.openaiEmbeddingModel || 'text-embedding-3-small';
  }

  private getHash(text: string): string {
    return crypto.createHash('md5').update(`${this.model}:${text}`).digest('hex');
  }

  /**
   * Generates embedding vector for a single text query with caching.
   */
  public async getEmbedding(text: string): Promise<number[]> {
    const hash = this.getHash(text);

    // 1. Memory Cache
    if (this.memoryCache.has(hash)) {
      return this.memoryCache.get(hash)!;
    }

    // 2. Redis Cache
    try {
      const redis = getRedisConnection();
      const cached = await redis.get(`embed:${hash}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        this.memoryCache.set(hash, parsed);
        return parsed;
      }
    } catch {
      // Ignore Redis cache misses/errors
    }

    // 3. OpenAI API
    const response = await this.openai.embeddings.create({
      model: this.model,
      input: text.replace(/\n/g, ' '),
    });

    const embedding = response.data[0].embedding;
    this.memoryCache.set(hash, embedding);

    try {
      const redis = getRedisConnection();
      await redis.setex(`embed:${hash}`, 86400 * 7, JSON.stringify(embedding)); // Cache for 7 days
    } catch {
      // Ignore Redis cache write errors
    }

    return embedding;
  }

  /**
   * Generates embedding vectors for multiple chunks in batches with caching.
   */
  public async getBatchEmbeddings(texts: string[], batchSize = 100): Promise<number[][]> {
    const results: (number[] | null)[] = new Array(texts.length).fill(null);
    const uncachedIndices: number[] = [];
    const uncachedTexts: string[] = [];

    // Check caches first
    for (let i = 0; i < texts.length; i++) {
      const hash = this.getHash(texts[i]);
      if (this.memoryCache.has(hash)) {
        results[i] = this.memoryCache.get(hash)!;
        continue;
      }

      try {
        const redis = getRedisConnection();
        const cached = await redis.get(`embed:${hash}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          this.memoryCache.set(hash, parsed);
          results[i] = parsed;
          continue;
        }
      } catch {
        // Continue to API
      }

      uncachedIndices.push(i);
      uncachedTexts.push(texts[i]);
    }

    // Process uncached texts in API batches
    if (uncachedTexts.length > 0) {
      for (let i = 0; i < uncachedTexts.length; i += batchSize) {
        const batch = uncachedTexts.slice(i, i + batchSize).map((t) => t.replace(/\n/g, ' '));
        const batchIndices = uncachedIndices.slice(i, i + batchSize);

        const response = await this.openai.embeddings.create({
          model: this.model,
          input: batch,
        });

        for (let j = 0; j < response.data.length; j++) {
          const embedding = response.data[j].embedding;
          const originalIndex = batchIndices[j];
          const text = uncachedTexts[i + j];
          const hash = this.getHash(text);

          results[originalIndex] = embedding;
          this.memoryCache.set(hash, embedding);

          try {
            const redis = getRedisConnection();
            await redis.setex(`embed:${hash}`, 86400 * 7, JSON.stringify(embedding));
          } catch {
            // Ignore cache write errors
          }
        }
      }
    }

    return results as number[][];
  }
}

export const embedderService = new EmbedderService();
