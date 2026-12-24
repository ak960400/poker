'use strict';
/* =========================================================
   골드스페이드 포커 — 하이로우(5인) + 텍사스 홀덤(6인), AI 상대
   ========================================================= */
const $ = s => document.querySelector(s);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ---------- 저장 ---------- */
const SAVE_KEY = 'goldspade_v1';
const ST = Object.assign({ chips: 1000000, best: 1000000, sound: true, voice: true, fast: false, mode: 'hilo' },
  JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
function save() { ST.best = Math.max(ST.best, ST.chips); localStorage.setItem(SAVE_KEY, JSON.stringify(ST)); }

/* 오링 자동 충전: 제일 작은 방에도 못 들어갈 돈이면 바로 100만 원으로 채움 */
const REFILL = 1000000;
const BROKE = 100000;
function autoRefill() {
  if (Number.isFinite(ST.chips) && ST.chips >= BROKE) return false;
  ST.chips = REFILL; save(); return true;
}

function fmt(n) {
  n = Math.max(0, Math.floor(n));
  if (n < 10000) return n.toLocaleString();
  const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), r = n % 1e4;
  let s = '';
  if (e) s += e.toLocaleString() + '억';
  if (m) s += (s ? ' ' : '') + m.toLocaleString() + '만';
  if (!e && r) s += ' ' + r.toLocaleString();
  return s;
}

/* ---------- 방 단계 ---------- */
const STAGES = [
  { name: '루키 라운지', need: 0, seed: 1000000, ante: 2000, sb: 5000, bb: 10000, rc: '#4fc3f7' },
  { name: '실버 룸', need: 3000000, seed: 5000000, ante: 10000, sb: 25000, bb: 50000, rc: '#cfd8dc' },
  { name: '골드 룸', need: 15000000, seed: 20000000, ante: 40000, sb: 100000, bb: 200000, rc: '#ffd54f' },
  { name: '로얄 VIP', need: 60000000, seed: 100000000, ante: 200000, sb: 500000, bb: 1000000, rc: '#e53935' },
];

/* ---------- AI 캐릭터 ---------- */
const PERSONAS = [
  { name: '냉정한 J', av: 'av_1', g: 'm', style: 'tag' },
  { name: '레이디 루비', av: 'av_2', g: 'f', style: 'bluff' },
  { name: '회장님', av: 'av_3', g: 'm', style: 'station' },
  { name: '코딩천재', av: 'av_4', g: 'm', style: 'nit' },
  { name: '동네삼촌', av: 'av_5', g: 'm', style: 'station' },
  { name: '박팀장', av: 'av_6', g: 'f', style: 'tag' },
  { name: '카우보이', av: 'av_7', g: 'm', style: 'lag' },
  { name: '타짜할매', av: 'av_8', g: 'f', style: 'bluff' },
  { name: '핑크', av: 'av_9', g: 'f', style: 'lag' },
  { name: '형님', av: 'av_10', g: 'm', style: 'lag' },
];
// tight: 높을수록 잘 안 들어옴 / aggr: 레이즈 성향 / bluff: 블러핑 확률 / callBias: 따라가는 성향
const STYLES = {
  tag: { tight: .04, aggr: .72, bluff: .07, callBias: 0 },
  lag: { tight: -.07, aggr: .82, bluff: .16, callBias: .04 },
  station: { tight: -.08, aggr: .25, bluff: .03, callBias: .12 },
  nit: { tight: .1, aggr: .5, bluff: .025, callBias: -.03 },
  bluff: { tight: 0, aggr: .55, bluff: .21, callBias: .02 },
};

/* ---------- 카드 / 족보 ---------- */
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUIT_COL = ['#161616', '#c8102e', '#c8102e', '#161616'];
const P13 = [28561, 2197, 169, 13, 1], C5 = 371293;
function pack(cat, ks) { let v = cat * C5; for (let i = 0; i < 5; i++) v += (ks[i] ?? 0) * P13[i]; return v; }
function straightTop(mask) {
  for (let h = 12; h >= 4; h--) if (((mask >> (h - 4)) & 31) === 31) return h;
  if ((mask & 15) === 15 && (mask >> 12) & 1) return 3;
  return -1;
}
function evalHigh(cs) {
  const rc = new Int8Array(13), sc = [0, 0, 0, 0], sm = [0, 0, 0, 0]; let mask = 0;
  for (const c of cs) { const r = c >> 2, s = c & 3; rc[r]++; sc[s]++; mask |= 1 << r; sm[s] |= 1 << r; }
  for (let s = 0; s < 4; s++) if (sc[s] >= 5) { const t = straightTop(sm[s]); if (t >= 0) return pack(8, [t]); }
  let quad = -1; const trips = [], pairs = [];
  for (let r = 12; r >= 0; r--) { const n = rc[r]; if (n === 4) quad = r; else if (n === 3) trips.push(r); else if (n === 2) pairs.push(r); }
  const rest = ex => { const a = []; for (let x = 12; x >= 0; x--) if (rc[x] && !ex.includes(x)) a.push(x); return a; };
  if (quad >= 0) return pack(7, [quad, rest([quad])[0] ?? 0]);
  if (trips.length && (trips.length > 1 || pairs.length)) return pack(6, [trips[0], Math.max(trips[1] ?? -1, pairs[0] ?? -1)]);
  for (let s = 0; s < 4; s++) if (sc[s] >= 5) { const ks = []; for (let r = 12; r >= 0 && ks.length < 5; r--) if (sm[s] >> r & 1) ks.push(r); return pack(5, ks); }
  const st = straightTop(mask); if (st >= 0) return pack(4, [st]);
  if (trips.length) { const k = rest([trips[0]]); return pack(3, [trips[0], k[0], k[1]]); }
  if (pairs.length >= 2) { const k = rest([pairs[0], pairs[1]]); return pack(2, [pairs[0], pairs[1], k[0]]); }
  if (pairs.length === 1) { const k = rest([pairs[0]]); return pack(1, [pairs[0], k[0], k[1], k[2]]); }
  return pack(0, rest([]));
}
const catOf = v => Math.floor(v / C5);
function highName(v) {
  const cat = catOf(v), t = Math.floor(v % C5 / P13[0]), t2 = Math.floor(v % P13[0] / P13[1]);
  switch (cat) {
    case 8: return t === 12 ? '로얄 스트레이트 플러시' : t === 3 ? '백스트레이트 플러시' : '스트레이트 플러시';
    case 7: return RANKS[t] + ' 포카드';
    case 6: return RANKS[t] + ' 풀하우스';
    case 5: return RANKS[t] + ' 플러시';
    case 4: return t === 12 ? '마운틴' : t === 3 ? '백스트레이트' : RANKS[t] + ' 스트레이트';
    case 3: return RANKS[t] + ' 트리플';
    case 2: return RANKS[t] + '·' + RANKS[t2] + ' 투페어';
    case 1: return RANKS[t] + ' 원페어';
    default: return RANKS[t] + ' 탑';
  }
}
const BIG_NAMES = { 8: '스트레이트 플러시!', 7: '포카드!', 6: '풀하우스!', 5: '플러시!', 4: '스트레이트!', 3: '트리플!', 2: '투페어', 1: '원페어', 0: '노페어' };
function bigName(v) { const c = catOf(v), t = Math.floor(v % C5 / P13[0]); if (c === 8 && t === 12) return '로얄 스트레이트 플러시!'; if (c === 4 && t === 12) return '마운틴!'; if (c === 4 && t === 3) return '백스트레이트!'; if (c <= 2) return highName(v); return BIG_NAMES[c]; }
const lowVal = c => { const r = c >> 2; return r === 12 ? 1 : r + 2; };
function evalLow(cs) {
  const seen = new Set(); for (const c of cs) { const v = lowVal(c); if (v <= 8) seen.add(v); }
  if (seen.size < 5) return null;
  const a = [...seen].sort((x, y) => x - y).slice(0, 5).reverse();
  let s = 0; for (const v of a) s = s * 9 + v; return s; // 작을수록 좋음
}
function lowDigits(s) { const a = []; for (let i = 0; i < 5; i++) { a.unshift(s % 9); s = Math.floor(s / 9); } return a; }
function lowName(s) {
  if (s == null) return '';
  const a = lowDigits(s), k = a.join('');
  if (a[0] === 5) return '골프';
  if (k === '64321') return '세컨드';
  if (k === '65321') return '써드';
  return a[0] + '탑 로우';
}
function combos(arr, k) { const out = [], cur = []; (function go(i) { if (cur.length === k) { out.push(cur.slice()); return; } for (let j = i; j < arr.length; j++) { cur.push(arr[j]); go(j + 1); cur.pop(); } })(0); return out; }
function bestHighCards(cs) { let best = -1, b = cs; for (const c of combos(cs, Math.min(5, cs.length))) { const v = evalHigh(c); if (v > best) { best = v; b = c; } } return b; }
function bestLowCards(cs) { const s = evalLow(cs); if (s == null) return []; const want = lowDigits(s); const out = []; for (const v of want) { const c = cs.find(x => lowVal(x) === v && !out.includes(x)); out.push(c); } return out; }
function shuffled() { const d = [...Array(52).keys()]; for (let i = 51; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } return d; }

/* ---------- 카드 그림 (SVG) ---------- */
const FACE_IMG = { 9: 'face_J', 10: 'face_Q', 11: 'face_K' };
const faceCache = {};
function faceSVG(c) {
  if (faceCache[c]) return faceCache[c];
  const r = c >> 2, s = c & 3, col = SUIT_COL[s], R = RANKS[r];
  let art;
  if (FACE_IMG[r]) {
    art = `<image href="assets/${FACE_IMG[r]}.webp" x="35" y="40" width="60" height="94" preserveAspectRatio="xMidYMid slice" clip-path="url(#cf)"/>
      <rect x="35" y="40" width="60" height="94" rx="5" fill="none" stroke="#b8932f" stroke-width="2"/>
      <use href="#s${s}" x="79" y="44" width="13" height="13" fill="${col}"/>`;
  } else if (r === 12) {
    art = `<use href="#s${s}" x="30" y="48" width="64" height="64" fill="${col}"/><circle cx="62" cy="80" r="40" fill="none" stroke="#b8932f" stroke-width="1.2" opacity=".55"/>`;
  } else {
    art = `<use href="#s${s}" x="40" y="66" width="54" height="54" fill="${col}"/>`;
  }
  const fs = R === '10' ? 30 : 36;
  return faceCache[c] = `<svg viewBox="0 0 100 140"><rect x="1" y="1" width="98" height="138" rx="8" fill="#fdfbf5" stroke="#cdbf9c" stroke-width="1.5"/>
    <text x="${R === '10' ? 4 : 8}" y="35" font-size="${fs}" font-weight="900" fill="${col}" font-family="Cinzel,Georgia,serif" letter-spacing="${R === '10' ? -3 : 0}">${R}</text>
    <use href="#s${s}" x="8" y="41" width="23" height="23" fill="${col}"/>${art}</svg>`;
}

