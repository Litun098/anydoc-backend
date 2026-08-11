import { Router, Response } from 'express';
import jwt from 'jsonwebtoken';
import { supabase } from '../config/supabase.js';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { config } from '../config/env.js';

const router = Router();

/**
 * GET /api/auth/status
 */
router.get('/status', (_req, res) => {
  return res.json({
    status: 'ok',
    auth_service: 'supabase',
    email_verification_required: true,
    message: 'Authentication service is available',
  });
});

/**
 * POST /api/auth/register
 */
router.post('/register', async (req, res, next) => {
  try {
    const { email, password, full_name } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name },
      },
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.status(201).json({
      message: 'Registration successful',
      user: data.user,
      session: data.session,
      access_token: data.session?.access_token,
      refresh_token: data.session?.refresh_token,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 */
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return res.status(401).json({ error: error.message });
    }

    return res.json({
      message: 'Login successful',
      user: data.user,
      access_token: data.session?.access_token,
      refresh_token: data.session?.refresh_token,
      token_type: 'bearer',
      expires_in: 3600,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/refresh-token
 */
router.post('/refresh-token', async (req, res, next) => {
  try {
    const refreshToken = req.body.refresh_token || req.headers['x-refresh-token'];
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    const { data, error } = await supabase.auth.refreshSession({
      refresh_token: refreshToken as string,
    });

    if (error || !data.session) {
      return res.status(401).json({ error: error?.message || 'Invalid refresh token' });
    }

    return res.json({
      status: 'success',
      message: 'Token refreshed successfully',
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      token_type: 'bearer',
      user: data.user,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 */
router.get('/me', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  return res.json({
    id: req.user?.id,
    email: req.user?.email,
    role: req.user?.role,
    subscription_tier: 'free',
    created_at: new Date().toISOString(),
  });
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', authMiddleware, async (_req: AuthenticatedRequest, res: Response) => {
  await supabase.auth.signOut();
  return res.json({ message: 'Logout successful' });
});

export const authRouter = router;
