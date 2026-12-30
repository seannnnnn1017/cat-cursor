/* 玩具：積木塔（真的 3D 剛體物理）和老鼠車。網頁和桌面 app 共用這一份。
   座標：X 往右、Y 往觀眾、Z 往上，單位是螢幕像素；畫面上 = (X, Y * ST - Z * CT)，和貓同一個視角。 */
(() => {
  'use strict';
  const { sin, cos, abs, min, max, sqrt, atan2, exp, PI, sign } = Math, hypot = (a, b = 0, c = 0, d = 0) => sqrt(a * a + b * b + c * c + d * d), ST = sin(.36), CT = cos(.36), RIM = '#f7f7f2', GOLD = '#e2b54e';
  const clamp = (v, a, b) => max(a, min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, rand = (a, b) => a + Math.random() * (b - a);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const VIEW = [0, CT, ST]; // 從物體指向觀眾

  /* ---------- 剛體物理：盒子對盒子、盒子對地面、盒子對會動的球（貓、毛線球） ---------- */
  const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  const qnorm = q => { const l = hypot(...q) || 1; return q.map(v => v / l); }, qz = a => [cos(a / 2), 0, 0, sin(a / 2)];
  const slerp = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; return qnorm(a.map((v, i) => lerp(v, b[i] * s, t))); };
  // 三個軸在世界座標的方向
  const axes = ([w, x, y, z]) => [[1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]];
  const body = (h, p, q, m = 1) => ({ h, p: p.slice(), q: q.slice(), v: [0, 0, 0], w: [0, 0, 0], im: 1 / m, ii: [3 / (m * (h[1] ** 2 + h[2] ** 2)), 3 / (m * (h[0] ** 2 + h[2] ** 2)), 3 / (m * (h[0] ** 2 + h[1] ** 2))], A: axes(q), r: hypot(...h) });
  const spin = (b, v) => { const o = [0, 0, 0]; for (let i = 0; i < 3; i++) { const a = b.A[i], k = dot(a, v) * b.ii[i]; o[0] += a[0] * k; o[1] += a[1] * k; o[2] += a[2] * k; } return o; };
  const velAt = (b, r) => [b.v[0] + b.w[1] * r[2] - b.w[2] * r[1], b.v[1] + b.w[2] * r[0] - b.w[0] * r[2], b.v[2] + b.w[0] * r[1] - b.w[1] * r[0]];
  const kick = (b, r, n, j) => { const k = j * b.im; b.v[0] += n[0] * k; b.v[1] += n[1] * k; b.v[2] += n[2] * k; const t = spin(b, cross(r, n)); b.w[0] += t[0] * j; b.w[1] += t[1] * j; b.w[2] += t[2] * j; };

  function boxbox(a, b, out) { // 分離軸找接觸面，再把面裁切出接觸點；n 由 a 指向 b
    const d = sub(b.p, a.p); if (dot(d, d) > (a.r + b.r) ** 2) return;
    let best = 1e9, n = null, kind = 0, ia = 0, ib = 0;
    const ext = (o, x) => o.h[0] * abs(dot(o.A[0], x)) + o.h[1] * abs(dot(o.A[1], x)) + o.h[2] * abs(dot(o.A[2], x));
    for (let i = 0; i < 6; i++) { const x = i < 3 ? a.A[i] : b.A[i - 3], s = dot(d, x), o = ext(a, x) + ext(b, x) - abs(s); if (o < 0) return; if (o < best - .02) { best = o; kind = i < 3 ? 1 : 2; n = s < 0 ? x.map(v => -v) : x; } }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let x = cross(a.A[i], b.A[j]); const l = hypot(...x); if (l < .05) continue; x = x.map(v => v / l);
      const s = dot(d, x), o = ext(a, x) + ext(b, x) - abs(s); if (o < 0) return; if (o < best * .9 - .1) { best = o; kind = 3; ia = i; ib = j; n = s < 0 ? x.map(v => -v) : x; }
    }
    if (kind === 3) {
      const pa = a.p.slice(), pb = b.p.slice(); for (let i = 0; i < 3; i++) { if (i !== ia) { const k = (dot(a.A[i], n) > 0 ? 1 : -1) * a.h[i]; for (let c = 0; c < 3; c++) pa[c] += a.A[i][c] * k; } if (i !== ib) { const k = (dot(b.A[i], n) > 0 ? -1 : 1) * b.h[i]; for (let c = 0; c < 3; c++) pb[c] += b.A[i][c] * k; } }
      const u = a.A[ia], v = b.A[ib], w = sub(pb, pa), uv = dot(u, v), den = 1 - uv * uv; if (den < 1e-4) return;
      const s = (dot(w, u) - uv * dot(w, v)) / den, t = (uv * dot(w, u) - dot(w, v)) / den; out(n, [0, 1, 2].map(c => (pa[c] + u[c] * s + pb[c] + v[c] * t) / 2), best); return;
    }
    const R = kind === 1 ? a : b, I = kind === 1 ? b : a, rn = kind === 1 ? n : n.map(v => -v);
    let k = 0, m = 0, f = 0; for (let i = 0; i < 3; i++) { const v = dot(I.A[i], rn); if (abs(v) > m) { m = abs(v); k = i; f = v > 0 ? -1 : 1; } }
    const [e, g] = [(k + 1) % 3, (k + 2) % 3]; let poly = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]) => [0, 1, 2].map(c => I.p[c] + I.A[k][c] * f * I.h[k] + I.A[e][c] * p * I.h[e] + I.A[g][c] * q * I.h[g]));
    let ri = 0, rm = 0; for (let i = 0; i < 3; i++) { const v = abs(dot(R.A[i], rn)); if (v > rm) { rm = v; ri = i; } }
    for (let i = 0; i < 3; i++) if (i !== ri) for (const s of [1, -1]) {
      const x = R.A[i], dist = p => s * (dot(p, x) - dot(R.p, x)) - R.h[i], next = [];
      for (let j = 0; j < poly.length; j++) { const p = poly[j], q = poly[(j + 1) % poly.length], u = dist(p), v = dist(q); if (u <= 0) next.push(p); if (u * v < 0) { const t = u / (u - v); next.push([0, 1, 2].map(c => lerp(p[c], q[c], t))); } }
      poly = next; if (!poly.length) return;
    }
    const top = dot(R.p, rn) + R.h[ri]; for (const p of poly) { const dep = top - dot(p, rn); if (dep > -.25) out(n, [0, 1, 2].map(c => p[c] + rn[c] * dep / 2), dep); }
  }

  class World {
    constructor(list = []) { this.b = list; this.old = new Map(); this.pen = [-1e4, -1e4, 1e4, 1e4]; this.balls = []; this.calm = 0; this.asleep = false; this.age = 0; this.knock = 0; this.hits = 0; this.soft = false; }
    wake() { this.asleep = false; this.calm = 0; }
    step(h) {
      const B = this.b, C = [], G = 1700, tired = 1 + max(0, this.age - 4) * .8; this.age += h; this.hits = 0;
      for (const b of B) { b.v[2] -= G * h; const k = exp(-h * .25 * tired), r = exp(-h * 1.1 * tired); for (let i = 0; i < 3; i++) { b.v[i] *= k; b.w[i] = clamp(b.w[i] * r, -30, 30); } }
      const add = (a, b, key, n, p, dep, kv, mu = .5, slop = .12) => {
        const c = { a, b, key, n, p, kv, mu, jn: 0, jt: 0, js: 0, ra: a && sub(p, a.p), rb: sub(p, b.p) };
        c.t = abs(n[2]) < .8 ? cross(n, [0, 0, 1]) : cross(n, [1, 0, 0]); const l = hypot(...c.t); c.t = c.t.map(v => v / l); c.s = cross(n, c.t);
        const mass = d => { let m = b.im + dot(cross(spin(b, cross(c.rb, d)), c.rb), d); if (a) m += a.im + dot(cross(spin(a, cross(c.ra, d)), c.ra), d); return 1 / m; }; c.mn = mass(c.n); c.mt = mass(c.t); c.ms = mass(c.s);
        const vn = dot(c.n, this.rel(c)); c.bias = min(kv ? (this.soft ? 45 : 260) : 120, max(0, dep - slop) * .18 / h) - min(0, dep) * 0; if (dep < 0) c.bias = dep / h; if (vn < -70) { c.bias = max(c.bias, -vn * (kv ? .15 : .22)); if (!kv) this.hits = max(this.hits, -vn); }
        for (const o of this.old.get(key) || []) if (abs(o.p[0] - p[0]) + abs(o.p[1] - p[1]) + abs(o.p[2] - p[2]) < 2.5 && dot(o.n, n) > .95) { c.jn = o.jn * .9; c.jt = dot(o.t, c.t) * o.jt * .9 + dot(o.s, c.t) * o.js * .9; c.js = dot(o.t, c.s) * o.jt * .9 + dot(o.s, c.s) * o.js * .9; o.p = [1e9, 0, 0]; break; }
        C.push(c);
      };
      for (let i = 0; i < B.length; i++) {
        const b = B[i];
        if (b.p[2] < b.r + 1) for (let k = 0; k < 8; k++) { const p = [0, 1, 2].map(c => b.p[c] + b.A[0][c] * b.h[0] * (k & 1 ? 1 : -1) + b.A[1][c] * b.h[1] * (k & 2 ? 1 : -1) + b.A[2][c] * b.h[2] * (k & 4 ? 1 : -1)); if (p[2] < .25) add(null, b, i, [0, 0, 1], p, -p[2]); }
        for (let j = i + 1; j < B.length; j++) boxbox(b, B[j], (n, p, d) => add(b, B[j], (i + 1) * 100 + j, n, p, d));
        for (const [k, s] of this.balls.entries()) {
          const d = sub(s.p, b.p); if (dot(d, d) > (s.r + b.r) ** 2) continue; const q = b.p.slice(); let inside = true;
          for (let c = 0; c < 3; c++) { const u = dot(d, b.A[c]), v = clamp(u, -b.h[c], b.h[c]); if (u !== v) inside = false; for (let e = 0; e < 3; e++) q[e] += b.A[c][e] * v; }
          let n = inside ? sub(b.p, s.p) : sub(q, s.p); const l = hypot(...n) || 1; if (!inside && l > s.r) continue; n = n.map(v => v / l); add(null, b, -(i * 10 + k + 1), n, q, inside ? 4 : s.r - l, s.v, .04, .5);
        }
        const [l, t, r, u] = this.pen; for (const [c, lo, hi] of [[0, l, r], [1, t, u]]) { if (b.p[c] < lo && b.v[c] < 0) { b.p[c] = lo; b.v[c] *= -.4; } if (b.p[c] > hi && b.v[c] > 0) { b.p[c] = hi; b.v[c] *= -.4; } }
      }
      const both = (c, d, j) => { kick(c.b, c.rb, d, j); if (c.a) kick(c.a, c.ra, d, -j); };
      for (const c of C) { if (c.jn) both(c, c.n, c.jn); if (c.jt) both(c, c.t, c.jt); if (c.js) both(c, c.s, c.js); }
      for (let it = 0; it < 12; it++) for (const c of C) {
        const cap = c.mu * c.jn; let j = clamp(c.jt - c.mt * dot(c.t, this.rel(c)), -cap, cap); both(c, c.t, j - c.jt); c.jt = j;
        j = clamp(c.js - c.ms * dot(c.s, this.rel(c)), -cap, cap); both(c, c.s, j - c.js); c.js = j;
        j = max(0, c.jn - c.mn * (dot(c.n, this.rel(c)) - c.bias)); both(c, c.n, j - c.jn); c.jn = j;
      }
      this.old.clear(); for (const c of C) { const l = this.old.get(c.key); l ? l.push(c) : this.old.set(c.key, [c]); }
      let top = 0;
      for (const b of B) {
        const v = hypot(...b.v); if (v > 1500) b.v = b.v.map(x => x * 1500 / v); for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * h;
        const w = b.w, d = qmul([0, w[0], w[1], w[2]], b.q); b.q = qnorm(b.q.map((x, i) => x + d[i] * h / 2)); b.A = axes(b.q); top = max(top, hypot(...b.v), hypot(...b.w) * 12);
      }
      this.calm = top < 14 ? this.calm + h : 0; if (this.calm > .3) { this.asleep = true; this.old.clear(); for (const b of B) { b.v = [0, 0, 0]; b.w = [0, 0, 0]; } }
    }
    rel(c) { const v = velAt(c.b, c.rb), u = c.a ? velAt(c.a, c.ra) : c.kv || [0, 0, 0]; return [v[0] - u[0], v[1] - u[1], v[2] - u[2]]; }
  }

  // 動物在物理世界裡的樣子：幾顆會動的球。跑得快時往上帶一點，積木才會飛起來；倒在地上的只會被腳撥開
  function shapeOf(o) { // x, y：地面位置；h：朝向；s：大小；vx, vy：地面速度；long：身體加長多少；up：站得多高 0～1
    const c = cos(o.h), n = sin(o.h), sp = hypot(o.vx, o.vy), k = min(1, (o.top || 900) / (sp || 1)), L = (o.long || 0), up = o.up ?? 1; let v = [o.vx * k, o.vy * k, max(0, min(sp, 900) - 320) * .42]; if (o.soft) v = v.map(u => u * (o.soft > 1 && sp > 500 ? .5 : .25)); // 已經撞倒了：積木只會從身上滑落，不會被整堆推著走
    const at = (a, b, z, r) => ({ p: [o.x + (c * a + n * b) * o.s, o.y + (n * a - c * b) * o.s, z * o.s], r: r * o.s, v });
    const feet = [at(16 + L * 6, 10, 6, 5), at(16 + L * 6, -10, 6, 5), at(-19 - L * 20, 10, 6, 5), at(-19 - L * 20, -10, 6, 5)];
    if (o.ball) return [at(0, 0, 22, 21)]; if (o.soft > 1) return sp > 200 ? feet.slice(0, 2) : []; // 倒了一陣子：慢慢走就跨過去，跑過去才會踢開
    return [at(12 + L * 7, 0, lerp(16, 31, up), 14), at(-17 - L * 21, 0, lerp(15, 31, up), 14), at(24 + L * 8, 0, lerp(24, 56, up), 18), ...(L ? [at(-5 - L * 6, 0, lerp(15, 31, up), 13)] : []), ...feet];
  }

  /* ---------- 積木塔長什麼樣 ---------- */
  const LAYERS = 9, HX = 21, HY = 7, HZ = 4.7, YAW = .62, TALL = LAYERS * HZ * 2, POKE = { 5: 9, 11: -8, 15: 10, 19: -7, 22: 6 };
  const WOOD = [[250, 219, 166], [245, 207, 150], [253, 228, 184]];
  const HOME = []; // 每塊積木相對塔底的位置、方向
  for (let i = LAYERS - 1, n = 1; i >= 0; i--) for (let j = -1; j <= 1; j++, n++) { const a = YAW + (i % 2) * PI / 2, o = POKE[n] || 0; HOME.push({ h: [HX, HY - .12, HZ], p: [cos(a) * o + sin(a) * j * HY * 2, sin(a) * o - cos(a) * j * HY * 2, HZ + i * HZ * 2], q: qz(a), n: '' + n, layer: i, tone: WOOD[(n * 7 + i) % 3], m: 1 }); }
  for (const [k, x] of [[0, -8], [1, 5]]) HOME.push({ h: [4.4, 4.4, 4.4], p: [x, 3 - k * 7, TALL + 4.4], q: qz(k ? .3 : 1), n: '123'[k + 1], layer: LAYERS, tone: [250, 232, 200], m: .3, dice: true });
  const build = (x, y) => HOME.map(o => body(o.h, [x + o.p[0], y + o.p[1], o.p[2]], o.q, o.m));

  // 誰擋住誰：找一個能分開兩塊的面，面朝觀眾那側的在前面
  function order(list) {
    const n = list.length, front = list.map(() => []), box = list.map(b => { const e = [0, 1, 2].map(c => abs(b.A[0][c]) * b.h[0] + abs(b.A[1][c]) * b.h[1] + abs(b.A[2][c]) * b.h[2]), y = b.p[1] * ST - b.p[2] * CT, r = e[1] * ST + e[2] * CT; return [b.p[0] - e[0], y - r, b.p[0] + e[0], y + r]; });
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const s = box[i], t = box[j]; if (s[0] > t[2] || t[0] > s[2] || s[1] > t[3] || t[1] > s[3]) continue;
      const a = list[i], b = list[j], d = sub(b.p, a.p); let best = -1e9, w = 0;
      for (let k = 0; k < 6; k++) { const x = k < 3 ? a.A[k] : b.A[k - 3], v = dot(x, VIEW); if (abs(v) < .03) continue; let r = 0; for (let c = 0; c < 3; c++) r += a.h[c] * abs(dot(a.A[c], x)) + b.h[c] * abs(dot(b.A[c], x)); const u = dot(d, x), gap = abs(u) - r; if (gap > best) { best = gap; w = sign(u) * v; } }
      if (w > 0) front[j].push(i); else front[i].push(j);
    }
    const out = [], seen = new Uint8Array(n), go = i => { if (seen[i]) return; seen[i] = 1; front[i].forEach(go); out.push(i); };
    list.map((b, i) => [dot(b.p, VIEW), i]).sort((a, b) => a[0] - b[0]).forEach(v => go(v[1])); return out;
  }
  const flat = p => [p[0], p[1] * ST - p[2] * CT];
  function faces(b) { // 看得到的面，畫面座標
    const out = []; for (let i = 0; i < 3; i++) { const a = b.A[i], v = dot(a, VIEW), s = v > 0 ? 1 : -1; if (abs(v) < .015) continue; const e = (i + 1) % 3, g = (i + 2) % 3, at = (p, q) => flat([0, 1, 2].map(c => b.p[c] + a[c] * s * b.h[i] + b.A[e][c] * p * b.h[e] + b.A[g][c] * q * b.h[g])); out.push({ i, s, n: a.map(x => x * s), pts: [at(1, 1), at(-1, 1), at(-1, -1), at(1, -1)] }); } return out;
  }
  const inside = (pts, x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], v = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (v) { if (s && sign(v) !== s) return false; s = sign(v); } } return true; };
  const quad = (c, p) => { c.beginPath(); c.moveTo(...p[0]); for (let i = 1; i < 4; i++) c.lineTo(...p[i]); c.closePath(); };
  function drawBlocks(c, list, info) {
    const all = order(list).map(i => [list[i], info[i], faces(list[i])]); c.lineJoin = 'round';
    c.strokeStyle = RIM; c.lineWidth = 6.4; for (const [, , f] of all) for (const { pts } of f) { quad(c, pts); c.stroke(); }
    for (const [b, o, f] of all) for (const { i, s, n, pts } of f) {
      const l = .8 + .23 * max(0, dot(n, [-.38, .32, .87])) + (i ? 0 : -.06), col = o.tone.map((v, k) => min(255, v * (l - (1 - l) * k * .35)) | 0); quad(c, pts); c.fillStyle = `rgb(${col})`; c.fill(); c.strokeStyle = 'rgba(150,98,46,.55)'; c.lineWidth = .8; c.stroke();
      if (i === 0 || o.dice) { // 木頭端面的號碼
        const e = o.dice && i === 2 ? 0 : i === 1 ? 0 : 1, u = b.A[e].map(v => v * (i === 1 ? s : -s)), up = i === 2 ? b.A[1] : b.A[2], m = [0, 1, 2].map(k => b.p[k] + b.A[i][k] * s * b.h[i]), p = flat(m), U = flat(u), V = flat(up); if (abs(U[0] * V[1] - U[1] * V[0]) < .22) continue;
        c.save(); c.transform(U[0], U[1], -V[0], -V[1], p[0], p[1]); c.fillStyle = '#7d5730'; c.font = '600 7px ui-rounded,system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.n, 0, .4); c.restore();
      }
    }
  }
  function star(c, x, y, r, a = 0) { c.beginPath(); for (let i = 0; i < 8; i++) { const t = a + i * PI / 4, q = i % 2 ? r * .36 : r; c.lineTo(x + cos(t) * q, y + sin(t) * q); } c.closePath(); c.lineJoin = 'round'; c.strokeStyle = RIM; c.lineWidth = 2.6; c.stroke(); c.fillStyle = GOLD; c.fill(); }
  function shade(c, x, y, r, al) { c.save(); c.translate(x, y); c.scale(1, .42); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(0,0,0,${al * 1.5})`); g.addColorStop(.5, `rgba(0,0,0,${al})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.restore(); }

  /* ---------- 老鼠車長什麼樣 ---------- */
  const MOUSE = .9;
  function drawMouse(c, m, t) { // 原點在地面
    c.save(); c.scale(MOUSE, MOUSE);
    const ch = cos(m.h), sh = sin(m.h), at = (x, y, z) => { const X = ch * x + sh * y, Y = sh * x - ch * y; return [X, Y * ST - z * CT, Y * CT + z * ST]; };
    const fur = '#9a9ca3', dark = '#5c5e66', pink = '#eeb0ad', parts = [], bump = m.v > 20 ? sin(t * 34) * .5 : 0;
    const disc = (p, r, col, k = 0) => parts.push({ d: p[2] + k, draw(g, one) { c.beginPath(); c.arc(p[0], p[1], r + g, 0, 7); c.fillStyle = one || col; c.fill(); } });
    for (const x of [-10, 11]) for (const s of [1, -1]) { // 輪子
      const o = at(x, 9.5 * s, 5.2), u = at(1, 0, 0), w = at(0, 0, 1); parts.push({ d: o[2] + (s * -ch > 0 ? 6 : -9), draw(g, one) { const r = 5.2 + g; c.save(); c.translate(o[0], o[1]); c.beginPath(); for (let i = 0; i < 18; i++) { const a = i / 9 * PI; c.lineTo((u[0] * cos(a)) * r, (u[1] * cos(a) + w[1] * sin(a)) * r); } c.closePath(); c.lineWidth = 3.4; c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = one || dark; c.fill(); c.stroke(); if (!one && s * -ch > .1) { c.beginPath(); c.arc(0, 0, 1.7, 0, 7); c.fillStyle = GOLD; c.fill(); } c.restore(); } });
    }
    const chain = [[-12, 13.5, 9.6], [-3, 15, 11.6], [7, 13, 9.4], [16.5, 9.6, 4.6]].map(([x, z, r]) => [at(x, 0, z + bump), r]);
    parts.push({ d: chain[1][0][2], draw(g, one) { c.fillStyle = one || fur; for (let i = 0; i < 4; i++) { const [p, r0] = chain[i], r = r0 + g; c.beginPath(); c.arc(p[0], p[1], r, 0, 7); c.fill(); if (i) { const [q, s0] = chain[i - 1], s = s0 + g, l = hypot(p[0] - q[0], p[1] - q[1]); if (l > .5) { const x = -(p[1] - q[1]) / l, y = (p[0] - q[0]) / l; c.beginPath(); c.moveTo(q[0] + x * s, q[1] + y * s); c.lineTo(p[0] + x * r, p[1] + y * r); c.lineTo(p[0] - x * r, p[1] - y * r); c.lineTo(q[0] - x * s, q[1] - y * s); c.fill(); } } } } });
    parts.push({ d: at(-22, 0, 10)[2] - 3, draw(g, one) { c.beginPath(); for (let i = 0; i <= 8; i++) { const p = at(-20 - i * 2.4, sin(t * 7 + i * .7) * i * .5, 9 + i * i * .13); c.lineTo(p[0], p[1]); } c.lineCap = c.lineJoin = 'round'; c.strokeStyle = one || pink; c.lineWidth = 2.6 + g * 2; c.stroke(); } });
    for (const s of [1, -1]) { const e = at(1, 9.6 * s, 27 + bump); disc(e, 7.4, fur, 2); if (sh > -.35) parts.push({ d: e[2] + 2.5, draw(g, one) { if (one) return; c.beginPath(); c.ellipse(e[0] + ch * .9, e[1] + .6, 4.6, 4.8, 0, 0, 7); c.fillStyle = pink; c.fill(); } }); }
    { const a = at(-7, 0, 26 + bump), b = at(-7, 0, 32 + bump), w = cos(m.key || 0); parts.push({ d: a[2] + 3, draw(g, one) { c.lineCap = 'round'; c.strokeStyle = one || '#b98a2c'; c.lineWidth = 2.2 + g * 2; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); for (const s of [1, -1]) { c.beginPath(); c.ellipse(b[0] + s * 4 * w, b[1] - 2.4, max(1.2, abs(w) * 4) + g, 3.6 + g, 0, 0, 7); c.fillStyle = one || GOLD; c.fill(); if (!one && abs(w) > .4) { c.beginPath(); c.arc(b[0] + s * 4 * w, b[1] - 2.4, 1.2, 0, 7); c.fillStyle = '#a87b1f'; c.fill(); } } } }); }
    disc(at(21, 0, 9.8 + bump), 2.5, '#d9777a', 5);
    for (const s of [1, -1]) { const e = at(12.5, 6.4 * s, 16 + bump); if (e[2] < chain[2][0][2] + 1.2) continue; parts.push({ d: e[2] + 9, draw(g, one) { if (one) return; if (m.dizzy) { c.strokeStyle = '#2b2b2b'; c.lineWidth = 1.2; c.beginPath(); for (let i = 0; i < 20; i++) { const a = i * .6 + t * 8, r = i * .16; c.lineTo(e[0] + cos(a) * r, e[1] + sin(a) * r); } c.stroke(); return; } c.beginPath(); c.arc(e[0], e[1], 2.7, 0, 7); c.fillStyle = '#26262a'; c.fill(); c.beginPath(); c.arc(e[0] - .8, e[1] - 1, .9, 0, 7); c.fillStyle = '#fff'; c.fill(); } }); }
    parts.sort((a, b) => a.d - b.d); for (const p of parts) p.draw(3, RIM); for (const p of parts) p.draw(0); c.restore();
  }

  /* ---------- 放進畫面 ---------- */
  // cur：貓游標；hand：滑鼠 {x, y, vx, vy, t}；pen()：玩具能待的範圍 [左, 上, 右, 下]；ball：毛線球的接口
  function start(o) {
    const { cur, hand, root } = o, on = { tower: true, mouse: true, ...o.on }, rate = min(2, window.devicePixelRatio || 1);
    const layer = z => {
      const el = document.createElement('canvas'), c = el.getContext('2d'); el.className = 'cat-toy'; el.setAttribute('aria-hidden', 'true'); el.style.cssText = `position:fixed;left:0;top:0;pointer-events:none;will-change:transform;${z ? 'z-index:' + z : ''}`; el.hidden = true; root.append(el); let W = 0, H = 0;
      let q = 1; const size = (w, h) => { W = w; H = h; q = min(rate, Math.sqrt(4.5e6 / (w * h || 1))); el.width = W * q; el.height = H * q; el.style.width = W + 'px'; el.style.height = H + 'px'; }; // 散得很開時，畫布最多 450 萬點，才不會吃掉一大塊記憶體
      return { el, c, hide(keep) { if (!keep && W * H > 9e4) size(0, 0); el.hidden = true; }, fit(x0, y0, x1, y1, keep) { // keep：積木還在飛，畫布先開大一點、不縮，才不會一直重建
        x0 = Math.floor(x0); y0 = Math.floor(y0); const w = x1 - x0, h = y1 - y0, up = v => Math.ceil(v / 64) * 64;
        if (w > W || h > H) size(up(max(W, w * (keep ? 1.3 : 1), keep ? 640 : 0)), up(max(H, h * (keep ? 1.3 : 1), keep ? 384 : 0))); else if (!keep && w * h < W * H * .3 && W * H > 3e4) size(up(w), up(h));
        el.hidden = false; el.style.transform = `translate3d(${x0}px,${y0}px,0)`; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, el.width, el.height); c.setTransform(q, 0, 0, q, -x0 * q, -y0 * q); return c;
      } };
    };
    const back = layer(), car = layer(), front = layer(2147483645), pen = () => o.pen(), clock = () => performance.now();
    const T = { x: 0, y: 0, st: 'up', s: [0, 0], sv: [0, 0], grace: true, W: null, t: 0, grab: -1, dirty: true, side: false, tap: -1e9, list: null };
    const M = { x: 0, y: 0, h: 1, th: 1, v: 0, st: 'run', t: 0, left: 3, turn: 0, sq: 1, sqv: 0, kx: 0, ky: 0, safe: 0, key: 0, dizzy: false, lift: 0, side: false };
    let pick = null, recent = null, till = 0; // 正在玩哪個玩具
    let held = null, right = { t: -1e9, what: null }, tokAt = 0, time = 0;
    const speed = () => clock() - hand.t > 70 ? 0 : hypot(hand.vx, hand.vy), stay = p => { const [l, t, r, b] = pen(); p.x = clamp(p.x, l + 30, r - 30); p.y = clamp(p.y, t + 40, b); };
    function place() { const [l, t, r, b] = pen(); if (T.st === 'up') { T.x = lerp(l, r, .2); T.y = lerp(t, b, .66); T.grace = T.dirty = true; } M.x = lerp(l, r, .5); M.y = lerp(t, b, .82); }
    let last = null, step = [0, 0]; // 動物這一格走了多少（地面座標）
    const steady = () => (held && held.what === 'tower') || (pick !== 'tower' && hit(hand.x, hand.y) === 'tower' && speed() < 260 && clock() - T.tap > 600); // 滑鼠停在塔上：讓你好好抓，不會被撞倒
    const toward = (s, x, y) => s.v[0] * (T.x - x) + s.v[1] * (T.y / ST - y) > -9 * hypot(s.v[0], s.v[1]);
    function sweep(S, dx, dy) { // 從現在的位置走 (dx, dy)，走到幾分之幾會碰到塔；跑再快也不會漏掉中間
      const n = Math.ceil(hypot(dx, dy) / 7); for (let i = 1; i <= n; i++) { const x = dx * i / n, y = dy * i / n; if (S.some(s => near({ p: [s.p[0] + x, s.p[1] + y, s.p[2]], r: s.r }, [T.x, T.y / ST], 21) && toward(s, s.p[0] + x, s.p[1] + y))) return (i - 1) / n; } return -1;
    }
    const figure = (b, vx, vy, soft, top) => shapeOf({ top, x: b.x, y: b.y / ST, h: b.h, s: b.s, vx, vy, long: b.long, up: b.up, ball: b.act === 'roll', soft });
    cur.wall = (dx, dy, dt) => { // 貓每走一步之前先問：前面有塔嗎
      if (!on.tower || held) return 1; dy /= ST; const L = hypot(dx, dy), plow = min(1, max(440, L / dt * .28) * dt / (L || 1)); if (L < .3) return 1;
      if (T.st === 'fall') {
        const t = T.slam ? (clock() - T.slam.at) / 1000 : 1, b = cur.body;
        if (t > .6 && T.t > .25 && L / dt > 900 && !b.away && T.W.b.filter(g => { const X = g.p[0] - b.x, Y = g.p[1] - b.y / ST, u = clamp((X * dx + Y * dy) / (L * L), 0, 1); return hypot(X - dx * u, Y - dy * u) < 24 * b.s + g.r; }).length > 3) { T.slam = { at: clock(), v: [dx / dt, dy / dt], again: true }; T.kick = T.t; T.W.wake(); T.W.age = 0; } // 倒下的積木堆，高速衝過去會再撞飛一次
        return t > .34 || T.slam.again ? 1 : min(1, (max(440, hypot(...T.slam.v) * .28) + 11000 * t * t) * dt / L);
      } // 撞上去會被擋慢一下，推開積木才衝得出去
      const b = cur.body; if (T.st !== 'up' || T.grace || b.away) return 1; const k = sweep(figure(b, dx / dt, dy / dt, 0), dx, dy); if (k < 0) return 1;
      if (steady() || L / dt < 55) return max(k, min(1, 5 / L));
      fall([dx / dt, dy / dt]); return max(k, plow);
    };
    place(); addEventListener('resize', () => { if (!held) { stay(T); stay(M); T.dirty = true; } });
    const tok = (n = 1) => { const t = clock(); if (t - tokAt < 38 || !cur.sound.wood) return; tokAt = t; cur.sound.wood(rand(.85, 1.25), clamp(n / 420, .15, 1)); };

    /* 積木塔 */
    function posed() { // 站著的樣子；s 是搖晃，越高的層歪得越多
      const [sx, sy] = T.s, l = hypot(sx, sy);
      return HOME.map(b => { const f = (b.p[2] / TALL) ** 1.5, k = 25 * f, n = sin(b.layer * 2.3) * l * 2.2, a = l * .3 * f, q = l > .003 ? qmul([cos(a / 2), -sy / l * sin(a / 2), sx / l * sin(a / 2), 0], b.q) : b.q; return body(b.h, [T.x + b.p[0] + sx * k + n, T.y / ST + b.p[1] + sy * k, b.p[2] - l * l * f * 4], q, b.m); });
    }
    function solids() { // 會撞到積木的東西：動物、貓掌、毛線球
      const out = [], b = cur.body; if (b && !held && !b.away) {
        const f = T.slam && clock() - T.slam.at < 100 ? T.slam.v : null; out.push(...(f ? figure(b, ...f, 0, 1500) : figure(b, b.vx, b.vy / ST, T.W ? T.W.soft : 0))); // 剛撞上的瞬間用撞擊前的速度
        if (/^(left|right|both)$/.test(b.act) && b.t > .07 && b.t < .2) { const aim = T.st === 'up' && clock() - T.tap < 700, X = T.x - b.x, Y = (T.y - b.y) / ST, D = hypot(X, Y) || 1, c = aim ? X / D : cos(b.h), s = aim ? Y / D : sin(b.h), p = b.act === 'both' ? 760 : 560, R = aim && D < 120 * b.s + 30 ? max(8, D - 20) : 40 * b.s; out.push({ p: [b.x + c * R, b.y / ST + s * R, aim ? 44 : 20 * b.s], r: 13 * b.s, v: [c * p, s * p, 60], paw: true }); }
      }
      const w = o.ball && o.ball.get(); if (w && hypot(w.vx, w.vy) > 40) out.push({ p: [w.x, w.y / ST, 24], r: 23, v: [w.vx, w.vy / ST, 40], ball: true }); return out;
    }
    const near = (s, p, r) => { const c = cos(YAW), n = sin(YAW), x = s.p[0] - p[0], y = s.p[1] - p[1]; return max(abs(c * x + n * y), abs(-n * x + c * y)) < r + s.r && s.p[2] - s.r < TALL; };
    function fall(v) { T.slam = v ? { at: clock(), v } : null; T.kick = 0; T.W = new World(posed()); T.st = 'fall'; T.t = 0; T.grab = -1; tok(300); T.dirty = true; if (pick === 'tower') till = clock() + rand(4500, 7000); }
    function fix(fast) { if (T.st === 'fix') { T.fast = T.fast || fast; return; } if (T.st === 'up') { T.s = [0, 0]; T.sv = [2.5, 0]; T.dirty = true; return; } stay(T); T.from = T.W.b.map(b => ({ p: b.p.slice(), q: b.q })); T.wait = HOME.map(b => b.layer * .1 + rand(0, .08)); T.st = 'fix'; T.t = 0; T.fast = fast; T.W = null; T.grab = -1; }
    function tower(dt) {
      T.t += dt * (T.st === 'fix' && T.fast ? 2 : 1); const S = solids();
      if (T.st === 'up') {
        const lit = held && held.what === 'tower', calm = steady(), far = hypot(...step), hits = S.filter(s => near(s, [T.x, T.y / ST], 21));
        if (!hits.length) { // 黏在別的東西上被快速拖過去時，也要看中間經過的地方
          if (!T.grace && !calm && far > 8 && !cur.body.away && !held && sweep(figure({ ...cur.body, x: cur.body.x - step[0], y: cur.body.y - step[1] * ST }, step[0] / dt, step[1] / dt, 0), ...step) >= 0) fall([step[0] / dt, step[1] / dt]);
          T.grace = false;
        }
        else if (!T.grace) {
          const go = hits.find(s => s.ball || (!calm && (s.paw || (hypot(s.v[0], s.v[1]) > 55 && toward(s, s.p[0], s.p[1])))));
          if (go) { fall(); if (go.ball) o.ball.slow(.35); T.dirty = true; }
          else { const b = cur.bump(T.x, T.y, 23); if (b && b.depth > .5) { cur.push(-b.nx, -b.ny, b.depth); T.sv[0] += b.nx * b.depth * .05; T.sv[1] += b.ny * b.depth * .05; } }
        }
        if (T.st === 'up') {
          if (lit) { const x = T.x, y = T.y; T.x = hand.x + held.dx; T.y = hand.y + held.dy; stay(T); const vx = (T.x - x) / dt, vy = (T.y - y) / ST / dt; T.sv[0] -= (vx - (T.vx || 0)) * .017; T.sv[1] -= (vy - (T.vy || 0)) * .017; T.vx = vx; T.vy = vy; if (x !== T.x || y !== T.y) T.dirty = true; }
          for (const i of [0, 1]) { T.sv[i] += (-165 * T.s[i] - 2.7 * T.sv[i]) * dt; T.s[i] += T.sv[i] * dt; }
          const l = hypot(...T.s); if (l > .95) { T.s = T.s.map(v => v * .95 / l); T.sv = T.sv.map(v => v * .8); } if (l + hypot(...T.sv) * .1 > .004) T.dirty = true; else T.s = [0, 0];
          return;
        }
      }
      if (T.st === 'fall') {
        const W = T.W, [l, t, r, b] = pen(); W.pen = [l, t / ST, r, b / ST]; const hot = T.t - T.kick; W.soft = hot > .8 ? 2 : hot > .22 ? 1 : 0; T.dirty = T.dirty || !W.asleep; const path = s => s.ball ? [s.v[0] * dt, s.v[1] * dt] : step, far = S.length ? max(...S.map(s => hypot(...path(s)))) : 0;
        if (T.grab >= 0) { const g = W.b[T.grab], to = [hand.x, (hand.y + 30 * CT) / ST, 30]; W.wake(); W.age = 0; g.v = to.map((v, i) => clamp((v - g.p[i]) * 13, -1300, 1300)); g.w = g.w.map(v => v * .8); }
        else if (W.asleep && S.some(s => hypot(s.v[0], s.v[1]) > 60 && W.b.some(g => { const [x, y] = path(s), X = g.p[0] - s.p[0], Y = g.p[1] - s.p[1], u = clamp(-(X * x + Y * y) / (x * x + y * y || 1), 0, 1); return hypot(X + x * u, Y + y * u, g.p[2] - s.p[2]) < s.r + g.r; }))) { W.wake(); W.age = 0; }
        T.acc = min(.05, (T.acc || 0) + dt); let n = Math.floor(T.acc * 120 + 1e-6), h = 1 / 120; T.acc -= n * h; if (n && far > 60) { const m = min(6, max(n, Math.ceil(far / 28))); h = n * h / m; n = m; } // 跑得快就切細一點
        for (let i = 1; i <= n && !W.asleep; i++) { W.balls = S.map(s => { const [x, y] = path(s), k = i / n - 1; return { ...s, p: [s.p[0] + x * k, s.p[1] + y * k, s.p[2]] }; }); W.step(h); if (W.hits > 90) tok(W.hits); }
        if (T.t > 9 && T.grab < 0 && (W.asleep || T.t > 14)) fix();
      } else { T.dirty = true; if (T.t > 1.95) { T.st = 'up'; T.grace = true; T.s = [0, 0]; T.sv = [2.2, 0]; tok(200); T.spark = time; } }
    }
    function drawTower() {
      let list; if (T.st === 'up') list = posed(); else if (T.st === 'fall') list = T.W.b; else { const home = (T.s = [0, 0], posed()); list = home.map((b, i) => { const k = ease((T.t - T.wait[i]) / .8), f = T.from[i], p = f.p.map((v, c) => lerp(v, b.p[c], k)); p[2] += sin(k * PI) * 46; return body(b.h, p, slerp(f.q, b.q, k)); }); }
      T.list = list; const lone = T.st === 'up', f = lone && cur.behind(T.x, T.y + 5), ahead = T.ahead = list.map(b => lone ? f : cur.behind(b.p[0], b.p[1] * ST + 3));
      const spark = time - (T.spark ?? -9), glow = spark < .7;
      const frame = l => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const b of l) { const p = flat(b.p), r = b.r + 14, g = b.p[1] * ST; x0 = min(x0, p[0] - r); y0 = min(y0, p[1] - r); x1 = max(x1, p[0] + r + 22); y1 = max(y1, p[1] + r, g + 18); } return glow ? [x0 - 40, y0 - 30, x1 + 30, y1] : [x0, y0, x1, y1]; };
      const c = back.fit(...frame(list), !lone); if (lone) shade(c, T.x + 9 + T.s[0] * 8, T.y + 2, 40, .17); else for (const b of list) shade(c, b.p[0] + 3 + b.p[2] * .3, b.p[1] * ST + 1, 19, .1 * clamp(1 - b.p[2] / 260, .1, 1));
      const pick = v => { const i = list.map((_, i) => i).filter(i => ahead[i] === v); return [i.map(j => list[j]), i.map(j => HOME[j])]; }; drawBlocks(c, ...pick(false));
      const any = ahead.some(Boolean) || T.st === 'fix' || glow; if (any) {
        const mine = pick(true), g = front.fit(...frame(T.st === 'fix' || glow ? list : mine[0]), !lone); drawBlocks(g, ...mine);
        if (T.st === 'fix') list.forEach((b, i) => { const k = (T.t - T.wait[i]) / .8; if (k > .05 && k < .95 && i % 2 === 0) { const p = flat(b.p); star(g, p[0] + sin(i * 9) * 20, p[1] + cos(i * 5) * 12, 6 * sin(k * PI), i + k * 3); } });
        if (glow) { const k = spark / .7; for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2 + .3; star(g, T.x + cos(a) * lerp(24, 58, ease(k)), T.y - 42 + sin(a) * lerp(30, 58, ease(k)), 6.5 * (1 - k), a); } }
      } else front.hide(!lone);
      T.side = f; T.dirty = glow;
    }

    /* 老鼠車 */
    function squash(hx, hy) { M.st = 'flat'; M.t = 0; M.dizzy = true; M.kx = hx * 240; M.ky = hy * 240; M.sqv = -9; if (cur.sound.squeak) cur.sound.squeak(); chase.hit = true; if (pick === 'mouse') till = min(till, clock() + 1400); }
    function revive() { if (M.st === 'flat') { M.st = 'pop'; M.t = 0; M.sqv = 9; M.dizzy = false; } M.kx = M.ky = 0; }
    const dozing = () => o.eco && M.st === 'stop' && M.v < 1 && cur.body.act === 'sleep'; // 動物睡著時，老鼠也多休息
    function mouse(dt) {
      const nap = dozing(), was = M.v; M.t += dt; if (!nap) { M.tail = (M.tail || 0) + dt; M.key += dt * (M.v * .03 + (M.st === 'flat' ? 0 : 1)); } const goal = M.st === 'flat' ? .2 : 1; M.sqv += ((goal - M.sq) * 420 - M.sqv * 15) * dt; M.sq = clamp(M.sq + M.sqv * dt, .14, 1.3);
      const mine = held && held.what === 'mouse', b = cur.body, [l, t, r, u] = pen(); M.lift += ((mine ? 13 : 0) - M.lift) * (1 - exp(-dt * 16));
      if (mine) { M.x = hand.x + held.dx; M.y = hand.y + held.dy; stay(M); M.v = 90; if (M.st === 'flat' && M.t > 3.4) revive(); else if (M.st === 'pop' && M.t > .5) M.st = 'run'; return; }
      if (M.st === 'flat' || M.st === 'pop') { M.v = 0; const k = exp(-dt * 5); M.x += M.kx * dt; M.y += M.ky * ST * dt; M.kx *= k; M.ky *= k; stay(M); if (M.st === 'flat' ? M.t > 3.4 : M.t > .5) { if (M.st === 'flat') revive(); else { M.st = 'run'; M.left = rand(3, 6); M.safe = 1.4; } } return; }
      M.safe -= dt; M.left -= dt; M.turn -= dt; const dx = M.x - b.x, dy = (M.y - b.y) / ST, d = hypot(dx, dy) || 1, scared = d < 200 && !b.away && !/^(sleep|lie)$/.test(b.act);
      if (M.left < 0) { M.st = M.st === 'run' ? 'stop' : 'run'; M.left = M.st === 'run' ? rand(2.5, 6) : o.eco && b.act === 'sleep' ? rand(14, 24) : rand(.5, 1.5); } if (M.st === 'stop' && M.left > 2 && b.act !== 'sleep') M.left = rand(.3, 1.4); if (scared && M.st === 'stop' && d < 150) { M.st = 'run'; M.left = rand(2, 4); }
      if (M.turn < 0) { M.th += rand(-1.3, 1.3); M.turn = rand(.3, 1.1); }
      let gx = cos(M.th), gy = sin(M.th); const from = (x, y, R, k) => { const X = M.x - x, Y = (M.y - y) / ST, q = hypot(X, Y) || 1; if (q < R) { const w = (1 - q / R) * k; gx += X / q * w; gy += Y / q * w; } };
      if (scared) { const w = 2 * (1 - d / 200) + .4; gx += dx / d * w; gy += dy / d * w; } if (on.tower && T.st === 'up') from(T.x, T.y, 95, 5); const w = o.ball && o.ball.get(); if (w) from(w.x, w.y, 70, 3);
      const wall = (v, R) => v < R ? (1 - v / R) * 3.2 : 0; gx += wall(M.x - l, 90) - wall(r - M.x, 90); gy += wall((M.y - t) / ST, 110) - wall((u - M.y) / ST, 110);
      const want = atan2(gy, gx), e = atan2(sin(want - M.h), cos(want - M.h)); if (abs(e) > 1 && !scared) M.th = want; M.h += clamp(e * 9, -7.5, 7.5) * dt;
      if (was < 1) dt = min(dt, .017); /* 剛起步：不要因為上一格隔很久就跳出去 */ const top = M.st === 'stop' ? 0 : d < 62 * b.s + 10 && chase.on ? 110 : scared ? 290 : 165; M.v += (top - M.v) * (1 - exp(-dt * 7)); M.x += cos(M.h) * M.v * dt; M.y += sin(M.h) * M.v * ST * dt; M.x = clamp(M.x, l + 24, r - 24); M.y = clamp(M.y, t + 24, u);
      const h = cur.bump(M.x, M.y, 12); if (!h) { const [x, y] = step, q = hypot(x, y); if (q > 25 && M.safe < 0 && !b.away) { const X = M.x - b.x, Y = (M.y - b.y) / ST, u = clamp(-(X * x + Y * y) / (q * q), 0, 1); if (hypot(X + x * u, Y + y * u) < 10 + 11 * b.s) squash(x / q, y / q); } return; }
      if (M.safe < 0 && (h.strike || (h.depth > 3 && hypot(h.vx, h.vy) > 420))) squash(h.hx, h.hy); else if (h.depth > 0) { M.x += h.nx * h.depth; M.y += h.ny * h.depth * ST; M.th = atan2(h.ny, h.nx); }
    }
    function paintMouse() {
      const c = car.fit(M.x - 47, M.y - 72, M.x + 47, M.y + 22), q = M.sq, f = cur.behind(M.x, M.y + 3); if (f !== M.side) { M.side = f; car.el.style.zIndex = f ? 2147483645 : ''; }
      shade(c, M.x + 4 + M.lift * .3, M.y + 1, 23, .15); c.save(); c.translate(M.x + (M.st === 'pop' ? sin(time * 60) * 2 * (1 - M.t * 2) : 0), M.y - M.lift); c.scale(1 + (1 - q) * .34, lerp(.24, 1, q)); drawMouse(c, M, M.tail); c.restore();
      if (M.dizzy) for (let i = 0; i < 3; i++) { const a = time * 4.2 + i * PI * 2 / 3; star(c, M.x + cos(a) * 18, M.y - 23 + sin(a) * 5, 4.4, a); }
    }

    /* 動物要不要去追：跟滑鼠時，滑鼠停一下才會去；一動滑鼠就回來。自由活動時，玩耍時間挑一個玩具 */
    const chase = { on: false, rest: clock() + 5000, from: 0, x: 0, y: 0, swat: 0, hit: false }; let toss = null;
    function play(active) { // 打字時、自由活動的玩耍時間：在開著的玩具之間輪流玩
      const now = clock(); if (!active) { if (pick) recent = pick; pick = null; return null; }
      const all = { ball: !!(o.ball && o.ball.get()), mouse: on.mouse, tower: on.tower }; if (pick && all[pick] && now < till) return pick;
      const l = Object.keys(all).filter(k => all[k]), other = l.filter(k => k !== (pick || recent) && (k !== 'tower' || T.st === 'up')); recent = pick || recent; pick = (other.length ? other : l)[Math.random() * (other.length || l.length) | 0] || null; toss = null;
      till = now + { ball: rand(6500, 10000), mouse: 12000, tower: 9000 }[pick]; return pick;
    }
    const swat = (x, y, r) => { const p = cur.pos, now = clock(); if (hypot(p.x - x, (p.y - y) / ST) < r && now - chase.swat > 620 && !/^(wake|swap|dizzy)$/.test(cur.body.act)) { chase.swat = now; cur.play(['left', 'right', 'both'][Math.random() * 3 | 0]); } };
    function lure() {
      const now = clock(), b = cur.body, awake = !b.away && !/^(sleep|wake|dizzy|swap|load|held|roll)$/.test(b.act), prey = on.mouse && /^(run|stop)$/.test(M.st) && !held;
      if (pick || cur.free) {
        chase.on = pick === 'mouse' && prey; chase.hit = false; chase.rest = max(chase.rest, now + 6000); if (!pick || pick === 'ball' || held) return null; const p = cur.pos;
        if (pick === 'tower') {
          if (T.st === 'up') { const dx = T.x - b.x, dy = T.y - b.y, l = hypot(dx, dy) || 1; return { x: T.x + dx / l * 60, y: T.y + dy / l * 40, pace: 520 }; }
          if (T.st === 'fall') { if (!toss || now > toss.t) { const l = T.W.b.map((g, i) => [hypot(g.p[0] - b.x, g.p[1] - b.y / ST), i]).filter(v => v[0] > 30).sort((a, b) => a[0] - b[0]); toss = { i: (l[Math.random() * min(6, l.length) | 0] || [0, 0])[1], t: now + 1900 }; } const g = T.W.b[toss.i], y = g.p[1] * ST; swat(g.p[0], y, 14 + 22 * b.s); return { x: g.p[0], y, pace: 420 }; } // 倒了就撥散落的積木玩
        }
        if (!chase.on) return { x: p.x, y: p.y, pace: 300 }; // 等老鼠醒來、等塔修好
      } else if (chase.on) { if (!prey || !awake || chase.hit || now - chase.from > 9000 || hypot(hand.x - chase.x, hand.y - chase.y) > 40) { chase.on = false; chase.rounds = chase.hit ? (chase.rounds || 0) + 1 : 0; if (chase.rounds > 2) chase.rounds = 0; chase.rest = now + (!chase.hit ? 6000 : chase.rounds ? rand(3800, 5200) : rand(25000, 45000)); } } // 追打兩三回合就去休息
      else if (prey && awake && !cur.clinging && now > chase.rest && now - hand.t > 2000 && (hypot(M.x - b.x, (M.y - b.y) / ST) < 700 || now - hand.t > 6000)) { chase.on = true; chase.from = now; chase.x = hand.x; chase.y = hand.y; }
      chase.hit = false; if (!chase.on) return null;
      const x = M.x + cos(M.h) * M.v * .1, y = M.y + sin(M.h) * M.v * ST * .1; swat(x, y, 18 + 24 * b.s);
      return { x, y, pace: 640 };
    }

    /* 滑鼠 */
    function hit(x, y) { // 滑鼠下面是哪個玩具。老鼠自己跑到停著的滑鼠底下不算，才不會擋到你點東西
      if (on.mouse && !(held && held.what === 'mouse') && hypot(x - M.x, (y - M.y + 13) * 1.1) < 26 && clock() - hand.t < 1500) return 'mouse';
      if (!on.tower || T.st === 'fix') return null; if (T.st === 'up') return abs(x - T.x) < 34 && y > T.y - TALL * CT - 20 && y < T.y + 15 ? 'tower' : null; return block(x, y) >= 0 ? 'tower' : null;
    }
    function block(x, y) { let best = -1, d = -1e9; T.W.b.forEach((b, i) => { const p = flat(b.p); if (hypot(p[0] - x, p[1] - y) > b.r + 6) return; const v = dot(b.p, VIEW); if (v > d && (faces(b).some(f => inside(f.pts, x, y)) || hypot(p[0] - x, p[1] - y) < 9)) { d = v; best = i; } }); return best; }
    return {
      hit, T, M, chase, play, get pick() { return pick; }, get held() { return held ? held.what : null; },
      down(x, y) { const what = hit(x, y); if (!what || held) return false; if (what === 'tower' && T.st === 'fall') { T.grab = block(x, y); held = { what: 'block' }; return true; } const P = what === 'tower' ? T : M; held = { what, dx: P.x - x, dy: P.y - y, x, y, moved: false }; T.vx = T.vy = 0; return true; },
      up() { if (!held) return false; const h = held; held = null; if (h.what === 'block') { T.grab = -1; return true; } cur.drag(false);
        if (h.what === 'tower') { T.grace = true; if (!h.moved) { T.sv[0] += rand(-1, 1) * 5; if (!cur.free) { T.grace = false; T.tap = clock(); cur.play('left'); } } }
        else if (!h.moved) { if (cur.free) squash(0, 0); else cur.play('left'); } return true; },
      right(x, y, extra) { const now = clock(), near = on.tower && T.st !== 'up' && hypot(x - T.x, y - T.y) < 60, what = hit(x, y) || extra || (near ? 'tower' : null); if (now - right.t < 60) return !!what; const twice = what && right.what === what && now - right.t < 480; right = twice ? { t: now, what: null } : { t: now, what }; if (twice) this.restore(what); return !!what; },
      restore(what) { if (what === 'tower') fix(true); else if (what === 'mouse') { revive(); chase.rest = clock() + 6000; } else if (what === 'ball' && o.ball) o.ball.home(); },
      set(k, v) { on[k] = v; if (held && (held.what === k || (k === 'tower' && held.what === 'block'))) { held = null; T.grab = -1; cur.drag(false); } if (k === 'tower') { if (T.st !== 'up') { T.st = 'up'; T.W = null; stay(T); } T.grace = T.dirty = true; if (!v) { back.hide(); front.hide(); } } else if (!v) car.el.hidden = true; else { M.st = 'run'; M.dizzy = false; } }, on,
      place, over() { // 滑鼠（整個箭頭，不只尖端）有沒有碰到貓前面的玩具：有的話滑鼠要畫在玩具上面，不然會被蓋住看不到
        const x = hand.x + 5, y = hand.y + 9; if (held) return true;
        if (on.mouse && M.side && x > M.x - 48 && x < M.x + 48 && y > M.y - 62 - (M.lift || 0) && y < M.y + 22) return true;
        return on.tower && !!T.list && !!T.ahead && T.list.some((b, i) => { if (!T.ahead[i] && T.st !== 'fix') return false; const p = flat(b.p); return hypot(p[0] - x, p[1] - y) < b.r + 18; });
      },
      frame(dt) {
        time += dt; { const b = cur.body; step = last && !b.away && hypot(b.x - last.x, b.y - last.y) < 400 ? [b.x - last.x, (b.y - last.y) / ST] : [0, 0]; last = b; }
        if (held && !held.moved && held.what !== 'block' && hypot(hand.x - held.x, hand.y - held.y) > 5) { held.moved = true; if (held.what === 'tower') cur.drag(() => ({ x: T.x, y: T.y - 30, r: 30 })); else cur.drag(() => ({ x: M.x, y: M.y - 9 - M.lift, r: 16 })); }
        if (on.tower) { tower(dt); if (T.st === 'up' && cur.behind(T.x, T.y + 5) !== T.side) T.dirty = true; else if (T.st === 'fall' && T.W.asleep) { const b = cur.body; if (hypot(b.vx, b.vy) > 5) T.dirty = true; } if (T.dirty) drawTower(); }
        if (on.mouse) { mouse(dt); paintMouse(); } return lure();
      },
      rate() { // 每秒需要更新幾次：有東西在動 60，老鼠停著 20，都靜止 4
        const b = cur.body; if (held || pick || chase.on || hypot(b.vx, b.vy) > 3 || /^(left|right|both|held|roll)$/.test(b.act)) return 60;
        if (on.tower && (T.st === 'fix' || (T.st === 'fall' && !T.W.asleep) || T.dirty || hypot(...T.s) + hypot(...T.sv) > .004)) return 60;
        return !on.mouse ? 4 : M.st !== 'stop' || M.v > 1 || abs(M.sq - 1) > .01 || M.lift > .1 ? 60 : dozing() ? 4 : 20;
      },
      stop() { cur.wall = null; for (const l of [back, car, front]) l.el.remove(); }
    };
  }

  window.CatToys = { start, drawMouse, World, shapeOf, build, HOME, body, order, faces, flat, drawBlocks, star, shade, TALL, ST, CT };
})();
