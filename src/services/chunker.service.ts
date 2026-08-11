import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';

export interface DocumentChunk {
  text: string;
  chunkIndex: number;
  metadata: {
    startChar?: number;
    endChar?: number;
    [key: string]: any;
  };
}

export class ChunkerService {
  private defaultChunkSize: number;
  private defaultChunkOverlap: number;

  constructor(chunkSize = 1000, chunkOverlap = 100) {
    this.defaultChunkSize = chunkSize;
    this.defaultChunkOverlap = chunkOverlap;
  }

  /**
   * Splits input text into structured chunks.
   */
  public async chunkText(
    text: string,
    chunkSize?: number,
    chunkOverlap?: number,
    extraMetadata: Record<string, any> = {}
  ): Promise<DocumentChunk[]> {
    const size = chunkSize || this.defaultChunkSize;
    const overlap = chunkOverlap || this.defaultChunkOverlap;

    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: size,
      chunkOverlap: overlap,
      separators: ['\n\n', '\n', ' ', ''],
    });

    const docs = await splitter.createDocuments([text]);

    return docs.map((doc, index) => ({
      text: doc.pageContent,
      chunkIndex: index,
      metadata: {
        ...extraMetadata,
        chunkIndex: index,
        totalChunks: docs.length,
      },
    }));
  }
}

export const chunkerService = new ChunkerService();
