import { supabase } from '../config/supabase.js';

export async function currentGoogleSession() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const session = data.session;
  if (!session) return null;

  // Keep the app Google-only even if another provider is enabled in Supabase.
  const provider = session.user?.app_metadata?.provider;
  if (provider !== 'google') {
    await supabase.auth.signOut();
    return null;
  }
  return session;
}
