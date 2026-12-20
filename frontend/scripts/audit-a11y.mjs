// Audit d'accessibilité automatique : npm run audit:a11y (site et API lancés).
//
// Pour chaque page, dans Chrome sans fenêtre :
// 1. axe-core vérifie les critères WCAG 2.2 A et AA détectables automatiquement ;
// 2. clavier : 20 appuis sur Tab, chaque élément atteint doit avoir un focus visible ;
// 3. zoom 200 % : la page affichée sur 640 px de large ne doit pas défiler horizontalement.
// Les tests au lecteur d'écran restent manuels (docs/accessibilite/audit.md).
//
// Variables : AUDIT_URL (défaut http://localhost:5173), AUDIT_TOURNAMENTS (ids séparés par
// des virgules), AUDIT_EMAIL et AUDIT_PASSWORD (compte admin, pour les pages d'administration),
// CHROME_PATH (défaut : Chrome sur macOS).

import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.AUDIT_URL ?? 'http://localhost:5173';
const CHROME =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tournaments = (process.env.AUDIT_TOURNAMENTS ?? '').split(',').filter(Boolean);
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Pages auditées : publiques, puis (si un compte admin est donné) d'administration.
const publicPages = [
  '/',
  '/tournois',
  '/connexion',
  '/inscription',
  '/accessibilite',
  ...tournaments.flatMap((id) => [`/tournois/${id}`, `/dashboard/${id}`]),
];
const adminPages = [
  '/admin/tournois',
  '/admin/tournois/nouveau',
  '/admin/jeux',
  '/admin/imports',
  '/profil',
  '/notifications',
  ...tournaments.slice(0, 1).flatMap((id) => [
    // Connecté : formulaires de pronostic et de Pick'em (s'il reste des matchs ou des questions ouverts).
    `/tournois/${id}`,
    `/dashboard/${id}`,
    `/admin/tournois/${id}`,
    `/admin/tournois/${id}/participants`,
    `/admin/tournois/${id}/matchs`,
    `/admin/tournois/${id}/import`,
    `/admin/pickem/${id}`,
    `/admin/pronostics/${id}`,
  ]),
];

// ---------- Chrome piloté par le protocole DevTools ----------
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-first-run',
  '--disable-gpu',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'audit-'))}`,
  'about:blank',
]);
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  target = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })
    .then((r) => r.json())
    .catch(() => null);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let nextId = 0;
const pending = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  pending.get(d.id)?.(d);
  pending.delete(d.id);
};
const send = (method, params = {}) =>
  new Promise((r) => {
    pending.set(++nextId, r);
    ws.send(JSON.stringify({ id: nextId, method, params }));
  });
const js = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result
    ?.result?.value;
const viewport = (width) =>
  send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
const go = async (path) => {
  await viewport(1280);
  await send('Page.navigate', { url: BASE + path });
  await sleep(4000); // données Firestore en temps réel
};
await send('Page.enable');
await send('Runtime.enable');

async function audit(path) {
  await go(path);
  // 1. axe-core, critères WCAG 2.2 A et AA.
  await js(AXE);
  const violations =
    await js(`axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] })
    .then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
      exemple: v.nodes[0]?.target.join(' ') })))`);

  // 2. Clavier : focus visible sur chaque élément atteint avec Tab.
  await js('document.activeElement?.blur(); window.scrollTo(0, 0)');
  const focus = [];
  for (let i = 0; i < 20; i++) {
    await send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
    const info =
      await js(`(() => { const el = document.activeElement; if (!el || el === document.body) return null;
      const s = getComputedStyle(el); const visible = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
      return { label: (el.tagName.toLowerCase() + ' ' + (el.getAttribute('aria-label') || el.textContent || el.id || '').trim().slice(0, 40)), visible }; })()`);
    if (info) focus.push(info);
  }

  // 3. Zoom 200 % : 1280 px affichés à 200 % = 640 px de large.
  await viewport(640);
  await sleep(500);
  const overflow = await js('document.documentElement.scrollWidth - window.innerWidth');
  return { path, violations, focus, overflow };
}

const results = [];
for (const path of publicPages) results.push(await audit(path));
if (process.env.AUDIT_EMAIL) {
  await go('/connexion');
  await js(`(() => { for (const [sel, v] of [['#email', ${JSON.stringify(process.env.AUDIT_EMAIL)}], ['#password', ${JSON.stringify(process.env.AUDIT_PASSWORD ?? '')}]]) {
    const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
    document.querySelector('form button').click(); })()`);
  await sleep(4000);
  for (const path of adminPages) results.push(await audit(path));
}

// ---------- Rapport ----------
let problems = 0;
for (const r of results) {
  const hidden = r.focus.filter((f) => !f.visible);
  const ok = r.violations.length === 0 && hidden.length === 0 && r.overflow <= 0;
  if (!ok) problems++;
  console.log(`\n${ok ? '✔' : '✗'} ${r.path}`);
  for (const v of r.violations)
    console.log(`   axe ${v.impact} ${v.id} (${v.nodes}) : ${v.help} — ex. ${v.exemple}`);
  if (r.focus.length === 0) console.log('   clavier : aucun élément atteint avec Tab');
  for (const f of hidden) console.log(`   clavier : focus invisible sur ${f.label}`);
  if (r.overflow > 0) console.log(`   zoom 200 % : défilement horizontal de ${r.overflow} px`);
}
console.log(`\n${results.length} pages, ${problems} avec des problèmes.`);
ws.close();
chrome.kill();
process.exit(problems ? 1 : 0);
