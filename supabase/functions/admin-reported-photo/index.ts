import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const publishable = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default;
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((value) => value.trim()).filter(Boolean);

function corsHeaders(origin: string | null) {
  let allowed = Boolean(origin && allowedOrigins.includes(origin));
  if (origin) {
    try {
      const parsed = new URL(origin);
      allowed ||= (parsed.protocol === 'https:' && parsed.hostname.endsWith('.pages.dev'))
        || origin === 'http://localhost:8788' || origin === 'http://127.0.0.1:8788';
    } catch { /* Invalid origins receive no allow-origin header. */ }
  }
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
  if (origin && allowed) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

Deno.serve(async (request) => {
  const cors = corsHeaders(request.headers.get('origin'));
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  if (!publishable || !secret) return Response.json({ error: 'Photo review is not configured' }, { status: 503, headers: cors });

  const authorization = request.headers.get('authorization') || '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return Response.json({ error: 'Sign in as an administrator' }, { status: 401, headers: cors });
  const userClient = createClient(url, publishable, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return Response.json({ error: 'Your session is invalid or expired' }, { status: 401, headers: cors });
  if (authData.user.app_metadata?.provider !== 'google') return Response.json({ error: 'Google sign-in is required' }, { status: 403, headers: cors });

  let body: { reportId?: unknown };
  try { body = await request.json(); }
  catch { return Response.json({ error: 'Invalid request body' }, { status: 400, headers: cors }); }
  if (typeof body.reportId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.reportId)) {
    return Response.json({ error: 'Invalid report ID' }, { status: 400, headers: cors });
  }

  const { data: path, error: accessError } = await userClient.rpc('admin_issue_photo_review', { p_report_id: body.reportId });
  if (accessError || typeof path !== 'string') return Response.json({ error: 'Open photo report or administrator access required' }, { status: 403, headers: cors });
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.storage.from('profile-photos').createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return Response.json({ error: 'Could not create short-lived review access' }, { status: 502, headers: cors });
  return Response.json({ signedUrl: data.signedUrl, expiresIn: 60 }, { headers: cors });
});
