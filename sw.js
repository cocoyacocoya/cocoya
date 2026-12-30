// 우리들의 하루 전시회 서비스워커 — 홈 화면 설치(PWA) 요건 + 오프라인 셸 캐시
// test 9.17: 버전 쿼리가 붙은 자산은 내용이 바뀌지 않으므로 자산 캐시를 버전과 분리해
// 앱이 업데이트돼도 이미 받은 청크를 다시 받지 않음. 화면(index)만 네트워크 우선.
const CACHE = 'haru-exhibition-v939';
const ASSETS = 'haru-assets-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest?v=939', './icon.svg?v=939', './whale.svg?v=939'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // 옛 버전 캐시에 있던 자산 청크를 자산 캐시로 옮긴 뒤 옛 캐시 삭제 (재다운로드 방지)
    const assetCache = await caches.open(ASSETS);
    for (const key of await caches.keys()) {
      if (key === CACHE || key === ASSETS) continue;
      const old = await caches.open(key);
      for (const req of await old.keys()) {
        if (!new URL(req.url).pathname.includes('/assets/')) continue;
        if (await assetCache.match(req)) continue;
        const res = await old.match(req);
        if (res) await assetCache.put(req, res);
      }
      await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const isNavigation = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  if (isNavigation) {
    event.respondWith(
      fetch(req,{cache:'no-store'})
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(ASSETS).then(cache => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
