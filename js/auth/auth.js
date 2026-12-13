import { isSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from '../config/supabase.js';

export async function signInWithGoogle() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Google sign-in is not configured yet. Add your Supabase project URL and publishable anon key.');
  }

  const settingsResponse = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: SUPABASE_ANON_KEY }
  });
  if (!settingsResponse.ok) throw new Error('Could not check Google sign-in settings. Please try again.');
  const settings = await settingsResponse.json();
  if (settings.external?.google !== true) {
    throw new Error('Google sign-in is not active yet. The site owner must enable Google in Supabase Auth before members can register.');
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } }
  });
  if (error) throw error;
}

export async function getCurrentSession() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}
