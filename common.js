// Můstek – společné konstanty a úvodní obrazovka. Autor: KSWDZA_AI
'use strict';

const PEER_PREFIX = 'mustek-hra-';
const CODE_CHARS = 'ABCDEFGHJKLMNPRSTUVXYZ';
const SYMBOLS = ['▲', '●', '■', '◆', '★'];
const SYSTEMS = { motory: 'Motory', stity: 'Štíty', zbrane: 'Zbraně', radar: 'Radar' };
const ROLES = {
  pilot:    { name: 'KORMIDLO',  desc: 'Řídíš loď. Na obrazovce ale nevidíš skoro nic – poslouchej radar.' },
  radar:    { name: 'RADAR',     desc: 'Vidíš daleko dopředu i neviditelné miny. Naviguj pilota.' },
  engineer: { name: 'STROJOVNA', desc: 'Rozděluješ energii a opravuješ poruchy kódy, které mají ostatní.' },
  gunner:   { name: 'ZBRANĚ',    desc: 'Míříš věží a sestřeluješ drony. Ať ti někdo hlásí, kam.' },
  captain:  { name: 'KAPITÁN',   desc: 'Velíš. Vidíš stav lodi a hlásíš úkoly mise.' },
};
// pořadí, v jakém se role obsazují podle počtu hráčů
const ROLE_ORDER = ['pilot', 'radar', 'engineer', 'gunner', 'captain', 'captain'];

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function randomCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += pick(CODE_CHARS);
  return s;
}

// obrazovka nezhasne (kde to prohlížeč umí)
async function keepAwake() {
  try { if ('wakeLock' in navigator) await navigator.wakeLock.request('screen'); } catch (e) { /* nevadí */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

function homeInit() {
  const params = new URLSearchParams(location.search);
  const code = (params.get('j') || '').toUpperCase();
  if (code) $('joinCode').value = code;
  $('joinName').value = localStorage.getItem('mustek-name') || '';
  $('btnHost').onclick = () => { keepAwake(); Host.start(); };
  $('btnJoin').onclick = () => {
    const c = $('joinCode').value.trim().toUpperCase();
    const n = $('joinName').value.trim();
    if (c.length !== 4) return ($('homeMsg').textContent = 'Kód lodi má 4 písmena.');
    if (!n) return ($('homeMsg').textContent = 'Napiš svoje jméno.');
    localStorage.setItem('mustek-name', n);
    keepAwake();
    Client.start(c, n);
  };
  if (code) { $('btnHost').classList.add('hidden'); $('joinName').focus(); }
  if (typeof Peer === 'undefined') $('homeMsg').textContent = 'Nenačetla se knihovna PeerJS – je zařízení online?';
}
window.addEventListener('DOMContentLoaded', homeInit);
