import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { supabase } from '../config/supabase.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email?: string;
    role?: string;
  };
}

export async function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authorization header missing or invalid' });
    }

    const token = authHeader.split(' ')[1];

    // Method 1: Verify via Supabase Auth API
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (!error && user) {
      req.user = {
        id: user.id,
        email: user.email,
        role: user.role,
      };
      return next();
    }

    // Method 2: Fallback to JWT Secret verification
    try {
      const decoded = jwt.verify(token, config.supabaseJwtSecret || config.jwtSecret) as any;
      req.user = {
        id: decoded.sub || decoded.id,
        email: decoded.email,
        role: decoded.role,
      };
      return next();
    } catch (jwtErr) {
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: 'Internal auth error', message: err.message });
  }
}
