// Checks the live site the way a visitor would: every Hosting address answers, and every one is on
// Firebase Authentication's "Authorized domains" list. Google sign-in fails on an address that
// isn't on it (auth/unauthorized-domain). Run after every deploy and after adding a Hosting site:
//   npm run check:live
// Needs only the public web config in public/js/firebase.js; no login, nothing is changed.
import { readFileSync } from 'node:fs';

const config = readFileSync(new URL('../public/js/firebase.js', import.meta.url), 'utf8');
const apiKey = config.match(/apiKey: '([^']+)'/)?.[1];
const project = config.match(/projectId: '([^']+)'/)?.[1];
const hosting = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8')).hosting;
// The default site (named after the project) and the one firebase.json deploys to.
const sites = [...new Set([project, hosting.site, ...process.argv.slice(2)].filter(Boolean))]; // extra site IDs can be passed to check them too
const domains = sites.map((s) => `${s}.web.app`);

let failed = 0;
const fail = (msg) => { failed++; console.log('FAIL', msg); };
const ok = (msg) => console.log('ok  ', msg);

const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects?key=${apiKey}`);
const authorized = res.ok ? (await res.json()).authorizedDomains || [] : null;
if (!authorized) fail(`could not read the authorized domains (HTTP ${res.status})`);

for (const d of domains) {
  const page = await fetch(`https://${d}/`).catch(() => null);
  if (page?.ok && /Waypoint/.test(await page.text())) ok(`https://${d}/ loads`);
  else fail(`https://${d}/ did not load (${page ? 'HTTP ' + page.status : 'no answer'})`);
  if (authorized?.includes(d)) ok(`${d} is an authorized domain (Google sign-in works)`);
  else if (authorized) fail(`${d} is NOT an authorized domain: Google sign-in there fails. Add it in the Firebase console > Authentication > Settings > Authorized domains.`);
}
console.log(failed ? `\n${failed} problem(s)` : '\nall good');
process.exit(failed ? 1 : 0);
