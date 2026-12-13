import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/config/supabase.js', import.meta.url), 'utf8');
const url = source.match(/const SUPABASE_URL = '([^']+)'/)?.[1];
const key = source.match(/const SUPABASE_ANON_KEY = '([^']+)'/)?.[1];
if (!url || !key) throw new Error('Supabase browser configuration was not found.');
const response = await fetch(`${url}/functions/v1/admin-reported-photo`, {
  method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ reportId: '00000000-0000-0000-0000-000000000000' })
});
if (response.status !== 401 && response.status !== 403) {
  console.error(`FAIL unauthenticated admin photo request: HTTP ${response.status}`);
  process.exitCode = 1;
} else {
  console.log(`PASS unauthenticated admin photo request: HTTP ${response.status}`);
}
