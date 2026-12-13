import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/config/supabase.js', import.meta.url), 'utf8');
const url = source.match(/const SUPABASE_URL = '([^']+)'/)?.[1];
const key = source.match(/const SUPABASE_ANON_KEY = '([^']+)'/)?.[1];
if (!url || !key) throw new Error('Supabase browser configuration was not found.');
const response = await fetch(`${url}/functions/v1/delete-account`, {
  method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}'
});
if (response.status !== 401 && response.status !== 403) {
  console.error(`FAIL unauthenticated delete-account request: HTTP ${response.status}`);
  process.exitCode = 1;
} else {
  console.log(`PASS unauthenticated delete-account request: HTTP ${response.status}`);
}
