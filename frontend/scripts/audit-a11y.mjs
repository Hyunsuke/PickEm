// Audit d'accessibilité automatique : npm run audit:a11y (site et API lancés).
//
// Sans rien installer d'autre : `npm run demo -- --audit` à la racine lance la plateforme, des
// tournois simulés, puis cet audit.
//
// Pour chaque page, en thème clair puis sombre, dans Chrome sans fenêtre :
// 1. axe-core vérifie les critères WCAG 2.2 A et AA détectables automatiquement ;
// 2. clavier : jusqu'à 60 appuis sur Tab, chaque élément atteint doit avoir un focus visible,
//    avec un contraste d'au moins 3:1 sur son fond (WCAG 1.4.11, qu'axe ne vérifie pas) ;
// 3. zoom 200 % : la page affichée sur 640 px de large ne doit pas défiler horizontalement.
// Les tests au lecteur d'écran restent manuels (docs/accessibilite/audit.md).
//
// Variables : AUDIT_URL (défaut http://localhost:5173), AUDIT_TOURNAMENTS (ids séparés par
// des virgules), AUDIT_EMAIL et AUDIT_PASSWORD (compte admin, pour les pages d'administration),
// CHROME_PATH (défaut : Chrome sur macOS ou Linux).

import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.AUDIT_URL ?? 'http://localhost:5173';
const CHROME =
  process.env.CHROME_PATH ??
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : 'google-chrome');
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
  '/maquette/accueil',
  ...tournaments.flatMap((id) => [`/tournois/${id}`, `/dashboard/${id}`]),
];
const adminPages = [
  '/admin/tournois',
  '/admin/tournois/nouveau',
  '/admin/jeux',
  '/admin/imports',
  '/profil',
  '/notifications',
  // Connecté : formulaires de pronostic et de Pick'em (s'il reste des matchs ou des questions ouverts).
  ...tournaments.slice(0, 2).flatMap((id) => [`/tournois/${id}`, `/dashboard/${id}`]),
  ...tournaments
    .slice(0, 1)
    .flatMap((id) => [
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

// Exécuté dans la page : l'élément qui a le focus, et le contraste de son contour sur le fond.
const focusInfo = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const style = getComputedStyle(el);
  const outlined = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  };
  const luminance = (rgb) => {
    const [r, g, b] = rgb.slice(0, 3).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  let contrast = null;
  if (outlined) {
    // Le contour est dessiné autour de l'élément : le fond est celui du premier parent opaque.
    let parent = parseFloat(style.outlineOffset) < 0 ? el : el.parentElement;
    while (parent && rgba(getComputedStyle(parent).backgroundColor)[3] < 255)
      parent = parent.parentElement;
    const background = parent ? getComputedStyle(parent).backgroundColor : 'white';
    const [a, b] = [luminance(rgba(style.outlineColor)), luminance(rgba(background))];
    contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  const first = !window.__seen;
  window.__seen ??= new Set();
  const again = !first && window.__seen.has(el);
  window.__seen.add(el);
  const name = el.getAttribute('aria-label') || el.textContent || el.id || '';
  return {
    again,
    label: el.tagName.toLowerCase() + ' ' + name.trim().replace(/\\s+/g, ' ').slice(0, 40),
    visible: outlined || style.boxShadow !== 'none',
    contrast,
  };
})()`;

async function audit(path, theme) {
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: theme }],
  });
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
  for (let i = 0; i < 60; i++) {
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
    const info = await js(focusInfo);
    if (info && !info.again) focus.push(info);
  }

  // 3. Zoom 200 % : 1280 px affichés à 200 % = 640 px de large.
  await viewport(640);
  await sleep(500);
  const overflow = await js('document.documentElement.scrollWidth - window.innerWidth');
  return {
    path: `${path} (${theme === 'light' ? 'clair' : 'sombre'})`,
    violations,
    focus,
    overflow,
  };
}

const results = [];
const themes = ['light', 'dark'];
for (const path of publicPages) for (const theme of themes) results.push(await audit(path, theme));
if (process.env.AUDIT_EMAIL) {
  await go('/connexion');
  await js(`(() => { for (const [sel, v] of [['#email', ${JSON.stringify(process.env.AUDIT_EMAIL)}], ['#password', ${JSON.stringify(process.env.AUDIT_PASSWORD ?? '')}]]) {
    const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
    document.querySelector('form button').click(); })()`);
  await sleep(4000);
  // Sans cette vérification, une connexion ratée ferait auditer des pages « accès refusé ».
  await go('/profil');
  if (
    !(await js(
      `document.querySelector('main')?.textContent.includes('Rôle : administrateur') ?? false`,
    ))
  )
    throw new Error('Connexion du compte admin impossible (AUDIT_EMAIL, AUDIT_PASSWORD)');
  for (const path of adminPages) for (const theme of themes) results.push(await audit(path, theme));
}

// ---------- Rapport ----------
let problems = 0;
for (const r of results) {
  const hidden = r.focus.filter((f) => !f.visible);
  const faint = r.focus.filter((f) => f.contrast !== null && f.contrast < 3);
  const ok =
    r.violations?.length === 0 &&
    r.focus.length > 0 &&
    hidden.length === 0 &&
    faint.length === 0 &&
    r.overflow <= 0;
  if (!ok) problems++;
  console.log(`\n${ok ? '✔' : '✗'} ${r.path}`);
  if (!r.violations) console.log("   axe : l'analyse n'a pas pu se faire");
  for (const v of r.violations ?? [])
    console.log(`   axe ${v.impact} ${v.id} (${v.nodes}) : ${v.help} — ex. ${v.exemple}`);
  if (r.focus.length === 0) console.log('   clavier : aucun élément atteint avec Tab');
  for (const f of hidden) console.log(`   clavier : focus invisible sur ${f.label}`);
  for (const f of faint)
    console.log(`   clavier : contour peu contrasté (${f.contrast.toFixed(1)}:1) sur ${f.label}`);
  if (r.overflow > 0) console.log(`   zoom 200 % : défilement horizontal de ${r.overflow} px`);
}
const reached = results.reduce((total, r) => total + r.focus.length, 0);
console.log(
  `\n${results.length / themes.length} pages × 2 thèmes, ${reached} éléments atteints au clavier, ${problems} résultats avec des problèmes.`,
);
ws.close();
chrome.kill();
process.exit(problems ? 1 : 0);
