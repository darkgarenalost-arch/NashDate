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
const response = await fetch(`${url}/rest/v1/rpc/get_discovery_profiles`, {
  method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: '{}'
});
const denied = response.status === 401 || response.status === 403;
console.log(`${denied ? 'PASS' : 'FAIL'} anonymous discovery RPC: HTTP ${response.status}`);
failed ||= !denied;
if (failed) process.exitCode = 1;
