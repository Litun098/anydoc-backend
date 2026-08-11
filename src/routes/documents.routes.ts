import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { documentService } from '../services/document.service.js';

const uploadDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${uniqueSuffix}-${file.originalname}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

const router = Router();

router.use(authMiddleware);

/**
 * POST /api/documents/upload
 */
router.post('/upload', upload.single('file'), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const userId = req.user!.id;
    const document = await documentService.processAndSaveDocument(
      userId,
      req.file.path,
      req.file.originalname,
      req.file.size,
      req.file.mimetype
    );

    return res.status(201).json({
      message: 'Document uploaded and processed successfully',
      document,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/documents
 */
router.get('/', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const documents = await documentService.getUserDocuments(userId);
    return res.json({ documents });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/documents/:id
 */
router.get('/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const document = await documentService.getDocumentById(req.params.id, userId);

    if (!document) {
      return res.status(404).json({ error: 'Document not found' });
    }

    return res.json({ document });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/documents/:id
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const userId = req.user!.id;
    const success = await documentService.deleteDocument(req.params.id, userId);

    if (!success) {
      return res.status(404).json({ error: 'Document not found or delete failed' });
    }

    return res.json({ message: 'Document deleted successfully' });
  } catch (err) {
    next(err);
  }
});

export const documentsRouter = router;
