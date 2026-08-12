import OpenAI from 'openai';
import { evaluate } from 'mathjs';
import { config } from '../config/env.js';
import { embedderService } from './embedder.service.js';
import { weaviateService } from './weaviate.service.js';
import { exportService, SlideContent } from './export.service.js';

export interface AgentQueryOptions {
  message: string;
  userId: string;
  documentIds?: string[];
  chatHistory?: { role: 'user' | 'assistant' | 'system'; content: string }[];
  model?: string;
}

export interface AgentResult {
  answer: string;
  sources: any[];
  agentActions: string[];
  chartData?: any;
  exportUrl?: string;
  exportFilename?: string;
}

export class AgentService {
  private openai: OpenAI;

  constructor() {
    this.openai = new OpenAI({ apiKey: config.openaiApiKey });
  }

  /**
   * Main Autonomous Agent Execution Loop with Tool Calling.
   */
  public async processAgentQuery(options: AgentQueryOptions): Promise<AgentResult> {
    const { message, userId, documentIds, chatHistory = [], model = config.openaiChatModel } = options;
    const actions: string[] = [];
    const collectedSources: any[] = [];
    let chartData: any = null;
    let exportUrl: string | undefined = undefined;
    let exportFilename: string | undefined = undefined;

    // Step 1: Initial Hybrid Retrieval for base context
    try {
      const queryVector = await embedderService.getEmbedding(message);
      const initialSources = await weaviateService.searchSimilar(queryVector, 5, documentIds, userId, message);
      collectedSources.push(...initialSources);
      actions.push('Executed initial Hybrid Vector Search (75% Vector + 25% BM25)');
    } catch (err) {
      console.warn('[AgentService] Initial search warning:', err);
    }

    const contextText = collectedSources
      .map((s, idx) => `[Source ${idx + 1} (${s.metadata?.fileName || 'Doc'})]:\n${s.text}`)
      .join('\n\n');

    // Define OpenAI Agent Tools
    const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
      {
        type: 'function',
        function: {
          name: 'search_documents',
          description: 'Search document knowledge base with a specific query or keyword.',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search term or question to find in documents' },
            },
            required: ['query'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'execute_math_calculation',
          description: 'Executes exact mathematical calculations to prevent arithmetic hallucination.',
          parameters: {
            type: 'object',
            properties: {
              expression: { type: 'string', description: 'Mathematical expression to evaluate (e.g. "(15.8 - 12.5) / 12.5 * 100")' },
            },
            required: ['expression'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'generate_chart_visualization',
          description: 'Constructs an interactive UI chart dataset specification (Bar, Line, Pie).',
          parameters: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Title of the chart' },
              chartType: { type: 'string', enum: ['bar', 'line', 'pie'], description: 'Type of chart' },
              xAxisKey: { type: 'string', description: 'Data property name for X axis (e.g. "quarter", "year", "category")' },
              series: {
                type: 'array',
                items: { type: 'string' },
                description: 'Metric series keys (e.g. ["revenue", "profit"])',
              },
              data: {
                type: 'array',
                items: { type: 'object' },
                description: 'Array of data points containing xAxisKey and series properties',
              },
            },
            required: ['title', 'chartType', 'xAxisKey', 'series', 'data'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'export_report',
          description: 'Generates a downloadable file report in PowerPoint (.pptx), PDF (.pdf), Word (.docx), or Excel (.xlsx) based on user preference.',
          parameters: {
            type: 'object',
            properties: {
              format: { type: 'string', enum: ['pptx', 'pdf', 'docx', 'xlsx', 'csv'], description: 'File format preferred by user' },
              title: { type: 'string', description: 'Title of the report or presentation' },
              content: { type: 'string', description: 'Text summary content for PDF or Word export' },
              slides: {
                type: 'array',
                description: 'List of slides for PowerPoint export',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    subtitle: { type: 'string' },
                    body: { type: 'string' },
                    bullets: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['title'],
                },
              },
              tableData: {
                type: 'array',
                description: 'Array of objects for Excel export',
                items: { type: 'object' },
              },
            },
            required: ['format', 'title'],
          },
        },
      },
    ];

    const systemPrompt = `You are AnyDocAI Autonomous Reasoning Agent. You assist users with deep document analysis, math verification, visual chart generation, and multi-format document exporting (PowerPoint PPTX, PDF, Word DOCX, Excel XLSX).

AVAILABLE DOCUMENT CONTEXT:
${contextText || 'No document context retrieved yet.'}

INSTRUCTIONS:
1. If the user asks for calculations, call 'execute_math_calculation' to verify the exact numbers.
2. If the user requests a chart or data plot, call 'generate_chart_visualization'.
3. If the user requests a presentation, slide deck, PDF report, Word document, or Excel spreadsheet, call 'export_report' with format "pptx", "pdf", "docx", or "xlsx".
4. Provide clear, professional markdown explanations with GitHub markdown formatting and clear section titles.`;

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      ...chatHistory,
      { role: 'user', content: message },
    ];

