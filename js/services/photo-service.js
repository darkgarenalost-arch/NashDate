import { supabase } from '../config/supabase.js';

const ACCEPTED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

async function compressToWebp(file) {
  if (!ACCEPTED.has(file.type)) throw new Error(`${file.name}: choose a JPEG, PNG, or WebP image.`);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name}: image must be 10 MB or smaller.`);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Image processing is unavailable in this browser.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not resize that photo.')), 'image/webp', 0.84));
  return blob;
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

export async function signedPhotos(paths, expiresIn = 300) {
  if (!paths?.length) return [];
  const { data, error } = await supabase.storage.from('profile-photos').createSignedUrls(paths, expiresIn);
  if (error) throw error;
  return (data || []).map((item) => item.signedUrl).filter(Boolean);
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
