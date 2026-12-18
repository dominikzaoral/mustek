// Můstek – stanice na mobilu. Autor: KSWDZA_AI
'use strict';

const Client = (() => {
  let peer = null, conn = null, code = '', name = '', role = null, ui = null, lastHit = -9;

  function start(c, n) {
    code = c; name = n;
    show('home', false); show('client');
    $('cName').textContent = name;
    status('PŘIPOJUJI…', 'Hledám loď ' + code + '…');
    peer = new Peer();
    peer.on('open', connect);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* nic */ } });
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') status('NENALEZENO', `Loď ${code} neexistuje. Je kód správně a běží tablet?`, true);
      else status('CHYBA SÍTĚ', e.type, true);
    });
  }

  function connect() {
    conn = peer.connect(PEER_PREFIX + code, { reliable: true });
    conn.on('open', () => conn.send({ t: 'hello', name }));
    conn.on('data', onData);
    conn.on('close', () => status('ODPOJENO', 'Spojení s tabletem se ztratilo.', true));
  }

  function send(m) { if (conn && conn.open) conn.send(m); }

  function status(title, text, retry) {
    role = null; ui = null;
    $('cRole').textContent = title;
    show('cCode', false);
    $('cBody').innerHTML = `<div class="screen center" style="position:static;flex:1"><div class="sub" style="font-size:20px">${esc(text)}</div>`
      + (retry ? '<button class="pri" id="cRetry">Připojit znovu</button>' : '') + '</div>';
    if (retry) $('cRetry').onclick = () => { status('PŘIPOJUJI…', 'Hledám loď ' + code + '…'); peer.open ? connect() : peer.reconnect(); };
  }

  function onData(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') { name = m.name; $('cName').textContent = name; m.role ? setRole(m.role) : status('NA PALUBĚ', 'Čekáme, až tablet spustí misi…'); }
    if (m.t === 'lobby') status('V DOKU', 'Čekáme na další misi…');
    if (m.t === 'role') setRole(m.role);
    if (m.t === 'v' && ui) update(m.v);
    if (m.t === 'over') { status('LOĎ ZNIČENA', `Uletěli jste ${m.km} km. Další misi spustí tablet.`); navigator.vibrate && navigator.vibrate([200, 100, 400]); }
  }

  function setRole(r) {
    role = r;
    $('cRole').textContent = ROLES[r].name;
    $('cBody').innerHTML = `<div class="hint">${ROLES[r].desc}</div>`;
    ui = { pilot: uiPilot, radar: uiRadar, engineer: uiEngineer, gunner: uiGunner, captain: uiCaptain }[r]();
  }

  function update(v) {
    $('cHull').textContent = `trup ${v.hull} %` + (v.shieldMax ? ` · štít ${v.shield}` : '');
    $('cHull').style.color = v.hull > 50 ? '' : v.hull > 25 ? 'var(--warn)' : 'var(--bad)';
    if (v.hitT > lastHit && v.t - v.hitT < 0.5) { lastHit = v.hitT; navigator.vibrate && navigator.vibrate(80); }
    show('cCode', v.codes.length > 0);
    if (v.codes.length) {
      const c = v.codes[0];
      $('cCodeSys').textContent = SYSTEMS[c.sys] + (v.codes.length > 1 ? ` (+${v.codes.length - 1} další)` : '');
      $('cCodeVal').textContent = c.code.map((i) => SYMBOLS[i]).join('');
    }
    ui.update(v);
  }

  function add(html) { const d = document.createElement('div'); d.innerHTML = html; while (d.firstChild) $('cBody').appendChild(d.firstChild); }

  // ---------- KORMIDLO ----------
  function uiPilot() {
    add(`<div class="sys" style="grid-template-columns:1fr auto"><span>Rychlost</span><b id="pSpeed">–</b></div>
      <div id="pWarn" class="alert hidden" style="text-align:center">!!! ŘÍZENÍ NESTABILNÍ !!!</div>
      <div class="row grow"><button class="big" id="pL">◀</button><button class="big" id="pR">▶</button></div>`);
    const held = new Set();
    const upd = () => send({ t: 'steer', v: (held.has('R') ? 1 : 0) - (held.has('L') ? 1 : 0) });
    for (const [id, k] of [['pL', 'L'], ['pR', 'R']]) {
      const b = $(id);
      b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); held.add(k); b.style.borderColor = 'var(--acc)'; upd(); };
      b.onpointerup = b.onpointercancel = () => { held.delete(k); b.style.borderColor = ''; upd(); };
      b.oncontextmenu = (e) => e.preventDefault();
    }
    onkeydown = (e) => { if (e.key === 'ArrowLeft') held.add('L'); if (e.key === 'ArrowRight') held.add('R'); upd(); };
    onkeyup = (e) => { if (e.key === 'ArrowLeft') held.delete('L'); if (e.key === 'ArrowRight') held.delete('R'); upd(); };
    return { update: (v) => { $('pSpeed').textContent = `${v.speed * 100} km/h`; show('pWarn', v.unstable); } };
  }

  // ---------- RADAR ----------
  function uiRadar() {
    add('<canvas class="panel" id="rC"></canvas><div class="hint">◯ asteroid · <span style="color:#ff5a6b">✕ mina (obrazovka ji nevidí!)</span> · <span style="color:#5be38b">◆ krystal</span> · <span style="color:#ff5a6b">▼ dron</span></div>');
    const c = $('rC');
    return {
      update(v) {
        const dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth * dpr, h = c.clientHeight * dpr;
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        const ctx = c.getContext('2d'), sx = w / 100, sy = h / 232;
        const X = (x) => x * sx, Y = (y) => h - (y + 12) * sy;
        ctx.fillStyle = '#030812'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#12304a'; ctx.lineWidth = 1; ctx.fillStyle = '#3d6a8a'; ctx.font = `${12 * dpr}px system-ui`;
        for (let y = 0; y <= 200; y += 50) { ctx.beginPath(); ctx.moveTo(0, Y(y)); ctx.lineTo(w, Y(y)); ctx.stroke(); }
        ctx.strokeStyle = '#6a4a9a'; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(0, Y(48)); ctx.lineTo(w, Y(48)); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#9a7acc'; ctx.fillText('dohled obrazovky', 6 * dpr, Y(48) - 4 * dpr);
        for (const [k, x, y, r] of v.objs) {
          const px = X(x), py = Y(y), pr = Math.max(3 * dpr, r * sx * 0.8);
          if (k === 0) { ctx.strokeStyle = '#a3a8ba'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(px, py, pr, 0, 7); ctx.stroke(); }
          if (k === 1) { ctx.strokeStyle = '#ff5a6b'; ctx.lineWidth = 3 * dpr; const q = pr * 1.2; ctx.beginPath(); ctx.moveTo(px - q, py - q); ctx.lineTo(px + q, py + q); ctx.moveTo(px + q, py - q); ctx.lineTo(px - q, py + q); ctx.stroke(); }
          if (k === 2) { ctx.fillStyle = '#5be38b'; ctx.beginPath(); ctx.moveTo(px, py - pr * 1.3); ctx.lineTo(px + pr, py); ctx.lineTo(px, py + pr * 1.3); ctx.lineTo(px - pr, py); ctx.fill(); }
          if (k === 3) { ctx.fillStyle = '#ff5a6b'; ctx.beginPath(); ctx.moveTo(px, py + pr); ctx.lineTo(px + pr * 1.3, py - pr * 0.6); ctx.lineTo(px - pr * 1.3, py - pr * 0.6); ctx.fill(); }
        }
        const px = X(v.shipX), py = Y(0), s = 4 * dpr;
        ctx.fillStyle = '#4fd1ff'; ctx.beginPath(); ctx.moveTo(px, py - s * 1.5); ctx.lineTo(px + s, py + s); ctx.lineTo(px - s, py + s); ctx.fill();
        if (v.noisy) {
          for (let i = 0; i < 1800; i++) { ctx.fillStyle = `rgba(160,180,210,${Math.random() * 0.5})`; ctx.fillRect(Math.random() * w, Math.random() * h * 0.82, 3 * dpr, 3 * dpr); }
          ctx.fillStyle = '#ff5a6b'; ctx.font = `bold ${18 * dpr}px system-ui`; ctx.textAlign = 'center';
          ctx.fillText('RADAR POŠKOZEN – dosah snížen', w / 2, h * 0.3); ctx.textAlign = 'left';
        }
      },
    };
  }

  // ---------- STROJOVNA ----------
  function uiEngineer() {
    add(`<div id="eFree" class="hint"></div><div id="eSys" style="display:flex;flex-direction:column;gap:8px"></div>
      <div class="sys" id="eRep" style="grid-template-columns:1fr"><b>Oprava poruchy</b><div id="eRepSys" class="row" style="flex-wrap:wrap"></div>
      <div id="eEntry" style="font-size:34px;letter-spacing:.25em;text-align:center;min-height:44px"></div>
      <div class="keys">${SYMBOLS.map((s, i) => `<button data-k="${i}">${s}</button>`).join('')}</div>
      <div class="row"><button class="grow" id="eClr">Smazat</button><button class="pri grow" id="eGo">Opravit</button></div></div>`);
    let entry = [], sel = null, fails = [];
    const drawEntry = () => { $('eEntry').textContent = entry.map((i) => SYMBOLS[i]).join('') || '····'; };
    document.querySelectorAll('.keys button').forEach((b) => (b.onclick = () => { if (entry.length < 4) entry.push(+b.dataset.k); drawEntry(); }));
    $('eClr').onclick = () => { entry = []; drawEntry(); };
    $('eGo').onclick = () => { if (sel && entry.length === 4) send({ t: 'repair', sys: sel, code: entry }); entry = []; drawEntry(); };
    drawEntry();
    let built = '';
    return {
      update(v) {
        const sys = ['motory', 'stity'].concat(v.hasGuns ? ['zbrane'] : []);
        const used = sys.reduce((a, k) => a + v.power[k], 0);
        $('eFree').textContent = `Volná energie: ${6 - used} z 6`;
        const key = sys.join();
        if (built !== key) {
          built = key;
          $('eSys').innerHTML = sys.map((k) => `<div class="sys" id="s_${k}"><span>${SYSTEMS[k]}</span><button data-s="${k}" data-d="-1">−</button><b id="n_${k}">0</b><button data-s="${k}" data-d="1">+</button><div class="pips">${'<i></i>'.repeat(4)}</div></div>`).join('');
          $('eSys').querySelectorAll('button').forEach((b) => (b.onclick = () => send({ t: 'power', sys: b.dataset.s, d: +b.dataset.d })));
        }
        for (const k of sys) {
          $('n_' + k).textContent = v.power[k];
          $('s_' + k).classList.toggle('broken', v.fails.includes(k));
          $('s_' + k).querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < v.power[k]));
        }
        if (v.fails.join() !== fails.join()) {
          fails = v.fails.slice();
          if (!fails.includes(sel)) sel = fails[0] || null;
          $('eRepSys').innerHTML = fails.length
            ? fails.map((k) => `<button data-f="${k}" class="${k === sel ? 'pri' : ''}">${SYSTEMS[k]}</button>`).join('')
            : '<span class="hint">Vše funguje.</span>';
          $('eRepSys').querySelectorAll('button').forEach((b) => (b.onclick = () => { sel = b.dataset.f; fails = []; update(v); }));
        }
        $('eGo').disabled = !sel;
      },
    };
  }

  // ---------- ZBRANĚ ----------
  function uiGunner() {
    add(`<canvas class="panel" id="gC" style="touch-action:none"></canvas>
      <div class="hint">Táhni prstem po zaměřovači. Kam míří, je vidět i na tabletu.</div>
      <button class="big pri" id="gFire" style="flex:0 0 120px;font-size:40px">PAL</button>`);
    const c = $('gC');
    let angle = 0, lastSend = 0, view = null;
    const aim = (e) => {
      const r = c.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.bottom - 10;
      angle = clamp((Math.atan2(e.clientX - cx, cy - e.clientY) * 180) / Math.PI, -80, 80);
      const now = performance.now();
      if (now - lastSend > 50) { lastSend = now; send({ t: 'aim', a: Math.round(angle) }); }
      draw();
    };
    c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); aim(e); };
    c.onpointermove = (e) => { if (e.buttons || e.pointerType === 'touch') aim(e); };
    c.onpointerup = () => send({ t: 'aim', a: Math.round(angle) });
    $('gFire').onpointerdown = (e) => { e.preventDefault(); send({ t: 'fire' }); };
    function draw() {
      const dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth * dpr, h = c.clientHeight * dpr;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const ctx = c.getContext('2d'), cx = w / 2, cy = h - 10 * dpr, R = Math.min(w / 2, h) - 20 * dpr;
      ctx.fillStyle = '#030812'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1f2b45'; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * (1 + 10 / 180), Math.PI * (2 - 10 / 180)); ctx.stroke();
      for (let a = -80; a <= 80; a += 20) { const t = (a * Math.PI) / 180; ctx.beginPath(); ctx.moveTo(cx + Math.sin(t) * R * 0.9, cy - Math.cos(t) * R * 0.9); ctx.lineTo(cx + Math.sin(t) * R, cy - Math.cos(t) * R); ctx.stroke(); }
      const t = (angle * Math.PI) / 180;
      ctx.strokeStyle = view && view.jam ? '#ff5a6b' : '#4fd1ff'; ctx.lineWidth = 5 * dpr;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(t) * R, cy - Math.cos(t) * R); ctx.stroke();
    }
    draw();
    return {
      update(v) {
        view = v;
        const b = $('gFire');
        b.textContent = v.jam ? 'ZASEKNUTO' : v.nopower ? 'BEZ ENERGIE' : v.ready ? 'PAL' : 'nabíjím…';
        b.disabled = !v.ready;
        draw();
      },
    };
  }

  // ---------- KAPITÁN ----------
  function uiCaptain() {
    add('<div id="kInfo" class="sys" style="grid-template-columns:1fr auto;font-size:18px"></div><div class="hint" id="kTip"></div>');
    const tips = ['Rozdej úkoly: kdo hlídá drony, kdo krystaly?', 'Miny vidí jen radar. Ať je hlásí včas.', 'Při poruše: kdo má kód, ať ho hned nahlásí strojovně.', 'Krystaly opravují trup. Stojí za odbočku.', 'Málo trupu? Ať strojovna dá energii do štítů.'];
    return {
      update(v) {
        $('kInfo').innerHTML = `<span>Vzdálenost</span><b>${v.dist} km</b><span>Krystaly</span><b>${v.stats.crystals}</b><span>Drony sestřeleny</span><b>${v.stats.drones}</b>`
          + `<span>Energie M/Š/Z</span><b>${v.power.motory}/${v.power.stity}/${v.power.zbrane}</b><span>Poruchy</span><b style="color:var(--warn)">${v.fails.map((k) => SYSTEMS[k]).join(', ') || '–'}</b>`;
        $('kTip').textContent = tips[Math.floor(v.t / 12) % tips.length];
      },
    };
  }

  return { start };
})();
