// Můstek – hlavní obrazovka (tablet): lobby, síť, herní smyčka. Autor: KSWDZA_AI
'use strict';

const Host = (() => {
  let peer = null, code = '', players = [], nextId = 1, s = null, raf = 0, last = 0, sendAcc = 0;

  function start() {
    show('home', false); show('hostLobby');
    openPeer();
    $('btnStart').onclick = startGame;
    $('btnAgain').onclick = startGame;
    $('btnLobby').onclick = toLobby;
    window.addEventListener('resize', fitCanvas);
  }

  function openPeer() {
    code = randomCode();
    $('hostCode').textContent = code;
    $('hostMsg').textContent = 'Připojuji se k síti…';
    peer = new Peer(PEER_PREFIX + code);
    peer.on('open', () => { $('hostMsg').textContent = ''; drawQr(); });
    peer.on('connection', onConn);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* další pokus při příští chybě */ } });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') { peer.destroy(); openPeer(); return; }
      if (e.type === 'peer-unavailable') return;
      $('hostMsg').textContent = 'Chyba sítě: ' + e.type;
    });
  }

  function joinUrl() { return location.origin + location.pathname + '?j=' + code; }

  function drawQr() {
    if (typeof qrcode === 'undefined') { $('qr').textContent = joinUrl(); return; }
    const qr = qrcode(0, 'M');
    qr.addData(joinUrl()); qr.make();
    $('qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }

  function onConn(conn) {
    conn.on('data', (m) => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') return hello(conn, String(m.name || 'Hráč').slice(0, 14));
      const pl = players.find((p) => p.conn === conn);
      if (pl && s) Game.input(s, pl, m);
    });
    conn.on('close', () => {
      const pl = players.find((p) => p.conn === conn);
      if (pl) { pl.online = false; pl.conn = null; renderRoster(); }
    });
  }

  function hello(conn, name) {
    let pl = players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (pl && pl.online && pl.conn !== conn) name = name + ' ' + (players.length + 1), pl = null;
    if (!pl) {
      pl = { id: nextId++, name, role: null };
      players.push(pl);
      if (s && !s.over) { pl.role = 'captain'; s.players.push(pl); }
    }
    pl.conn = conn; pl.online = true;
    send(pl, { t: 'hello', name: pl.name, role: s && !s.over ? pl.role : null });
    renderRoster();
  }

  function send(pl, m) { if (pl.conn && pl.conn.open) { try { pl.conn.send(m); } catch (e) { /* spojení padá, vyřeší close */ } } }

  function renderRoster() {
    const on = players.filter((p) => p.online);
    $('hostRoster').innerHTML = players.length
      ? players.map((p) => `<li class="${p.online ? '' : 'off'}"><span>${esc(p.name)}</span><span class="tag">${p.online ? (p.role && s ? ROLES[p.role].name : 'na palubě') : 'odpojen'}</span></li>`).join('')
      : '<li class="off">Zatím nikdo…</li>';
    $('btnStart').disabled = on.length < 1;
    $('lobbyHint').textContent = on.length === 1
      ? 'S jedním hráčem jde jen vyzkoušet řízení. Pořádná hra je od 3 hráčů.'
      : 'Role se rozdají náhodně při startu. Nejlépe 3–4 hráči.';
    renderCrew();
  }

  function renderCrew() {
    if (!s) return;
    $('crew').innerHTML = players.filter((p) => p.role).map((p) => `<div>${esc(p.name)} · <b>${ROLES[p.role].name}</b>${p.online ? '' : ' (odpojen)'}</div>`).join('');
  }

  function startGame() {
    const crew = players.filter((p) => p.online);
    players.forEach((p) => (p.role = null));
    crew.sort(() => Math.random() - 0.5).forEach((p, i) => (p.role = ROLE_ORDER[Math.min(i, ROLE_ORDER.length - 1)]));
    s = Game.create(crew);
    show('hostLobby', false); show('hostGame'); show('overlay', false);
    fitCanvas(); renderCrew();
    crew.forEach((p) => send(p, { t: 'role', role: p.role }));
    cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(loop);
  }

  function toLobby() {
    cancelAnimationFrame(raf); s = null;
    players = players.filter((p) => p.online);
    players.forEach((p) => { p.role = null; send(p, { t: 'lobby' }); });
    show('hostGame', false); show('hostLobby'); renderRoster();
  }

  function fitCanvas() {
    const c = $('gameCanvas'), dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    Game.step(s, dt);
    const c = $('gameCanvas');
    Game.render(c.getContext('2d'), s, c.width, c.height);
    hud();
    sendAcc += dt;
    if (sendAcc > 0.07) {
      sendAcc = 0;
      for (const p of s.players) send(p, { t: 'v', v: Game.viewFor(s, p) });
    }
    if (s.over) return gameOver();
    raf = requestAnimationFrame(loop);
  }

  function hud() {
    $('hHull').style.width = s.hull + '%';
    $('hHull').style.background = s.hull > 50 ? 'var(--ok)' : s.hull > 25 ? 'var(--warn)' : 'var(--bad)';
    $('hShield').style.width = (s.shield / 48) * 100 + '%';
    $('hScore').textContent = `${Math.floor(s.dist / 10)} km · ◆ ${s.stats.crystals}`;
    const html = s.alerts.slice(-4).map((a) => `<div class="alert">${esc(a.text)}</div>`).join('')
      + Object.keys(s.fail).map((k) => `<div class="alert" style="background:#3a2a08e6;border-color:var(--warn)">⚠ ${SYSTEMS[k]} mimo provoz</div>`).join('');
    if ($('alerts').innerHTML !== html) $('alerts').innerHTML = html;
  }

  function gameOver() {
    const st = s.stats, km = Math.floor(s.dist / 10), m = Math.floor(s.t / 60), sec = Math.floor(s.t % 60);
    const best = Math.max(km, Number(localStorage.getItem('mustek-best') || 0));
    localStorage.setItem('mustek-best', best);
    $('ovStats').innerHTML = `Uletěli jste <b>${km} km</b> za ${m}:${String(sec).padStart(2, '0')}<br>`
      + `krystaly ${st.crystals} · drony ${st.drones} · asteroidy ${st.asteroids} · opravy ${st.fixes}<br>`
      + `rekord tohoto tabletu: ${best} km`;
    show('overlay');
    for (const p of s.players) send(p, { t: 'over', km });
  }

  return { start };
})();
