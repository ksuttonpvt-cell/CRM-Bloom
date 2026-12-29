// Google Search Console: the words people typed into Google to find each website.
// It uses a key file you make in Google Cloud (a "service account") that you've let read your sites in
// Search Console. The key stays in Bloom's data folder: never in GitHub, never sent to the page.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { back } = require('./collect');
const HOSTS = { shuttle: 'turaslubtha.com', rentals: 'rentalsaroundtown.com' };
const API = 'https://searchconsole.googleapis.com/webmasters/v3'; const b64 = (v) => Buffer.from(v).toString('base64url');

function createGoogle({ dataDir, prefs, fetchIt = fetch }) {
  const file = path.join(dataDir, 'google-key.json'); let token = null; let busy = null;
  const readKey = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  async function call(url, o = {}) {
    let r; try { r = await fetchIt(url, { ...o, signal: AbortSignal.timeout(20000) }); } catch { throw new Error('Google couldn’t be reached.'); }
    const d = await r.json().catch(() => ({})); if (r.ok) return d;
    const why = (d.error && d.error.message) || d.error_description || ''; if (/has not been used|is disabled/i.test(why)) throw new Error('The Search Console API is switched off in that Google Cloud project. Switch it on, wait a few minutes and try again.');
    throw new Error(`Google said no (${r.status})${why ? `: ${String(why).slice(0, 200)}` : ''}`);
  }
  async function sign(key) {
    if (token && token.for === key.client_email && token.until > Date.now()) return token.v;
    const now = Math.floor(Date.now() / 1000); const text = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/webmasters.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))}`;
    let sig; try { sig = crypto.sign('RSA-SHA256', Buffer.from(text), key.private_key).toString('base64url'); } catch { throw new Error('The key inside that file is damaged. Make a new one in Google Cloud.'); }
    const d = await call('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${text}.${sig}` }).toString() });
    token = { for: key.client_email, v: d.access_token, until: Date.now() + 50 * 60000 }; return token.v;
  }
  // The whole-domain property is best; otherwise the site's own address.
  const property = (list, host) => { const ok = list.filter((s) => s.permissionLevel !== 'siteUnverifiedUser').map((s) => s.siteUrl); return ok.find((u) => u === `sc-domain:${host}`) || ok.find((u) => u === `https://${host}/`) || ok.find((u) => u === `https://www.${host}/`) || null; };
  async function collect(key) {
    const auth = { Authorization: `Bearer ${await sign(key)}`, 'Content-Type': 'application/json' }; const list = (await call(`${API}/sites`, { headers: auth })).siteEntry || []; const out = { at: Date.now(), sites: {} };
    for (const [site, host] of Object.entries(HOSTS)) {
      const p = property(list, host); if (!p) { out.sites[site] = null; continue; }
      const ask = async (dimension, days, rowLimit) => ((await call(`${API}/sites/${encodeURIComponent(p)}/searchAnalytics/query`, { method: 'POST', headers: auth, body: JSON.stringify({ startDate: back(days), endDate: back(0), dimensions: [dimension], rowLimit }) })).rows || []).map((r) => ({ name: String(r.keys[0]).slice(0, 200), clicks: r.clicks, shown: r.impressions, place: Math.round(r.position * 10) / 10 }));
      const [words, pages, days] = await Promise.all([ask('query', 28, 100), ask('page', 28, 25), ask('date', 90, 100)]);
      out.sites[site] = { words, pages: pages.map((x) => ({ ...x, name: x.name.replace(/^https?:\/\/[^/]+/, '') || '/' })), days: days.sort((a, b) => (a.name < b.name ? -1 : 1)) };
    }
    return out;
  }
  async function refresh() { const key = readKey(); if (!key) return; if (!busy) busy = collect(key).then((d) => { prefs.set('google', d); prefs.set('google_error', null); }, (e) => { prefs.set('google_error', e.message); }).finally(() => { busy = null; }); return busy; }
  async function connect(text) {
    let k; try { k = typeof text === 'string' ? JSON.parse(text) : text; } catch { return 'That isn’t a whole key file. Open the .json file, copy everything in it and paste it again.'; }
    if (!k || k.type !== 'service_account' || typeof k.client_email !== 'string' || typeof k.private_key !== 'string') return 'That isn’t a service account key. It should be a .json file from Google Cloud with "type": "service_account" in it.';
    k = { type: k.type, client_email: k.client_email, private_key: k.private_key }; let d; try { d = await collect(k); } catch (e) { token = null; return e.message; }
    if (!Object.values(d.sites).some(Boolean)) return `The key works, but it can’t see your sites yet. In Search Console, open each site’s Settings → Users and permissions → Add user, and add ${k.client_email}`;
    fs.writeFileSync(file, JSON.stringify(k), { mode: 0o600 }); prefs.set('google', d); prefs.set('google_error', null); return null;
  }
  function forget() { fs.rmSync(file, { force: true }); token = null; prefs.set('google', null); prefs.set('google_error', null); }
  function status() { const k = readKey(); const d = prefs.get('google'); return { connected: !!k, email: k ? k.client_email : null, at: d ? d.at : null, error: prefs.get('google_error') || null, sites: d ? Object.fromEntries(Object.entries(d.sites).map(([s, v]) => [s, !!v])) : {} }; }
  return { connect, refresh, forget, status, data: () => (readKey() ? prefs.get('google') : null) };
}
module.exports = { createGoogle };
