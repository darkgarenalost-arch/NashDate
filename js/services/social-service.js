import { supabase } from '../config/supabase.js';
import { authorizedPhotos } from './photo-service.js';

export async function likeProfile(publicUserId) {
  const { data, error } = await supabase.rpc('like_profile', { p_public_user_id: publicUserId });
  if (error) throw error;
  return data;
}

export async function passProfile(publicUserId) {
  const { error } = await supabase.rpc('pass_profile', { p_public_user_id: publicUserId });
  if (error) throw error;
}

export async function undoLastPass() {
  const { data, error } = await supabase.rpc('undo_last_pass');
  if (error) throw error;
  if (!data) return null;
  return { ...data, photos: await authorizedPhotos(data.photo_paths || []) };
}

export async function blockUser(publicUserId) {
  const { error } = await supabase.rpc('block_user', { p_public_user_id: publicUserId });
  if (error) throw error;
}

export async function unmatch(matchId) {
  const { error } = await supabase.rpc('unmatch_user', { p_match_id: matchId });
  if (error) throw error;
}

export async function getLikes(incoming = true) {
  const { data, error } = await supabase.rpc('list_likes', { p_incoming: incoming });
  if (error) throw error;
  return Promise.all((data || []).map(async (profile) => ({
    ...profile, photos: await authorizedPhotos(profile.photo_paths || [])
  })));
}

export async function getMatches({ includePhotos = true } = {}) {
  const { data, error } = await supabase.rpc('list_matches');
  if (error) throw error;
  if (!includePhotos) return data || [];
  return Promise.all((data || []).map(async (profile) => ({
    ...profile, photos: await authorizedPhotos(profile.photo_paths || [])
  })));
}

export async function setPaused(paused) {
  const { error } = await supabase.rpc('set_profile_paused', { p_paused: paused });
  if (error) throw error;
}
