import { supabase } from '../config/supabase.js';

export async function loadMessages(matchId, offset = 0, pageSize = 40) {
  const { data, error } = await supabase.from('messages')
    .select('id,public_match_id,sender_public_user_id,message_text,created_at,read_at')
    .eq('public_match_id', matchId)
    .order('created_at', { ascending: false })
    .range(offset, offset + pageSize - 1);
  if (error) throw error;
  return (data || []).reverse();
}

export async function loadMessage(messageId) {
  const { data, error } = await supabase.from('messages')
    .select('id,public_match_id,sender_public_user_id,message_text,created_at,read_at')
    .eq('id', messageId)
    .single();
  if (error) throw error;
  return data;
}

export async function sendMessage(matchId, message) {
  const { data, error } = await supabase.rpc('send_message', { p_match_id: matchId, p_message: message });
  if (error) throw error;
  return data;
}

export async function markRead(matchId) {
  const { error } = await supabase.rpc('mark_match_read', { p_match_id: matchId });
  if (error) throw error;
}

export function subscribeToMessages(matchId, callback) {
  const channel = supabase.channel(`conversation:${matchId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'messages', filter: `public_match_id=eq.${matchId}`
    }, callback)
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'messages', filter: `public_match_id=eq.${matchId}`
    }, callback)
    .subscribe();
  return () => supabase.removeChannel(channel);
}

export async function recentMessages(matchIds) {
  if (!matchIds.length) return [];
  const { data, error } = await supabase.from('messages')
    .select('id,public_match_id,sender_public_user_id,message_text,created_at,read_at')
    .in('public_match_id', matchIds).order('created_at', { ascending: false }).limit(150);
  if (error) throw error;
  return data || [];
}
