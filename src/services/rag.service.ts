import OpenAI from 'openai';
import { config } from '../config/env.js';
import { embedderService } from './embedder.service.js';
import { weaviateService, VectorSearchResult } from './weaviate.service.js';

export interface RAGQueryOptions {
  message: string;
  userId: string;
  documentIds?: string[];
  chatHistory?: { role: 'user' | 'assistant' | 'system'; content: string }[];
  model?: string;
  temperature?: number;
}

export class RAGService {
  private openai: OpenAI;

  constructor() {
    this.openai = new OpenAI({ apiKey: config.openaiApiKey });
  }

  /**
   * Generates a complete RAG answer for a prompt.
   */
  public async query(options: RAGQueryOptions): Promise<{ answer: string; sources: VectorSearchResult[] }> {
    const { message, userId, documentIds, chatHistory = [], model = config.openaiChatModel, temperature = 0.2 } = options;

    // Step 1: Embed user query
    const queryVector = await embedderService.getEmbedding(message);

    // Step 2: Vector search retrieved chunks
    const sources = await weaviateService.searchSimilar(queryVector, 5, documentIds, userId, message);

    // Step 3: Format Context
    const contextText = sources.map((s, idx) => `[Source ${idx + 1} (${s.metadata?.fileName || 'Doc'})]:\n${s.text}`).join('\n\n');

    const systemPrompt = `You are AnyDocAI, an intelligent document analysis assistant. Answer the user's question accurately based ONLY on the provided context below. If the context does not contain enough information, state what you know and clearly indicate what is missing.

Context:
${contextText || 'No relevant document context found.'}`;

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      ...chatHistory,
      { role: 'user', content: message },
    ];

    const response = await this.openai.chat.completions.create({
      model: model || 'gpt-4-turbo',
      messages,
      temperature,
    });

    const answer = response.choices[0]?.message?.content || 'No response generated.';
    return { answer, sources };
  }

  /**
   * Streams a RAG answer chunk-by-chunk via callback.
   */
  public async queryStream(
    options: RAGQueryOptions,
    onChunk: (text: string) => void
  ): Promise<{ sources: VectorSearchResult[] }> {
    const { message, userId, documentIds, chatHistory = [], model = config.openaiChatModel, temperature = 0.2 } = options;

    const queryVector = await embedderService.getEmbedding(message);
    const sources = await weaviateService.searchSimilar(queryVector, 5, documentIds, userId, message);

    const contextText = sources.map((s, idx) => `[Source ${idx + 1} (${s.metadata?.fileName || 'Doc'})]:\n${s.text}`).join('\n\n');

    const systemPrompt = `You are AnyDocAI, an intelligent document analysis assistant. Answer the user's question accurately based ONLY on the provided context below.

Context:
${contextText || 'No relevant document context found.'}`;

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      ...chatHistory,
      { role: 'user', content: message },
    ];

    const stream = await this.openai.chat.completions.create({
      model: model || 'gpt-4-turbo',
      messages,
      temperature,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || '';
      if (content) {
        onChunk(content);
      }
    }

    return { sources };
  }
}

export const ragService = new RAGService();
