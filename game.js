// Můstek – simulace hry a vykreslení hlavní obrazovky. Autor: KSWDZA_AI
'use strict';

const Game = (() => {
  const FOG_Y = 48;        // kam dohlédne hlavní obrazovka
  const RADAR_Y = 220;     // kam dohlédne radar
  const KINDS = ['ast', 'mine', 'cry', 'drone'];

  function create(players) {
    const roles = new Set(players.map((p) => p.role));
    return {
      t: 0, dist: 0, hull: 100, shield: 0, x: 50, vx: 0, steer: 0, turret: 0, cd: 0,
      power: { motory: 2, stity: 2, zbrane: roles.has('gunner') ? 2 : 0 },
      fail: {}, objs: [], shots: [], ebul: [], fx: [], alerts: [], players, roles,
      nextFail: 25, nextDrone: 30, hitT: -9, over: false,
      stats: { crystals: 0, drones: 0, asteroids: 0, fixes: 0 },
      stars: Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(0.2, 1) })),
    };
  }

  const speedOf = (s) => (s.fail.motory ? 6 : 8 + s.power.motory * 3);
  const shieldMax = (s) => (s.fail.stity ? 0 : s.power.stity * 12);
  function alert(s, text, sec = 3) { s.alerts.push({ text, until: s.t + sec }); }

  function damage(s, n, silent) {
    if (n <= 0) return;
    const a = Math.min(s.shield, n);
    s.shield -= a;
    s.hull -= n - a;
    if (!silent) s.hitT = s.t;
    if (s.hull <= 0) { s.hull = 0; s.over = true; }
  }

  function boom(s, x, y, r, color) { s.fx.push({ x, y, r, t: 0, color }); }

  function spawn(s, dt) {
    const d = 1 + s.t / 70;
    const p = (rate) => Math.random() < rate * dt;
    if (p(0.9 * d)) s.objs.push({ k: 'ast', x: rnd(5, 95), y: RADAR_Y + 10, r: rnd(2.5, 6.5), hp: 1 });
    if (s.t > 20 && p(0.28 * d)) s.objs.push({ k: 'mine', x: rnd(6, 94), y: RADAR_Y + 10, r: 2.2, hp: 1 });
    if (p(0.3)) s.objs.push({ k: 'cry', x: rnd(8, 92), y: RADAR_Y + 10, r: 2, hp: 1 });
    if (s.roles.has('gunner') && s.t > s.nextDrone) {
      s.nextDrone = s.t + Math.max(6, 16 / d);
      if (s.objs.filter((o) => o.k === 'drone').length < 3) {
        s.objs.push({ k: 'drone', x: rnd(15, 85), y: 140, r: 3.5, hp: 2, ty: rnd(70, 105), fireT: s.t + 3 });
        alert(s, 'Nepřátelský dron na obzoru!');
      }
    }
    if (s.roles.has('engineer') && s.t > s.nextFail) {
      s.nextFail = s.t + rnd(16, 28) / Math.sqrt(d);
      const free = Object.keys(SYSTEMS).filter((k) => !s.fail[k] && (k !== 'zbrane' || s.roles.has('gunner')) && (k !== 'radar' || s.roles.has('radar')));
      const holders = s.players.filter((pl) => pl.role !== 'engineer');
      if (free.length && Object.keys(s.fail).length < 2 && holders.length) {
        const sys = pick(free);
        const holder = pick(holders);
        s.fail[sys] = { code: Array.from({ length: 4 }, () => Math.floor(Math.random() * SYMBOLS.length)), holder: holder.id };
        alert(s, `PORUCHA: ${SYSTEMS[sys]}! Kód opravy má ${holder.name}.`, 5);
      }
    }
  }

  function step(s, dt) {
    if (s.over) return;
    s.t += dt;
    const sp = speedOf(s);
    s.dist += sp * dt;

    // řízení
    const inv = s.fail.motory ? -0.7 : 1;
    s.vx += s.steer * inv * (60 + s.power.motory * 20) * dt;
    s.vx *= Math.exp(-3 * dt);
    const vmax = 30 + s.power.motory * 8;
    s.vx = clamp(s.vx, -vmax, vmax);
    s.x += s.vx * dt;
    if (s.x < 4 || s.x > 96) { s.x = clamp(s.x, 4, 96); s.vx = 0; }

    // štít
    const sm = shieldMax(s);
    s.shield = Math.min(sm, s.shield + (1.5 + s.power.stity * 1.5) * dt * (sm > 0 ? 1 : 0));
    if (s.shield > sm) s.shield = sm;

    // neopravené poruchy pomalu ničí trup
    damage(s, Object.keys(s.fail).length * 0.5 * dt, true);
    if (s.over) return;

    s.cd = Math.max(0, s.cd - dt);
    spawn(s, dt);

    for (const o of s.objs) {
      if (o.k === 'drone') {
        o.y += (o.ty - o.y) * Math.min(1, dt * 1.2);
        o.x += clamp(s.x - o.x, -8 * dt, 8 * dt);
        if (s.t > o.fireT) {
          o.fireT = s.t + rnd(2.2, 3.2);
          const dx = s.x - o.x, dy = -o.y, l = Math.hypot(dx, dy) || 1;
          s.ebul.push({ x: o.x, y: o.y - 3, vx: (dx / l) * 32, vy: (dy / l) * 32 });
        }
      } else o.y -= sp * dt;
      if (Math.hypot(o.x - s.x, o.y) < o.r + 3) {
        o.dead = true;
        if (o.k === 'cry') { s.stats.crystals++; s.hull = Math.min(100, s.hull + 8); alert(s, '+ Energetický krystal'); boom(s, o.x, o.y, 6, '#5be38b'); }
        else {
          const dmg = { ast: 12 + o.r * 2, mine: 35, drone: 25 }[o.k];
          damage(s, dmg);
          boom(s, o.x, o.y, o.k === 'mine' ? 16 : 9, o.k === 'mine' ? '#ff5a6b' : '#ffc04d');
          if (o.k === 'mine') alert(s, 'MINA! Kde byl radar?');
        }
      }
    }

    for (const b of s.ebul) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.hypot(b.x - s.x, b.y) < 3.5) { b.dead = true; damage(s, 8); boom(s, b.x, b.y, 4, '#ff5a6b'); }
      if (b.y < -20 || b.y > 140 || b.x < -5 || b.x > 105) b.dead = true;
    }

    for (const sh of s.shots) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.life -= dt;
      if (sh.life <= 0) sh.dead = true;
      for (const o of s.objs) {
        if (o.dead || o.k === 'cry' || sh.dead) continue;
        if (Math.hypot(o.x - sh.x, o.y - sh.y) < o.r + 1) {
          sh.dead = true;
          if (--o.hp <= 0 || o.k === 'ast') {
            o.dead = true;
            boom(s, o.x, o.y, o.r * 2, '#ffc04d');
            if (o.k === 'drone') { s.stats.drones++; alert(s, 'Dron sestřelen!'); }
            if (o.k === 'ast') s.stats.asteroids++;
          }
        }
      }
    }

    for (const f of s.fx) f.t += dt;
    s.objs = s.objs.filter((o) => !o.dead && o.y > -20);
    s.ebul = s.ebul.filter((b) => !b.dead);
    s.shots = s.shots.filter((b) => !b.dead);
    s.fx = s.fx.filter((f) => f.t < 0.6);
    s.alerts = s.alerts.filter((a) => a.until > s.t);
  }

  // vstupy z mobilů
  function input(s, pl, m) {
    if (s.over) return;
    const r = pl.role;
    if (m.t === 'steer' && r === 'pilot') s.steer = clamp(Number(m.v) || 0, -1, 1);
    if (m.t === 'aim' && r === 'gunner') s.turret = clamp(Number(m.a) || 0, -80, 80);
    if (m.t === 'fire' && r === 'gunner') {
      if (s.fail.zbrane || s.power.zbrane === 0 || s.cd > 0) return;
      s.cd = 1.8 - s.power.zbrane * 0.35;
      const a = (s.turret * Math.PI) / 180;
      s.shots.push({ x: s.x, y: 3, vx: Math.sin(a) * 90, vy: Math.cos(a) * 90, life: 1.6 });
    }
    if (m.t === 'power' && r === 'engineer' && s.power[m.sys] !== undefined) {
      const used = s.power.motory + s.power.stity + s.power.zbrane;
      const d = m.d > 0 ? 1 : -1;
      if (m.sys === 'zbrane' && !s.roles.has('gunner')) return;
      if (d > 0 && (used >= 6 || s.power[m.sys] >= 4)) return;
      if (d < 0 && s.power[m.sys] <= 0) return;
      s.power[m.sys] += d;
    }
    if (m.t === 'repair' && r === 'engineer' && s.fail[m.sys]) {
      const ok = Array.isArray(m.code) && m.code.join() === s.fail[m.sys].code.join();
      if (ok) { delete s.fail[m.sys]; s.stats.fixes++; alert(s, `${SYSTEMS[m.sys]} opraveny.`); }
      else { damage(s, 3); alert(s, `Špatný kód pro ${SYSTEMS[m.sys]}!`); }
    }
  }

  // co uvidí konkrétní mobil
  function viewFor(s, pl) {
    const v = {
      hull: Math.round(s.hull), shield: Math.round(s.shield), shieldMax: shieldMax(s), hitT: s.hitT, t: s.t,
      fails: Object.keys(s.fail),
      codes: Object.entries(s.fail).filter(([, f]) => f.holder === pl.id).map(([sys, f]) => ({ sys, code: f.code })),
    };
    if (pl.role === 'pilot') { v.speed = speedOf(s); v.unstable = !!s.fail.motory; }
    if (pl.role === 'radar') {
      v.noisy = !!s.fail.radar;
      const range = v.noisy ? 35 : RADAR_Y;
      v.shipX = Math.round(s.x * 10) / 10;
      v.objs = s.objs.filter((o) => o.y < range && o.y > -12).map((o) => [KINDS.indexOf(o.k), Math.round(o.x), Math.round(o.y), Math.round(o.r * 10) / 10]);
    }
    if (pl.role === 'engineer') { v.power = s.power; v.hasGuns = s.roles.has('gunner'); }
    if (pl.role === 'gunner') { v.turret = s.turret; v.ready = !s.fail.zbrane && s.power.zbrane > 0 && s.cd <= 0; v.jam = !!s.fail.zbrane; v.nopower = s.power.zbrane === 0; }
    if (pl.role === 'captain') { v.dist = Math.floor(s.dist / 10); v.stats = s.stats; v.power = s.power; }
    return v;
  }

  // ---------- vykreslení na tablet ----------
  function render(ctx, s, w, h) {
    const sc = Math.min(h / 140, w / 100), fw = 100 * sc, ox = (w - fw) / 2;
    const X = (x) => ox + x * sc, Y = (y) => h - (y + 15) * sc;
    ctx.fillStyle = '#02040a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#05070f'; ctx.fillRect(ox, 0, fw, h);

    // hvězdy
    for (const st of s.stars) {
      const y = (st.y * h + s.dist * sc * st.z * 0.6) % h;
      ctx.fillStyle = `rgba(200,220,255,${0.25 + st.z * 0.5})`;
      ctx.fillRect(ox + st.x * fw, y, st.z * 2, st.z * 2);
    }

    // objekty (miny hlavní obrazovka nevidí, ostatní jen do mlhy; drony svítí)
    for (const o of s.objs) {
      if (o.k === 'mine') continue;
      if (o.k !== 'drone' && o.y > FOG_Y + 6) continue;
      const x = X(o.x), y = Y(o.y), r = o.r * sc;
      if (o.k === 'ast') {
        ctx.fillStyle = '#6b6f7e'; ctx.strokeStyle = '#a3a8ba'; ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, rr = r * (0.8 + ((i * 37 + Math.round(o.r * 10)) % 5) * 0.06); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (o.k === 'cry') {
        ctx.fillStyle = '#5be38b'; ctx.shadowColor = '#5be38b'; ctx.shadowBlur = 14;
        ctx.beginPath(); ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r * 1.3); ctx.lineTo(x - r, y); ctx.fill();
        ctx.shadowBlur = 0;
      } else if (o.k === 'drone') {
        ctx.fillStyle = '#ff5a6b'; ctx.shadowColor = '#ff5a6b'; ctx.shadowBlur = 16;
        ctx.beginPath(); ctx.moveTo(x, y + r); ctx.lineTo(x + r * 1.3, y - r * 0.6); ctx.lineTo(x - r * 1.3, y - r * 0.6); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    // mlhovina nad dohledem obrazovky
    const g = ctx.createLinearGradient(0, Y(FOG_Y - 4), 0, Y(FOG_Y + 14));
    g.addColorStop(0, 'rgba(40,20,70,0)'); g.addColorStop(1, 'rgba(40,20,70,0.93)');
    ctx.fillStyle = g; ctx.fillRect(ox, 0, fw, Y(FOG_Y - 4));
    ctx.fillStyle = 'rgba(200,170,255,.55)'; ctx.font = `${Math.round(sc * 3)}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText('MLHOVINA – senzory slepé, ptejte se radaru', ox + fw / 2, Y(FOG_Y + 25));

    // drony přes mlhu znovu (svítí)
    for (const o of s.objs) if (o.k === 'drone' && o.y > FOG_Y) {
      const x = X(o.x), y = Y(o.y), r = o.r * sc;
      ctx.fillStyle = '#ff5a6b'; ctx.beginPath(); ctx.moveTo(x, y + r); ctx.lineTo(x + r * 1.3, y - r * 0.6); ctx.lineTo(x - r * 1.3, y - r * 0.6); ctx.fill();
    }

    // střely
    ctx.fillStyle = '#4fd1ff';
    for (const b of s.shots) { ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), sc * 0.8, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ff5a6b';
    for (const b of s.ebul) { ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), sc * 0.9, 0, 7); ctx.fill(); }

    // loď
    const sx = X(s.x), sy = Y(0), k = sc;
    if (s.roles.has('gunner')) {
      const a = (s.turret * Math.PI) / 180;
      ctx.strokeStyle = s.fail.zbrane ? '#ff5a6b' : '#4fd1ff'; ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.sin(a) * 30 * k, sy - Math.cos(a) * 30 * k); ctx.stroke(); ctx.setLineDash([]);
    }
    const flash = s.t - s.hitT < 0.25;
    ctx.fillStyle = flash ? '#ff5a6b' : '#d8e4ff';
    ctx.beginPath(); ctx.moveTo(sx, sy - 4 * k); ctx.lineTo(sx + 3 * k, sy + 3 * k); ctx.lineTo(sx, sy + 1.6 * k); ctx.lineTo(sx - 3 * k, sy + 3 * k); ctx.fill();
    ctx.fillStyle = s.fail.motory ? '#ff5a6b' : '#ffc04d';
    ctx.fillRect(sx - 1.2 * k, sy + 2.4 * k, 2.4 * k, (1 + Math.random() * 2) * k);
    if (s.shield > 0) {
      ctx.strokeStyle = `rgba(79,209,255,${0.15 + 0.6 * (s.shield / 48)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, 6 * k, 0, 7); ctx.stroke();
    }

    // výbuchy
    for (const f of s.fx) {
      ctx.strokeStyle = f.color; ctx.globalAlpha = 1 - f.t / 0.6; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), (f.r * sc * f.t) / 0.6 + 4, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // okraje pole
    ctx.strokeStyle = '#1f2b45'; ctx.lineWidth = 2; ctx.strokeRect(ox, -2, fw, h + 4);
  }

  return { create, step, input, viewFor, render };
})();
