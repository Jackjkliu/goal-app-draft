// Swaps a recovery code for a one-time sign-in. The code itself is the proof, so this
// is open to people who aren't signed in.
type Reply<T> = PromiseLike<{ data: T; error: unknown }>;
export type Admin = {
  rpc(name: 'whose_recovery_code', args: { code: string }): Reply<string | null>;
  auth: {
    admin: {
      getUserById(id: string): Reply<{ user: { email?: string } | null }>;
      updateUserById(id: string, fields: { email: string; email_confirm: true }): Reply<unknown>;
      generateLink(ask: {
        type: 'magiclink';
        email: string;
      }): Reply<{ properties: { hashed_token: string } | null }>;
    };
  };
};

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
async function must<T>(reply: Reply<T>) {
  const { data, error } = await reply;
  if (error) throw error;
  return data;
}

export async function recover(req: Request, admin: Admin): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  const { code } = (await req.json().catch(() => null)) ?? {};
  const miss = Response.json({ message: 'No account has this code' }, { status: 404, headers });
  if (typeof code !== 'string' || code.length !== 16) return miss;
  try {
    const id = await must(admin.rpc('whose_recovery_code', { code }));
    if (!id) return miss;
    const { user } = await must(admin.auth.admin.getUserById(id));
    let email = user?.email;
    if (!email) {
      // Supabase ties a one-time sign-in to an address. This one can't receive mail,
      // and nothing is ever sent to it.
      email = id + '@recovery.invalid';
      await must(admin.auth.admin.updateUserById(id, { email, email_confirm: true }));
    }
    const { properties } = await must(admin.auth.admin.generateLink({ type: 'magiclink', email }));
    if (!properties) throw new Error('No sign-in was made');
    return Response.json({ token: properties.hashed_token }, { headers });
  } catch (error) {
    console.error('Recovery failed:', error instanceof Error ? error.message : 'unknown');
    return Response.json({ message: 'Try again' }, { status: 500, headers });
  }
}
