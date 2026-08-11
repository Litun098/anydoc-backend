import { CohereClient } from 'cohere-ai';
import { VectorSearchResult } from './weaviate.service.js';

export class RerankerService {
  private cohere: CohereClient | null = null;

  constructor() {
    const apiKey = process.env.COHERE_API_KEY;
    if (apiKey) {
      this.cohere = new CohereClient({ token: apiKey });
      console.log('[RerankerService] Cohere Rerank client initialized.');
    }
  }

  /**
   * Re-ranks retrieved vector search candidate results against the user query.
   */
  public async rerank(
    query: string,
    candidates: VectorSearchResult[],
    topN = 5
  ): Promise<VectorSearchResult[]> {
    if (!candidates || candidates.length === 0) return [];
    if (!this.cohere) {
      return candidates.slice(0, topN);
    }

    try {
      const documents = candidates.map((c) => c.text);
      const response = await this.cohere.rerank({
        model: 'rerank-english-v3.0',
        query,
        documents,
        topN: Math.min(topN, candidates.length),
      });

      const reranked: VectorSearchResult[] = [];
      for (const res of response.results) {
        const candidate = candidates[res.index];
        if (candidate) {
          reranked.push({
            ...candidate,
            score: res.relevanceScore,
          });
        }
      }
      return reranked;
    } catch (err) {
      console.warn('[RerankerService] Rerank error, falling back to vector score:', err);
      return candidates.slice(0, topN);
    }
  }
}

export const rerankerService = new RerankerService();
