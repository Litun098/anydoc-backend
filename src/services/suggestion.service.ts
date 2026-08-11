import OpenAI from 'openai';
import { config } from '../config/env.js';
import { documentService } from './document.service.js';
import { weaviateService } from './weaviate.service.js';

export class SuggestionService {
  private openai: OpenAI;

  constructor() {
    this.openai = new OpenAI({ apiKey: config.openaiApiKey });
  }

  /**
   * Default suggestions fallback.
   */
  private getDefaultSuggestions(): string[] {
    return [
      'Summarize the main points of these documents.',
      'What are the key findings or takeaways?',
      'Extract important data, numbers, and dates.',
      'List all actionable recommendations.',
    ];
  }

  /**
   * Generate AI query suggestions based on session documents.
   */
  public async generateSuggestions(
    sessionId: string,
    userId: string,
    documentIds: string[] = []
  ): Promise<string[]> {
    try {
      if (!documentIds || documentIds.length === 0) {
        return this.getDefaultSuggestions();
      }

      // Fetch metadata of documents
      const docs = await Promise.all(
        documentIds.map((id) => documentService.getDocumentById(id, userId))
      );
      const validDocs = docs.filter(Boolean);

      if (validDocs.length === 0) {
        return this.getDefaultSuggestions();
      }

      // Fetch top chunks for context sample
      const dummyVector = new Array(1536).fill(0.01);
      const chunks = await weaviateService.searchSimilar(dummyVector, 5, documentIds, userId);
      const sampleText = chunks.map((c) => c.text).join('\n---\n').substring(0, 3000);

      const prompt = `Based on the following document sample text, generate 4 concise, relevant, and engaging questions a user might ask about this document. Return ONLY a JSON array of 4 strings.

Document Sample:
${sampleText || validDocs.map((d) => d?.filename).join(', ')}`;

      const response = await this.openai.chat.completions.create({
        model: config.openaiChatModel || 'gpt-4-turbo',
        messages: [{ role: 'user', content: prompt }],
        response_format: { type: 'json_object' },
        temperature: 0.7,
      });

      const content = response.choices[0]?.message?.content || '';
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed.suggestions)) return parsed.suggestions;
      if (Array.isArray(parsed.questions)) return parsed.questions;
      if (Array.isArray(parsed)) return parsed;

      return this.getDefaultSuggestions();
    } catch (err) {
      console.warn('[SuggestionService] Failed to generate AI suggestions, falling back to defaults:', err);
      return this.getDefaultSuggestions();
    }
  }
}

export const suggestionService = new SuggestionService();
