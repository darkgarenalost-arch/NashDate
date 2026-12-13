import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/config/supabase.js', import.meta.url), 'utf8');
const url = source.match(/const SUPABASE_URL = '([^']+)'/)?.[1];
const key = source.match(/const SUPABASE_ANON_KEY = '([^']+)'/)?.[1];
if (!url || !key) throw new Error('Supabase browser configuration was not found.');

const tables = [
  'profiles?select=id,public_user_id,first_name', 'user_photos?select=storage_path',
  'likes?select=*', 'passes?select=*', 'matches?select=*', 'blocks?select=*',
  'messages?select=*', 'reports?select=*', 'verification_records?select=*',
  'admin_roles?select=*', 'admin_audit_logs?select=*'
];
let failed = false;
for (const path of tables) {
  const response = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
  const denied = response.status === 401 || response.status === 403;
  console.log(`${denied ? 'PASS' : 'FAIL'} anonymous ${path.split('?')[0]} read: HTTP ${response.status}`);
  failed ||= !denied;
}
const privacyCalls = [
  ['get_discovery_profiles', {}],
  ['get_discovery_profiles_filtered', {}],
  ['get_profile_details', { p_public_user_id: 'NSK-0000000000' }]
];
for (const [name, args] of privacyCalls) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(args)
  });
  const denied = response.status === 401 || response.status === 403;
  console.log(`${denied ? 'PASS' : 'FAIL'} anonymous ${name} RPC: HTTP ${response.status}`);
  failed ||= !denied;
}
const adminCalls = [
  ['admin_overview', {}], ['admin_list_reports', {}],
  ['admin_reported_message', { p_report_id: '00000000-0000-0000-0000-000000000000' }],
  ['admin_resolve_report', { p_report_id: '00000000-0000-0000-0000-000000000000', p_status: 'reviewing', p_account_action: 'none', p_note: '' }],
  ['admin_issue_photo_review', { p_report_id: '00000000-0000-0000-0000-000000000000' }],
  ['admin_moderate_reported_photo', { p_report_id: '00000000-0000-0000-0000-000000000000', p_action: 'hide' }],
  ['admin_list_users', { p_query: '', p_page: 0 }],
  ['admin_set_account_status', { p_public_user_id: 'NSK-0000000000', p_account_status: 'suspended', p_note: '' }],
  ['admin_list_audit_logs', { p_page: 0 }],
  ['admin_activity_analytics', { p_days: 30 }],
  ['admin_list_suspicious_accounts', { p_page: 0 }]
];
for (const [name, args] of adminCalls) {
  const rpc = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(args)
  });
  const denied = rpc.status === 401 || rpc.status === 403;
  console.log(`${denied ? 'PASS' : 'FAIL'} anonymous ${name} RPC: HTTP ${rpc.status}`);
  failed ||= !denied;
}
if (failed) process.exitCode = 1;
