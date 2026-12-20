import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-bruno-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

function cleanText(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return response(405, { error: 'method_not_allowed' });

  const token = Deno.env.get('BRUNO_INGEST_TOKEN');
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const workspaceId = Deno.env.get('CRM_WORKSPACE_ID');
  if (!token || !url || !serviceKey || !workspaceId) return response(503, { error: 'server_configuration_required' });
  if (request.headers.get('x-bruno-token') !== token) return response(401, { error: 'unauthorized' });

  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return response(400, { error: 'invalid_json' }); }
  const lead = input.lead && typeof input.lead === 'object' && !Array.isArray(input.lead)
    ? input.lead as Record<string, unknown> : null;
  const sourceId = cleanText(input.sourceId, 160);
  if (!lead || !sourceId || !cleanText(lead.name, 240)) return response(400, { error: 'sourceId_and_lead_name_required' });

  const client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const id = `bruno-${sourceId}`;
  const now = new Date().toISOString();
  const payload = { ...lead, id, source: cleanText(lead.source, 500) || 'Prospecção Bruno', status: cleanText(lead.status, 100) || 'Novo lead', updated: now };
  const { error: leadError } = await client.from('crm_leads').upsert({
    id, workspace_id: workspaceId, payload, created_at: cleanText(lead.created, 80) || now, updated_at: now,
  }, { onConflict: 'id' });
  if (leadError) return response(500, { error: 'lead_write_failed' });

  const activityId = `${id}-prospecting`;
  const activity = {
    id: activityId,
    type: 'prospeccao',
    title: 'Lead incluído pela prospecção do Bruno',
    description: cleanText(input.activity, 2000) || `Registro recebido para ${payload.name}.`,
    lead_id: id,
    created: now,
    sourceId,
  };
  const { error: activityError } = await client.from('crm_activities').upsert({
    id: activityId, workspace_id: workspaceId, lead_id: id, payload: activity, created_at: now,
  }, { onConflict: 'id' });
  if (activityError) return response(500, { error: 'activity_write_failed', leadId: id });
  return response(200, { ok: true, leadId: id, activityId });
});
