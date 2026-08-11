import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import * as xlsx from 'xlsx';
import officeParser from 'officeparser';
import fs from 'fs/promises';
import path from 'path';

export interface ParsedDocument {
  text: string;
  metadata: {
    pageCount?: number;
    fileType: string;
    fileName: string;
  };
}

export class FileParserService {
  /**
   * Parse a file from buffer or file path into plain text.
   */
  public async parseFile(filePath: string, fileName: string): Promise<ParsedDocument> {
    const ext = path.extname(fileName).toLowerCase();
    const fileBuffer = await fs.readFile(filePath);

    switch (ext) {
      case '.pdf':
        return this.parsePdf(fileBuffer, fileName);
      case '.docx':
      case '.doc':
        return this.parseDocx(fileBuffer, fileName);
      case '.xlsx':
      case '.xls':
      case '.csv':
        return this.parseExcel(fileBuffer, fileName);
      case '.pptx':
      case '.ppt':
        return this.parsePptx(filePath, fileName);
      case '.txt':
      case '.md':
      case '.json':
        return {
          text: fileBuffer.toString('utf-8'),
          metadata: { fileType: ext, fileName },
        };
      default:
        // Fallback using officeparser for unknown office types
        try {
          const text = await officeParser.parseOfficeAsync(filePath);
          return { text: typeof text === 'string' ? text : JSON.stringify(text), metadata: { fileType: ext, fileName } };
        } catch {
          return {
            text: fileBuffer.toString('utf-8'),
            metadata: { fileType: ext, fileName },
          };
        }
    }
  }

  private async parsePdf(buffer: Buffer, fileName: string): Promise<ParsedDocument> {
    const data = await pdfParse(buffer);
    return {
      text: data.text,
      metadata: {
        pageCount: data.numpages,
        fileType: '.pdf',
        fileName,
      },
    };
  }

  private async parseDocx(buffer: Buffer, fileName: string): Promise<ParsedDocument> {
    const result = await mammoth.extractRawText({ buffer });
    return {
      text: result.value,
      metadata: {
        fileType: '.docx',
        fileName,
      },
    };
  }

  private async parseExcel(buffer: Buffer, fileName: string): Promise<ParsedDocument> {
    const workbook = xlsx.read(buffer, { type: 'buffer' });
    let fullText = '';

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const csv = xlsx.utils.sheet_to_csv(sheet);
      fullText += `--- Sheet: ${sheetName} ---\n${csv}\n\n`;
    }

    return {
      text: fullText,
      metadata: {
        fileType: path.extname(fileName),
        fileName,
      },
    };
  }

  private async parsePptx(filePath: string, fileName: string): Promise<ParsedDocument> {
    const text = await officeParser.parseOfficeAsync(filePath);
    return {
      text: typeof text === 'string' ? text : JSON.stringify(text),
      metadata: {
        fileType: '.pptx',
        fileName,
      },
    };
  }
}

export const fileParserService = new FileParserService();
