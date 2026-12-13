import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const publishable = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default;
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((value) => value.trim()).filter(Boolean);

function corsHeaders(origin: string | null) {
  const hostAllowed = origin ? (() => {
    try {
      const parsed = new URL(origin);
      return (parsed.protocol === 'https:' && parsed.hostname.endsWith('.pages.dev'))
        || origin === 'http://localhost:8788' || origin === 'http://127.0.0.1:8788';
    } catch { return false; }
  })() : false;
  const explicitlyAllowed = Boolean(origin && allowedOrigins.includes(origin));
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'private, no-store, max-age=0',
    'Vary': 'Origin'
  };
  if (origin && (hostAllowed || explicitlyAllowed)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

Deno.serve(async (request) => {
  const cors = corsHeaders(request.headers.get('origin'));
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  if (!publishable) return Response.json({ error: 'Photo delivery is not configured' }, { status: 503, headers: cors });

  const authorization = request.headers.get('authorization') || '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return Response.json({ error: 'Sign in to view this photo' }, { status: 401, headers: cors });

  let body: { path?: unknown };
  try { body = await request.json(); }
  catch { return Response.json({ error: 'Invalid request' }, { status: 400, headers: cors }); }
  if (typeof body.path !== 'string' || body.path.length > 300 || body.path.includes('..')) {
    return Response.json({ error: 'Invalid photo path' }, { status: 400, headers: cors });
  }

  const userClient = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return Response.json({ error: 'Your session is invalid or expired' }, { status: 401, headers: cors });

  // The user's JWT is passed to Storage, so its RLS policy checks current
  // eligibility, moderation state, ownership, and block relationships per fetch.
  const { data: file, error } = await userClient.storage.from('profile-photos').download(body.path);
  if (error || !file) return Response.json({ error: 'Photo is unavailable' }, { status: 404, headers: cors });

  const headers = new Headers(cors);
  headers.set('Content-Type', 'image/webp');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Disposition', 'inline; filename="profile.webp"');
  return new Response(file.stream(), { status: 200, headers });
});
