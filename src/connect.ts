import { practiceBackend, type Backend } from './backend';
import { supabaseBackend } from './supabaseBackend';

// Set both in .env.local to use the real server. Without them, practice mode runs.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

export const practicing = !url || !key;
export const connect = (): Backend =>
  url && key ? supabaseBackend(url, key) : practiceBackend(sessionStorage);
