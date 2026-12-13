import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const publishable = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}').default;
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') || '').split(',').map((value) => value.trim()).filter(Boolean);

function corsHeaders(origin: string | null) {
  const hostAllowed = origin ? (() => {
    try {
      const parsed = new URL(origin);
      return (parsed.protocol === 'https:' && parsed.hostname.endsWith('.pages.dev'))
        || origin === 'http://localhost:8788' || origin === 'http://127.0.0.1:8788';
    }
    catch { return false; }
  })() : false;
  const explicitlyAllowed = Boolean(origin && allowedOrigins.includes(origin));
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
  if (origin && (hostAllowed || explicitlyAllowed)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

Deno.serve(async (request) => {
  const cors = corsHeaders(request.headers.get('origin'));
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  if (!publishable || !secret) return Response.json({ error: 'Account deletion is not configured' }, { status: 503, headers: cors });

  const authorization = request.headers.get('authorization') || '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return Response.json({ error: 'Sign in to delete your account' }, { status: 401, headers: cors });

  const authClient = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return Response.json({ error: 'Your session is invalid or expired' }, { status: 401, headers: cors });
  if (authData.user.app_metadata?.provider !== 'google') return Response.json({ error: 'Google sign-in is required' }, { status: 403, headers: cors });

  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const userId = authData.user.id;
  const { data: profile, error: profileError } = await admin.from('profiles')
    .select('public_user_id').eq('id', userId).maybeSingle();
  if (profileError) return Response.json({ error: 'Could not load account for deletion' }, { status: 500, headers: cors });

  if (profile?.public_user_id) {
    const photos = admin.storage.from('profile-photos');
    const { data: objects, error: listError } = await photos.list(profile.public_user_id, { limit: 100 });
    if (listError) return Response.json({ error: 'Could not prepare private photo cleanup; retry account deletion' }, { status: 502, headers: cors });
    const paths = (objects || []).filter((object) => object.id).map((object) => `${profile.public_user_id}/${object.name}`);
    if (paths.length) {
      const { error: photoError } = await photos.remove(paths);
      if (photoError) return Response.json({ error: 'Could not remove private photos; retry account deletion' }, { status: 502, headers: cors });
    }

    const { error: anonymizeError } = await admin.from('profiles').update({
      first_name: 'Deleted', date_of_birth: '1900-01-01', gender: 'Other', gender_preferences: [],
      profession: 'Other', education: 'Other', relationship_goal: 'Casual', bio: '', interests: [],
      age_confirmed: false, residency_confirmed: false, residency_confirmed_at: null,
      terms_version: null, terms_accepted_at: null, privacy_version: null, privacy_accepted_at: null,
      selfie_verified: false, is_paused: true, account_status: 'deleted'
    }).eq('id', userId);
    if (anonymizeError) return Response.json({ error: 'Could not deactivate account; retry deletion' }, { status: 502, headers: cors });
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) return Response.json({ error: 'Account was deactivated but could not be fully removed; retry deletion' }, { status: 502, headers: cors });
  return Response.json({ deleted: true }, { headers: cors });
});
