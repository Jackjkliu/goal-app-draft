import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// Runs the real migrations in local Postgres. Only Supabase's own parts are stubbed.
export async function openWorld() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role supabase_auth_admin; create role service_role;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create schema storage; grant usage on schema storage to anon, authenticated;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, primary key (bucket_id, name));
    alter table storage.objects enable row level security;
    grant all on storage.objects to anon, authenticated;
    -- Match Supabase's permissive defaults, so a missing revoke fails here too.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  const folder = new URL('../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(folder).sort()) await db.exec(readFileSync(new URL(file, folder), 'utf8'));
  async function as<T = Record<string, unknown>>(user: string | null, sql: string, args: unknown[] = []) {
    return db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? '']);
      await tx.exec('set local role ' + (user ? 'authenticated' : 'anon'));
      return (await tx.query<T>(sql, args)).rows;
    });
  }
  return { db, as };
}
