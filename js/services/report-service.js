import { supabase } from '../config/supabase.js';

export async function submitReport({ publicUserId, type, reason, description = '', photoPath = null, messageId = null }) {
  const { data, error } = await supabase.rpc('report_user', {
    p_public_user_id: publicUserId,
    p_report_type: type,
    p_reason: reason,
    p_description: description,
    p_photo_path: photoPath,
    p_message_id: messageId
  });
  if (error) throw error;
  return data;
}