/* ---------- 소리 ---------- */
let AC = null, master = null, NB = null;
const VO = {};
const VKEYS = ['bbing', 'check', 'call', 'ddadang', 'half', 'quarter', 'die', 'allin', 'raise', 'fold', 'high', 'low', 'swing'];
function audioInit() {
  if (AC) { if (AC.state !== 'running') AC.resume(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  master = AC.createGain(); master.gain.value = .8; master.connect(AC.destination);
  for (const g of ['m', 'f']) for (const k of VKEYS)
    fetch(`assets/v/${g}_${k}.mp3`).then(r => r.arrayBuffer()).then(b => AC.decodeAudioData(b)).then(buf => VO[g + '_' + k] = buf).catch(() => { });
}
function env(g, t, a, d, v) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
function osc(type, f, t, a, d, v, f2) {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  env(g, t, a, d, v); o.connect(g).connect(master); o.start(t); o.stop(t + a + d + .05);
}
function noise(t, d, v, ft, f, q = 1) {
  if (!NB) { NB = AC.createBuffer(1, AC.sampleRate * .6, AC.sampleRate); const x = NB.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; }
  const s = AC.createBufferSource(); s.buffer = NB; const fl = AC.createBiquadFilter(); fl.type = ft; fl.frequency.value = f; fl.Q.value = q;
  const g = AC.createGain(); env(g, t, .003, d, v); s.connect(fl).connect(g).connect(master); s.start(t, Math.random() * .2); s.stop(t + d + .05);
}
function sfx(name, arg) {
  if (!ST.sound || !AC || AC.state !== 'running') return;
  const t = AC.currentTime + .005;
  switch (name) {
    case 'deal': noise(t, .07, .45, 'highpass', 2600); noise(t + .015, .05, .2, 'bandpass', 900, .8); break;
    case 'chip': { const n = arg || 3; for (let i = 0; i < n; i++) { const u = t + i * .05 + Math.random() * .02; osc('sine', 2500 + Math.random() * 900, u, .001, .08, .13); osc('triangle', 4100 + Math.random() * 900, u, .001, .04, .07); noise(u, .025, .18, 'highpass', 5200); } break; }
    case 'btn': osc('square', 620, t, .002, .05, .05, 320); break;
    case 'flip': noise(t, .05, .35, 'bandpass', 2400, 2); osc('sine', 1300, t, .001, .03, .04); break;
    case 'tick': osc('sine', 880, t, .003, .09, .16); break;
    case 'win': [523, 659, 784, 1047, 1319].forEach((f, i) => { osc('triangle', f, t + i * .09, .01, .55, .17); osc('sine', f * 2, t + i * .09, .01, .3, .05); }); break;
    case 'lose': [392, 330, 262].forEach((f, i) => osc('triangle', f, t + i * .13, .01, .4, .12)); break;
    case 'heart': osc('sine', 72, t, .005, .15, .7, 42); osc('sine', 72, t + .19, .005, .13, .5, 42); break;
    case 'allin': osc('sawtooth', 95, t, .02, 1, .2, 45); noise(t, .7, .3, 'lowpass', 420); osc('sine', 220, t + .1, .06, .9, .12, 880); break;
    case 'whoosh': noise(t, .28, .25, 'bandpass', 700, .7); break;
    case 'pop': osc('sine', 300, t, .005, .18, .2, 900); break;
    case 'bust': osc('sawtooth', 300, t, .01, .7, .12, 60); break;
  }
}
function voice(g, key) {
  if (!ST.voice || !AC || AC.state !== 'running') return;
  const b = VO[g + '_' + key]; if (!b) return;
  const s = AC.createBufferSource(); s.buffer = b; s.playbackRate.value = rnd(.97, 1.05);
  const gn = AC.createGain(); gn.gain.value = 1.1; s.connect(gn).connect(master); s.start();
}

/* ---------- 화면 크기 / 전체화면 ---------- */
let W = 1600, H = 900, SC = 1, PORT = false, TB = 60, LC = null;
const CW = 200, CH = 280; // 카드 원본 크기(항상 줄여서 그려 또렷하게)
const stage = $('#stage');
function layout() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const ar = vw / vh; // 띠 없이 화면을 꽉 채운다
  PORT = ar < 1.02;
  W = ar > 1.5 ? 1420 : PORT ? 900 : 1200; H = Math.round(W / ar);
  SC = Math.min(vw / W, vh / H);
  stage.style.width = W + 'px'; stage.style.height = H + 'px';
  stage.style.transform = `translate(${(vw - W * SC) / 2}px,${(vh - H * SC) / 2}px) scale(${SC})`;
  document.body.classList.toggle('port', PORT); document.body.classList.toggle('side', W / H > 1.5); document.body.classList.toggle('tall', H / W > 1.6);
  TB = Math.round(Math.max(54, Math.min(PORT ? 88 : 78, 42 / SC))); stage.style.setProperty('--tb', TB + 'px'); LC = null;
  const tbg = PORT ? 'assets/table_port.webp' : 'assets/table_land.webp';
  $('#table').style.backgroundImage = `url(${tbg})`;
  $('#lobby').style.backgroundImage = 'url(assets/lobby_bg.webp)';
  $('#bg').style.backgroundImage = `url(${$('#table').classList.contains('hidden') ? 'assets/lobby_bg.webp' : tbg})`;
  if (!$('#table').classList.contains('hidden')) relayout(true);
}
window.addEventListener('resize', () => { clearTimeout(layout.t); layout.t = setTimeout(layout, 60); });
window.addEventListener('orientationchange', () => setTimeout(layout, 250));

const isStandalone = () => matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const fsSupported = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
let wantFull = !isStandalone();
function goFull() {
  if (isStandalone() || !fsSupported()) return;
  const el = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  try { const p = (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen()); if (p && p.catch) p.catch(() => { }); } catch (e) { }
}
function toggleFull() {
  if (document.fullscreenElement || document.webkitFullscreenElement) { wantFull = false; (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
  else { wantFull = true; goFull(); if (!fsSupported() && isIOS) toast('아이폰: 공유 → 홈 화면에 추가로 열면 전체화면이에요'); }
}
// 전체화면이 풀려도(뒤로가기 등) 다음 터치에서 다시 전체화면
document.addEventListener('click', () => { audioInit(); if (wantFull) goFull(); }, true);

function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }
function modal(html, buttons) {
  return new Promise(res => {
    const m = $('#modal'), b = $('#modalBox');
    b.innerHTML = html + '<div class="mb">' + buttons.map((x, i) => `<button data-i="${i}" class="${x.sec ? 'sec' : ''}">${x.t}</button>`).join('') + '</div>';
    m.classList.remove('hidden');
    b.querySelectorAll('.mb button').forEach(el => el.onclick = () => { sfx('btn'); m.classList.add('hidden'); res(+el.dataset.i); });
  });
}

/* ---------- 비동기 흐름 (나가기 시 중단) ---------- */
const ABORT = { abort: true };
const pend = new Set();
const G = { mode: 'hilo', stage: 0, seats: [], pot: 0, cur: 0, raises: 0, lastRaise: 0, board: [], deck: [], street: 0, button: -1, abort: true, handNo: 0, me: null, inHand: false };
function sleep(ms, fixed) {
  return new Promise((res, rej) => {
    if (G.abort) return rej(ABORT);
    const o = { rej }; pend.add(o);
    o.t = setTimeout(() => { pend.delete(o); G.abort ? rej(ABORT) : res(); }, ms * (ST.fast && !fixed ? .55 : 1));
  });
}
function waitFor(setup, ms, onTimeout) { // setup(resolve) 등록, 시간 지나면 onTimeout()
  return new Promise((res, rej) => {
    if (G.abort) return rej(ABORT);
    const o = { rej: e => { cleanup(); rej(e); } };
    let done = false;
    const cleanup = () => { done = true; clearTimeout(o.t); pend.delete(o); };
    const finish = v => { if (done) return; cleanup(); res(v); };
    pend.add(o);
    o.t = setTimeout(() => finish(onTimeout()), ms);
    setup(finish);
  });
}
function abortAll() { G.abort = true; for (const o of [...pend]) { clearTimeout(o.t); o.rej(ABORT); } pend.clear(); }

/* ---------- 좌석 배치 ---------- */
/* 화면 비율에 맞춰 자리·카드 크기를 계산. 빈 곳이 남지 않게 카드가 자리를 다 쓴다 */
function calcLay(mode) {
  const hilo = mode === 'hilo', side = W / H > 1.5, tall = H / W > 1.6, m = 12, y0 = TB + 18;
  const rows = side ? 2 : tall ? 2 : 1, bH = side ? 108 : tall ? 120 : 104, bW = 172;
  const pTop = H - 14 - rows * bH - (rows - 1) * 10, pLeft = side ? W - 16 - 3 * bW - 20 : 0;
  const seats = [];
  const seat = (i, ax, ay, ss, cx, cy, w, sp) => { seats[i] = { ax: ax / W, ay: ay / H, ss, cx: cx / W, cy: cy / H, w, sp }; };
  // 내 자리
  const mss = side ? 1 : tall ? 1.25 : 1.05, A = 180 * mss, x0 = m + A + 8, x1 = side ? pLeft - 14 : W - m;
  let mw = side ? H * (hilo ? .37 : .335) / 1.4 : tall ? (hilo ? 215 : 235) : H * (hilo ? .26 : .24) / 1.4;
  mw = Math.min(mw, hilo ? (x1 - x0) * .36 : 240);
  const mh = mw * 1.4, mBot = side ? H - 12 : pTop - 14, mTop = mBot - mh, mcy = mBot - mh / 2;
  if (hilo) seat(0, m + A / 2, mBot - 116 * mss, mss, (x0 + x1) / 2, mcy, mw, (x1 - x0 - mw) / 6);
  else seat(0, m + A / 2, mBot - 116 * mss, mss, x0 + mw * 1.02, mcy, mw, mw * 1.04);
  seats[0].span = x1 - x0;
  // 상대 한 칸: 얼굴은 바깥쪽, 카드는 안쪽
  const cell = (i, x, y, w, h, right, frac = .36) => {
    const ss = Math.min(1.25, h / 208, w * frac / 180), a = 180 * ss, av = w - a - 8;
    const cw = Math.min((h - 10) / 1.4, 215, hilo ? av * (side ? .44 : tall ? .44 : PORT ? .36 : .4) : av / 1.74), sp = hilo ? Math.min(cw * .9, (av - cw) / 6) : cw * .72;
    const used = hilo ? av : cw + sp, off = a + 6 + used / 2, cy = y + h / 2;
    seat(i, right ? x + w - a / 2 : x + a / 2, cy - 22 * ss, ss, right ? x + w - off : x + off, cy, cw, sp); if (hilo) seats[i].span = av;
  };
  let pot, board = null, label;
  if (hilo) {
    label = { x: (x0 + x1) / 2, y: mTop - 48 };
    let y1 = mTop - 52;
    if (tall) {
      y1 -= 170; const ch = (y1 - y0) / 4;
      [4, 3, 2, 1].forEach((s, r) => cell(s, m, y0 + r * ch, W - 2 * m, ch, false, .26));
      pot = { x: W / 2, y: y1 + 84 };
    } else {
      const gap = side ? 270 : 24; if (!side) y1 -= 146;
      const cw = (W - 2 * m - gap) / 2, ch = (y1 - y0) / 2, xr = W - m - cw;
      cell(2, m, y0, cw, ch, false, .32); cell(1, m, y0 + ch, cw, ch, false, .32); cell(3, xr, y0, cw, ch, true, .32); cell(4, xr, y0 + ch, cw, ch, true, .32);
      pot = side ? { x: W / 2, y: (y0 + y1) / 2 } : { x: W / 2, y: y1 + 66 };
    }
  } else if (side) {
    const bw = H * .285 / 1.4, bs = bw * 1.05, cw = (W - bs * 5) / 2 - m - 8, y1 = mTop - 6, ch = (y1 - y0) / 2, th = H * .2;
    cell(2, m, y0, cw, ch, false, .42); cell(1, m, y0 + ch, cw, ch, false, .42); cell(4, W - m - cw, y0, cw, ch, true, .42); cell(5, W - m - cw, y0 + ch, cw, ch, true, .42);
    const tw = 330; cell(3, W / 2 - tw / 2, y0 - 4, tw, th, false, .5);
    board = { x: .5, y: (Math.min(y0 + th + bw * .7 + 6, mBot - bw * .7)) / H, w: bw, sp: bs };
    const px = (x0 + mw * 2.1 + pLeft) / 2;
    label = { x: px, y: mTop + 14 }; pot = { x: px, y: H - 92 };
  } else {
    const bw = Math.min((W - 2 * m) / 5 / 1.045, H * .2 / 1.4, 190), bs = bw * 1.045;
    const lx = x0 + mw * 2.12; label = { x: (lx + x1) / 2, y: mcy - 24, max: x1 - lx };
    if (tall) {
      label = { x: x0 + mw * 1.02, y: mTop - 50 };
      const by = mTop - 232 - bw * .7, y1 = by - bw * .7 - 16, ch = (y1 - y0) / 3, cw = (W - 3 * m) / 2, xr = W - m - cw;
      cell(3, W / 2 - cw / 2, y0, cw, ch, false, .4); cell(2, m, y0 + ch, cw, ch, false, .4); cell(4, xr, y0 + ch, cw, ch, true, .4); cell(1, m, y0 + 2 * ch, cw, ch, false, .4); cell(5, xr, y0 + 2 * ch, cw, ch, true, .4);
      board = { x: .5, y: by / H, w: bw, sp: bs }; pot = { x: W / 2, y: mTop - 140 };
    } else {
      const by = mTop - 14 - bw * .7, y1 = by - bw * .7 - 12, ch = (y1 - y0) / 2, cw = (W - 4 * m) / 3, xr = W - m - cw;
      cell(2, m, y0, cw, ch, false, .46); cell(3, W / 2 - cw / 2, y0, cw, ch, false, .46); cell(4, xr, y0, cw, ch, true, .46); cell(1, m, y0 + ch, cw, ch, false, .46); cell(5, xr, y0 + ch, cw, ch, true, .46);
      board = { x: .5, y: by / H, w: bw, sp: bs }; pot = { x: W / 2, y: y0 + ch * 1.5 };
    }
  }
  return { seats, pot: { x: pot.x / W, y: pot.y / H }, board, label, mTop, bH, cols: side || tall ? 3 : 6, mid: (y0 + mTop) / 2 };
}
const lay = () => { const k = G.mode + W + 'x' + H; if (!LC || LC.k !== k) { LC = calcLay(G.mode); LC.k = k; } return LC; };
const potPos = () => { const p = lay().pot; return { x: p.x * W, y: p.y * H }; };

/* ---------- 좌석 DOM ---------- */
function seatHTML() {
  return `<div class="ring"><svg viewBox="0 0 128 128" width="128" height="128"><circle cx="64" cy="64" r="60"/></svg></div>
    <div class="av"></div><div class="badge"></div><div class="bubble"></div>
    <div class="plate"><div class="nm"></div><div class="ch"></div><div class="betamt"></div></div>`;
}
function makePlayer(seat, persona, chips, isMe) {
  const el = document.createElement('div'); el.className = 'seat enter'; el.innerHTML = seatHTML();
  $('#seats').appendChild(el);
  const p = { seat, isMe, name: isMe ? '사장님' : persona.name, av: isMe ? 'av_me' : persona.av, g: isMe ? 'm' : persona.g,
    style: isMe ? null : STYLES[persona.style], styleName: isMe ? '' : persona.style, persona, chips, el,
    cards: [], folded: false, allin: false, bet: 0, total: 0, inHand: false, mood: 0, tilt: 0, decl: null, eq: null };
  el.querySelector('.av').style.backgroundImage = `url(assets/${p.av}.webp)`;
  el.querySelector('.nm').textContent = p.name;
  updateSeat(p);
  positionSeat(p);
  setTimeout(() => el.classList.remove('enter'), 700);
  return p;
}
function positionSeat(p) { const s = lay().seats[p.seat]; p.el.style.left = s.ax * W + 'px'; p.el.style.top = s.ay * H + 'px'; p.el.style.scale = s.ss; }
function updateSeat(p) {
  p.el.querySelector('.ch').textContent = fmt(p.chips) + '원';
  p.el.classList.toggle('fold', p.folded);
  p.el.querySelector('.betamt').textContent = p.bet > 0 ? '베팅 ' + fmt(p.bet) : '';
  if (p.isMe) { ST.chips = p.chips; save(); }
}
function bubble(p, text, color, ms = 1500) {
  const b = p.el.querySelector('.bubble'); b.textContent = text; b.className = 'bubble show ' + color;
  clearTimeout(b.t); b.t = setTimeout(() => b.classList.remove('show'), ms);
}
function badge(p, text) { const b = p.el.querySelector('.badge'); b.textContent = text || ''; b.classList.toggle('show', !!text); }
function setTurn(p, ms) {
  G.seats.forEach(q => q.el.classList.toggle('turn', q === p));
  G.seats.forEach(q => { const c = q.el.querySelector('.ring circle'); c.style.transition = 'none'; c.style.strokeDashoffset = 377; });
  if (!p || !ms) return;
  const c = p.el.querySelector('.ring circle');
  c.style.strokeDashoffset = 0; c.getBoundingClientRect();
  c.style.transition = `stroke-dashoffset ${ms}ms linear`; c.style.strokeDashoffset = 377;
}
function floatText(p, txt) { const d = document.createElement('div'); d.className = 'wintxt'; d.textContent = txt; p.el.appendChild(d); setTimeout(() => d.remove(), 2300); }

/* ---------- 카드 DOM ---------- */
function makeCard(c, owner) {
  const el = document.createElement('div'); el.className = 'card';
  el.innerHTML = `<div class="in"><div class="f back"></div><div class="f front">${faceSVG(c)}</div><div class="hm">히든</div></div>`;
  const pp = potPos();
  el.style.transform = `translate(${pp.x - CW / 2}px,${pp.y - CH / 2}px) scale(.3)`;
  el.style.opacity = '0';
  $('#cards').appendChild(el);
  const k = { c, el, open: false, up: false, owner, lift: false };
  el.getBoundingClientRect();
  el.style.opacity = '1';
  return k;
}
function setUp(k, up) { k.up = up; k.el.classList.toggle('up', up); }
function placeCard(k, x, y, s, r, z) {
  k.el.style.transform = `translate(${x - CW / 2}px,${y - CH / 2}px) rotate(${r || 0}deg) scale(${s})`;
  k.el.style.zIndex = z;
}
function cardSpots(p) {
  const s = lay().seats[p.seat], n = p.cards.length, out = [], sc = s.w / CW, cx = s.cx * W, cy = s.cy * H, lift = p.isMe ? 18 : 10;
  const sp = G.mode === 'hilo' && n > 1 ? Math.min(s.w * (p.isMe ? 1.04 : .8), (s.span - s.w) / (n - 1)) : s.sp;
  for (let i = 0; i < n; i++) out.push({ x: cx + (i - (n - 1) / 2) * sp, y: cy - (p.cards[i].lift ? lift : 0), s: sc, r: 0, z: 100 + i });
  return out;
}
function layoutCards(p, instant) {
  const sp = cardSpots(p);
  p.cards.forEach((k, i) => { if (instant) k.el.classList.add('instant'); placeCard(k, sp[i].x, sp[i].y, sp[i].s, sp[i].r, sp[i].z); });
  if (instant) requestAnimationFrame(() => p.cards.forEach(k => k.el.classList.remove('instant')));
}
function layoutBoard(instant) {
  const b = lay().board; if (!b) return;
  G.board.forEach((k, i) => { if (instant) k.el.classList.add('instant'); placeCard(k, b.x * W + (i - 2) * b.sp, b.y * H - (k.lift ? 10 : 0), b.w / CW, 0, 50 + i); });
  if (instant) requestAnimationFrame(() => G.board.forEach(k => k.el.classList.remove('instant')));
}
function relayout(instant) {
  G.seats.forEach(p => { positionSeat(p); layoutCards(p, instant); });
  layoutBoard(instant);
  const pp = potPos(); $('#pot').style.left = pp.x + 'px'; $('#pot').style.top = pp.y + 'px';
  placeMyLabel(); buildPanel(G.panelOpts);
  for (const id of ['#prompt', '#declare']) { const e = $(id); e.style.left = W * .5 + 'px'; e.style.top = (id === '#prompt' ? lay().mTop - 40 : lay().mid) + 'px'; }
  G.seats.forEach(p => p.hl && placeHL(p));
}
function muck(k) {
  const pp = potPos();
  k.el.style.transition = 'transform .4s ease-in, opacity .4s';
  k.el.style.transform = `translate(${pp.x - CW / 2}px,${pp.y - CH / 2}px) scale(.25) rotate(${rnd(-40, 40)}deg)`;
  k.el.style.opacity = '0';
  setTimeout(() => k.el.remove(), 450);
}
function clearTable() {
  $('#cards').innerHTML = ''; G.board = [];
  G.seats.forEach(p => { p.cards = []; p.hl = null; });
  $('#myLabel').textContent = '';
  $('#banner').className = ''; $('#banner').innerHTML = ''; $('#rays').className = '';
}

/* ---------- 칩 / 판돈 ---------- */
const CHIP_COLS = ['#c62828', '#1565c0', '#2e7d32', '#212121', '#6a1b9a', '#ef6c00'];
function drawPile() {
  const pile = $('#pile'); const n = Math.min(14, Math.ceil(Math.log2(1 + G.pot / Math.max(1, unit())) * 1.6));
  if (pile.childElementCount === n) return;
  pile.innerHTML = '';
  for (let i = 0; i < n; i++) { const c = document.createElement('div'); c.className = 'chip'; c.style.setProperty('--c', CHIP_COLS[i % 6]); c.style.left = (43 + ((i * 37) % 5 - 2) * 12) + 'px'; c.style.top = (10 - Math.floor(i / 5) * 6) + 'px'; pile.appendChild(c); }
}
const unit = () => G.mode === 'hilo' ? STAGES[G.stage].ante : STAGES[G.stage].bb;
function updatePot() {
  $('#potAmt').textContent = fmt(G.pot) + '원'; $('#potAmt').style.fontSize = G.mode === 'holdem' && H / W < 1.6 ? ($('#potAmt').textContent.length > 9 ? '34px' : '42px') : '';
  const me = G.me, tc = me ? G.cur - me.bet : 0;
  $('#callInfo').textContent = (G.inHand && me && !me.folded && tc > 0) ? '콜 ' + fmt(Math.min(tc, me.chips)) : '';
  drawPile();
}
function chipFly(fromP, toPot, amount) {
  const pp = potPos(), s = lay().seats[fromP.seat], ax = s.ax * W, ay = s.ay * H;
  const n = Math.max(1, Math.min(6, Math.ceil(Math.log10(1 + amount / unit()) * 3)));
  for (let i = 0; i < n; i++) {
    const c = document.createElement('div'); c.className = 'chip fly'; c.style.setProperty('--c', pick(CHIP_COLS));
    const [x0, y0, x1, y1] = toPot ? [ax, ay, pp.x + rnd(-30, 30), pp.y - 30 + rnd(-10, 10)] : [pp.x + rnd(-30, 30), pp.y - 30, ax, ay];
    c.style.transform = `translate(${x0 - 17}px,${y0 - 17}px)`;
    $('#table').appendChild(c);
    setTimeout(() => { c.style.transform = `translate(${x1 - 17}px,${y1 - 17}px)`; }, 20 + i * 45);
    setTimeout(() => { c.style.opacity = '0'; }, 470 + i * 45);
    setTimeout(() => c.remove(), 700 + i * 45);
  }
  sfx('chip', Math.min(5, n + 1));
}
function commit(p, amt) {
  amt = Math.max(0, Math.min(Math.floor(amt), p.chips));
  if (!amt) return 0;
  p.chips -= amt; p.bet += amt; p.total += amt; G.pot += amt;
  if (p.chips === 0) p.allin = true;
  chipFly(p, true, amt);
  updateSeat(p); updatePot();
  return amt;
}

/* ---------- 패널 (베팅 버튼) ---------- */
const ACT_LABEL = { die: '다이', fold: '폴드', check: '체크', call: '콜', bbing: '삥', ddadang: '따당', quarter: '쿼터', half: '하프', min: '레이즈', pot: '팟', allin: '올인' };
const ACT_COLOR = { die: 'gray', fold: 'gray', check: 'cyan', call: 'cyan', bbing: 'cyan', ddadang: 'red', quarter: 'red', half: 'red', min: 'red', pot: 'red', allin: 'gold' };
const ACT_VOICE = { die: 'die', fold: 'fold', check: 'check', call: 'call', bbing: 'bbing', ddadang: 'ddadang', quarter: 'quarter', half: 'half', min: 'raise', pot: 'raise', allin: 'allin' };
function panelLayout() {
  return G.mode === 'hilo' ? [['die'], ['check'], ['call', 'bbing'], ['ddadang'], ['quarter'], ['half']]
    : [['fold'], ['check', 'call'], ['min'], ['half'], ['pot'], ['allin']];
}
let panelResolve = null;
function buildPanel(o) {
  G.panelOpts = o;
  const panel = $('#panel'); panel.innerHTML = '';
  panel.classList.toggle('wait', !o); panel.style.setProperty('--bh', lay().bH + 'px'); panel.style.setProperty('--cols', lay().cols);
  for (const slot of panelLayout()) {
    const type = slot.find(t => o && o[t]) || slot[0];
    const b = document.createElement('button');
    const av = o && o[type];
    b.className = 'btn ' + ACT_COLOR[type];
    let label = ACT_LABEL[type];
    if (G.mode === 'holdem' && type === 'min' && av && G.cur === 0) label = '베팅';
    if (av && av.allin && type !== 'allin') label = '올인';
    b.innerHTML = label + (av && av.put ? `<small>${fmt(av.put)}</small>` : '<small>&nbsp;</small>');
    b.disabled = !av;
    b.onclick = () => { if (!av || !panelResolve) return; sfx('btn'); const r = panelResolve; panelResolve = null; r({ type, put: av.put }); };
    panel.appendChild(b);
  }
}

/* ---------- 베팅 규칙 ---------- */
const canAct = p => p.inHand && !p.folded && !p.allin;
const liveP = () => G.seats.filter(p => p.inHand && !p.folded);
function options(p) {
  const toCall = G.cur - p.bet, stack = p.chips, pot = G.pot;
  const others = G.seats.filter(q => q !== p && canAct(q)).length;
  const capped = G.raises >= 4 || others === 0;
  const o = {};
  const mk = to => { to = Math.ceil(to / 100) * 100; const put = Math.min(to - p.bet, stack); return { put, allin: put >= stack }; };
  if (G.mode === 'hilo') {
    o.die = { put: 0 };
    if (toCall <= 0) o.check = { put: 0 };
    else o.call = { put: Math.min(toCall, stack), allin: toCall >= stack };
    if (!capped && stack > toCall) {
      if (G.cur === 0) o.bbing = mk(STAGES[G.stage].ante); else o.ddadang = mk(G.cur * 2);
      o.quarter = mk(G.cur + (pot + toCall) / 4);
      o.half = mk(G.cur + (pot + toCall) / 2);
    }
  } else {
    const bb = STAGES[G.stage].bb, lr = Math.max(G.lastRaise, bb);
    o.fold = { put: 0 };
    if (toCall <= 0) o.check = { put: 0 };
    else o.call = { put: Math.min(toCall, stack), allin: toCall >= stack };
    if (stack > toCall && others > 0) {
      if (!capped) {
        o.min = mk(G.cur + lr);
        o.half = mk(G.cur + Math.max(lr, (pot + toCall) / 2));
        o.pot = mk(G.cur + Math.max(lr, pot + toCall));
      }
      o.allin = { put: stack, allin: true };
    }
  }
  return o;
}
function applyAction(p, type, put) {
  let label = ACT_LABEL[type], vkey = ACT_VOICE[type];
  if (type === 'die' || type === 'fold') {
    p.folded = true; updateSeat(p);
    if (p.isMe) p.cards.forEach(k => k.el.classList.add('dim'));
    else { p.cards.forEach(muck); p.cards = []; }
  } else if (put > 0) {
    const before = G.cur;
    commit(p, put);
    if (p.bet > G.cur) {
      const inc = p.bet - G.cur;
      if (G.mode === 'holdem') G.lastRaise = Math.max(G.lastRaise, inc);
      G.cur = p.bet; G.raises++;
      if (G.mode === 'holdem' && type === 'min' && before === 0) label = '베팅';
    }
  }
  if (p.allin && type !== 'die' && type !== 'fold') { label = '올인'; vkey = 'allin'; allinFX(); }
  bubble(p, label, p.allin ? 'gold' : ACT_COLOR[type]);
  voice(p.g, vkey);
  if (type === 'check') sfx('btn');
  updateSeat(p); updatePot();
}
function allinFX() { sfx('allin'); const f = $('#flash'); f.classList.remove('show'); void f.offsetWidth; f.classList.add('show'); stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake'); }
function endRound() { G.seats.forEach(p => { p.bet = 0; updateSeat(p); }); G.cur = 0; G.raises = 0; G.lastRaise = STAGES[G.stage].bb; updatePot(); }

async function bettingRound(first) {
  const actors = G.seats.filter(canAct);
  if (!actors.length) return;
  if (actors.length === 1 && G.cur - actors[0].bet <= 0) return;
  let need = new Set(actors), i = first, guard = 0;
  while (need.size && liveP().length > 1 && guard++ < 300) {
    const p = G.seats[i];
    if (need.has(p)) {
      need.delete(p);
      if (canAct(p)) {
        const o = options(p);
        const ch = p.isMe ? await humanTurn(p, o) : await aiTurn(p, o);
        const before = G.cur;
        applyAction(p, ch.type, ch.put);
        if (G.cur > before) need = new Set(G.seats.filter(q => q !== p && canAct(q)));
        await sleep(280);
      }
    }
    i = (i + 1) % G.seats.length;
  }
  setTurn(null);
}

/* ---------- 사람 차례 ---------- */
const HUMAN_MS = 15000;
async function humanTurn(p, o) {
  setTurn(p, HUMAN_MS);
  sfx('pop');
  const warn = setInterval(() => { }, 1000);
  let ticks = [];
  for (let s = 5; s >= 1; s--) ticks.push(setTimeout(() => sfx('tick'), HUMAN_MS - s * 1000));
  try {
    return await waitFor(res => { panelResolve = res; buildPanel(o); }, HUMAN_MS, () => {
      panelResolve = null;
      toast('시간 초과');
      return o.check ? { type: 'check', put: 0 } : { type: G.mode === 'hilo' ? 'die' : 'fold', put: 0 };
    });
  } finally { clearInterval(warn); ticks.forEach(clearTimeout); panelResolve = null; buildPanel(null); setTurn(null); }
}

/* ---------- AI ---------- */
function mcHilo(p, sims) {
  const known = new Set(p.cards.map(k => k.c));
  const live = liveP(), opps = live.filter(q => q !== p);
  opps.forEach(o => o.cards.forEach(k => { if (k.open) known.add(k.c); }));
  const pool = [...Array(52).keys()].filter(c => !known.has(c));
  let share = 0, hw = 0, lw = 0;
  for (let s = 0; s < sims; s++) {
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    let pi = 0;
    const hands = [p.cards.map(k => k.c)];
    while (hands[0].length < 7) hands[0].push(pool[pi++]);
    for (const o of opps) { const h = o.cards.filter(k => k.open).map(k => k.c); while (h.length < 7) h.push(pool[pi++]); hands.push(h); }
    const hs = hands.map(evalHigh), ls = hands.map(evalLow);
    const bh = Math.max(...hs), hwin = hs.filter(v => v === bh).length;
    const vl = ls.filter(v => v != null);
    const myH = hs[0] === bh ? 1 / hwin : 0;
    if (myH) hw++;
    if (!vl.length) { share += myH; continue; }
    const bl = Math.min(...vl), lwin = vl.filter(v => v === bl).length;
    const myL = ls[0] === bl ? 1 / lwin : 0;
    if (myL) lw++;
    share += myH * .5 + myL * .5;
  }
  return { eq: share / sims, pH: hw / sims, pL: lw / sims };
}
function mcHoldem(p, sims) {
  const mine = p.cards.map(k => k.c), board = G.board.map(k => k.c);
  const known = new Set([...mine, ...board]);
  const pool = [...Array(52).keys()].filter(c => !known.has(c));
  const nOpp = liveP().length - 1;
  let share = 0;
  for (let s = 0; s < sims; s++) {
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    let pi = 0; const bd = board.slice(); while (bd.length < 5) bd.push(pool[pi++]);
    const my = evalHigh([...mine, ...bd]);
    let best = my, ties = 1, lost = false;
    for (let o = 0; o < nOpp; o++) { const v = evalHigh([pool[pi++], pool[pi++], ...bd]); if (v > best) { lost = true; break; } if (v === my) ties++; }
    if (!lost) share += 1 / ties;
  }
  return { eq: share / sims };
}
function equity(p) {
  const key = G.handNo + ':' + G.street + ':' + liveP().length;
  if (p.eq && p.eq.key === key) return p.eq;
  const r = G.mode === 'hilo' ? mcHilo(p, 260) : mcHoldem(p, 300);
  r.key = key; p.eq = r; return r;
}
async function aiTurn(p, o) {
  const think = rnd(650, 1500) + (G.cur > 0 ? rnd(0, 600) : 0);
  setTurn(p, think);
  await sleep(think);
  setTurn(null);
  return aiDecide(p, o);
}
function aiDecide(p, o) {
  const st = p.style, n = liveP().length - 1;
  const { eq } = equity(p);
  const toCall = G.cur - p.bet, pot = G.pot;
  const late = G.mode === 'hilo' ? G.street >= 6 : G.street >= 2;
  const mood = p.mood + (p.tilt > 0 ? .06 : 0);
  const aggr = Math.min(.95, st.aggr + (p.tilt > 0 ? .15 : 0));
  const strength = eq + mood + rnd(-.06, .06);
  const fair = 1 / (n + 1), rel = strength / fair;
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
  const raises = ['half', 'pot', 'min', 'ddadang', 'quarter', 'bbing'].filter(t => o[t]);
  const passive = o.check ? 'check' : 'call';
  const giveUp = o.check ? 'check' : (o.die ? 'die' : 'fold');
  const R = t => ({ type: t, put: o[t] ? o[t].put : 0 });
  const raiseSize = (strong) => {
    if (G.mode === 'hilo') {
      if (G.cur === 0 && o.bbing && !strong && Math.random() < .55) return 'bbing';
      const r = Math.random();
      if (r < .62 && o.half) return 'half';
      if (r < .82 && o.ddadang) return 'ddadang';
      if (o.quarter) return 'quarter';
      return raises[0];
    }
    if (o.allin && (p.chips < pot * .6 || (strong && rel > 2.6 && late && Math.random() < .25))) return 'allin';
    const r = Math.random();
    if (r < .45 && o.half) return 'half';
    if (r < .75 && o.pot) return 'pot';
    if (o.min) return 'min';
    return raises[0] || (o.allin ? 'allin' : passive);
  };
  // 가끔은 성향과 다른 수 (읽히지 않게)
  if (Math.random() < .07) {
    if (raises.length && Math.random() < .5 && rel > .7) return R(raiseSize(false));
    if (toCall <= p.chips * .25 || o.check) return R(passive);
  }
  const raiseBar = 1.5 + st.tight * 2.5 - aggr * .5 + G.raises * .4;
  if (raises.length && rel > raiseBar && Math.random() < .3 + aggr * .6) return R(raiseSize(rel > raiseBar + .5));
  if (toCall <= 0) {
    if (raises.length && Math.random() < st.bluff * (late ? 1.5 : 1)) return R(raiseSize(false));
    if (G.mode === 'hilo' && o.bbing && rel > .95 && Math.random() < .45) return R('bbing');
    return R('check');
  }
  const need = potOdds + st.tight * .6 - st.callBias - mood;
  const committed = p.total > (p.total + p.chips) * .35;
  if (strength >= need || rel > 1.05 || (committed && strength >= need - .1)) return R(o.call ? 'call' : passive);
  if (raises.length && Math.random() < st.bluff * .45) return R(raiseSize(false));
  if (toCall <= pot * .08 && Math.random() < .6) return R('call');
  return R(giveUp);
}
function aiChoose(cs) { // 하이로우: 4장 중 버릴 것, 보여줄 것
  let best = null;
  for (let d = 0; d < 4; d++) {
    const k = cs.filter((_, i) => i !== d);
    const rs = k.map(c => c >> 2), ss = k.map(c => c & 3);
    let hs = 0;
    const cnt = {}; rs.forEach(r => cnt[r] = (cnt[r] || 0) + 1);
    const mx = Math.max(...Object.values(cnt));
    if (mx === 3) hs = 7; else if (mx === 2) { const pr = +Object.keys(cnt).find(r => cnt[r] === 2); hs = 3 + pr / 12; }
    const suitMax = Math.max(...[0, 1, 2, 3].map(s => ss.filter(x => x === s).length));
    hs += suitMax === 3 ? 1.6 : suitMax === 2 ? .4 : 0;
    const u = [...new Set(rs)].sort((a, b) => a - b); if (u.length === 3 && u[2] - u[0] <= 4) hs += 1;
    hs += Math.max(...rs) / 24;
    const lows = [...new Set(k.map(lowVal).filter(v => v <= 8))];
    let ls = lows.length * .9 + (lows.length === 3 && Math.max(...lows) <= 6 ? 1 : 0);
    const sc = Math.max(hs, ls) + rnd(0, .35);
    if (!best || sc > best.sc) best = { sc, d, keep: k };
  }
  const k = best.keep, rs = k.map(c => c >> 2);
  let openIdx;
  const pairR = rs.find((r, i) => rs.indexOf(r) !== i);
  if (pairR !== undefined && rs.filter(r => r === pairR).length === 2) openIdx = rs.findIndex(r => r !== pairR);
  else openIdx = Math.floor(Math.random() * 3);
  return { discard: cs[best.d], open: k[openIdx] };
}
function aiDeclare(p) {
  const hand = p.cards.map(k => k.c);
  const r = mcHilo(p, 300);
  const myLow = evalLow(hand);
  const noise = rnd(-.08, .08);
  if (myLow == null) return 'high';
  if (r.pL > .7 && r.pH > .72 && Math.random() < .6) return 'swing';
  return (r.pL + noise > r.pH) ? 'low' : 'high';
}

/* ---------- 내 족보 표시 ---------- */
function placeMyLabel() {
  const me = G.me; if (!me) return;
  const b = lay().label, l = $('#myLabel');
  l.style.left = b.x + 'px'; l.style.top = b.y + 'px'; l.style.maxWidth = b.max ? b.max + 'px' : '';
}
function refreshMyLabel() {
  const me = G.me, l = $('#myLabel');
  if (!me || me.folded || !me.cards.length) { l.textContent = ''; return; }
  const cs = me.cards.filter(k => k.up || k.open).map(k => k.c);
  if (G.mode === 'hilo') {
    if (cs.length < 3) { l.textContent = ''; return; }
    const lo = evalLow(cs);
    l.textContent = highName(evalHigh(cs)) + (lo != null ? '  ·  ' + lowName(lo) : '');
  } else {
    const all = [...cs, ...G.board.map(k => k.c)];
    if (all.length < 2) { l.textContent = ''; return; }
    l.textContent = all.length >= 5 ? highName(evalHigh(all)) : (cs.length === 2 && (cs[0] >> 2) === (cs[1] >> 2) ? '포켓 ' + RANKS[cs[0] >> 2] + ' 페어' : '');
  }
  placeMyLabel();
}
function placeHL(p) {
  if (!p.hl) return;
  const sp = cardSpots(p); if (!sp.length) return;
  const xs = sp.map(s => s.x), y = Math.max(...sp.map(s => s.y));
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, b = lay().label;
  if (p.isMe) { p.hl.style.left = b.x + 'px'; p.hl.style.top = b.y + 22 + 'px'; p.hl.style.maxWidth = b.max ? b.max + 'px' : ''; }
  else { p.hl.style.left = x + 'px'; p.hl.style.top = y + CH * sp[0].s / 2 - 20 + 'px'; }
}
function setHL(p, text, cls) {
  if (!p.hl) { p.hl = document.createElement('div'); $('#cards').appendChild(p.hl); }
  p.hl.className = 'hl ' + (cls || ''); p.hl.textContent = text; placeHL(p);
}

/* ---------- 연출 ---------- */
function showBanner(big, sub, gold = true) {
  const b = $('#banner'); b.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
  b.className = ''; void b.offsetWidth; b.className = 'show';
  $('#pot').style.opacity = '0'; clearTimeout(showBanner.t); showBanner.t = setTimeout(() => $('#pot').style.opacity = '', 2500);
  if (gold) { const r = $('#rays'); r.className = ''; void r.offsetWidth; r.className = 'show'; }
}
function dealTo(p, open, mineFaceDown) {
  const c = G.deck.pop();
  const k = makeCard(c, p); k.open = open;
  p.cards.push(k);
  layoutCards(p);
  sfx('deal');
  if (open || (p.isMe && !mineFaceDown)) setTimeout(() => { setUp(k, true); }, 180);
  if (p.isMe && !open && !mineFaceDown) k.el.classList.add('hid');
  return k;
}

/* ---------- 판 진행: 공통 ---------- */
function resetHandState() {
  clearTable();
  G.pot = 0; G.cur = 0; G.raises = 0; G.lastRaise = STAGES[G.stage].bb; G.street = 0; G.showdown = false; G.sqCard = null;
  G.seats.forEach(p => {
    p.folded = false; p.allin = false; p.bet = 0; p.total = 0; p.decl = null; p.eq = null; p.inHand = p.chips > 0;
    p.startChips = p.chips; p.mood = rnd(-.07, .07); if (p.tilt > 0) p.tilt--;
    p.el.classList.remove('win', 'fold', 'turn'); badge(p, '');
    updateSeat(p);
  });
  updatePot();
}
async function payout(wins, labelFn) {
  // wins: Map(player -> amount)
  const pp = potPos();
  for (const [p, amt] of wins) {
    if (amt <= 0) continue;
    chipFly(p, false, amt);
  }
  await sleep(550);
  for (const [p, amt] of wins) {
    if (amt <= 0) continue;
    p.chips += amt; updateSeat(p);
    p.el.classList.add('win');
    floatText(p, '+' + fmt(amt));
  }
  G.pot = 0; updatePot();
  const meWin = wins.get(G.me) > 0;
  sfx(meWin ? 'win' : (G.me.folded ? 'chip' : 'lose'));
}
function buildPots() {
  const contrib = G.seats.filter(p => p.total > 0);
  const levels = [...new Set(contrib.map(p => p.total))].sort((a, b) => a - b);
  const pots = []; let prev = 0;
  for (const lv of levels) {
    let amt = 0; for (const p of contrib) amt += Math.min(p.total, lv) - Math.min(p.total, prev);
    const elig = contrib.filter(p => !p.folded && p.total >= lv);
    if (!elig.length) { if (pots.length) pots[pots.length - 1].amt += amt; else pots.push({ amt, elig: liveP() }); }
    else {
      const last = pots[pots.length - 1];
      if (last && last.elig.length === elig.length && last.elig.every(x => elig.includes(x))) last.amt += amt;
      else pots.push({ amt, elig });
    }
    prev = lv;
  }
  return pots;
}
function splitAmt(total, ps) { // 100원 단위 나누기, 나머지는 앞사람
  const m = new Map(); const each = Math.floor(total / ps.length / 100) * 100; let rest = total - each * ps.length;
  ps.forEach((p, i) => { m.set(p, each + (i === 0 ? rest : 0)); });
  return m;
}
function addWins(target, m) { for (const [p, a] of m) target.set(p, (target.get(p) || 0) + a); }
async function winByFold() {
  const w = liveP()[0];
  setTurn(null);
  await sleep(300);
  showBanner(w.isMe ? '승리!' : w.name + ' 승리', '모두 다이', w.isMe);
  await payout(new Map([[w, G.pot]]));
}
async function afterHand() {
  G.inHand = false;
  G.handNo++;
  if (window.__sums) window.__sums.push(G.seats.reduce((a, p) => a + p.chips, 0) + G.pot);
  // 큰돈 잃으면 흥분(틸트)
  G.seats.forEach(p => { if (!p.isMe && p.chips < p.startChips * .65) p.tilt = 3; });
  await sleep(2800, true);
  clearTable();
  G.seats.forEach(p => { p.el.classList.remove('win'); badge(p, ''); updateSeat(p); });
  const need = unit();
  // 오링 난 AI 교체: 그 단계 기본 시드머니로 새로 입장
  for (let i = 1; i < G.seats.length; i++) {
    const p = G.seats[i];
    if (p.chips < need) {
      bubble(p, '오링', 'gray', 1200); sfx('bust');
      await sleep(900);
      p.el.classList.add('out');
      await sleep(600);
      p.el.remove();
      const used = G.seats.map(q => q.persona);
      const pool = PERSONAS.filter(x => !used.includes(x));
      const np = makePlayer(i, pick(pool.length ? pool : PERSONAS), STAGES[G.stage].seed, false);
      G.seats[i] = np;
      bubble(np, '입장', 'cyan', 1100);
      await sleep(500);
    }
  }
  if (G.me.chips < need && G.me.chips < BROKE) {
    ST.chips = G.me.chips;
    if (autoRefill()) { G.me.chips = ST.chips; updateSeat(G.me); sfx('win'); toast('오링! 100만 원을 바로 채워 드렸어요', 2600); await sleep(900); }
  }
  if (G.me.chips < need) {
    G.abort = true;
    await modal(`<h2>보유 머니가 부족해요</h2><p>이 방은 최소 ${fmt(need)}원이 있어야 해요. 로비로 돌아갑니다.</p>`, [{ t: '로비로' }]);
    leaveTable(true);
  }
}

/* ---------- 하이로우 ---------- */
function bossIdx() {
  let best = -1, bi = 0;
  G.seats.forEach((p, i) => {
    if (!p.inHand || p.folded) return;
    const open = p.cards.filter(k => k.open).map(k => k.c);
    const v = evalHigh(open) * 64 + (open.length ? Math.max(...open.map(c => c)) : 0) / 64;
    if (v > best) { best = v; bi = i; }
  });
  return bi;
}
function orderedHilo(p) { // 숨김 카드 먼저, 보여준 카드 뒤 (단 7구 히든은 맨 끝)
  const first3 = p.cards.slice(0, 3), rest = p.cards.slice(3);
  p.cards = [...first3.filter(k => !k.open), ...first3.filter(k => k.open), ...rest];
}
async function pickMyCard(msg, ms) {
  const pr = $('#prompt'); pr.innerHTML = `${msg}<div class="tbar"><i></i></div>`; pr.classList.remove('hidden');
  const bar = pr.querySelector('i'); bar.style.transition = 'none'; bar.style.width = '100%'; bar.getBoundingClientRect();
  bar.style.transition = `width ${ms}ms linear`; bar.style.width = '0%';
  const cards = G.me.cards;
  try {
    return await waitFor(res => {
      cards.forEach(k => { k.el.classList.add('pick'); k.el.onclick = () => { sfx('btn'); res(k); }; });
    }, ms, () => null);
  } finally { cards.forEach(k => { k.el.classList.remove('pick'); k.el.onclick = null; }); pr.classList.add('hidden'); }
}
async function choosePhase() {
  const me = G.me;
  // 내 선택
  let auto = aiChoose(me.cards.map(k => k.c));
  let d = await pickMyCard('버릴 카드 1장을 누르세요', 12000);
  if (!d) d = me.cards.find(k => k.c === auto.discard);
  me.cards = me.cards.filter(k => k !== d); muck(d); sfx('whoosh');
  layoutCards(me); refreshMyLabel();
  await sleep(250);
  auto = aiChoose([...me.cards.map(k => k.c), d.c]);
  let o = await pickMyCard('상대에게 보여줄 카드 1장을 누르세요', 12000);
  if (!o) o = me.cards.find(k => k.c === auto.open) || me.cards[2];
  o.open = true; o.el.classList.remove('hid');
  me.cards.forEach(k => { if (!k.open) k.el.classList.add('hid'); });
  orderedHilo(me); layoutCards(me);
  // AI 선택
  for (const p of G.seats) {
    if (p.isMe || !p.inHand) continue;
    const ch = aiChoose(p.cards.map(k => k.c));
    const dk = p.cards.find(k => k.c === ch.discard);
    p.cards = p.cards.filter(k => k !== dk); muck(dk);
    const ok = p.cards.find(k => k.c === ch.open); ok.open = true;
    orderedHilo(p); layoutCards(p);
    setTimeout(() => { setUp(ok, true); sfx('flip'); }, 200);
    await sleep(160);
  }
  await sleep(500);
  refreshMyLabel();
}
async function squeezeMine(k) {
  const me = G.me;
  k.el.classList.add('sq');
  const pr = $('#prompt'); pr.innerHTML = '히든 카드! 눌러서 쪼아 보세요'; pr.classList.remove('hidden');
  await waitFor(res => { k.el.onclick = () => res(true); }, 3500, () => false);
  k.el.onclick = null; k.el.classList.remove('sq'); pr.classList.add('hidden');
  k.el.classList.add('squeeze');
  sfx('heart'); setTimeout(() => sfx('heart'), 500); setTimeout(() => sfx('heart'), 950);
  await sleep(1500);
  k.el.classList.add('instant'); k.el.classList.remove('squeeze'); setUp(k, true); k.el.classList.add('hid');
  requestAnimationFrame(() => k.el.classList.remove('instant'));
  sfx('flip');
  refreshMyLabel();
  const v = evalHigh(me.cards.map(x => x.c));
  if (catOf(v) >= 4) { sfx('pop'); bubble(me, bigName(v).replace('!', ''), 'gold', 1400); }
}
async function handHilo() {
  const A = STAGES[G.stage].ante;
  resetHandState();
  G.inHand = true;
  G.seats.forEach(p => { if (p.inHand) commit(p, Math.min(A, p.chips)); });
  endRound();
  await sleep(600);
  G.deck = shuffled();
  for (let r = 0; r < 4; r++) for (const p of G.seats) if (p.inHand) { dealTo(p, false); await sleep(115); }
  await sleep(450);
  refreshMyLabel();
  await choosePhase();
  for (let st = 4; st <= 7; st++) {
    G.street = st;
    for (const p of G.seats) {
      if (!p.inHand || p.folded) continue;
      const k = dealTo(p, st < 7, p.isMe && st === 7);
      await sleep(170);
      if (p.isMe && st === 7) G.sqCard = k;
    }
    await sleep(250);
    if (st === 7 && !G.me.folded && G.sqCard) await squeezeMine(G.sqCard);
    refreshMyLabel();
    if (liveP().length > 1) {
      const b = bossIdx();
      G.seats.forEach(p => badge(p, ''));
      badge(G.seats[b], '선');
      await bettingRound(b);
      endRound();
    }
    if (liveP().length === 1) { await winByFold(); return; }
  }
  await declarePhase();
  await showdownHilo();
}
async function declarePhase() {
  const live = liveP(); if (live.length < 2) return;
  const me = G.me;
  if (!me.folded) {
    const cs = me.cards.map(k => k.c), hv = evalHigh(cs), lv = evalLow(cs);
    const sugg = aiDeclare(me);
    const d = $('#declare');
    d.innerHTML = `<div class="dt">하이 · 로우 · 스윙 선언</div><div class="di">하이: ${highName(hv)} / 로우: ${lv != null ? lowName(lv) : '없음'}</div>
      <div class="row"><button class="btn red" data-d="high">하이</button><button class="btn cyan" data-d="low">로우</button><button class="btn gold" data-d="swing">스윙</button></div><div class="tbar"><i></i></div>`;
    d.classList.remove('hidden');
    const bar = d.querySelector('.tbar i'); bar.style.width = '100%'; bar.getBoundingClientRect(); bar.style.transition = 'width 9000ms linear'; bar.style.width = '0%';
    sfx('pop');
    try {
      me.decl = await waitFor(res => d.querySelectorAll('button').forEach(b => b.onclick = () => { sfx('btn'); res(b.dataset.d); }), 9000, () => sugg);
    } finally { d.classList.add('hidden'); }
  }
  for (const p of live) if (!p.isMe) p.decl = aiDeclare(p);
  await sleep(300);
  const DN = { high: '하이', low: '로우', swing: '스윙' }, DC = { high: 'red', low: 'cyan', swing: 'gold' };
  for (const p of live) { bubble(p, DN[p.decl], DC[p.decl], 2600); voice(p.g, p.decl); await sleep(380); }
  await sleep(700);
}
function resolveHilo(E, amt, info) {
  const H = new Map(E.map(p => [p, evalHigh(p.cards.map(k => k.c))]));
  const L = new Map(E.map(p => [p, evalLow(p.cards.map(k => k.c))]));
  // 스윙: 하이·로우 둘 다 단독 1등이어야 성공
  const swingers = E.filter(p => p.decl === 'swing');
  for (const s of swingers) {
    const hs = H.get(s), ls = L.get(s);
    const highOk = E.every(q => q === s || H.get(q) < hs);
    const lowOk = ls != null && E.every(q => q === s || L.get(q) == null || L.get(q) > ls);
    if (highOk && lowOk) { info.push({ p: s, role: 'swing', name: highName(hs) + ' / ' + lowName(ls) }); return new Map([[s, amt]]); }
    info.push({ p: s, role: 'swingfail' });
  }
  let hc = E.filter(p => p.decl === 'high');
  let lc = E.filter(p => p.decl === 'low' && L.get(p) != null);
  const best = (arr, f, better) => { let b = null; arr.forEach(p => { const v = f(p); if (b === null || better(v, b)) b = v; }); return arr.filter(p => f(p) === b); };
  const hiW = hc.length ? best(hc, p => H.get(p), (a, b) => a > b) : [];
  const loW = lc.length ? best(lc, p => L.get(p), (a, b) => a < b) : [];
  const out = new Map();
  if (hiW.length && loW.length) {
    const half = Math.ceil(amt / 2 / 100) * 100;
    addWins(out, splitAmt(half, hiW)); addWins(out, splitAmt(amt - half, loW));
  } else if (hiW.length) addWins(out, splitAmt(amt, hiW));
  else if (loW.length) addWins(out, splitAmt(amt, loW));
  else { // 아무도 조건 못 맞추면 하이 최강자
    const nonSw = E.filter(p => p.decl !== 'swing'); const pool = nonSw.length ? nonSw : E;
    addWins(out, splitAmt(amt, best(pool, p => H.get(p), (a, b) => a > b)));
  }
  hiW.forEach(p => info.push({ p, role: 'high', name: highName(H.get(p)) }));
  loW.forEach(p => info.push({ p, role: 'low', name: lowName(L.get(p)) }));
  return out;
}
async function showdownHilo() {
  G.showdown = true;
  const live = liveP();
  for (const p of live) { for (const k of p.cards) if (!k.up) { setUp(k, true); sfx('flip'); } k0(p); await sleep(260); }
  function k0(p) { p.cards.forEach(k => k.el.classList.remove('hid')); }
  const DN = { high: '하이', low: '로우', swing: '스윙' };
  for (const p of live) {
    const cs = p.cards.map(k => k.c);
    const txt = p.decl === 'low' ? (evalLow(cs) != null ? lowName(evalLow(cs)) : '로우 실패') : highName(evalHigh(cs)) + (p.decl === 'swing' ? ' / ' + (evalLow(cs) != null ? lowName(evalLow(cs)) : '로우 없음') : '');
    setHL(p, txt === '로우 실패' ? txt : DN[p.decl] + ' · ' + txt);
  }
  $('#myLabel').textContent = '';
  await sleep(900);
  const pots = buildPots(), wins = new Map(), info = [];
  for (const pt of pots) addWins(wins, resolveHilo(pt.elig, pt.amt, info));
  // 하이라이트
  const winners = new Set([...wins].filter(([, a]) => a > 0).map(([p]) => p));
  for (const p of live) {
    const cs = p.cards.map(k => k.c);
    const roles = info.filter(x => x.p === p);
    const r = roles.find(x => x.role !== 'swingfail');
    let bestCs = [];
    if (r && r.role === 'low') bestCs = bestLowCards(cs);
    else if (r) bestCs = bestHighCards(cs);
    p.cards.forEach(k => { const b = bestCs.includes(k.c); k.el.classList.toggle('best', b); k.el.classList.toggle('dim', !!r && !b); k.lift = b; });
    if (!winners.has(p)) p.cards.forEach(k => k.el.classList.add('dim'));
    layoutCards(p);
    if (p.hl) p.hl.classList.add(winners.has(p) ? 'win' : 'lose');
    if (roles.some(x => x.role === 'swingfail')) setHL(p, '스윙 실패', 'lose');
  }
  // 배너
  const sw = info.find(x => x.role === 'swing');
  const hi = info.find(x => x.role === 'high'), lo = info.find(x => x.role === 'low');
  const meWon = winners.has(G.me);
  if (sw) showBanner('스윙 성공!', `${sw.p.name} · ${sw.name}`);
  else if (hi && lo) showBanner(meWon ? '승리!' : '판 정리', `하이 ${hi.p.name} (${hi.name})  ·  로우 ${lo.p.name} (${lo.name})`, meWon);
  else if (hi) showBanner(bigName(evalHigh(hi.p.cards.map(k => k.c))), `${hi.p.name} 하이 승리`);
  else if (lo) showBanner(lo.name + '!', `${lo.p.name} 로우 승리`);
  else { const w = [...winners][0]; if (w) showBanner(w.name + ' 승리', ''); }
  await sleep(900);
  await payout(wins);
}

/* ---------- 텍사스 홀덤 ---------- */
function nextIdx(i, f) { const n = G.seats.length; for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (f(G.seats[j])) return j; } return i; }
async function dealBoard(n) {
  G.deck.pop(); // 번
  for (let i = 0; i < n; i++) {
    const k = makeCard(G.deck.pop(), null); G.board.push(k); layoutBoard();
    sfx('deal'); await sleep(170);
    setUp(k, true); sfx('flip'); await sleep(120);
  }
  refreshMyLabel();
}
async function revealAll() { for (const p of liveP()) { if (p.isMe) continue; p.cards.forEach(k => { if (!k.up) setUp(k, true); }); sfx('flip'); await sleep(200); } }
async function handHoldem() {
  const { sb, bb } = STAGES[G.stage];
  resetHandState();
  G.inHand = true;
  G.button = nextIdx(G.button < 0 ? Math.floor(Math.random() * G.seats.length) : G.button, p => p.inHand);
  const actives = G.seats.filter(p => p.inHand).length;
  const sbI = actives === 2 ? G.button : nextIdx(G.button, p => p.inHand);
  const bbI = nextIdx(sbI, p => p.inHand);
  badge(G.seats[G.button], 'D');
  if (sbI !== G.button) badge(G.seats[sbI], 'SB');
  badge(G.seats[bbI], 'BB');
  commit(G.seats[sbI], sb); commit(G.seats[bbI], bb);
  G.cur = Math.max(G.seats[sbI].bet, G.seats[bbI].bet); G.lastRaise = bb;
  updatePot();
  await sleep(500);
  G.deck = shuffled();
  for (let r = 0; r < 2; r++) { let i = sbI; for (let c = 0; c < G.seats.length; c++) { const p = G.seats[i]; if (p.inHand) { dealTo(p, false, true); await sleep(120); } i = (i + 1) % G.seats.length; } }
  await sleep(300);
  G.me.cards.forEach(k => setUp(k, true)); sfx('flip');
  refreshMyLabel();
  const streets = [[0, 0], [1, 3], [2, 1], [3, 1]];
  let revealed = false;
  for (const [st, n] of streets) {
    G.street = st;
    if (n) await dealBoard(n);
    if (liveP().length > 1) {
      if (G.seats.filter(canAct).length <= 1 && !revealed && st < 3 && G.cur === 0) { revealed = true; G.showdown = true; G.seats.forEach(p => layoutCards(p)); await revealAll(); await sleep(400); }
      const first = st === 0 ? nextIdx(bbI, () => true) : nextIdx(G.button, () => true);
      await bettingRound(first);
      endRound();
      if (G.seats.filter(canAct).length <= 1 && liveP().length > 1 && !revealed && st < 3) { revealed = true; G.showdown = true; G.seats.forEach(p => layoutCards(p)); await revealAll(); await sleep(500); }
    }
    if (liveP().length === 1) { await winByFold(); return; }
  }
  await showdownHoldem();
}
async function showdownHoldem() {
  G.showdown = true;
  const live = liveP();
  G.seats.forEach(p => layoutCards(p));
  await revealAll();
  const bd = G.board.map(k => k.c);
  const val = new Map(live.map(p => [p, evalHigh([...p.cards.map(k => k.c), ...bd])]));
  live.forEach(p => setHL(p, highName(val.get(p))));
  $('#myLabel').textContent = '';
  await sleep(800);
  const pots = buildPots(), wins = new Map();
  for (const pt of pots) {
    const bv = Math.max(...pt.elig.map(p => val.get(p)));
    addWins(wins, splitAmt(pt.amt, pt.elig.filter(p => val.get(p) === bv)));
  }
  const winners = [...wins].filter(([, a]) => a > 0).map(([p]) => p);
  const top = winners.reduce((a, p) => (!a || val.get(p) > val.get(a)) ? p : a, null);
  const bestCs = bestHighCards([...top.cards.map(k => k.c), ...bd]);
  top.cards.forEach(k => { k.lift = bestCs.includes(k.c); k.el.classList.toggle('best', k.lift); });
  G.board.forEach(k => { k.lift = bestCs.includes(k.c); k.el.classList.toggle('best', k.lift); k.el.classList.toggle('dim', !k.lift); });
  live.forEach(p => { if (!winners.includes(p)) p.cards.forEach(k => k.el.classList.add('dim')); if (p.hl) p.hl.classList.add(winners.includes(p) ? 'win' : 'lose'); layoutCards(p); });
  layoutBoard();
  showBanner(bigName(val.get(top)), winners.map(p => p.name).join(', ') + ' 승리' + (winners.length > 1 ? ' (나눔)' : ''));
  await sleep(900);
  await payout(wins);
}

/* ---------- 테이블 입장 / 퇴장 ---------- */
async function enterTable(mode, stageIdx) {
  if (!$('#table').classList.contains('hidden')) return; // 두 번 눌러 두 번 들어가는 것 막기
  G.mode = mode; G.stage = stageIdx; G.abort = false; G.handNo = 0; G.button = -1;
  $('#lobby').classList.add('hidden'); $('#table').classList.remove('hidden');
  $('#seats').innerHTML = ''; clearTable();
  const S = STAGES[stageIdx];
  $('#roomInfo').textContent = `${mode === 'hilo' ? '하이로우' : '홀덤'} · ${S.name} · ${mode === 'hilo' ? '앤티 ' + fmt(S.ante) : '블라인드 ' + fmt(S.sb) + '/' + fmt(S.bb)}`;
  const n = mode === 'hilo' ? 5 : 6;
  const pool = PERSONAS.slice().sort(() => Math.random() - .5);
  G.seats = [];
  G.me = makePlayer(0, null, ST.chips, true); G.seats.push(G.me);
  for (let i = 1; i < n; i++) G.seats.push(makePlayer(i, pool[i - 1], Math.round(S.seed * rnd(.8, 1.6) / 1000) * 1000, false));
  layout(); buildPanel(null); updatePot(); syncToggles();
  await new Promise(r => setTimeout(r, 700));
  try {
    while (!G.abort) {
      if (mode === 'hilo') await handHilo(); else await handHoldem();
      await afterHand();
    }
  } catch (e) { if (e !== ABORT) { console.error(e); toast('오류: ' + e.message, 4000); } }
}
async function leaveTable(force) {
  if (!force && G.inHand && !G.me.folded) {
    const r = await modal('<h2>나갈까요?</h2><p>이번 판에 건 돈은 돌려받지 못해요.</p>', [{ t: '나가기' }, { t: '계속하기', sec: true }]);
    if (r !== 0) return;
  }
  abortAll();
  G.inHand = false;
  ST.chips = G.me ? G.me.chips : ST.chips; save();
  $('#table').classList.add('hidden'); $('#lobby').classList.remove('hidden');
  $('#seats').innerHTML = ''; clearTable(); G.seats = []; G.me = null;
  $('#prompt').classList.add('hidden'); $('#declare').classList.add('hidden');
  renderLobby(); layout();
}

/* ---------- 로비 ---------- */
function renderLobby() {
  if (autoRefill()) toast('오링! 100만 원을 바로 채워 드렸어요', 2600);
  $('#lbAv').src = 'assets/av_me.webp';
  $('#lbMoney').textContent = fmt(ST.chips) + '원';
  $('#lbBest').textContent = '최고 기록 ' + fmt(ST.best) + '원';
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.mode === ST.mode));
  const rooms = $('#rooms'); rooms.innerHTML = '';
  STAGES.forEach((S, i) => {
    const need = Math.max(S.need, ST.mode === 'hilo' ? S.ante * 10 : S.bb * 10);
    const ok = ST.chips >= need;
    const b = document.createElement('button'); b.className = 'room' + (ok ? '' : ' lock'); b.style.setProperty('--rc', S.rc);
    b.innerHTML = `<div class="rn">${S.name}</div>
      <div class="rs">${ST.mode === 'hilo' ? '앤티(참가비) <b>' + fmt(S.ante) + '</b>' : '블라인드 <b>' + fmt(S.sb) + ' / ' + fmt(S.bb) + '</b>'}<br>
      상대 시드 <b>${fmt(S.seed)}</b><br>입장 조건 <b>${S.need ? fmt(S.need) + ' 이상' : '누구나'}</b></div>
      <div class="enter">${ok ? '입장' : '🔒 ' + fmt(need) + ' 필요'}</div>`;
    b.onclick = () => { sfx('btn'); if (!ok) { toast(`${fmt(need)}원 이상 있어야 들어갈 수 있어요`); return; } enterTable(ST.mode, i); };
    rooms.appendChild(b);
  });
  $('#lbRelief').classList.toggle('hidden', true);
  $('#iosTip').classList.toggle('hidden', !(isIOS && !isStandalone()));
  syncToggles();
}
function syncToggles() {
  $('#lbSound').classList.toggle('on', ST.sound); $('#lbVoice').classList.toggle('on', ST.voice); $('#lbFast').classList.toggle('on', ST.fast);
  $('#tbSound').classList.toggle('off', !ST.sound); $('#tbVoice').classList.toggle('off', !ST.voice); $('#tbFast').classList.toggle('off', !ST.fast);
}
const RULES = `<h2>규칙 · 족보</h2>
<h3>족보 (높은 순)</h3>로얄 스트레이트 플러시 › 스트레이트 플러시 › 포카드 › 풀하우스 › 플러시 › 스트레이트(마운틴 10-A, 백스트레이트 A-5) › 트리플 › 투페어 › 원페어 › 탑
<h3>하이로우 (5인)</h3>① 모두 앤티를 내고 4장을 받음 → 1장 버리고 1장을 보여줌<br>② 4구·5구·6구는 보이는 카드, 7구는 히든 카드. 매번 베팅<br>③ 보이는 패가 제일 좋은 사람이 "선"으로 먼저 베팅<br>④ 끝나면 하이 / 로우 / 스윙을 동시에 선언<br>⑤ 하이 1등과 로우 1등이 판돈을 반씩. 한쪽만 있으면 다 가져감<br>⑥ 로우: 8 이하 서로 다른 5장. 낮을수록 강함 (A2345 = 골프 최강)<br>⑦ 스윙: 하이·로우 둘 다 단독 1등이면 전부, 하나라도 지면 0
<h3>베팅 버튼</h3>삥: 앤티만큼 / 따당: 앞 베팅의 2배 / 쿼터: 판돈의 1/4 추가 / 하프: 판돈의 1/2 추가 / 한 바퀴 레이즈 4번까지
<h3>텍사스 홀덤 (6인)</h3>개인 카드 2장 + 바닥 카드 5장 중 좋은 5장. 블라인드 → 프리플랍 → 플랍(3) → 턴(1) → 리버(1)
<h3>방 단계</h3>돈이 모이면 더 큰 방이 열려요. AI가 오링 나면 그 방의 기본 시드머니로 새 사람이 들어와요.`;

