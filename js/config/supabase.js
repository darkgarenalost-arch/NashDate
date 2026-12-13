import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// These browser-safe values identify the Supabase project. RLS must protect
// every table. Never put a service-role key or Google OAuth client secret here.
export const SUPABASE_URL = 'https://zdeetvdgzeeizezrinfv.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_Sgms34Ix_t2PYjtFMffFYA__6pJhzCV';

export const isSupabaseConfigured =
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('YOUR_PROJECT_REF') &&
  !SUPABASE_ANON_KEY.startsWith('YOUR_');

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { flowType: 'pkce', autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
    })
  : null;
