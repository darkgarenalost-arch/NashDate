import { supabase } from '../config/supabase.js';
import { authorizedPhotos } from './photo-service.js';

export async function discoverProfiles(filters = {}, page = 0) {
  const { data, error } = await supabase.rpc('get_discovery_profiles_filtered', {
    p_page: page,
    p_min_age: filters.minAge ?? 18,
    p_max_age: filters.maxAge ?? 99,
    p_professions: filters.professions ?? [],
    p_education: filters.education ?? [],
    p_goals: filters.goals ?? [],
    p_interests: filters.interests ?? [],
    p_genders: filters.genders ?? []
  });
  if (error) throw error;
  return Promise.all((data || []).map(async (profile) => ({
    ...profile,
    photos: await authorizedPhotos(profile.photo_paths || [])
  })));
}

export async function profileDetails(publicUserId) {
  const { data, error } = await supabase.rpc('get_profile_details', { p_public_user_id: publicUserId });
  if (error) throw error;
  return { ...data, photos: await authorizedPhotos(data.photo_paths || []) };
}
