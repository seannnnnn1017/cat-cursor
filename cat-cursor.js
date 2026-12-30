/* 貓咪游標 cat-cursor.js（簡約剪影版）
 *
 * 放進任何網頁：
 *   <script src="cat-cursor.js" data-cat="tuxedo"></script>
 *   要有喵叫和呼嚕，cat-sounds.js 要放在同一個資料夾
 *   data-cat: black 黑貓 / tuxedo 賓士貓 / orange 橘貓 / ermine 白鼬 / ferret 雪貂 / pangolin 穿山甲；data-size: 大小倍率；data-sound="off" 關聲音；data-pointer="laser" 把滑鼠換成雷射點
 *
 * 或自己控制：
 *   const cat = CatCursor.start({ cat: 'black', size: 1 });
 *   cat.setCat('orange'); cat.play('purr'); cat.loading(true); cat.stop();
 *
 * 畫法：3D 骨架投影成 2D 圓錐與橢圓，用 smooth-min 融成一個圓滑剪影，再描白邊。
 * 貓的座標：x 往前、y 往貓的左邊、z 往上，站立時高約 100。
 */
(function () {
  'use strict';
  const { sin, cos, PI, sqrt, atan2, min, max, abs, exp } = Math, hypot = (a, b = 0, c = 0) => sqrt(a * a + b * b + c * c); // 內建的 hypot 慢很多
  const clamp = (v, a, b) => min(b, max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const GOLD = '#e2b54e', RIM = '#f7f7f2', INK = '#2b2b2b';

  // 其他動物的身材。up/sit：站著、坐著時頭多高；low：身體多低；long：身體多長；nose：口鼻的圓錐；tail：尾巴由根到尖的粗細
  const LONG = { up: .8, sit: 1.2, low: .78, long: 1.75, r: .8, neck: 12, head: [20.5, 23.5, 19.5], ear: [-3, 15, 10, 7, -4, 19.5, 15.5, 6.2], nose: [11, -7.5, 7.5, 18.5, -8, 5], tipnose: [23, 0, -6.4, 2.7, 2], eyes: [.5, -.05, 5], tu: .4, tc: .35, drop: -.08, leg: .88 };
  const CATS = {
    black: { name: '黑貓', fur: '#050505', seam: '#474747', eye: 'ring', lid: GOLD, pitch: 1 },
    tuxedo: { name: '賓士貓', fur: '#050505', seam: '#474747', eye: 'ring', lid: GOLD, white: '#ffffff', kitten: true, pitch: 1.12 },
    orange: { name: '橘貓', fur: '#e2944b', seam: '#b9682b', eye: 'disc', lid: '#5b2d0c', stripe: '#b9682b', pitch: .84 },
    ermine: { name: '白鼬', fur: '#ffffff', seam: '#d3cdc1', edge: '#c4bdb0', eye: 'dot', lid: '#2b2420', tip: '#2b2420', nose: '#d49a90', inner: '#f0d9d1', pitch: 1.6, say: 'Eek!', body: { ...LONG, tail: [3.6, 4, 4.6, 2.6], tl: .85 } },
    ferret: { name: '雪貂', fur: '#86756b', seam: '#6a5a51', edge: '#4f3f38', eye: 'dot', lid: '#35251f', side: '#c6b7ab', face: '#fdf6ea', mask: '#d8cbc1', near: '#907e74', blush: '#e8a29c', pad: '#e58f93', nose: '#d4656f', pitch: 1.35, say: 'Dook!', body: { ...LONG, head: [21, 27, 20.5], ear: [-3, 18, 10.5, 7, -4, 22, 15, 6], r: .85, nose: [13, -9.5, 7.2, 18.5, -8.8, 6], tipnose: [24.5, 0, -5.6, 3.5, 2.5], eyes: [.47, -.02, 5], tail: [5, 7.5, 8, 3], tl: .8, cheer: 1 } },
    pangolin: { name: '穿山甲', fur: '#b3a274', seam: '#8a7a4e', eye: 'dot', lid: '#33291a', scale: '#85734a', nose: '#5b4a33', face: '#f6ead3', paw: '#d9c79c', pitch: .8, say: 'Huff!', body: { up: .5, sit: .74, low: .56, long: 1, r: 1.04, dome: 8, head: [19, 18.5, 17], ear: [-5, 15.5, 5, 4, -7, 18.5, 7.5, 3], nose: [9, -4, 10, 27, -9, 4.6], tipnose: [31, 0, -9, 2.1, 1.7], eyes: [.8, -.02, 3.9], tail: [14, 12, 8, 3.2], tl: 1.12, back: 1.1, tu: .1, tc: .02, drop: -.3, leg: .95 } }
  };

  /* ---------- 矩陣與形狀工具 ---------- */
  const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const app = (M, v) => M.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const rot = (yaw, pitch, roll) => {
    const a = cos(yaw), b = sin(yaw), c = cos(pitch), d = sin(pitch), e = cos(roll), f = sin(roll);
    return mul(mul([[a, -b, 0], [b, a, 0], [0, 0, 1]], [[c, 0, -d], [0, 1, 0], [d, 0, c]]), [[1, 0, 0], [0, e, -f], [0, f, e]]);
  };
  const unit = v => { const l = hypot(...v) || 1; return v.map(n => n / l); };
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const dir = (az, el) => [cos(el) * cos(az), cos(el) * sin(az), sin(el)];
  const leaf = (az, lo, hi, w) => [dir(az, lo), dir(az + w, (lo + hi) / 2), dir(az, hi), dir(az - w, (lo + hi) / 2)];
  const cap = (d, ang) => {
    d = unit(d); const a = unit([d[2], 0, -d[0]]), b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    return Array.from({ length: 16 }, (_, i) => { const t = i / 8 * PI; return d.map((n, j) => n * cos(ang) + (a[j] * cos(t) + b[j] * sin(t)) * sin(ang)); });
  };
  const band = (x0, w, reach) => {
    const side = s => Array.from({ length: 9 }, (_, i) => { const f = lerp(-reach, reach, i / 8), x = x0 + s * w * cos(f / reach * PI / 2), r = sqrt(1 - x * x); return [x, r * sin(f), r * cos(f)]; });
    return side(1).concat(side(-1).reverse());
  };
  const oval = (az, el, w, h) => Array.from({ length: 18 }, (_, i) => { const a = i / 9 * PI; return dir(az + cos(a) * w, el + sin(a) * h); });
  const chevron = (x, f) => [[.09, -.2], [-.06, 0], [.09, .2], [.02, .23], [-.14, 0], [.02, -.23]].map(([a, b]) => { const u = clamp(x + a, -.96, .96), r = sqrt(1 - u * u); return [u, r * sin(f + b / max(.6, r)), r * cos(f + b / max(.6, r))]; }); // 鱗片：開口朝前的 V
  function smooth(c, p) { // 封閉平滑曲線
    const n = p.length, m = i => { const a = p[i % n], b = p[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const s = m(n - 1); c.moveTo(s[0], s[1]);
    for (let i = 0; i < n; i++) { const q = m(i); c.quadraticCurveTo(p[i][0], p[i][1], q[0], q[1]); }
    c.closePath();
  }

  /* ---------- 姿勢 ----------
   * c* 胸、r* 臀、h* 頭；f=前腳 b=後腳，l/r=左右；t* 尾巴；vy=頭轉向觀眾的量 */
  const STAND = {
    cx: 12, cz: 37, cr: 15, rx: -17, rz: 36, rr: 14.5,
    hx: 24, hy: 0, hz: 60, yaw: 0, vy: .16, hp: 0, hr: 0,
    flx: 14, fly: 11, flz: 6.5, frx: 14, fry: -11, frz: 6.5, blx: -20, bly: 11, blz: 6.5, brx: -20, bry: -11, brz: 6.5,
    tu: .7, tc: 1.1, ts: .3, tsc: 0, tl: 1, tb: .45, ls: 1, ear: 0, eye: 1, happy: 0, dizzy: 0, hop: 0, rp: 0, lean: 0, hang: 0
  };
  const SIT = { cx: 5, cz: 39, cr: 14, rx: -9, rz: 19, rr: 18, hx: 13, hz: 67, vy: .62, flx: 14, fly: 8, frx: 14, fry: -8, blx: 5, bly: 14, brx: 5, bry: -14, tu: -.25, tc: .3, ts: .1, tsc: .3, tb: -.62, ls: 0 };
  const LIE = { cx: 9, cz: 18, cr: 15, rx: -18, rz: 17, rr: 16, hx: 24, hz: 34, vy: .35, flx: 24, fly: 8, frx: 24, fry: -8, blx: -9, bly: 13, brx: -9, bry: -13, tu: -.2, tc: 0, ts: .9, tsc: 1.9, tl: .8, tb: -.4, ls: 0 };
  // 捲成一團睡：身體彎向觀眾，頭歪著枕在腳上，尾巴繞到前面蓋著腳。s=觀眾在左邊(1)還是右邊(-1)
  const curl = s => ({ ...LIE, cx: 6, cz: 19, cr: 18, rx: -15, rz: 20, rr: 20, hx: 25, hy: 7 * s, hz: 22, vy: 1.05, hp: -.06, hr: .2 * s, eye: 0, flx: 20, fly: 4 + 8 * s, flz: 5.5, frx: 20, fry: -4 + 8 * s, frz: 5.5, blx: -3, bly: 14 * (s > 0 ? 1.25 : 1), blz: 5, brx: -3, bry: -14 * (s < 0 ? 1.25 : 1), brz: 5, tu: -.5, tc: .42, ts: -1.35 * s, tsc: -1.75 * s, tl: 1.5, tb: -.5 });
  const BOW = { cx: 15, cz: 22, cr: 14, rx: -17, rz: 39, hx: 29, hz: 38, hp: -.05, flx: 37, frx: 37, tu: 1.0, tc: 1.0 };
  const BALL = { cx: 6, cz: 22, cr: 17, rx: -8, rz: 21, rr: 18, hx: 9, hz: 25, flx: 11, fly: 7, flz: 13, frx: 11, fry: -7, frz: 13, blx: -4, bly: 7, blz: 12, brx: -4, bry: -7, brz: 12, tu: -.6, tc: -2.6, tl: .3, ear: .6, ls: 0 };
  const FALL = { cx: 6, cz: 16, cr: 14.5, rx: -20, rz: 14, rr: 14, hx: 25, hz: 23, hp: .45, vy: .4, flx: 4, fly: 11, flz: 52, frx: 14, fry: -9, frz: 42, blx: -22, bly: 11, blz: 46, brx: -32, bry: -10, brz: 32, tu: -.15, tc: .1, tl: 1.1, tb: -.2, ls: 0, dizzy: 1 };
  const WIND = { cx: 9, cz: 42, rx: -14, rz: 34, hx: 19, hz: 66, hp: .08, vy: .45 }; // 揮掌前的小抬身
  const both = z => ({ flx: 24, fly: 27, flz: z, frx: 24, fry: -27, frz: z });

  const keys = (t, list) => {
    let i = 0; while (i < list.length - 1 && t > list[i + 1][0]) i++;
    const a = { ...STAND, ...list[i][1] }, n = list[i + 1]; if (!n) return a;
    const b = { ...STAND, ...n[1] }, k = ease((t - list[i][0]) / (n[0] - list[i][0]));
    for (const p in a) a[p] = lerp(a[p], b[p], k);
    return a;
  };
  const wink = t => { const p = t % 3.9; return p < .18 ? abs(p - .09) / .09 : 1; };

  // 每隻腳 [相位, 中心 x, 左右]；stance＝著地佔一圈的比例
  const TURN = .4, WIDE = 18; // 長身體：轉身放慢多少、轉彎時腳可以多跨多開
  const WALK = { stance: .62, reach: 11.5, lift: 8, fl: [.25, 14, 1], fr: [.75, 14, -1], bl: [0, -19, 1], br: [.5, -19, -1] };
  const RUN = { stance: .4, reach: 20, lift: 12, fl: [.5, 16, 1], fr: [.61, 16, -1], bl: [0, -18, 1], br: [.1, -18, -1] };
  function legs(p, a, G, only = ['fl', 'fr', 'bl', 'br']) {
    const o = {};
    for (const n of only) {
      const [ph, x0, s] = G[n], u = (((p / (PI * 2) + ph) % 1) + 1) % 1, w = (u - G.stance) / (1 - G.stance);
      o[n + 'x'] = x0 + G.reach * a * (w < 0 ? 1 - 2 * u / G.stance : -cos(w * PI)); o[n + 'y'] = 11 * s; o[n + 'z'] = 6.5 + (w > 0 ? sin(w * PI) ** 1.3 * G.lift * a : 0);
    }
    return o;
  }

  /* len 有值＝播一次就結束；face 'view'＝慢慢轉成斜面朝向觀眾 */
  const CLIPS = {
    idle: { q: t => ({ tc: 1.1 + sin(t * 1.57) * .25, hz: 60 + sin(t * 3.1) * .6, yaw: sin(t * .9) * .14 * ease(t - .6), cr: 15 + sin(t * 3.1) * .25, eye: wink(t) }) },
    walk: {
      q: (t, c) => {
        const a = c.amp, p = c.phase, b = cos(p * 2);
        return { ...legs(p, a, WALK), cz: 36.5 + b * a, rz: 36 - b * .8 * a, hz: 59.5 + cos(p * 2 + .7) * 1.5 * a, hx: 24.5 + sin(p * 2) * .8, tc: 1.1 + sin(p) * .22, ts: .3 + cos(p) * .16, lean: sin(p) * .035 * a, hr: -sin(p) * .03 * a };
      }
    },
    run: {
      q: (t, c) => {
        const p = c.phase, s = cos(p - .6), air = max(0, sin(p * 2 - .5)); // s：1 伸展、-1 收縮
        return { ...legs(p, 1, RUN), cx: 13 + s * 2.5, rx: -17 - s * 3, cz: 33 + sin(p) * 3, rz: 34 - sin(p) * 3, hx: 28 + s * 2.2, hz: 54 + sin(p - .5) * 2.4, hp: sin(p) * -.05, hop: air * 5, tu: .34 - sin(p) * .12, tc: .3 + cos(p) * .22, ts: .12, ear: .18 + air * .12 };
      }
    },
    sit: { face: 'view', q: t => ({ ...SIT, tsc: .3 + sin(t * 1.6) * .4, hz: 67 + sin(t * 2) * .5, eye: wink(t) }) },
    load: { face: 'view', fx: 'load', q: t => ({ ...SIT, tsc: .3 + sin(t * 1.96) * .4, hz: 67 + sin(t * 2) * .5, vy: .62 + sin(t * 1.96) * .1, eye: wink(t + 1) }) },
    lie: { len: 2.1, face: 'view', q: (t, c) => keys(t, [[0, {}], [.5, SIT], [.78, { ...SIT, eye: .2 }], [.95, SIT], [1.5, LIE], [1.85, { ...curl(c.side), eye: .4 }], [2.1, curl(c.side)]]) },
    sleep: {
      face: 'view', fx: 'zzz', q: (t, c) => { // 慢慢呼吸；偶爾抖耳朵、尾巴尖輕輕拍
        const q = curl(c.side), b = sin(t * 1.9), e = t % 5.3, f = t % 4.1, tw = e > 2.6 && e < 3.05 ? abs(sin((e - 2.6) / .45 * PI * 2)) : 0, tap = f > 1 && f < 2.2 ? sin((f - 1) / 1.2 * PI) ** 2 : 0;
        q.cr += b * .8; q.rr += b * 1; q.cz += b * .5; q.rz += b * .7; q.hz += b * .55; q.hr += b * .02; q.ear = tw * .45; q.tc += tap * .16; return q;
      }
    },
    wake: { len: 1.5, q: (t, c) => keys(t, [[0, curl(c.side)], [.25, LIE], [.55, { ...BOW, eye: 0 }], [1.05, { ...BOW, eye: 0, tc: 1.3 }], [1.3, { eye: .4 }], [1.5, {}]]) },
    left: { len: .34, fx: 'hit', free: ['fr', 'bl', 'br'], q: t => swat(t, 1) },
    right: { len: .34, fx: 'hit', free: ['fl', 'bl', 'br'], q: t => swat(t, -1) },
    both: { len: .38, fx: 'hit', free: ['bl', 'br'], q: t => keys(t, [[0, {}], [.065, { ...WIND, ...both(40) }], [.13, BOW], [.19, BOW], [.38, {}]]) },
    dizzy: { // 打轉 → 站不穩 → 翻倒 → 四腳朝天 → 爬起來甩頭
      len: 4.1, fx: 'star', q: (t, c) => {
        const d = c.side, wide = { fly: 15, fry: -15, bly: 15, bry: -15 };
        if (t < 1.15) {
          const k = ease(t / .25) * ease((1.25 - t) / .3), w = legs(t * 17, .42, WALK);
          return { ...w, ...wide, dizzy: t > .3 ? 1 : 0, cz: 37 - 3 * k, hz: 60 - 5 * k, hx: 24 - 3 * k, lean: -.13 * k, hr: -.16 * k, tu: lerp(.7, .25, k), tc: lerp(1.1, .5, k), ear: .3 * k };
        }
        // 四腳朝天：身體翻過去、肚子朝上偏向觀眾，頭頂朝外、臉朝上
        const FLOP = { dizzy: 1, lean: 2.2 * d, hop: 5, cx: 12, cz: 36, rx: -18, rz: 35, hx: 32, hy: 0, hz: 31, hp: -1.3, hr: .25 * d, vy: 0, flx: 6, fly: 14, flz: 3, frx: 2, fry: -14, frz: 5, blx: -25, bly: 15, blz: 3, brx: -21, bry: -15, brz: 6, tu: .12, tc: .1, ts: .15, tb: .6, ear: .15 };
        if (t < 1.75) { // 醉步：前後左右晃，幅度越來越大
          const u = t - 1.15, a = ease(u / .15) * (.1 + u * .22), w = sin(u * 12);
          return { ...wide, dizzy: 1, rp: w * a, lean: cos(u * 12) * a * .6 * d, hr: cos(u * 12) * .16, hp: -w * a, cz: 34, rz: 34, hz: 56, flx: 17 + max(0, w) * 6, flz: 6.5 + max(0, w) * 7, brx: -22 - max(0, -w) * 5, brz: 6.5 + max(0, -w) * 7, ts: -w * .5, ear: .2 };
        }
        if (t < 3.05) {
          const f = (t - 1.75) / .4, fall = f < 1 ? f * f * (1.7 - .7 * f) : 1, b = f > 1 ? exp(-(f - 1) * 2.6) * abs(sin((f - 1) * 3.6)) : 0, z = t - 2.15;
          const q = keys(t, [[1.75, { ...wide, dizzy: 1, cz: 34, rz: 34, hz: 56, ear: .2 }], [2.12, FLOP]]);
          q.lean = 2.2 * fall * d; q.hop = 5 * fall + sin(min(1, f) * PI) * 9 + b * 5;
          if (z > 0) { // 癱著喘氣，後腳抽一下、頭慢慢晃
            const k = ease(z * 3); q.cr += sin(z * 7) * .6 * k; q.blz -= max(0, sin(z * 12)) * 6 * k; q.brx += sin(z * 6) * 2 * k; q.flz += sin(z * 7) * 1.5 * k; q.hr += sin(z * 4) * .12 * k;
          }
          return q;
        }
        if (t < 3.6) return keys(t, [[3.05, FLOP], [3.34, { ...LIE, dizzy: .4, eye: .5, vy: .3, lean: .5 * d, ls: 1 }], [3.6, { eye: .7 }]]);
        const u = (t - 3.6) / .5; return { yaw: sin(u * PI * 5) * .5 * (1 - u), hr: sin(u * PI * 5 + .6) * .12 * (1 - u), ear: abs(sin(u * PI * 5)) * .4 * (1 - u), eye: ease(u * 2 - .6) };
      }
    },
    purr: {
      len: 2.6, face: 'pet', fx: 'heart', free: ['fl', 'fr', 'bl', 'br'], q: (t, c) => { // 被摸頭：頭往手的方向蹭，瞇著眼，尾巴慢慢擺。c.pet：手在頭的左邊 -1、右邊 1
        const p = c.pet || 0, a = abs(p);
        return { happy: 1, eye: 0, hx: 22 + p * 6.5 * cos(c.h), hy: p * 6.5 * sin(c.h), hz: 58.5 - a * 2.4 + sin(t * 3.2) * .7, hp: .06 - p * .17 * cos(c.h), hr: p * .22 * (.4 + abs(sin(c.h))), vy: .2, cz: 36 + sin(t * 3.2) * .4, rz: 37.5, lean: -p * .03, ear: .12 + a * .16, tu: 1.0, tc: .75, ts: .2 + sin(t * 2.1) * .28 };
      }
    },
    drag: { free: ['bl', 'br'], q: t => ({ ...BOW, tc: 1 + sin(t * 6) * .3, ts: sin(t * 6) * .25, eye: wink(t) }) },
    meow: { len: 1.1, fx: 'meow', free: ['fl', 'fr', 'bl', 'br'], q: t => keys(t, [[0, {}], [.16, { hx: 20, hz: 65, hp: .42, happy: 1, eye: 0, tu: .85 }], [.8, { hx: 20, hz: 65.5, hp: .42, happy: 1, eye: 0, tu: .85 }], [1.1, {}]]) },
    held: { // 被拎著脖子：面向你，四隻腳垂著晃。c.swing：甩動的角度
      face: 'held', q: (t, c) => {
        const k = sin(t * 5) * 2.4 * exp(-t * .5), s = c.swing || 0;
        return { cx: 4, cz: 47, cr: 14, rx: 0, rz: 25, rr: 15.5, hx: 10, hz: 68, vy: .1, hp: .05, flx: 15, fly: 9 + s * 5, flz: 33 + k, frx: 15, fry: -9 + s * 5, frz: 33 - k, blx: 9, bly: 9 + s * 8, blz: 7 - k, brx: 9, bry: -9 + s * 8, brz: 7 + k, tu: -1.1, tc: .5, ts: .5 + s * .5, tsc: .3, tb: -.4, ls: 0, lean: s, hop: 14, ear: .25, eye: wink(t + 1), hang: 1 };
      }
    },
    roll: { q: () => BALL },
    swap: { len: .52, q: t => ({ ...keys(t, [[0, { cz: 31, hz: 52 }], [.12, BALL], [.4, BALL], [.52, {}]]), hop: sin(clamp(t / .5, 0, 1) * PI) * 34, rp: -PI * 2 * ease(t / .5) }) }
  };
  function swat(t, s) {
    const paw = (x, y, z) => s > 0 ? { flx: x, fly: y, flz: z } : { frx: x, fry: -y, frz: z };
    const down = { cx: 15, cz: 28, hx: 30, hz: 49 }; // 點下去 0.12 秒就拍到
    return keys(t, [[0, {}], [.06, { ...WIND, hr: s * .1, ...paw(27, 23, 40) }], [.12, { ...down, ...paw(42, 7, 6) }], [.18, { ...down, ...paw(41, 7, 6) }], [.34, {}]]);
  }

  /* ---------- 剪影：距離場 + marching squares ---------- */
  // 圓錐 [0,ax,ay,ra,bx,by,rb,k]；橢圓 [1,x,y,rx,ry,cos,sin,k]
  function dist(P, x, y) {
    let d = 1e3;
    for (let i = 0; i < P.length; i++) {
      const p = P[i]; let e;
      if (p[0]) {
        const u = x - p[1], v = y - p[2], X = u * p[5] + v * p[6], Y = v * p[5] - u * p[6], k0 = hypot(X / p[3], Y / p[4]), k1 = hypot(X / (p[3] * p[3]), Y / (p[4] * p[4]));
        e = k1 < 1e-6 ? -p[4] : k0 * (k0 - 1) / k1;
      } else {
        const u = x - p[1], v = y - p[2], bx = p[4] - p[1], by = p[5] - p[2], t = clamp((u * bx + v * by) / (bx * bx + by * by + 1e-6), 0, 1);
        e = hypot(u - bx * t, v - by * t) - lerp(p[3], p[6], t);
      }
      const k = p[7], h = max(k - abs(d - e), 0) / k;
      d = min(d, e) - h * h * k * .25;
    }
    return d;
  }
  const SEG = { 1: [3, 0], 2: [0, 1], 4: [1, 2], 8: [2, 3], 3: [3, 1], 6: [0, 2], 12: [1, 3], 9: [2, 0], 7: [3, 2], 14: [0, 3], 13: [1, 0], 11: [2, 1], 5: [3, 0, 1, 2], 10: [0, 1, 2, 3] };
  function outline(P) {
    const S = 2.3; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const grow = (x, y, r) => { x0 = min(x0, x - r); y0 = min(y0, y - r); x1 = max(x1, x + r); y1 = max(y1, y + r); };
    for (const p of P) if (p[0]) grow(p[1], p[2], max(p[3], p[4])); else { grow(p[1], p[2], p[3]); grow(p[4], p[5], p[6]); }
    x0 -= 6; y0 -= 6; const W = Math.ceil((x1 + 6 - x0) / S) + 1, H = Math.ceil((y1 + 6 - y0) / S) + 1, V = new Float32Array(W * H);
    const span = P.map(p => p[0] ? [p[2] - max(p[3], p[4]), p[2] + max(p[3], p[4])] : [min(p[2] - p[3], p[5] - p[6]), max(p[2] + p[3], p[5] + p[6])]);
    for (let j = 0; j < H; j++) { // 只算這一列碰得到的部位；離輪廓還遠時一次跨好幾格，結果一樣
      const y = y0 + j * S, Q = P.filter((p, n) => y > span[n][0] - p[7] - 8 && y < span[n][1] + p[7] + 8), o = j * W;
      for (let i = 0; i < W;) { const d = dist(Q, x0 + i * S, y), a = abs(d), e = min(W, i + (a > 9 ? 1 + ((a - 7) * .45 / S | 0) : 1)); while (i < e) V[o + i++] = d; }
    }
    const next = new Map(), at = new Map();
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const o = j * W + i, a = V[o], b = V[o + 1], c = V[o + W + 1], d = V[o + W], s = SEG[(a < 0) | (b < 0) << 1 | (c < 0) << 2 | (d < 0) << 3];
      if (!s) continue;
      const E = [o * 2, (o + 1) * 2 + 1, (o + W) * 2, o * 2 + 1], X = x0 + i * S, Y = y0 + j * S;
      const pos = n => n === 0 ? [X + S * a / (a - b), Y] : n === 1 ? [X + S, Y + S * b / (b - c)] : n === 2 ? [X + S * d / (d - c), Y + S] : [X, Y + S * a / (a - d)];
      for (let n = 0; n < s.length; n += 2) { next.set(E[s[n]], E[s[n + 1]]); at.set(E[s[n]], pos(s[n])); }
    }
    const path = new Path2D();
    while (next.size) {
      const first = next.keys().next().value, loop = []; let k = first;
      while (next.has(k)) { loop.push(at.get(k)); const n = next.get(k); next.delete(k); k = n; }
      if (loop.length > 5) smooth(path, loop);
    }
    path.far = (x, y) => dist(P, x, y); // 離輪廓多遠（裡面是負的），判斷滑鼠碰不碰得到貓時不用再描一次外框
    return path;
  }

  /* ---------- 畫貓 ---------- */
  const ST = sin(.36), CT = cos(.36);
  function build(q, B) { // 同一套動作，換成別種動物的身材
    const ls = clamp(q.ls, 0, 1), tuck = clamp((.8 - q.tl) / .5, 0, 1) * (1 - ls), open = 1 - tuck, up = v => max(0, v), f = lerp(B.sit, B.up, ls);
    const low = lerp(1, B.low, open), hang = q.hang * (B.long - 1) * 22;
    return { ...q, tuck, cx: q.cx + (B.long - 1) * 7 * ls, rx: q.rx * lerp(1, 1 + (B.long - 1) * .2, open) - (B.long - 1) * 21 * ls, cz: q.cz - up(q.cz - 18) * (1 - low), rz: q.rz - up(q.rz - 18) * (1 - low) - hang, blz: q.blz - hang, brz: q.brz - hang, hop: q.hop + hang, cr: q.cr * lerp(1, B.r, open), rr: q.rr * lerp(1, B.r, open), hz: q.hz + up(q.hz - 24) * (f - 1) * open, hx: q.hx + (B.long - 1) * 8 * ls, tu: q.tu * lerp(1, B.tu, ls) + B.drop * ls, tc: q.tc * lerp(1, B.tc, ls), tl: q.tl * lerp(1, B.tl, open), blx: q.blx - (B.long - 1) * 20 * ls, brx: q.brx - (B.long - 1) * 20 * ls, flx: q.flx + (B.long - 1) * 6 * ls, frx: q.frx + (B.long - 1) * 6 * ls, ...(B.cheer ? { fly: q.fly + q.hang * 19, fry: q.fry - q.hang * 19, flz: q.flz + q.hang * 27, frz: q.frz + q.hang * 27 } : {}) };
  }
  function drawCat(c, pal, q, heading, scale, o = {}) {
    const B = pal.body; if (B) q = build(q, B);
    const ch = cos(heading), sh = sin(heading), W = [[ch, sh, 0], [ST * sh, -ST * ch, -CT], [CT * sh, -CT * ch, ST]];
    const PV = 22, tip = rot(0, q.rp, q.lean), root = mul(W, tip), base = app(W, [0, 0, PV + q.hop]);
    const pt = v => { const a = app(root, [v[0], v[1], v[2] - PV]); return [a[0] + base[0], a[1] + base[1], a[2] + base[2]]; };
    const P = [], cone = (a, ra, b, rb, k) => { P.push([0, a[0], a[1], ra, b[0], b[1], rb, k]); return [a, ra, b, rb]; };

    const ell = (center, V, r) => {
      const p = pt(center), B = [0, 1].map(i => V[i].map((n, j) => n * r[j])), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const a = dot(B[0], B[0]), b = dot(B[0], B[1]), d = dot(B[1], B[1]), m = (a + d) / 2, s = sqrt(((a - d) / 2) ** 2 + b * b), an = .5 * atan2(2 * b, a - d);
      const e = {
        x: p[0], y: p[1], d: p[2], V, r, rx: sqrt(m + s), ry: sqrt(max(.01, m - s)), an, n: unit(V[2].map((n, i) => n / r[i])),
        fill(col, dx = 0, dy = 0) { c.beginPath(); c.ellipse(e.x + dx, e.y + dy, e.rx, e.ry, an, 0, 7); c.fillStyle = col; c.fill(); },
        at(u) { const f = dot(u, e.n); if (f < 0) u = unit(u.map((n, i) => n - f * e.n[i])); const w = app(V, u.map((n, i) => n * r[i])); return [e.x + w[0], e.y + w[1], f]; },
        patch(us, col) { // 只留看得見的半球，被切掉的地方沿著輪廓補弧線
          const f = us.map(u => dot(u, e.n)), out = [], n = us.length; if (!f.some(v => v > 0)) return;
          const cut = (i, j) => unit(us[i].map((v, a) => lerp(v, us[j][a], f[i] / (f[i] - f[j]))));
          let from = f.findIndex((v, i) => v > 0 && f[(i + n - 1) % n] <= 0); if (from < 0) from = 0;
          let gone = null; const back = q => { for (let i = 1; i < 6; i++) out.push(unit(gone.map((v, a) => lerp(v, q[a], i / 6)))); out.push(q); gone = null; };
          const first = f[(from + n - 1) % n] <= 0 ? cut(from, (from + n - 1) % n) : null; if (first) out.push(first);
          for (let k = 0; k < n; k++) {
            const i = (from + k) % n, j = (i + 1) % n;
            if (f[i] > 0) { out.push(us[i]); if (f[j] <= 0) { gone = cut(i, j); out.push(gone); } }
            else if (f[j] > 0 && gone && k < n - 1) back(cut(j, i));
          }
          if (gone && first) back(first);
          if (out.length < 3) return; c.beginPath(); smooth(c, out.map(e.at)); c.fillStyle = col; c.fill();
        }
      };
      return e;
    };

    // 頭與耳朵
    const Vh = mul(root, rot(q.yaw - ch * q.vy, q.hp, q.hr)), H = [q.hx, q.hy, q.hz], Rh = rot(q.yaw - ch * q.vy, q.hp, q.hr);
    const kit = pal.kitten, head = ell(H, Vh, B ? B.head : kit ? [22.5, 28, 21.8] : [21.5, 26, 21]);
    P.push([1, head.x, head.y, head.rx, head.ry, cos(head.an), sin(head.an), 6]);
    const inHead = v => { const w = app(Rh, v); return pt([H[0] + w[0], H[1] + w[1], H[2] + w[2]]); };
    const ears = B ? [1, -1].map(s => { const [x, y, z, a, X, Y, Z, b] = B.ear; return cone(inHead([x, y * s, z]), a, inHead([lerp(X, X - 3, q.ear), Y * s, lerp(Z, Z - 5, q.ear)]), b, 3); }) : [1, -1].map(s => cone(inHead([-1, (kit ? 15.5 : 14.5) * s, 10]), kit ? 9.8 : 9.2, inHead([lerp(-2, -14, q.ear), lerp(kit ? 20.5 : 19.5, 24, q.ear) * s, lerp(kit ? 33.5 : 38, kit ? 25 : 27, q.ear)]), kit ? 2.4 : 1.5, 5));

    const snout = B && (([x, z, a, X, Z, b]) => cone(inHead([x, 0, z]), a, inHead([lerp(X, x + 9, q.tuck), 0, Z]), b, 7))(B.nose);

    // 身體
    const C = [q.cx, 0, q.cz], R = [q.rx, 0, q.rz];
    const trunk = [1, -1].map(s => cone(pt([C[0], 5.5 * s, C[2]]), q.cr, pt([R[0], 5 * s, R[2]]), q.rr, 11));
    if (B && B.neck) trunk.push(cone(pt([C[0] + 2, 0, C[2] + 3]), B.neck, inHead([-3, 0, -3]), B.neck, 9));
    const mid = pt([(C[0] + R[0]) / 2, 0, (C[2] + R[2]) / 2]);
    const len = hypot(C[0] - R[0], C[2] - R[2]), pitch = atan2(C[2] - R[2], C[0] - R[0]);
    const dome = B && B.dome || 0, body = ell([(C[0] + R[0]) / 2, 0, (C[2] + R[2]) / 2 + dome * .6], mul(root, rot(0, pitch, 0)), [len / 2 + (q.cr + q.rr) / 2 + dome * .4, (q.cr + q.rr) / 2 + 5.5 + dome * .3, (q.cr + q.rr) / 2 + .5 + dome]);
    if (dome) P.push([1, body.x, body.y, body.rx, body.ry, cos(body.an), sin(body.an), 9]);

    // 腳
    const lk = B ? B.leg : 1;
    const legs = [['fl', C, 1, 8], ['fr', C, -1, 8], ['bl', R, 1, 9], ['br', R, -1, 9]].map(([n, J, s, r]) => {
      const f = [q[n + 'x'], q[n + 'y'], q[n + 'z']], a = pt([J[0], 7 * s, J[2] - 5]), b = pt(f), up = ease((f[2] - 20) / 16), toe = pt([f[0] + 3.5 * (1 - up), f[1], f[2] - .4]);
      return { back: J === R, a: cone(a, r * lk, b, 6.6 * lk, 6), b: cone(b, 6.6 * lk, toe, 6.2 * lk, 4), up, d: (a[2] + b[2]) / 2 + up * 14 };
    });

    // 尾巴
    const T = [], n = 8, fr = clamp(q.ls, 0, 1) * max(0, sh) ** 4; // 正對觀眾時尾巴往旁邊彎，才不會疊在耳朵後
    let tp = [R[0] - q.rr * (B && B.back || .75), 0, R[2] + q.rr * q.tb];
    for (let i = 0; i <= n; i++) {
      T.push(pt(tp)); const k = i / n, s = dir(PI + q.ts + fr * 1.05 + q.tsc * k, lerp(q.tu + q.tc * k, .1 + 1.25 * k, fr));
      tp = tp.map((v, j) => v + s[j] * 6.4 * q.tl); tp[2] = max(-q.hop * q.hang + lerp(B ? max(4, B.tail[0] * lerp(.9, .4, k)) : 4, -30, min(1, abs(q.lean) + abs(q.rp) * 2)), tp[2]);
    }
    const tr = i => { if (!B) return lerp(5, 2.9, i / n); const u = i / n * 3, j = min(2, u | 0); return lerp(B.tail[j], B.tail[j + 1], u - j) * lerp(1, .6, q.tuck); }, tail = T.slice(1).map((p, i) => cone(T[i], tr(i), p, tr(i + 1), i ? 2.5 : 10));

    c.save(); c.scale(scale, scale); c.lineCap = c.lineJoin = 'round';

    // 柔和的影子，往右邊落
    if (o.shadow !== false) for (const [v, r, al] of [[C, 26, .17], [R, 24, .15], [H, 22, .09]]) {
      const lay = app(tip, [v[0], v[1], v[2] - PV]), z = v === H ? lay[2] + PV : 20, g0 = app(W, [lay[0], lay[1], 0]), x = g0[0] + 5 + z * .3, y = g0[1] + 1 - z * .05;
      c.save(); c.translate(x, y); c.scale(1, .42); const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(0,0,0,${al * 1.5})`); g.addColorStop(.5, `rgba(0,0,0,${al})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.restore();
    }

    if (o.fire > .02) drawFire(c, o.fire, o.burn || 0, ch, sh, o.whirl ?? 1);
    const shape = outline(P);
    c.strokeStyle = RIM; c.lineWidth = 8.6; c.stroke(shape);
    if (pal.white || pal.edge) { c.strokeStyle = pal.edge || pal.fur; c.lineWidth = 2.4; c.stroke(shape); }
    c.fillStyle = pal.fur; c.fill(shape);
    c.save(); c.clip(shape);

    const blob = ([a, ra, b, rb], g, col) => {
      const l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; ra += g; rb += g;
      c.fillStyle = col; c.beginPath(); c.arc(a[0], a[1], ra, 0, 7); c.fill(); c.beginPath(); c.arc(b[0], b[1], rb, 0, 7); c.fill();
      c.beginPath(); c.moveTo(a[0] + nx * ra, a[1] + ny * ra); c.lineTo(b[0] + nx * rb, b[1] + ny * rb); c.lineTo(b[0] - nx * rb, b[1] - ny * rb); c.lineTo(a[0] - nx * ra, a[1] - ny * ra); c.fill();
    };
    const mark = min(1, abs(q.ls - .5) * 2.4);
    const shown = (l, by, on) => !on ? 1 : min(1, ...by.map(([a, ra, b2, rb]) => { // 腳掌露出來多少：0 全遮住、1 看得清楚
      const p = [(l.b[0][0] + l.b[2][0]) / 2, (l.b[0][1] + l.b[2][1]) / 2], x = b2[0] - a[0], y = b2[1] - a[1], u = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y + .01), 0, 1);
      return ease((hypot(p[0] - a[0] - x * u, p[1] - a[1] - y * u) - lerp(ra, rb, u) + 1.5) / 5);
    }));
    const parts = [{
      d: body.d, draw() {
        trunk.forEach(t => blob(t, 0, pal.fur)); if (dome) body.fill(pal.fur);
        if (pal.side) { const w = clamp(q.ls, 0, 1), a = lerp(.62, .42, w), b = lerp(1.05, .74, w); trunk.slice(0, 2).forEach(([p, ra, e, rb]) => { const m = t => [lerp(p[0], e[0], t), lerp(p[1], e[1], t)]; blob([m(a), lerp(ra, rb, a), m(b), lerp(ra, rb, b)], .6, pal.side); }); } // 身體中段一整圈淺色
        if (pal.scale) for (const [i, x] of [.62, .3, -.02, -.34, -.66].entries()) for (const f of i % 2 ? [0, .62, -.62, 1.24, -1.24] : [.31, -.31, .93, -.93, 1.55, -1.55]) body.patch(chevron(x, f), pal.scale);
        if (pal.stripe) for (const x of q.ls > .5 ? [-.72, -.42, -.12, .18, .46] : [-.62, -.32, -.02]) if (mark > .1) body.patch(band(x, .052 * mark, x < -.6 ? .8 : 1.25), pal.stripe);
      }
    }, {
      d: (T[3][2] + T[n][2]) / 2 - (dome ? 10 : 0), draw() {
        tail.slice(1).forEach(t => blob(t, .8, pal.seam)); tail.forEach(t => blob(t, 0, pal.fur));
        if (pal.tip) for (const i of [n - 3, n - 2, n - 1]) blob(tail[i], .4, pal.tip);
        if (pal.scale) { c.strokeStyle = pal.scale; c.lineWidth = 2; for (const i of [1, 2.4, 3.8, 5.2]) { const j = i | 0, a = T[j], b = T[j + 1], l = hypot(b[0] - a[0], b[1] - a[1]); if (l < 2) continue; const x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, m = [lerp(a[0], b[0], i - j), lerp(a[1], b[1], i - j)], w = tr(i) * .42; c.beginPath(); c.moveTo(m[0] - x * w - y * w, m[1] - y * w + x * w); c.lineTo(m[0] + x * 1.5, m[1] + y * 1.5); c.lineTo(m[0] - x * w + y * w, m[1] - y * w - x * w); c.stroke(); } }
        if (pal.white) blob(tail[n - 1], .4, pal.white);
        if (pal.stripe) {
          c.lineCap = 'butt'; c.strokeStyle = pal.stripe;
          for (const i of [2, 3.5, 5, 6.3]) { const j = i | 0, f = i - j, a = T[j], b = T[j + 1], m = u => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)], s = m(f), e = m(f + .4); c.beginPath(); c.moveTo(s[0], s[1]); c.lineTo(e[0], e[1]); c.lineWidth = tr(i) * 2 + 1; c.stroke(); }
          c.lineCap = 'round'; blob(tail[n - 1], .4, pal.stripe);
        }
      }
    }, { d: head.d + 4, draw: drawHead }];
    if (pal.white && pitch > .3 && q.ls < .8) parts.push({
      d: head.d + 3.9, draw() { // 上寬下尖的圍兜，上緣藏在下巴後面
        const p = pitch - .3, u = [cos(p), 0, -sin(p)], k = ease((pitch - .3) / .5) * ease(dot3(u, body.n) / .4) * ease((.8 - q.ls) / .5) * (1 - min(1, abs(q.rp) * 3 + (o.ball || 0)));
        if (k > .08) body.patch([[0, .62], [.5, .5], [.66, .16], [.5, -.16], [.24, -.42], [0, -.56], [-.24, -.42], [-.5, -.16], [-.66, .16], [-.5, .5]].map(([a, b]) => unit([u[0] + sin(p) * b * k, a * k, u[2] + cos(p) * b * k])), pal.white);
      }
    });
    for (const l of legs) parts.push({
      d: l.d, draw() {
        if (q.ls < .5 && l.up < .1 && l.back) { if (pal.white) { blob(l.b, 1.3, pal.fur); blob(l.b, -.3, pal.white); } return; }
        const [a, , b] = l.a, g = c.createLinearGradient(a[0], a[1], b[0] + .01, b[1]); g.addColorStop(lerp(.35, .1, l.up), pal.fur); g.addColorStop(lerp(.85, .5, l.up), pal.seam);
        blob(l.a, .75, g); if (l.up > .3) blob(l.b, .75, pal.seam);
        blob(l.a, 0, pal.fur); blob(l.b, 0, pal.paw || pal.fur);
        if (pal.pad && !l.back && sh > .2 && l.up > .5) { // 舉起來的手掌：粉紅肉球
          const [p, , e] = l.b, x = e[0], y = e[1], an = atan2(b[1] - a[1], b[0] - a[0]) + PI / 2, k = ease((l.up - .5) * 2.5) * lk; c.save(); c.translate(lerp(p[0], x, .5), lerp(p[1], y, .5)); c.rotate(an); c.scale(k, k); c.fillStyle = pal.pad;
          c.beginPath(); c.ellipse(0, 1.6, 2.7, 2.1, 0, 0, 7); c.fill(); for (const [u, v] of [[-3, -1.6], [0, -3], [3, -1.6]]) { c.beginPath(); c.arc(u, v, 1.15, 0, 7); c.fill(); } c.restore();
        }
        const m = f => [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
        if (pal.white) { const p = m(.86); blob([p, l.b[1], l.b[0], l.b[1]], 1, pal.fur); blob(l.b, 1, pal.fur); const see = min(shown(l, trunk, l.d < body.d), ...legs.map(k => k === l || k.d <= l.d ? 1 : shown(l, [k.b, k.a], true))); // 快被肚子或別隻腳遮住時，白襪先縮起來，不留碎片
          if (see > .98) blob([p, l.b[1] - .9, l.b[0], l.b[1] - .5], 0, pal.white); if (see > .05) blob([l.b[0], (l.b[1] - .5) * see, l.b[2], (l.b[3] - .5) * see], 0, pal.white); }
        if (pal.stripe && q.ls > .55) { // 腿上兩道短紋
          const an = atan2(b[1] - a[1], b[0] - a[0]) - PI / 2;
          for (const f of [.62, .9]) { const p = m(f); c.save(); c.translate(p[0], p[1]); c.rotate(an); c.scale(1, mark); c.beginPath(); c.moveTo(-8, -1.6); c.quadraticCurveTo(-1, 1.4, 4, -.3); c.quadraticCurveTo(-1, 3.8, -8, 1.6); c.fillStyle = pal.stripe; c.fill(); c.restore(); }
        }
      }
    });
    parts.sort((a, b) => a.d - b.d).forEach(p => p.draw());

    function drawHead() {
      const dx = mid[0] - head.x, dy = mid[1] - head.y, l = hypot(dx, dy) || 1;
      head.fill(pal.seam, dx / l * 1.1, dy / l * .12); ears.forEach(e => { blob(e, 0, pal.mask ? pal.face : pal.fur); if (pal.inner && sh > -.2) { c.fillStyle = pal.inner; c.beginPath(); c.arc(e[2][0], e[2][1] + .6, e[3] * .55, 0, 7); c.fill(); } });
      const near = snout && snout[2][2] > head.d, muzzle = () => { if (!snout) return; blob(snout, 0, pal.face || pal.fur); if (pal.nose && q.tuck < .5 && near) { const [x, y, z, a, b] = B.tipnose, p = inHead([x, y, z]); c.beginPath(); c.ellipse(p[0], p[1], a, b, 0, 0, 7); c.fillStyle = pal.nose; c.fill(); if (pal.blush && sh > .1) { const w = 2.7 * min(1, sh * 1.4), g = q.happy > .5 ? -1.7 : 1.7, Y = p[1] + (g < 0 ? 5.6 : 4); c.beginPath(); c.moveTo(p[0] - w, Y + g); c.quadraticCurveTo(p[0] - w * .3, Y, p[0], Y); c.quadraticCurveTo(p[0] + w * .3, Y, p[0] + w, Y + g); c.strokeStyle = pal.lid; c.lineWidth = 1.2; c.stroke(); } } }; if (!near) muzzle(); head.fill(pal.fur);
      if (pal.face) furFace(); if (near) muzzle();
      if (pal.white) head.patch([[0, o.fx === 'load' ? .14 : .52], [.06, o.fx === 'load' ? .08 : .3], [.09, .02], [.16, -.24], [.44, -.36], [.66, -.62], [.62, -.98], [.3, -1.3], [-.3, -1.3], [-.62, -.98], [-.66, -.62], [-.44, -.36], [-.16, -.24], [-.09, .02], [-.06, o.fx === 'load' ? .08 : .3]].map(a => dir(...a)), pal.white);
      if (pal.stripe) {
        for (const [a, lo, hi] of [[0, .42, 1.05], [.3, .5, .98], [-.3, .5, .98], [PI, .1, .85], [PI - .45, .2, .75], [PI + .45, .2, .75]]) if (o.fx !== 'load' || abs(a) > 1) head.patch(leaf(a, lo, hi, .06), pal.stripe);
        for (const s of [1, -1]) for (const e of [-.12, -.36]) head.patch([dir(1.05 * s, e - .02), dir(1.3 * s, e + .05), dir(1.62 * s, e + .04), dir(1.3 * s, e - .07)], pal.stripe);
      }
      face();
    }
    function furFace() {
      if (pal.mask) { // 雪貂：淺色臉圈、眼睛一帶稍深、奶油色嘴邊、小眉點和腮紅
        head.patch(oval(0, -.1, 1.04, .86), pal.mask); head.patch(oval(0, .01, .8, .6), pal.near); head.patch(oval(0, -.48, .44, .34), pal.face);
        for (const s of [1, -1]) { if (o.fx !== 'load') head.patch(oval(.2 * s, .41, .085, .065), pal.mask); head.patch(oval(.66 * s, -.36, .16, .11), pal.blush); }
      } else { // 穿山甲：臉是淺色的，頭頂往後都是鱗片
        head.patch(oval(0, -.34, 1.3, .66), pal.face);
        for (const [a, e] of [[0, .72], [.62, .66], [-.62, .66]]) head.patch([[a - .2, e + .02], [a, e - .2], [a + .2, e + .02], [a + .2, e + .13], [a, e - .07], [a - .2, e + .13]].map(v => dir(...v)), pal.scale);
      }
    }
    function on(az, el, fn) { // 貼著頭的曲面畫
      const u = dir(az, el), p = head.at(u); if (p[2] < .08) return;
      const r = head.r, X = app(Vh, unit([-sin(az) * r[0], cos(az) * r[1], 0])), Y = app(Vh, unit([sin(el) * cos(az) * r[0], sin(el) * sin(az) * r[1], -cos(el) * r[2]]));
      c.save(); c.transform(X[0], X[1], Y[0], Y[1], p[0], p[1]); fn(); c.restore();
    }
    function face() {
      for (const s of [1, -1]) on((B ? B.eyes[0] : kit ? .45 : .42) * s, B ? B.eyes[1] : kit ? -.13 : -.1, () => {
        if (B) c.scale(B.eyes[2] / 5, B.eyes[2] / 5);
        c.strokeStyle = pal.lid; c.lineWidth = 1.9; c.beginPath();
        if (q.dizzy > .5) { for (let i = 0; i < 24; i++) { const a = i * .6 + (o.t || 0) * 8, r = i * .26; c.lineTo(cos(a) * r, sin(a) * r); } c.lineWidth = 1.5; c.stroke(); return; }
        if (q.eye < .15) { if (q.happy > .5) c.arc(0, 2.6, 5, PI * 1.12, PI * 1.88); else c.arc(0, -2.4, 5, PI * .14, PI * .86); c.stroke(); return; }
        if (B) { c.beginPath(); c.ellipse(0, 0, 5, 5.4 * q.eye, 0, 0, 7); c.fillStyle = pal.lid; c.fill(); if (q.eye > .5) { c.beginPath(); c.arc(-1.5, -1.9 * q.eye, 1.5, 0, 7); c.fillStyle = '#fff'; c.fill(); } return; }
        if (pal.eye === 'ring') { const e = kit ? 6.7 : 5.8; c.ellipse(0, 0, e, e * q.eye, 0, 0, 7); c.fillStyle = '#050505'; c.fill(); c.stroke(); if (kit && q.eye > .5) { c.beginPath(); c.arc(-1.9, -2.3 * q.eye, 1.6, 0, 7); c.fillStyle = '#fff'; c.fill(); } return; }
        c.ellipse(0, 0, 6.2, 6.2 * q.eye, 0, 0, 7); c.fillStyle = '#fff3d6'; c.fill(); c.beginPath(); c.ellipse(0, 0, 4.1, 4.4 * q.eye, 0, 0, 7); c.fillStyle = '#120a04'; c.fill();
      });
      if (o.fx === 'load') on(0, .46, () => { // 額頭上的載入圈
        for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; c.save(); c.rotate(a); c.globalAlpha = .15 + .85 * (((i / 9 - (o.t || 0) * 1.1) % 1 + 1) % 1); c.fillStyle = B ? GOLD : '#fff'; c.beginPath(); c.ellipse(0, -6.4, B ? 1.3 : 1, B ? 2.1 : 1.9, 0, 0, 7); c.fill(); c.restore(); }
      });
    }
    c.restore();
    drawFx(c, o.fx, o.t || 0, { head, tip: pt([50, 0, 4]), ch, sh, left: o.left, say: pal.say });
    c.restore();
    return shape;
  }

  /* ---------- 小符號：全部只用金、黑、灰 ---------- */
  // 風火輪：滾到上限時，三朵火苗繞著貓轉，圓頭貼著貓、尾巴往外飄。k：火勢 0～1，b：轉到哪裡，s：順時針 1、逆時針 -1
  function drawFire(c, k, b, ch, sh, s) {
    const n = 26, grow = ease(k), flame = (a0, span, w, r0, lift, wave) => {
      const C = [], T = [], L = [], R = [];
      for (let j = 0; j <= n; j++) { const u = (j / n) ** 1.25, a = a0 - s * span * u, r = r0 + lift * u ** 1.7 + sin(u * 5 - wave) * 1.6 * u; C.push([cos(a) * r, sin(a) * r]); T.push(w * (u < .16 ? sqrt(max(0, 1 - ((.16 - u) / .16) ** 2)) : (1 - (u - .16) / .84) ** 1.05)); }
      C.forEach((p, j) => { const q = C[min(n, j + 1)], o = C[max(0, j - 1)], x = q[0] - o[0], y = q[1] - o[1], l = hypot(x, y) || 1, h = T[j] / l; L.push([p[0] - y * h, p[1] + x * h]); R.unshift([p[0] + y * h, p[1] - x * h]); });
      smooth(c, L.concat(R));
    };
    const all = (off, ...v) => { c.beginPath(); for (let i = 0; i < 3; i++) flame(b + i * PI * 2 / 3 - s * off, ...v, b * 3 + i); };
    c.save(); c.translate(-ch, -23); c.scale(lerp(.7, 1, grow), lerp(.7, 1, grow)); c.globalAlpha = min(1, k * 2); c.lineJoin = 'round';
    all(0, 1.8 * grow + .1, 7.5, 35, 17); c.strokeStyle = RIM; c.lineWidth = 5.5; c.stroke(); c.fillStyle = GOLD; c.fill();
    all(.1, 1 * grow + .1, 3.4, 34, 6); c.fillStyle = '#f8e3a3'; c.fill();
    c.restore();
  }
  function drawFx(c, fx, t, k) {
    const { head } = k; if (!fx || fx === 'load') return;
    if (fx === 'hit' && t > .1 && t < .3) {
      const a = atan2(k.sh * .5, k.ch); c.globalAlpha = 1 - max(0, t - .2) / .1; c.strokeStyle = INK; c.lineWidth = 1.9;
      for (const d of [-.85, 0, .85]) { c.beginPath(); c.moveTo(k.tip[0] + cos(a + d) * 5, k.tip[1] + sin(a + d) * 5); c.lineTo(k.tip[0] + cos(a + d) * 11, k.tip[1] + sin(a + d) * 11); c.stroke(); }
      c.globalAlpha = 1;
    }
    c.translate(head.x, head.y);
    if (fx === 'heart') {
      const show = min(1, t * 4, max(0, k.left ?? 2.6 - t) * 4); // 摸多久，愛心就冒多久
      for (let i = 0; i < 4; i++) {
        const p = (t * .8 + i / 4) % 1, s = .5 + (i % 3) * .14; c.save(); c.globalAlpha = show * min(1, p * 5, (1 - p) * 2.5); c.translate([-26, 24, 6, 34][i] + sin(p * 5 + i) * 3, -30 - p * 24); c.scale(s, s);
        c.beginPath(); c.moveTo(0, 8); c.bezierCurveTo(-13, -1, -7, -11, 0, -4.5); c.bezierCurveTo(7, -11, 13, -1, 0, 8); c.strokeStyle = RIM; c.lineWidth = 4; c.stroke(); c.fillStyle = GOLD; c.fill(); c.restore();
      }
    }
    if (fx === 'star' && t > 1.2 && t < 3.3) for (let i = 0; i < 6; i++) {
      const a = t * 3.6 + i * PI / 3, r = 2.6 + (i % 2) * 1.6; c.save(); c.globalAlpha = min(1, (t - 1.2) * 4, (3.3 - t) * 4); c.translate(cos(a) * 25, -33 + sin(a) * 8); c.beginPath();
      for (let j = 0; j < 10; j++) { const R = j % 2 ? r * .48 : r, b = j * PI / 5 - PI / 2; c.lineTo(cos(b) * R, sin(b) * R); } c.closePath(); c.strokeStyle = RIM; c.lineWidth = 2.5; c.stroke(); c.fillStyle = GOLD; c.fill(); c.restore();
    }
    if (fx === 'zzz') for (let i = 0; i < 3; i++) {
      const p = (t * .36 + i / 3) % 1, s = 2 + p * 3.2; c.save(); c.globalAlpha = min(1, p * 6, (1 - p) * 2.5) * ease(t * 1.5); c.translate((k.ch > 0 ? 24 : 14) + p * 13, -30 - p * 28); c.rotate(.12);
      c.beginPath(); c.moveTo(-s, -s); c.lineTo(s, -s); c.lineTo(-s, s); c.lineTo(s, s); c.strokeStyle = '#3c3c3c'; c.lineWidth = 1.7; c.stroke(); c.restore();
    }
    if (fx === 'meow') {
      const s = ease(t / .14) * ease((1.1 - t) / .14); if (s < .02) return;
      c.translate(-4, -46); c.scale(s, s); c.strokeStyle = '#111'; c.fillStyle = '#fff'; c.lineWidth = 1.9;
      for (const [x, y, r] of [[3, -1, 1.7], [0, -7, 2.7]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke(); }
      c.beginPath(); c.ellipse(-8, -23, 25, 12.5, -.03, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#111'; c.font = '800 13px Figtree,"PingFang TC","Noto Sans TC",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k.say || 'Meow!', -5, -22);
    }
  }

  /* ---------- 一隻活的貓 ---------- */
  // 臨界阻尼彈簧：回傳朝 0 收斂後的 [位置, 速度]，不會過衝也不會抖
  const damp = (x, v, w, dt) => { const e = exp(-w * dt), j = (v + w * x) * dt; return [(x + j) * e, (v - w * j) * e]; };
  const wrap = a => atan2(sin(a), cos(a));

  class Cat {
    constructor(kind = 'black') {
      this.kind = kind; this.next = null; this.act = 'idle'; this.t = 0; this.phase = 0; this.amp = 1; this.rp = 0;
      this.h = PI * .78; this.hv = 0; this.ht = null; this.sp = 0; this.acc = 0; this.lastSp = 0; this.side = 1; this.h0 = 0; this.turns = 0;
      this.base = this.goal('idle', 0); this.bv = {}; this.off = {}; this.ov = {}; this.feet = {}; this.at = null; this.vel = [0, 0]; this.mix = 0; this.going = false; this.q = { ...this.base };
    }
    goal(act, t) {
      const clip = CLIPS[act], g = { ...STAND, ...clip.q(t, this) };
      if (g.rp === 0) g.rp = this.rp; return g;
    }
    // 換動作：把「目前姿勢與速度」跟新動作的差距記下來，再慢慢消掉，所以不會跳格
    set(act, again) {
      if (act === this.act && !again) return;
      if (this.next && act !== 'swap') { this.kind = this.next; this.next = null; }
      this.act = act; this.t = 0; this.rp = 0;
      if (act === 'dizzy') { this.side = cos(this.h) < 0 ? 1 : -1; this.h0 = this.h; this.turns = wrap((this.side > 0 ? PI - .45 : .45) - this.h) + PI * 4; }
      const a = this.goal(act, 0), b = this.goal(act, 1 / 60);
      for (const n in a) { this.off[n] = this.base[n] - a[n]; this.ov[n] = clamp((this.bv[n] || 0) - (b[n] - a[n]) * 60, -400, 400); }
      const r = this.base.rp % (PI * 2), rest = r > 0 ? r - PI * 2 : r + PI * 2; // 滾到一半就順著滾完
      this.off.rp = abs(rest) < 4.4 ? rest : r;
    }
    get done() { const l = CLIPS[this.act].len; return !!l && this.t >= l; }
    step(dt) {
      const clip = CLIPS[this.act]; this.t += dt;
      if (this.next && this.t > .24) { this.kind = this.next; this.next = null; }
      const g = this.goal(this.act, this.t), w = clip.fx === 'hit' ? 42 : clip.len && clip.len < .6 ? 32 : this.act === 'run' || this.act === 'walk' ? 17 : 12;
      this.aim = { ...g };
      for (const n in g) { const o = damp(this.off[n] || 0, this.ov[n] || 0, w, dt); this.off[n] = o[0]; this.ov[n] = o[1]; g[n] += o[0]; this.bv[n] = (g[n] - this.base[n]) / dt; }
      this.base = g;

      // 轉身
      if (clip.face) { const a = this.act === 'sleep' || (this.act === 'lie' && this.t > 1.3) ? .16 : .55; this.ht = clip.face === 'held' ? PI / 2 : clip.face === 'pet' ? (sin(this.h) > -.25 ? null : cos(this.h) < 0 ? PI + .1 : -.1) : cos(this.h) < 0 ? PI - a : a; } // 被摸時不轉圈：背對著才小步轉成側面
      if (this.act === 'dizzy') { const h = this.h0 + this.turns * ease(min(1, this.t / 1.2) ** .75); this.hv = (h - this.h) / dt; this.ht = null; }
      else if (this.ht !== null) {
        let e = wrap(this.ht - this.h);
        if (abs(e) > 2.3) { const side = abs(this.hv) > 1.5 ? this.hv : sin(this.h + e / 2) > -.05 ? e : -e; if (side * e < 0) e -= Math.sign(e) * PI * 2; } // 回頭時從面向你的那側轉
        const slim = 1 / (1 + ((CATS[this.kind].body || {}).long > 1 ? (CATS[this.kind].body.long - 1) * TURN : 0)), o = damp(-e, this.hv, clip.face ? 8 : 15 * slim, dt), top = 13 * slim * slim; this.hv = clamp(o[1], -top, top); // 身體長的轉身慢一點，後腳才跟得上
      } else this.hv *= exp(-dt * 7);
      this.h += this.hv * dt; if (this.act === 'dizzy' && this.t > 1.2) this.hv = 0;

      // 附帶動作：尾巴拖後、頭先轉、過彎傾身、起步後坐、煞車前傾
      this.acc += ((this.sp - this.lastSp) / dt - this.acc) * (1 - exp(-dt * 12)); this.lastSp = this.sp;
      const q = this.q = { ...g }, up = this.act === 'roll' || this.act === 'swap' ? 0 : clamp(g.ls, 0, 1), go = clamp(this.acc / 7000, -1, 1) * up, tv = this.hv * up;
      q.ts += tv * .055; q.yaw -= clamp(tv * .045, -.45, .45); q.lean += tv * .012 * min(1, this.sp / 400);
      if (go > 0) { q.cz += go * 3; q.rz -= go * 3; q.tu -= go * .25; } else { q.cz += go * 4; q.hz += go * 5; q.hx -= go * 2; q.rz -= go * 2.5; q.tu -= go * .35; }
    }
    // 腳步：踩著的腳釘在地面上，身體從上面經過；步頻與步幅由實際速度決定，所以不會滑。x, y 是身體在地面上的位置
    plant(x, y, dt, march) {
      const q = this.q, act = this.act, all = ['fl', 'fr', 'bl', 'br'], full = act === 'walk' || act === 'run', use = full || act === 'idle' ? all : CLIPS[act].free || [], c = cos(this.h), s = sin(this.h);
      const old = this.at || [x, y], far = hypot(x - old[0], y - old[1]) > 200, k0 = 1 - exp(-dt * 30); this.at = [x, y]; if (far) this.feet = {};
      for (const i of [0, 1]) this.vel[i] += ((far ? 0 : (this.at[i] - old[i]) / dt) - this.vel[i]) * k0;
      const B = CATS[this.kind].body, ext = B ? (B.long - 1) * clamp(q.ls, 0, 1) : 0; let D = 0; // D：身體加長後，這隻腳往前或往後移了多少（和 build 一致）
      const local = w => { const a = w[0] - x, b = w[1] - y; return [c * a + s * b - D, s * a - c * b]; }, world = l => [x + c * (l[0] + D) + s * l[1], y + s * (l[0] + D) - c * l[1]];
      const vf = c * this.vel[0] + s * this.vel[1], vs = s * this.vel[0] - c * this.vel[1], U = hypot(vf, vs) + abs(this.hv) * (11 + ext * 13);
      this.going = U > (this.going ? 12 : 22); const moving = this.going || march;
      this.mix += (ease((U - 170) / 170) - this.mix) * (1 - exp(-dt * 12)); const m = this.mix;
      const R = lerp(lerp(6, 13, min(1, U / 220)), 22, m), f = lerp(clamp(.6 * U / (2 * R), 1.6, 5.2), clamp(3.2 + U / 520, 3.4, 8.4), m), duty = clamp(2 * R * f / max(U, 1), .13, lerp(.66, .56, m)), hold = duty / f;
      if (moving) this.phase += 2 * PI * f * dt;
      const tip = rot(0, q.rp, q.lean), stepping = n => this.feet[n] && this.feet[n].step;
      for (const n of all) {
        D = ext * (n[0] === 'b' ? -20 : 6);
        const real = () => { const v = app(tip, [q[n + 'x'] + D, q[n + 'y'], q[n + 'z'] - 22]); v[0] -= D; v[2] += 22 + q.hop; return v; }, F = this.feet[n] = this.feet[n] || { l: real(), live: false }; // real：腳實際在地面上的位置
        if (!use.includes(n)) { F.live = false; F.l = real(); continue; }
        const side = WALK[n][2], rest = full ? [lerp(WALK[n][1], RUN[n][1], m), 11 * side] : [this.aim[n + 'x'], this.aim[n + 'y']];
        const wide = ext * min(1, abs(this.hv) / 3) * WIDE, side2 = lerp(11, 6, m) + wide, lead = [(vf + this.hv * rest[1]) * hold / 2, (vs - this.hv * (rest[0] + D)) * hold / 2], ll = hypot(...lead), cut = ll > R + 3 + wide ? (R + 3 + wide) / ll : 1; lead[0] *= cut; lead[1] = clamp(lead[1] * cut, -side2, side2); const was = F.l;
        const u = (((this.phase / (PI * 2) + lerp(WALK[n][0], RUN[n][0], m)) % 1) + 1) % 1, down = u < duty;
        const lift = to => { F.on = false; F.from = F.l.slice(); F.step = to; F.k = 0; F.s0 = clamp((u - duty) / (1 - duty), 0, .9); };
        if (!F.live) { F.live = true; F.on = true; F.w = world(F.l); if (F.l[2] > 9) lift(true); }
        if (F.on) {
          const l = local(F.w), e = hypot(l[0] - rest[0], l[1] - rest[1]), a = clamp(l[0], rest[0] - R - 9, rest[0] + R + 9), b = clamp(l[1], rest[1] - side2 - 3, rest[1] + side2 + 3);
          if (a !== l[0] || b !== l[1]) { l[0] = a; l[1] = b; F.w = world(l); } // 腿伸不了那麼遠：急轉時跟著身體走
          F.l = [l[0], l[1], F.l[2] + (6.5 - F.l[2]) * (1 - exp(-dt * 40))];
          if (moving) { if (!down) lift(false); }
          else if (e > 2.5 && !(n === 'fl' || n === 'br' ? stepping('fr') || stepping('bl') : stepping('fl') || stepping('br'))) lift(true); // 停下來：對角的腳輪流小步收回
        } else {
          if (!moving && !F.step) { F.from = F.l.slice(); F.step = true; F.k = 0; }
          if (F.step) F.k = min(1, F.k + dt / .13); else F.k = down ? 1 : clamp(((u - duty) / (1 - duty) - F.s0) / (1 - F.s0), 0, 1);
          const go = F.step && !moving ? [0, 0] : F.k >= 1 && !F.step ? lead.map(v => v * (1 - 2 * u / duty)) : lead, e = ease(F.k), up = F.step ? min(6, 2 + hypot(F.from[0] - rest[0], F.from[1] - rest[1]) * .4) : lerp(7.5, 12, m);
          F.l = [lerp(F.from[0], rest[0] + go[0], e), lerp(F.from[1], rest[1] + go[1], e), lerp(F.from[2], 6.5, F.k) + sin(F.k * PI) * up];
          if (F.k >= 1) { F.on = true; F.step = false; F.w = world(F.l); }
        }
        const go2 = hypot(F.l[0] - was[0], F.l[1] - was[1]), top = dt * 1050; // 腳一格最多移動這麼多，不會瞬間換位
        if (go2 > top) { F.l[0] = lerp(was[0], F.l[0], top / go2); F.l[1] = lerp(was[1], F.l[1], top / go2); if (F.on) F.w = world(F.l); }
        const d = [F.l[0] + D, F.l[1], F.l[2] - 22 - q.hop]; // 抵消身體的彈跳與傾斜，腳才會留在地上
        [n + 'x', n + 'y', n + 'z'].forEach((key, i) => { const v = tip[0][i] * d[0] + tip[1][i] * d[1] + tip[2][i] * d[2] + (i === 2 ? 22 : i ? 0 : -D); this.bv[key] = clamp((v - (this.shown?.[key] ?? v)) / dt, -300, 300); q[key] = this.base[key] = v; });
      }
      this.shown = { ...q };
    }
    rescale(r) { if (!this.at) return; const o = this.at; this.at = o.map(v => v * r); for (const n in this.feet) { const F = this.feet[n]; if (F.w) F.w = F.w.map((v, i) => v - o[i] + this.at[i]); } }
    draw(c, scale, o = {}) { return drawCat(c, CATS[this.kind], this.q, this.h, scale, { t: this.t, fx: CLIPS[this.act].fx, left: this.left, fire: this.fire, burn: this.burn, whirl: this.whirl, ...o }); }
    static pose(kind, act, t, h = PI * .78) { const k = new Cat(kind); k.act = act; k.side = cos(h) < 0 ? 1 : -1; k.phase = k.t = t; k.h = h; k.pet = .7; k.q = { ...STAND, ...CLIPS[act].q(t, k) }; if (act === 'roll') k.q.rp = t; return k; }
  }

  /* ---------- 聲音 ---------- */
  let ac;
  // 喵叫與呼嚕是真貓錄音（cat-sounds.js），需要時才載入；先解碼好，叫的時候不會慢半拍
  const HOME = document.currentScript ? document.currentScript.src : '', clips = {}; let coming = null;
  const fetchClips = () => coming = coming || new Promise((ok, no) => { if (window.CatSounds) return ok(); const s = document.createElement('script'); s.src = new URL('cat-sounds.js', HOME || location.href); s.onload = ok; s.onerror = no; document.head.append(s); }).then(() => {
    const off = new OfflineAudioContext(1, 1, 44100);
    return Promise.all(Object.entries(window.CatSounds).map(([k, v]) => off.decodeAudioData(Uint8Array.from(atob(v), c => c.charCodeAt(0)).buffer).then(b => { const d = b.getChannelData(0); let i = 0; while (i < 6000 && abs(d[i]) < .004) i++; clips[k] = { b, from: i / b.sampleRate }; })));
  }).catch(() => { coming = null; });
  const Sound = {
    on: true, playing: null, vol: { hit: .7, voice: .7 }, // hit 打擊聲、voice 叫聲與呼嚕，0～1
    amp(k) { return (Sound.vol[k] / .7) ** 1.6; },
    get() { if (!Sound.on) return null; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume().catch(() => { }); Sound.rest(); return ac; } catch (e) { return null; } },
    get state() { return ac ? ac.state : 'none'; },
    rest() { clearTimeout(Sound.nap); Sound.nap = setTimeout(() => Sound.playing ? Sound.rest() : ac.suspend().catch(() => { }), 20000); }, // 安靜一陣子就關掉聲音輸出，電腦才能正常睡眠
    env(a, peak, len) { const g = a.createGain(), t = a.currentTime; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + len * .18); g.gain.exponentialRampToValueAtTime(.0001, t + len); g.connect(a.destination); return g; },
    pop(p = 1) { const m = Sound.amp('hit'), a = m > .004 && Sound.get(); if (!a) return; const o = a.createOscillator(), t = a.currentTime; o.frequency.setValueAtTime(300 * p, t); o.frequency.exponentialRampToValueAtTime(130 * p, t + .07); o.connect(Sound.env(a, .16 * m, .09)); o.start(); o.stop(t + .1); },
    wood(p = 1, v = 1) { // 木頭互敲：兩個很短的音加一點雜音
      const m = Sound.amp('hit') * v, a = m > .004 && Sound.get(); if (!a) return; const t = a.currentTime;
      for (const [f, k, l] of [[620, .13, .05], [1480, .05, .025]]) { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * p, t); o.frequency.exponentialRampToValueAtTime(f * p * .72, t + l); g.gain.setValueAtTime(k * m, t); g.gain.exponentialRampToValueAtTime(.0001, t + l); o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + l + .01); }
    },
    squeak() { const m = Sound.amp('hit'), a = m > .004 && Sound.get(); if (!a) return; const o = a.createOscillator(), t = a.currentTime; o.type = 'sine'; o.frequency.setValueAtTime(1150, t); o.frequency.exponentialRampToValueAtTime(1900, t + .05); o.frequency.exponentialRampToValueAtTime(900, t + .16); o.connect(Sound.env(a, .05 * m, .17)); o.start(); o.stop(t + .18); }, // 玩具老鼠被壓扁
    warm() { if (Sound.on) fetchClips(); },
    hush(sec = .09) { const n = Sound.playing; if (!n) return; Sound.playing = null; const t = ac.currentTime; n.g.gain.setValueAtTime(n.v, t); n.g.gain.linearRampToValueAtTime(0, t + sec); n.s.stop(t + sec + .02); },
    say(name, base, rate) {
      const v = min(1.15, base * Sound.amp('voice')), a = v > .004 && Sound.get(); if (!a) return; Sound.hush(.05); const c = clips[name], asked = a.currentTime;
      if (!c) { fetchClips().then(() => { if (clips[name] && a.currentTime - asked < .5) Sound.say(name, base, rate); }); return; }
      const s = a.createBufferSource(), g = a.createGain(); s.buffer = c.b; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); g.connect(a.destination); s.start(0, c.from);
      const me = Sound.playing = { s, g, v, base, name }; s.onended = () => { if (Sound.playing === me) Sound.playing = null; };
    },
    pick(list) { const l = list.filter(n => n !== Sound.last); return Sound.last = l[Math.random() * l.length | 0]; }, // 不連續叫同一聲
    meow(p = 1, name) { Sound.say(name || Sound.pick(['meow1', 'meow2', 'meow3', 'meow4']), .55, p * (.97 + Math.random() * .06)); },
    snore(p = 1) { Sound.say('snore', .6, p ** .5); },
    purr(p = 1) { Sound.say(Sound.pick(['purr1', 'purr2']), 1, p ** .5); }
  };

  /* ---------- 游標 ---------- */
  const REACH = 40; // 前腳尖離身體中心的距離
  const ARROW = 'M0 0V16.4L3.8 12.9 6.3 18.8 9 17.6 6.5 11.9H11.7Z';
  let live = null;
  function start(opt = {}) {
    if (live) live.stop();
    const cat = new Cat(CATS[opt.cat] ? opt.cat : 'black'), off = [], K = 1.12;
    let size = clamp(+opt.size || 1, .4, 3), goalSize = size, zoom = opt.intro || 1, intro = !!opt.intro, raf = 0, last = 0, busy = false, drag = false, shot = null, dead = false;
    let px = opt.x ?? innerWidth / 2, py = opt.y ?? innerHeight / 2, idle = 0, turns = [], sx = 0, peak = px, gait = 'idle';
    let bx = px, by = py + 40 * size * zoom * K, vx = 0, vy = 0; // 貓的身體；滑鼠是 px, py
    let grip = null, held = 0, ax = 0, ay = 0, ox = 0, oy = 0, ovx = 0, ovy = 0, lx0 = 0, ly0 = 0, lure = null, want = null, run = 0, still = 0, laser = opt.pointer === 'laser';
    let spin = 0, wheelAt = -9, wdx = 0, wdy = 0, clock = 0, rolling = false, rpm = 6, hotWheel = false, turnTo = 0, mag = 0, push = { at: -9, from: 0, top: 0, low: 0 };
    Sound.on = opt.sound !== false; for (const k in Sound.vol) if (opt.volume && isFinite(opt.volume[k])) Sound.vol[k] = clamp(+opt.volume[k], 0, 1);
    let trying = 0;
    const cv = document.createElement('canvas'), c = cv.getContext('2d'), css = document.createElement('style');
    cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483640;will-change:transform';
    css.textContent = `html.cat-grab *{cursor:grab!important}html.cat-held *{cursor:grabbing!important}
@media (pointer:fine){html.cat-hide,html.cat-hide *{cursor:none!important}}
.cat-dot{position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483639;opacity:0;will-change:transform}
.cat-dot.on{opacity:1}.cat-dot.over{z-index:2147483647}
.cat-dot svg{position:absolute;left:-2px;top:-2px;width:18px;height:24px;overflow:visible;filter:drop-shadow(0 1px 1.2px rgba(0,0,0,.35))}
.cat-dot img{position:absolute;display:none;max-width:none}.cat-dot.image img{display:block}.cat-dot.image svg,.cat-dot.laser img,.cat-dot.laser svg,.cat-dot:not(.laser)::before{display:none}
.cat-dot::before{content:"";position:absolute;left:-7px;top:-7px;width:14px;height:14px;border-radius:50%;background:radial-gradient(circle,#fff 0 14%,#ff5a4d 34%,#ff1f1f 62%,rgba(255,31,31,.85) 100%);box-shadow:0 0 6px 2px rgba(255,40,40,.65),0 0 20px 7px rgba(255,40,40,.28);transition:transform .12s}
.cat-dot.hit::before{transform:scale(1.7)}`;
    const mac = /Mac|iP/.test(navigator.platform); // 箭頭配色跟著系統
    const dot = document.createElement('div'); dot.className = 'cat-dot'; dot.setAttribute('aria-hidden', 'true');
    dot.innerHTML = `<svg viewBox="-2 -2 18 24"><path d="${ARROW}" fill="${mac ? '#000' : '#fff'}" stroke="${mac ? '#fff' : '#000'}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
    const coarse = matchMedia('(pointer:coarse)').matches; // 觸控沒有滑鼠，一律顯示雷射點
    let shown = false, near = false, over = false; // 滑鼠在畫面內、滑鼠貼近貓
    // 平常用系統原本的滑鼠；貼近貓時才換成同樣的箭頭，因為系統滑鼠永遠在最上層，沒辦法被貓蓋住
    const beam = () => {
      const red = laser || coarse, mine = shown && !free && (red || near); if (opt.native) opt.native(mine); // native：桌面 app 用，通知外面藏起或還原系統滑鼠
      dot.classList.toggle('laser', red); dot.classList.toggle('on', mine); document.documentElement.classList.toggle('cat-hide', mine && !opt.native);
      dot.style.transform = `translate3d(${px}px,${py}px,0)`;
    };
    // 透視：沿著滑鼠外形畫 - - - 虛線，只畫被貓蓋住的部分。每個轉角都落在線段中間，形狀才清楚
    const dashes = (pts, gap) => pts.map((a, i) => {
      const N = pts.length, z = pts[(i + N - 1) % N], b = pts[(i + 1) % N], cut = (p, q) => max(1, Math.round(hypot(q[0] - p[0], q[1] - p[1]) / gap));
      const to = (p, q, f) => [lerp(p[0], q[0], f), lerp(p[1], q[1], f)], n = cut(a, b), m = cut(z, a), h = .33, out = [], fine = (p, q, f, g) => Array.from({ length: 6 }, (_, k) => to(p, q, lerp(f, g, k / 5)));
      out.push([...fine(z, a, 1 - h / m, 1), ...fine(a, b, 0, h / n)]);
      for (let k = 1; k < n; k++) out.push(fine(a, b, (k - h) / n, (k + h) / n));
      return out;
    }).flat();
    const ARROW_DASH = dashes([[0, 0], [0, 16.4], [4.8, 12.1], [12, 12.1]], 6.4).concat([Array.from({ length: 6 }, (_, k) => [6 + k * .42, 14.4 + k * .98])]); // 尾巴小，用一條線就好
    const RING_DASH = Array.from({ length: 7 }, (_, i) => Array.from({ length: 9 }, (_, k) => { const a = (i + k / 8 * .6) * PI * 2 / 7; return [cos(a) * 7, sin(a) * 7]; }));
    let ptrDash = ARROW_DASH, probes = null; // probes：滑鼠外形上的幾個點，用來判斷有沒有碰到貓
    function outlineDash(img, w, h, x, y) { // 把任意滑鼠圖（手指、打字游標…）的外形描成一段一段的虛線
      const t = document.createElement('canvas'), W = Math.ceil(w) + 2, H = Math.ceil(h) + 2; t.width = W; t.height = H; const g = t.getContext('2d'); g.drawImage(img, 1, 1, w, h); const d = g.getImageData(0, 0, W, H).data, on = (a, b) => a >= 0 && b >= 0 && a < W && b < H && d[(b * W + a) * 4 + 3] > 150;
      const seen = new Set, out = [], N = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
      for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
        if (!on(a, b) || on(a - 1, b) || seen.has(b * W + a)) continue;
        const loop = []; let p = [a, b], dir = 6;
        for (let i = 0; i < 600; i++) { loop.push(p); seen.add(p[1] * W + p[0]); let k = 0; for (; k < 8; k++) { const n = N[(dir + 6 + k) % 8]; if (on(p[0] + n[0], p[1] + n[1])) break; } if (k > 7) break; dir = (dir + 6 + k) % 8; p = [p[0] + N[dir][0], p[1] + N[dir][1]]; if (p[0] === a && p[1] === b) break; }
        const n = loop.length; if (n < 8) continue;
        const sm = loop.map((_, i) => [0, 1].map(q => [-2, -1, 0, 1, 2].reduce((s, k) => s + loop[(i + k + n) % n][q], 0) / 5 - 1 + .5 - (q ? y : x))), m = max(3, Math.round(n / 7.2));
        for (let i = 0; i < m; i++) out.push(Array.from({ length: 6 }, (_, k) => sm[Math.round((i + k / 5 * .6) * n / m) % n]));
      }
      return out;
    }
    let asked = 0, text = false; // text：現在是打字用的「I」游標
    function solid(img, w, h) { // 滑鼠圖實心的部分；全空白回傳 null。細長、中段很細、頭尾較寬的就是打字游標
      const t = document.createElement('canvas'), W = t.width = Math.ceil(w * 2), H = t.height = Math.ceil(h * 2), g = t.getContext('2d'); g.drawImage(img, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, rows = []; let x0 = W, x1 = -1;
      for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 150) { n++; x0 = min(x0, x); x1 = max(x1, x); } if (n) rows.push(n / 2); }
      if (!rows.length) return null; const n = rows.length, tall = n / 2, wide = (x1 - x0 + 1) / 2, mid = max(...rows.slice(n * .3 | 0, Math.ceil(n * .7))); return { text: tall > 10 && tall / wide > 1.5 && mid < 5 && mid < wide * .7 + 1 };
    }
    function setCursor(o) { // {src, w, h, x, y, arrow}：滑鼠圖、大小、熱點；null 用內建箭頭
      const job = ++asked; if (!o) { text = false; dot.classList.remove('image'); ptrDash = ARROW_DASH; probes = opt.native ? ARROW_DASH.map(d => d[0]) : null; return; }
      const img = new Image; img.onload = () => {
        if (job !== asked) return; const look = solid(img, o.w, o.h); if (!look) return; text = !o.arrow && look.text; // 空白的滑鼠圖不要換上去，不然會整個看不到
        const old = dot.querySelector('img'); if (old) old.remove(); img.style.cssText = `left:${-o.x}px;top:${-o.y}px;width:${o.w}px;height:${o.h}px`; dot.append(img); dot.classList.add('image');
        const d = o.arrow ? ARROW_DASH : outlineDash(img, o.w, o.h, o.x, o.y); ptrDash = d.length ? d : ARROW_DASH; probes = ptrDash.map(d => d[0]);
      }; img.src = o.src;
    }
    function xray(shape, gx, gy, S) {
      const x = px - bx + gx, y = py - by + gy, red = laser || coarse, was = near;
      const inside = (a, b, w) => shape.far((x + a - gx) / S, (y + b - gy) / S) < w / 2;
      view = { shape, gx, gy, S };
      if (free) { if (near) { near = false; beam(); } if (!opt.native) document.documentElement.classList.toggle('cat-grab', shown && touching(px, py)); return; } // 自由活動時滑鼠在上面，照常顯示
      near = shown && x > -30 && y > -30 && x < box + 30 && y < box + 30 && (probes && !red ? probes.some(p => inside(p[0], p[1], (was ? 34 : 24) / S)) : inside(5, 9, (was ? 56 : 44) / S));
      if (near !== was) beam();
      if (!near || over) return;
      const path = new Path2D(), rim = new Path2D(), onCat = (a, b) => inside(a, b, 0); // 白邊上另外用深色畫
      for (const d of red ? RING_DASH : ptrDash) {
        let to = null, prev = null;
        for (const [a, b] of d) { const p = !inside(a, b, 8.6) ? null : red || onCat(a, b) ? path : rim; if (p && p !== to) p.moveTo(...(to && prev ? prev : [a, b])); if (p) p.lineTo(a, b); to = p; prev = [a, b]; }
      }
      const core = red && inside(0, 0, 8.6);
      c.setTransform(dpr, 0, 0, dpr, dpr * x, dpr * y); c.lineCap = 'butt'; c.lineJoin = 'round';
      for (const [w, col] of [[red ? 3.4 : 2.8, red ? '#fff' : 'rgba(0,0,0,.8)'], [red ? 2 : 1.6, red ? '#ff2626' : '#fff']]) { c.strokeStyle = c.fillStyle = col; c.lineWidth = w; c.stroke(path); if (core) { c.beginPath(); c.arc(0, 0, w * .75, 0, 7); c.fill(); } }
      c.strokeStyle = '#000'; c.lineWidth = 1.6; c.stroke(rim);
    }
    document.head.append(css); document.body.append(cv, dot); beam();
    let box = 0, dpr = 1;
    const fit = () => { dpr = min(zoom > 1 ? 2 : 3, devicePixelRatio || 1); box = Math.ceil(330 * max(size, goalSize) * zoom); cv.width = cv.height = box * dpr; cv.style.width = cv.style.height = box + 'px'; };
    fit();
    const on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); };
    // 省電（opt.eco）：靜止、睡著時改用計時器慢慢畫；滑鼠一動或有事發生就 kick() 回到每秒 60 次
    let lazy = false, wait = 0, paused = false;
    const pace = () => !opt.eco || intro || zoom > 1 || drag || grip || carried || press || want || lure || hand || amble || busy || rolling || cat.next || size !== goalSize || spin > .01 || (shot && shot.act !== 'sit') || (!free && !(park && park.here) && still < .35) || cat.t < 1.2 || hypot(vx, vy) > 1.5 || abs(cat.hv) > .05 ? 60 : cat.act === 'sleep' ? 15 : /^(idle|sit|lie)$/.test(cat.act) ? 30 : 60;
    const kick = () => { if (!lazy || paused || dead) return; lazy = false; clearTimeout(wait); cancelAnimationFrame(raf); last = performance.now() - 16; raf = requestAnimationFrame(frame); if (opt.awake) opt.awake(); };
    const voice = () => CATS[cat.next || cat.kind].pitch;
    function play(act, sec) { // 沒給秒數就播完一次
      if (!CLIPS[act]) return; kick(); intro = false; idle = 0; want = null; run = 0; if (act === 'dizzy' || act === 'purr') still = 0; shot = { act, left: sec || CLIPS[act].len || 2 }; soft = null; amble = null; spin = 0; hand = act === 'purr' && hypot(px - bx, py - by) < 190 * size * K ? { x: px, y: py } : null; if (hand) purred = clock; cat.set(act, true);
      Sound.hush(); if (act === 'meow') Sound.meow(voice()); if (act === 'purr') Sound.purr(voice()); if (act === 'dizzy') Sound.meow(voice() * .92, 'mrrow');
    }
    let hand = null, soft = null, purred = 0; // hand：正在摸貓的手（滑鼠平均位置）；soft：剛被摸完，滑鼠移開前就待在原地
    // 框選文字時先到旁邊坐著。park：要去坐的地方；here：到了
    let park = null;
    const clear = (x, y, a, b, m) => { const s = size * K, l = min(a.x, b.x) - m, R = max(a.x, b.x) + m, t = min(a.y, b.y) - m, B = max(a.y, b.y) + m; return x + 62 * s < l || x - 62 * s > R || y + 14 * s < t || y - 112 * s > B; }; // 坐在 (x, y) 會不會擋到 a 到 b 之間的字
    function aside(a, b) { // a：框選起點，b：滑鼠現在的位置
      if (!a) { if (park) { park = null; idle = 0; still = 0; } return; }
      if (drag || carried) return; kick(); want = amble = soft = hand = null; run = 0;
      if (park ? clear(park.x, park.y, a, b, 26) : clear(bx, by, a, b, free ? 40 : 90)) { if (!park && !free) park = { x: bx, y: by, here: true, t: clock }; return; }
      const s = size * K, [l, t, R, B] = opt.area ? opt.area() : [40, 60, innerWidth - 40, innerHeight - 40], L = min(a.x, b.x), M = max(a.x, b.x), T = min(a.y, b.y), D = max(a.y, b.y), back = b.x >= a.x ? -1 : 1, all = [];
      const grow = b.y >= a.y ? 1 : -1; // 範圍往哪邊長大，那一邊就多留空間
      for (const gap of [30, 100, 160, 240, 360]) {
        const near = gap < 100 ? 260 : gap * .5, ahead = gap < 200 ? 420 : 150;
        for (const side of [-1, 1]) for (const y of [b.y + 40 * s, a.y + 40 * s]) all.push([side < 0 ? L - gap - 62 * s : M + gap + 62 * s, clamp(y, t, B), near + (side === back ? 0 : ahead)]);
        for (const x of [L, M, clamp(bx, l + 1, R - 1)]) for (const v of [-1, 1]) all.push([x, v > 0 ? D + gap + 112 * s : T - gap - 14 * s, near + 90 + (v === grow ? ahead : 0)]);
      }
      const corners = [l + 2, R - 2].flatMap(x => [t + 2, B - 2].map(y => [x, y, 900])); all.push(...corners);
      let best = null, low = 1e9; for (const [x, y, cost] of all) { const c = cost + hypot(x - bx, (y - by) / ST) * .25; if (c < low && x > l && x < R && y >= t && y <= B && clear(x, y, a, b, 26) && !(opt.blocked && opt.blocked(x, y))) { low = c; best = { x, y }; } }
      if (!best) { if (park) return; const [x, y] = corners.sort((p, q) => hypot(q[0] - b.x, q[1] - b.y) - hypot(p[0] - b.x, p[1] - b.y))[0]; best = { x, y }; } // 整個畫面都框起來了：去離滑鼠最遠的角落
      park = { ...best, here: false, t: clock };
    }
    let amble = null; // 自己玩夠了，散步回來；滑鼠一動就恢復正常速度
    let dozed = false, dozeAt = 0; // 每次睡著只呼嚕一個循環
    function shake(nx, now) { // 短時間內左右來回：慢＝呼嚕，快＝暈倒
      const d = nx - peak;
      if (!sx) { if (abs(d) > 12) { sx = Math.sign(d); peak = nx; } return; }
      if (d * sx > 0) { peak = nx; return; } if (abs(d) < 22) return;
      turns.push([now, peak]); sx = -sx; peak = nx; turns = turns.filter(a => now - a[0] < 2300);
      if (turns.length < 5 && !(turns.length === 4 && now - turns[0][0] > 600) || drag || (shot && shot.act !== 'purr')) return;
      let w = 0; for (let i = 1; i < turns.length; i++) w += abs(turns[i][1] - turns[i - 1][1]);
      const slow = now - turns[max(0, turns.length - 5)][0] > 1100, wide = w / (turns.length - 1) > 220; if (slow && wide) return; // 大範圍慢慢來回是在移動，不是在摸
      const v = w / max(.05, (now - turns[0][0]) / 1000); turns = []; if (v > 1900 && !slow) play('dizzy'); else if (!shot) play('purr');
    }
    // 自由活動：不跟滑鼠，自己散步、坐著看、睡一下、玩球；用滑鼠可以拎起來
    let free = false, carried = null, press = null, eat = false, mood = { name: 'roam', at: null, left: .8, pace: 0, t: 0 }, sway = 0, view = null;
    const rand = (a, b) => a + Math.random() * (b - a);
    const touching = (x, y) => !!view && view.shape.far((x - bx) / view.S, (y - by) / view.S) < 0;
    function next() {
      const r = Math.random(), [l, t, R, b] = opt.area ? opt.area() : [40, 60, innerWidth - 40, innerHeight - 40], was = mood.name, name = r < .42 ? 'roam' : r < .62 && was !== 'rest' ? 'rest' : was !== 'play' ? 'play' : 'roam';
      if (name === 'play') { mood = { name, at: null, left: rand(10, 18), pace: 0, t: 0 }; return; }
      let at; for (let i = 0; i < 8; i++) { at = { x: rand(l, R), y: rand(t, b) }; if (hypot(at.x - bx, at.y - by) > 140 * size) break; }
      mood = { name, at, left: 16, t: 0, pace: (Math.random() < .2 ? 430 : rand(120, 200)) * max(.7, size) };
    }
    function mind(dt, far) {
      if (carried || shot || busy || grip || park) return; mood.t += dt; mood.left -= dt;
      if (mood.name === 'play') { if (mood.left < 0 || (!lure && mood.t > 1)) next(); return; } // 沒有球可以玩就去做別的
      if (lure) return; // 有人把球丟出去，先去追
      if (mood.at) {
        if (far > 8 && mood.left > 0) return;
        const rest = mood.name === 'rest'; mood.at = null; mood.left = rest ? rand(25, 60) : rand(1.5, 4); if (rest) idle = 2; else if (Math.random() < .5) { play('sit', rand(2.5, 6)); }
      } else if (mood.left < 0) next();
    }
    function letgo() {
      eat = !!press; const tap = press && !carried; press = null;
      if (carried) { carried = null; mood = { name: 'roam', at: null, left: rand(1.2, 2.6), pace: 0, t: 0 }; idle = 0; document.documentElement.classList.remove('cat-held'); opt.carry && opt.carry(false); }
      else if (tap && free) play(cat.act === 'sleep' ? 'wake' : 'meow');
    }
    const see = e => { px = e.clientX; py = e.clientY; shown = true; beam(); };
    on(window, 'pointermove', e => { if (hypot(e.clientX - px, e.clientY - py) > 1) still = 0; see(e); if (!free || press) kick(); if (!free) intro = false;
      if (press && !carried && hypot(px - press.x, py - press.y) > 5) { carried = { ox: 0, oy: 0 }; shot = park = null; soft = hand = null; Sound.hush(); document.documentElement.classList.add('cat-held'); opt.carry && opt.carry(true); }
      if (carried && !opt.native && e.pointerType === 'mouse' && !e.buttons) letgo();
      if (free && (press || !touching(px, py))) { turns = []; sx = 0; peak = px; } else shake(px, performance.now()); }, { passive: true, capture: true });
    on(window, 'pointerup', () => { if (press) letgo(); }, true); on(window, 'pointercancel', () => { if (press) letgo(); }, true);
    on(window, 'click', e => { if (eat) { eat = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true); // 拎動物時不要按到牠後面的按鈕
    on(window, 'pointerdown', e => { // 貓在旁邊就馬上拍；還在遠處就衝過去再拍
      kick(); eat = false; if (free) { see(e); if (!e.button && touching(px, py) && !(opt.held && opt.held())) { press = { x: px, y: py }; e.preventDefault(); e.stopImmediatePropagation(); } return; }
      if (opt.skip && opt.skip(e)) return; // 按在玩具上：交給玩具處理
      see(e); still = 0; intro = false; dot.classList.add('hit'); setTimeout(() => dot.classList.remove('hit'), 130);
      if (shot && shot.act === 'dizzy') return; Sound.pop([1, .8, 1.2][e.button] || 1); want = { act: ['left', 'both', 'right'][e.button] || 'left', at: clock };
    }, true);
    on(document.documentElement, 'pointerleave', e => { if (e.pointerType === 'mouse') { shown = false; beam(); } });
    on(window, 'wheel', e => {
      const u = e.deltaMode ? 18 : 1, dx = e.deltaX * u, dy = e.deltaY * u; if (!dx && !dy || free && !touching(px, py)) return; kick();
      if (clock - wheelAt > .3) wdx = wdy = 0; wdx = wdx * .7 + dx; wdy = wdy * .7 + dy;
      // 轉勢 spin 0～1：每用力滾一次最多加三分之一多一點，所以至少要連續用力滾三次才到上限；輕輕滾加得很少
      const h = hypot(dx, dy), gap = clock - wheelAt; mag = gap > .15 ? h : mag + (h - mag) * .5;
      const fresh = typeof e.push === 'boolean' ? e.push : gap > .15 || (clock - push.at > .25 && push.low < push.top * .6 && mag > push.low * 2 + 12); // app 知道手指何時重新開始滾；網頁用力道變化判斷
      if (fresh) push = { at: clock, from: spin, top: mag, low: mag }; else if (mag > push.top) push.top = push.low = mag; else push.low = min(push.low, mag);
      const to = min(1, push.from + .36 * clamp(push.top / 115, .1, 1) ** 1.5); if (spin < to) spin = min(to, spin + .045 * min(1, h / 90) ** .8 * (typeof e.push !== 'boolean' && gap > .1 ? .5 : 1));
      wheelAt = clock; intro = false; idle = 0;
    }, { passive: true });
    on(window, 'keydown', e => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (/^(m|AudioVolume\w+)$/i.test(e.key) && !(lure && lure.pace)) play('meow'); // 打字打到 m 不要一直叫
    });
    on(window, 'resize', () => { px = min(px, innerWidth); py = min(py, innerHeight); });

    function choose(dt, v, far) {
      const vg = hypot(vx, vy / ST) / size; // 地面上的實際速度
      if (intro) return 'load';
      if (carried) { shot = null; spin = 0; rolling = false; return 'held'; }
      if (grip) { shot = null; spin = 0; return 'drag'; }
      if (shot) { shot.left -= dt; if (shot.left > 0) return shot.act; if (hand) { hand = null; soft = { x: px, y: py }; } if (shot.act === 'roll') rolling = true; shot = null; idle = 0; }
      if (busy) return 'load';
      if (park && park.here && (idle < 8 || cat.act === 'sit' && press)) return 'sit';
      const since = clock - wheelAt;
      if (park) rolling = false; else if (since < .22 || (rolling && (spin > .05 || (since < 1.2 && v > 150)))) rolling = true;
      else if (rolling) { const r = ((-cat.base.rp % (PI * 2)) + PI * 2) % (PI * 2); if (r > 5.1 || r < .15) rolling = false; } // 滾完這一圈才站起來
      if (rolling) return 'roll';
      // 進出門檻不同，速度在邊緣時才不會一直切換
      if (gait === 'run' ? vg > 250 : vg > 400) gait = 'run'; else if (gait === 'idle' ? vg > 26 || abs(cat.hv) > 2.5 : vg > 12 || abs(cat.hv) > 1) gait = 'walk'; else gait = 'idle';
      if (gait !== 'idle' && !(/^(lie|sleep)$/.test(cat.act) && far < 40)) return gait; // 躺下時的轉身不算走路
      if (cat.act === 'sleep' || (cat.act === 'lie' && cat.done)) return 'sleep';
      return idle > 3 && (!free || mood.name === 'rest') ? 'lie' : 'idle';
    }
    function frame(now) {
      if (dead || paused) return; const long = lazy, hz = pace(); lazy = hz < 60;
      if (lazy) wait = setTimeout(() => { raf = requestAnimationFrame(frame); }, 1000 / hz - 13); else { raf = requestAnimationFrame(frame); if (long && opt.awake) opt.awake(); }
      const dt = clamp((now - last) / 1000 || .016, .001, long ? .1 : .04); last = now; clock += dt;
      if (zoom > 1 && !intro) { zoom = 1 + (zoom - 1) * exp(-dt * 7); if (zoom < 1.01) { zoom = 1; fit(); } }
      if (size !== goalSize) { // 平滑變大變小；腳的位置跟著比例換算，不會誤以為在走路
        const old = size; size += (goalSize - size) * (1 - exp(-dt * 16)); if (abs(goalSize - size) < .004) size = goalSize;
        cat.rescale(old / size); if (size === goalSize || box < 330 * goalSize * zoom) fit();
      }
      const v = hypot(vx, vy), S = size * zoom * K, s1 = size * K, roll = cat.act === 'roll';

      // 目標在地面上的方向與距離（畫面的上下因視角壓扁，要除回來）
      const obj = drag ? typeof drag === 'function' ? drag() : { x: px, y: py, r: 10 } : null; held = drag ? held + dt : 0;
      const aim = obj ? { x: obj.x, y: obj.y + obj.r * .3 } : park && !park.here ? park : !park && lure || (park || hand || soft || free && !mood.at ? { x: bx + cos(cat.h) * 48 * size * K, y: by + (sin(cat.h) * 48 * ST - 4) * size * K } : free ? mood.at : { x: px, y: py }), dx = aim.x - bx, dy = (aim.y + 4 * s1 - by) / ST, D = hypot(dx, dy) || 1;
      const stop = (park && !park.here ? 5 : roll ? 14 : 48) * s1 + (obj ? obj.r * .8 : 0), need = D - stop, far = max(0, need) * hypot(dx, dy * ST) / D;
      still += dt; run = amble || park || free && !lure ? 0 : far > 160 ? 1 : run;
      if (amble && (far < 8 || lure || drag || want || hypot(px - amble.x, py - amble.y) > 60)) amble = null;

      if (park && !park.here && (far < 10 || clock - park.t > 4)) park.here = true;

      // 睡著時：滑鼠晃遠一點會先伸懶腰，跑很遠就直接追
      if (cat.act === 'sleep' && !shot && !drag && far > 40 && (free || far < 260)) play('wake');
      if (want) {
        if (clock - want.at > 1.6) want = null;
        else if (far < 22 + v * .02 && (!shot || shot.act !== 'dizzy')) play(want.act); // 衝過來時提早出掌，到的瞬間剛好拍到
      } else if (run && far < 8 && v < 90 && still > .12 && !shot && !drag && !lure && !busy && !rolling && clock - wheelAt > .6) play(['left', 'right', 'both'][Math.random() * 3 | 0]); // 追到了，撲！
      if (hand) { // 手還在摸就繼續；手離開了就結束
        const k = 1 - exp(-dt * 2.2); hand.x += (px - hand.x) * k; hand.y += (py - hand.y) * k; if (still < .15 && shot) shot.left = max(shot.left, .9); if (hypot(px - hand.x, py - hand.y) > 120 * s1) { hand = null; shot = null; }
        if (!Sound.playing && clock - purred > 1) { purred = clock; Sound.purr(voice()); }
      }
      if (soft && hypot(px - soft.x, py - soft.y) > 50) soft = null;
      cat.left = cat.act === 'purr' && shot ? shot.left : undefined;
      cat.pet = (cat.pet || 0) + ((cat.act !== 'purr' ? 0 : hand ? clamp((px - hand.x) / (26 * s1), -1, 1) : sin(clock * 3.4) * .8) - (cat.pet || 0)) * (1 - exp(-dt * 9));
      if (free) { if (intro && clock > 1.2) intro = false; mind(dt, far); }
      if (far > 12 || !free && still < .1) { if (cat.act !== 'sleep') idle = 0; } else idle += dt;

      // 拖曳：前掌扣在物件邊緣，身體像被繩子牽著甩在後面。剛抓住時的位置差用彈簧收掉，不會跳過去
      const hold = () => ({ x: aim.x - cos(cat.h) * (obj.r * .8 + REACH * s1), y: aim.y - sin(cat.h) * (obj.r * .5 + REACH * s1 * ST) + 4 * s1 });
      if (!obj) grip = null;
      else if (!grip && need < 34 * s1) { const p = hold(); grip = true; ax = aim.x - cos(cat.h) * 46; ay = aim.y - sin(cat.h) * 46; ox = bx - p.x; oy = by - p.y; ovx = vx - (aim.x - lx0) / dt; ovy = vy - (aim.y - ly0) / dt; }
      lx0 = aim.x; ly0 = aim.y;
      if (grip) { idle = 0; want = null; }

      const act = choose(dt, v, far), demo = !!shot; cat.set(act);
      if (act !== 'sleep') { if (dozed) { dozed = false; if (Sound.playing && Sound.playing.name === 'snore') Sound.hush(.35); } }
      else if (!dozed) { dozed = true; dozeAt = clock + .7; }
      else if (dozeAt && clock > dozeAt) { dozeAt = 0; if (opt.snore) opt.snore(); else live.snore(); } // app 會先看背景有沒有聲音
      cat.sp = intro ? 0 : min(hypot(vx, vy / ST), v * 1.6) / size;
      const planted = intro || (demo && !/^(walk|roll|drag)$/.test(act)) || act === 'load' || act === 'lie' || act === 'sleep' ? !(/^(lie|sleep)$/.test(act) && far > 40) : false; // 做表演動作時站定，不滑行
      const moved = v > 60;
      if (grip) { const lx = aim.x - ax, ly = aim.y - ay, l = hypot(lx, ly); if (l > 46) { ax = aim.x - lx / l * 46; ay = aim.y - ly / l * 46; cat.ht = atan2(ly, lx); } }
      else if (act === 'roll') { if (moved) cat.ht = atan2(vy / ST, vx); else cat.ht = demo ? (cos(cat.h) < 0 ? PI - .1 : .1) : atan2(wdy, wdx); } // 往前進的方向滾；沒移動時照滾輪方向
      else if (!CLIPS[act].face && !intro && D > 14 * s1 && (far > 3 || still < .3 || /^(left|right|both)$/.test(act))) cat.ht = atan2(dy, dx); // 眼睛盯著目標

      // 腳步跟著實際速度走
      const goal = demo && !moved ? 1 : clamp(cat.sp / 150, .35, 1); cat.amp += (goal - cat.amp) * (1 - exp(-dt * 10));
      if (act === 'roll') { const w = max(moved ? clamp(cat.sp / 24, 7, 21) : 0, 6 + spin ** 1.4 * 56); if (demo) spin += (1 - spin) * dt * 1.7; rpm += (w - rpm) * (1 - exp(-dt * 14)); cat.rp -= rpm * dt; } else rpm = 6;
      hotWheel = act === 'roll' && spin > (hotWheel ? .62 : .88); // 最快時點火，慢下來才熄
      cat.fire = (cat.fire || 0) + ((hotWheel ? 1 : 0) - (cat.fire || 0)) * (1 - exp(-dt * (hotWheel ? 9 : act === 'roll' ? 5 : 14))); 
      if (abs(cos(cat.h)) > .25 || !turnTo) turnTo = cos(cat.h) < 0 ? -1 : 1; cat.whirl = (cat.whirl ?? turnTo) + (turnTo - (cat.whirl ?? turnTo)) * (1 - exp(-dt * 10)); cat.burn = (cat.burn || 0) + dt * 10 * cat.whirl;
      if (!demo) spin *= exp(-dt / (clock - wheelAt < .3 ? 4.5 : .5 + spin * 1.9)); // 轉得越快，慣性拖得越久
      cat.step(dt);

      if (carried) { // 滑鼠捏著脖子，身體在下面晃
        const B = CATS[cat.kind].body, h = (24 + 40 * (B ? B.sit : 1) + 14 + (B ? (B.long - 1) * 22 : 0)) * cos(.36) * s1, k = 1 - exp(-dt * 24), nx = lerp(bx, px + sin(sway) * h * .7, k), ny = lerp(by, min(py + h, innerHeight + 20), k);
        vx = (nx - bx) / dt; vy = (ny - by) / dt; bx = nx; by = ny; const [a, w] = damp(sway - clamp(vx * -.0007, -.5, .5), cat.sv || 0, 7, dt); sway = clamp(vx * -.0007, -.5, .5) + a; cat.sv = w; cat.swing = sway;
      } else if (grip) {
        const p = hold(), X = damp(ox, ovx, 22, dt), Y = damp(oy, ovy, 22, dt); ox = X[0]; ovx = X[1]; oy = Y[0]; ovy = Y[1];
        const k = 1 - exp(-dt * 14), nx = p.x + ox, ny = p.y + oy; vx += ((nx - bx) / dt - vx) * k; vy += ((ny - by) / dt - vy) * k; bx = nx; by = ny;
      } else {
        // 追逐：有加減速、有極速；點擊時會衝刺
        const go = !planted && need > (gait === 'idle' && act === 'idle' ? 7 * s1 : 0), k = go ? need / D : 0, tx = bx + dx * k, ty = by + dy * ST * k;
        const w = roll ? 14 : drag ? 22 + held * 30 : want ? 22 : 16.5, top = (drag ? 3900 + held * 3000 : want ? 3900 : roll ? 3200 : 3300) + max(0, far - 700) * 1.2, cap = lure && lure.pace && !drag && !want && !park ? lure.pace * max(.7, size) : top;
        const X = damp(bx - tx, vx, go ? w : 13, dt), Y = damp(by - ty, vy, go ? w : 13, dt), nx = tx + X[0] - bx, ny = ty + Y[0] - by, n = hypot(nx, ny) / dt, pace = hypot(nx, ny / ST) / dt, slow = park ? 820 * max(.7, size) : amble ? 235 * size : free && !lure ? max(90, mood.pace) : 1e9; let lim = pace > slow ? slow / pace : n > cap ? cap / n : 1;
        if (live.wall) lim *= live.wall(nx * lim, ny * lim, dt); // 前面有東西擋著：這一步最多走多少（0～1）
        bx += nx * lim; by += ny * lim; vx = lim < 1 ? nx * lim / dt : X[1]; vy = lim < 1 ? ny * lim / dt : Y[1];
      }

      cat.plant(bx / s1, by / ST / s1, dt, demo && act === 'walk');
      const gx = box / 2, gy = box * .74;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, box, box); c.translate(gx, gy); xray(cat.draw(c, S), gx, gy, S);
      cv.style.transform = `translate3d(${bx - gx}px,${by - gy}px,0)`;
    }
    free = !!opt.free; raf = requestAnimationFrame(frame); Sound.warm();
    return live = {
      cat, sound: Sound, play,
      setCat(kind) { if (CATS[kind] && kind !== (cat.next || cat.kind)) { cat.next = kind; play('swap'); Sound.meow(voice()); Sound.warm(); } else play('meow'); },
      setSize(v) { kick(); goalSize = clamp(+v || 1, .4, 3); }, get size() { return goalSize; },
      setVolume(kind, v) { // kind：hit 打擊聲、voice 叫聲；停下來時播一聲讓人聽大小
        if (!(kind in Sound.vol)) return; Sound.vol[kind] = clamp(+v || 0, 0, 1); const n = Sound.playing; if (kind === 'voice' && n) { n.v = min(1.15, n.base * Sound.amp('voice')); n.g.gain.setTargetAtTime(n.v, ac.currentTime, .02); }
        clearTimeout(trying); trying = setTimeout(() => { if (dead) return; if (kind === 'hit') Sound.pop(); else if (!Sound.playing) Sound.meow(voice()); }, 180);
      },
      setFree(v) { if (free === !!v) return; kick(); free = !!v; park = null; if (press) letgo(); eat = false; want = amble = soft = hand = null; if (shot && shot.act === 'sit') shot = null; if (free) { drag = false; grip = null; spin = 0; mood = { name: 'roam', at: null, left: .8, pace: 0, t: 0 }; } else { idle = 0; document.documentElement.classList.remove('cat-grab'); } beam(); },
      pause(v) { if (paused === !!v) return; paused = !!v; clearTimeout(wait); cancelAnimationFrame(raf); lazy = false; if (!paused) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } }, // 看不到的時候完全停下
      letgo() { kick(); if (press) letgo(); eat = false; }, touching, get free() { return free; }, get mood() { return free ? mood.name : ''; }, get carrying() { return !!press; }, // press：按住了，還沒放開
      setSound(v) { Sound.on = !!v; if (v) Sound.warm(); else Sound.hush(); }, setPointer(v) { laser = v === 'laser'; beam(); },
      lure(p) { if (p) kick(); if (!free && !p && lure && lure.pace && still > .5) amble = { x: px, y: py }; lure = p; }, snore() { if (dozed && !Sound.playing) Sound.snore(voice()); }, hush() { Sound.hush(.5); }, // 給座標讓貓改追別的東西，例如滾走的毛線球（pace＝最快跑多快）；null 恢復追滑鼠
      loading(v) { kick(); busy = !!v; }, drag(v) { kick(); drag = !free && v || false; if (drag) want = shot = null; else grip = null; }, // 給函式回傳物件的 {x, y, r}，貓就會抓住它
      // 碰撞：在地面 (x, y) 有個半徑 r 的東西，回傳撞到的方向、深度和貓的速度；strike＝被貓掌拍到
      bump(x, y, r) {
        if (intro || zoom > 1) return null;
        const k = size * K, c = cos(cat.h), s = sin(cat.h), gx = x - bx, gy = (y - by) / ST, long = ((CATS[cat.kind].body || {}).long || 1) - 1, [a, b, w] = cat.act === 'roll' ? [-3, 3, 19] : [-20 - long * 20, 17 + long * 6, 11];
        if (carried) return null;
        const u = clamp(gx * c + gy * s, a * k, b * k), ex = gx - c * u, ey = gy - s * u, l = hypot(ex, ey), depth = r + w * k - l;
        const strike = /^(left|right|both)$/.test(cat.act) && cat.t > .07 && cat.t < .2 && hypot(gx - c * 42 * k, gy - s * 42 * k) < r + 22 * k;
        return depth > 0 || strike ? { nx: l > 2 ? ex / l : c, ny: l > 2 ? ey / l : s, depth: max(0, depth), vx, vy: vy / ST, hx: c, hy: s, strike } : null;
      },
      push(nx, ny, d) { kick(); bx += nx * d; by += ny * d * ST; const v = vx * nx + vy / ST * ny; if (v < 0) { vx -= v * nx; vy -= v * ny * ST; } }, // 被擋住：退開，撞上去的速度歸零
      behind(x, y) { const k = 130 * size * K; return by < y && y - by < k && abs(x - bx) < k; }, // 貓就在 (x, y) 後面，會被它擋住嗎
      over(v) { if (v !== over) { over = v; dot.classList.toggle('over', v); } }, // 滑鼠在貓前面的東西上時，不必透視
      tilt: ST,
      aside, get aside_() { return park; }, get text() { return text; },
      setCursor, away() { shown = false; beam(); }, // away：滑鼠暫時不見（例如打字時系統會藏起來），動了才回來
      get clinging() { return !!grip; },
      get body() { return { x: bx, y: by, h: cat.h, s: size * K, vx, vy, long: ((CATS[cat.kind].body || {}).long || 1) - 1, up: clamp(cat.q.cz / 37, .3, 1), act: cat.act, t: cat.t, away: !!carried || intro || zoom > 1 }; }, // 給玩具算碰撞用
      get pos() { const s = size * K; return { x: bx + cos(cat.h) * REACH * s, y: by + (sin(cat.h) * REACH * ST - 4) * s, vx, vy }; },
      stop() { dead = true; clearTimeout(wait); cancelAnimationFrame(raf); off.forEach(f => f()); cv.remove(); dot.remove(); css.remove(); document.documentElement.classList.remove('cat-hide', 'cat-grab', 'cat-held'); live = null; }
    };
  }

  window.CatCursor = { start, Cat, CATS, Sound, build, get current() { return live; } };
  const me = document.currentScript;
  if (me && me.dataset.cat) {
    const go = () => start({ cat: me.dataset.cat, size: me.dataset.size, sound: me.dataset.sound !== 'off', pointer: me.dataset.pointer });
    document.body ? go() : addEventListener('DOMContentLoaded', go);
  }
})();
