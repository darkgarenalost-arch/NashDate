import { supabase } from '../config/supabase.js';

export async function getMyProfile() {
  const { data, error } = await supabase.rpc('get_my_profile');
  if (error) throw error;
  return data;
}

export async function saveProfile({ profile, ageConfirmed, residencyConfirmed, termsAccepted, privacyAccepted }) {
  const { data, error } = await supabase.rpc('complete_profile', {
    p_profile: profile,
    p_age_confirmed: ageConfirmed,
    p_residency_confirmed: residencyConfirmed,
    p_terms_accepted: termsAccepted,
    p_privacy_accepted: privacyAccepted
  });
  if (error) throw error;
  return data;
}

export async function setPaused(paused) {
  const { error } = await supabase.rpc('set_profile_paused', { p_paused: paused });
  if (error) throw error;
}