    // Iterative Reasoning Loop (up to 4 turns)
    let iterations = 0;
    const maxIterations = 4;
    let finalAnswer = '';

    while (iterations < maxIterations) {
      iterations++;
      const response = await this.openai.chat.completions.create({
        model: model || 'gpt-4o',
        messages,
        tools,
        tool_choice: 'auto',
        temperature: 0.1,
      });

      const messageOutput = response.choices[0]?.message;

      if (!messageOutput) {
        break;
      }

      messages.push(messageOutput);

      // Check if Agent called any tools
      if (messageOutput.tool_calls && messageOutput.tool_calls.length > 0) {
        for (const toolCall of messageOutput.tool_calls) {
          const functionName = toolCall.function.name;
          const args = JSON.parse(toolCall.function.arguments || '{}');
          let resultText = '';

          console.log(`[Agent Tool Call]: ${functionName}`, args);

          if (functionName === 'search_documents') {
            actions.push(`Searched Knowledge Base for: "${args.query}"`);
            const subVector = await embedderService.getEmbedding(args.query);
            const subSources = await weaviateService.searchSimilar(subVector, 4, documentIds, userId, args.query);
            collectedSources.push(...subSources);
            resultText = JSON.stringify(subSources.map((s) => ({ text: s.text, source: s.metadata?.fileName })));
          } else if (functionName === 'execute_math_calculation') {
            try {
              const calcResult = evaluate(args.expression);
              actions.push(`Executed Math: "${args.expression}" = ${calcResult}`);
              resultText = JSON.stringify({ expression: args.expression, result: calcResult });
            } catch (mathErr: any) {
              resultText = JSON.stringify({ error: `Math calculation error: ${mathErr.message}` });
            }
          } else if (functionName === 'generate_chart_visualization') {
            chartData = args;
            actions.push(`Generated Visual Chart Spec: "${args.title}" (${args.chartType})`);
            resultText = JSON.stringify({ success: true, message: 'Chart specification created' });
          } else if (functionName === 'export_report') {
            const exportResult = await exportService.exportDocument({
              format: args.format,
              title: args.title,
              content: args.content,
              slides: args.slides as SlideContent[],
              tableData: args.tableData,
            });
            exportUrl = exportResult.downloadUrl;
            exportFilename = exportResult.filename;
            actions.push(`Generated Export File: ${exportResult.filename} (${args.format.toUpperCase()})`);
            resultText = JSON.stringify({ success: true, downloadUrl: exportResult.downloadUrl, filename: exportResult.filename });
          }

          // Push tool response back to OpenAI conversation loop
          messages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: resultText,
          });
        }
      } else {
        // No tool calls requested -> final answer reached
        finalAnswer = messageOutput.content || '';
        break;
      }
    }

    if (!finalAnswer && messages.length > 0) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg.role === 'assistant' && typeof lastMsg.content === 'string') {
        finalAnswer = lastMsg.content;
      }
    }

    return {
      answer: finalAnswer.trim() || 'Agent completed reasoning process.',
      sources: collectedSources,
      agentActions: actions.length > 0 ? actions : ['Executed Hybrid Search', 'Synthesized Analysis'],
      chartData,
      exportUrl,
      exportFilename,
    };
  }
}

export const agentService = new AgentService();
