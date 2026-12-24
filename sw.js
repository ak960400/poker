/* 골드스페이드 포커 오프라인: 인터넷이 되면 새 버전을 받고, 안 되면 저장해 둔 걸로 실행 */
const C = 'goldspade-v4';
const V = ['m', 'f'].flatMap(g => ['bbing', 'check', 'call', 'ddadang', 'half', 'quarter', 'die', 'allin', 'raise', 'fold', 'high', 'low', 'swing'].map(k => `assets/v/${g}_${k}.mp3`));
const IMG = ['table_land', 'table_port', 'lobby_bg', 'card_back', 'face_J', 'face_Q', 'face_K', 'av_me', 'av_1', 'av_2', 'av_3', 'av_4', 'av_5', 'av_6', 'av_7', 'av_8', 'av_9', 'av_10'].map(n => `assets/${n}.webp`);
const CORE = ['./', 'index.html', 'game.js?v=4', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-mask.png', ...IMG, ...V];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('goldspade-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const font = u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  const mine = u.origin === location.origin && u.pathname.startsWith(new URL('./', location).pathname);
  if (!mine && !font) return;
  const asset = font || /\/assets\//.test(u.pathname) || /\.png$/.test(u.pathname);
  if (asset) { // 그림·소리·글꼴: 저장본 먼저
    e.respondWith(caches.match(r).then(h => h || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; })));
    return;
  }
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; })
    .catch(() => caches.match(r, { ignoreSearch: true }).then(h => h || (r.mode === 'navigate' ? caches.match('index.html') : undefined))));
});
