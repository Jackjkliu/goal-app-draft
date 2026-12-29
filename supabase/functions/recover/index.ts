import { createClient } from 'npm:@supabase/supabase-js@2';
import { recover, type Admin } from './recover.ts';

// Supabase provides both of these. The secret key never leaves the server.
const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default,
  { auth: { persistSession: false, autoRefreshToken: false } },
) as unknown as Admin;

Deno.serve((req) => recover(req, admin));
