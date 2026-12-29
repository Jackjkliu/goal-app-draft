import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { coach, type Tools } from './coach.ts';

// Saved in Supabase under Edge Functions, Secrets. It never reaches the app.
const key = Deno.env.get('ANTHROPIC_API_KEY');
const client = key ? new Anthropic({ apiKey: key, timeout: 45_000, maxRetries: 1 }) : undefined;

const ask: Tools['ask'] = client && ((system, messages) =>
  client.beta.messages.create({
    model: 'claude-opus-5-6',
    max_tokens: 4000,
    // Short, friendly questions don't need long thinking.
    output_config: { effort: 'low' },
    // If a safety check declines by mistake, another model gets a try.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages,
  }));

Deno.serve((req) => {
  // Everything in the database happens as the person who asked, under the usual rules.
  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')!).default,
    { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } },
  );
  return coach(req, {
    ask,
    takeTurn: async (goal) => {
      const { data, error } = await db.rpc('take_coach_turn', { goal });
      if (error) throw error;
      return data;
    },
  });
});
