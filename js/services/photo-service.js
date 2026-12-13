import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from '../config/supabase.js';

const ACCEPTED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_COMPRESSED_BYTES = 4.5 * 1024 * 1024;

async function compressToWebp(file) {
  if (!ACCEPTED.has(file.type)) throw new Error(`${file.name}: choose a JPEG, PNG, or WebP image.`);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name}: image must be 10 MB or smaller.`);
  const bitmap = await createImageBitmap(file);
  try {
    const baseScale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const attempts = [
      { quality: 0.84, dimensionScale: 1 }, { quality: 0.74, dimensionScale: 1 },
      { quality: 0.64, dimensionScale: 0.9 }, { quality: 0.55, dimensionScale: 0.8 },
      { quality: 0.46, dimensionScale: 0.7 }
    ];
    for (const attempt of attempts) {
      const canvas = document.createElement('canvas');
      const scale = baseScale * attempt.dimensionScale;
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Image processing is unavailable in this browser.');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve, reject) => canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error('Could not resize that photo.')),
        'image/webp', attempt.quality
      ));
      if (blob.size <= MAX_COMPRESSED_BYTES) return blob;
    }
    throw new Error(`${file.name}: this photo is too detailed to fit. Choose a smaller image.`);
  } finally {
    bitmap.close();
  }
}

export async function uploadPhotos(files, onProgress = () => {}) {
  const selected = Array.from(files);
  if (!selected.length || selected.length > 3) throw new Error('Choose one to three photos.');
  const paths = [];
  for (let index = 0; index < selected.length; index += 1) {
    let path;
    try {
      const body = await compressToWebp(selected[index]);
      const { data: reserved, error: reserveError } = await supabase.rpc('reserve_photo_slot');
      if (reserveError) throw reserveError;
      path = reserved;
      const { error: uploadError } = await supabase.storage.from('profile-photos').upload(path, body, {
        contentType: 'image/webp', cacheControl: '3600', upsert: false
      });
      if (uploadError) throw uploadError;
      const { error: finalizeError } = await supabase.rpc('finalize_photo_upload', { p_storage_path: path });
      if (finalizeError) throw finalizeError;
      paths.push(path);
      onProgress(index + 1, selected.length);
    } catch (error) {
      if (path) {
        await supabase.storage.from('profile-photos').remove([path]);
        await supabase.rpc('cancel_photo_reservation', { p_storage_path: path });
      }
      throw error;
    }
  }
  return paths;
}

export async function authorizedPhotos(paths) {
  if (!paths?.length) return [];
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session?.access_token) throw new Error('Sign in again to view profile photos.');
  const results = await Promise.allSettled(paths.map(async (path) => {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/profile-photo`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        authorization: `Bearer ${sessionData.session.access_token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ path })
    });
    if (!response.ok) {
      let message = 'Could not load this photo.';
      try { message = (await response.json()).error || message; } catch { /* keep safe generic error */ }
      throw new Error(message);
    }
    return URL.createObjectURL(await response.blob());
  }));
  const photos = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) {
    photos.forEach((url) => URL.revokeObjectURL(url));
    throw failure.reason;
  }
  return photos;
}

export async function removePhoto(path) {
  const { error: storageError } = await supabase.storage.from('profile-photos').remove([path]);
  if (storageError) throw storageError;
  const { error } = await supabase.rpc('remove_photo', { p_storage_path: path });
  if (error) throw error;
}

export async function setPrimaryPhoto(path) {
  const { error } = await supabase.rpc('set_primary_photo', { p_storage_path: path });
  if (error) throw error;
}

export async function reorderPhotos(paths) {
  const { error } = await supabase.rpc('reorder_photos', { p_storage_paths: paths });
  if (error) throw error;
}
