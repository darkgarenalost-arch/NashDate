import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../js/config/supabase.js', import.meta.url), 'utf8');
const url = source.match(/const SUPABASE_URL = '([^']+)'/)?.[1];
const key = source.match(/const SUPABASE_ANON_KEY = '([^']+)'/)?.[1];
if (!url || !key) throw new Error('Supabase browser configuration was not found.');
const functionsBase = process.env.NASHDATE_FUNCTION_BASE || `${url}/functions/v1`;

const response = await fetch(`${functionsBase}/profile-photo`, {
  method: 'POST', headers: { apikey: key, 'content-type': 'application/json' },
  body: JSON.stringify({ path: 'NSK-0000000000/unavailable.webp' })
});
if (response.status !== 401 && response.status !== 403) {
  console.error(`FAIL unauthenticated profile photo request: HTTP ${response.status}`);
  process.exitCode = 1;
} else console.log(`PASS unauthenticated profile photo request: HTTP ${response.status}`);

const preflight = await fetch(`${functionsBase}/profile-photo`, {
  method: 'OPTIONS', headers: {
    origin: 'https://nashdate.pages.dev',
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'authorization,apikey,content-type'
  }
});
if (preflight.status !== 200 || preflight.headers.get('access-control-allow-origin') !== 'https://nashdate.pages.dev') {
  console.error(`FAIL profile photo pages.dev preflight: HTTP ${preflight.status}`);
  process.exitCode = 1;
} else console.log('PASS profile photo Cloudflare Pages preflight: HTTP 200');
