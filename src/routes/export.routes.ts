import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { exportService } from '../services/export.service.js';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();
const exportsDir = path.resolve(process.cwd(), 'exports');

/**
 * GET /api/export/download/:filename
 * Download an exported PPTX, PDF, DOCX, or XLSX file.
 */
router.get('/download/:filename', (req: Request, res: Response) => {
  const filename = req.params.filename;
  const filepath = path.join(exportsDir, filename);

  if (!fs.existsSync(filepath)) {
    return res.status(404).json({ error: 'Export file not found or expired.' });
  }

  return res.download(filepath, filename);
});

/**
 * POST /api/export
 * Manually trigger document export generation.
 */
router.post('/', authMiddleware, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const { format, title, content, slides, table_data } = req.body;

    if (!format || !title) {
      return res.status(400).json({ error: 'Format and title are required for export.' });
    }

    const result = await exportService.exportDocument({
      format,
      title,
      content,
      slides,
      tableData: table_data,
    });

    return res.json({
      status: 'success',
      filename: result.filename,
      download_url: result.downloadUrl,
    });
  } catch (err) {
    next(err);
  }
});

export const exportRouter = router;
