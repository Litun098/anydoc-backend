import { createClient } from '@supabase/supabase-js';
import ws from 'ws';
import { config } from './env.js';

// Polyfill global WebSocket for Supabase Realtime in Node < 22
if (typeof globalThis.WebSocket === 'undefined') {
  (globalThis as any).WebSocket = ws;
}

if (!config.supabaseUrl || !config.supabaseKey) {
  console.warn('Warning: SUPABASE_URL or SUPABASE_KEY is missing in environment variables.');
}

// Client for general operations (uses anon key)
export const supabase = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  realtime: {
    transport: ws as any,
  },
});

// Admin Client (bypasses RLS using service role key)
export const supabaseAdmin = createClient(
  config.supabaseUrl,
  config.supabaseServiceKey || config.supabaseKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    realtime: {
      transport: ws as any,
    },
  }
);
