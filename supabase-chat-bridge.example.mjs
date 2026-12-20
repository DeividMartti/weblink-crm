// Example backend only. Keep the Supabase service role key and OpenBot credential server-side.
// Subscribe to INSERTs in crm_chat_messages where forwarded_at IS NULL, forward the
// message to your approved OpenBot channel integration, then set forwarded_at.
// This file is a template, not a running service: no OpenBot endpoint or credential
// is configured in the CRM workspace.
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export async function forwardMessage(message, sendToOpenBotChannel) {
  if (!message?.id || !message?.message || message.forwarded_at) return;
  await sendToOpenBotChannel({
    text: `[CRM] ${message.sender}: ${message.message}`,
    projectId: message.project_id || null
  });
  await supabase.from('crm_chat_messages').update({ forwarded_at: new Date().toISOString() }).eq('id', message.id);
}