/* ---------- 버튼 연결 ---------- */
function bind() {
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => { sfx('btn'); ST.mode = t.dataset.mode; save(); renderLobby(); });
  $('#lbFull').onclick = $('#tbFull').onclick = $('#fsBtn').onclick = () => { sfx('btn'); toggleFull(); };
  $('#lbSound').onclick = $('#tbSound').onclick = () => { ST.sound = !ST.sound; save(); syncToggles(); sfx('btn'); };
  $('#lbVoice').onclick = $('#tbVoice').onclick = () => { ST.voice = !ST.voice; save(); syncToggles(); sfx('btn'); };
  $('#lbFast').onclick = $('#tbFast').onclick = () => { ST.fast = !ST.fast; save(); syncToggles(); sfx('btn'); toast(ST.fast ? '빠르게 진행' : '보통 속도'); };
  $('#lbRules').onclick = () => { sfx('btn'); modal(RULES, [{ t: '닫기' }]); };
  $('#lbRelief').onclick = () => { sfx('win'); ST.chips += 1000000; save(); renderLobby(); toast('지원금 100만 원을 받았어요!'); };
  $('#tbExit').onclick = () => { sfx('btn'); leaveTable(false); };
}

/* ---------- 시작 ---------- */
async function preload() {
  const imgs = ['table_land', 'table_port', 'lobby_bg', 'card_back', 'face_J', 'face_Q', 'face_K', 'av_me', ...PERSONAS.map(p => p.av)].map(n => `assets/${n}.webp`);
  let done = 0;
  await Promise.all(imgs.map(src => new Promise(r => { const i = new Image(); i.onload = i.onerror = () => { done++; $('#tapBar').style.width = (done / imgs.length * 100) + '%'; r(); }; i.src = src; })));
  try { await document.fonts.ready; } catch (e) { }
}
(async function main() {
  bind(); layout(); renderLobby();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  await preload();
  $('#tapMsg').textContent = isStandalone() ? '준비 완료' : '터치하면 전체화면으로 시작해요';
  $('#tapGo').classList.remove('hidden');
  $('#tap').onclick = () => {
    audioInit(); goFull(); sfx('pop');
    $('#tap').classList.add('hidden');
    setTimeout(layout, 300);
  };
})();
