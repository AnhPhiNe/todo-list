const CACHE_NAME = 'nhip-pwa-v6';
// Vite thay giá trị này bằng mã băm của bản build, để mỗi lần phát hành sw.js đổi byte và trình duyệt cài lại (cache sẵn chunk mới)
const BUILD_ID = 'dev';
const CORE_ASSETS = ['/index.html', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png'];
const ASSET_MANIFEST = '/asset-manifest.json';
const ICON = '/icon-192.png';
const BADGE = '/badge-96.png';

/** Các tệp /assets/ (JS, CSS đã băm tên) mà index.html tham chiếu. */
function assetsOf(html) {
  return [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
}

/** Danh sách mọi tệp /assets/ của bản build (cả chunk lazy) do plugin Vite sinh; thiếu thì trả mảng rỗng. */
async function manifestAssets(cache) {
  try {
    const res = await cache.match(ASSET_MANIFEST);
    if (!res) return [];
    const json = await res.json();
    return Array.isArray(json.assets) ? json.assets.filter((p) => typeof p === 'string' && p.startsWith('/assets/')) : [];
  } catch (e) {
    return [];
  }
}

/**
 * Lần mở đầu tiên tải JS/CSS trước khi SW điều khiển trang, nên phải tự cache chúng ở đây,
 * nếu không thì tắt mạng là trang trắng. Tệp index.html tham chiếu là bắt buộc (addAll);
 * các chunk lazy trong asset-manifest.json cache theo khả năng, từng tệp một, lỗi một tệp không làm hỏng việc cài.
 */
async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(CORE_ASSETS);
  const index = await cache.match('/index.html');
  if (index) await cache.addAll(assetsOf(await index.text()));
  try {
    await cache.add(new Request(ASSET_MANIFEST, { cache: 'reload' }));
  } catch (e) {
    return;
  }
  const extra = await manifestAssets(cache);
  await Promise.all(
    extra.map(async (path) => {
      if (await cache.match(path)) return;
      try {
        await cache.add(path);
      } catch (e) {
        /* chunk này sẽ được cache khi dùng lần đầu */
      }
    })
  );
}

/** Bỏ các tệp /assets/ của bản cũ không còn được index.html hay asset-manifest đang cache tham chiếu. */
async function pruneAssets() {
  const cache = await caches.open(CACHE_NAME);
  const index = await cache.match('/index.html');
  if (!index) return;
  const keep = new Set([...assetsOf(await index.text()), ...(await manifestAssets(cache))]);
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter((req) => {
        const path = new URL(req.url).pathname;
        return path.startsWith('/assets/') && !keep.has(path);
      })
      .map((req) => cache.delete(req))
  );
}

self.addEventListener('install', (event) => {
  // Không skipWaiting ở đây: bản mới chờ đến khi người dùng bấm "Tải lại" (thông điệp SKIP_WAITING).
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => pruneAssets().catch(() => undefined))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/** Không bao giờ cache máy chủ Trợ lý (/agent/*), Supabase hay bất cứ thứ gì khác origin. */
function cacheable(req) {
  if (req.method !== 'GET') return false;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname === '/agent' || url.pathname.startsWith('/agent/')) return false;
  if (/supabase\./i.test(url.hostname)) return false;
  return true;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!cacheable(req)) return;

  // Mạng trước cho trang HTML, vừa dùng vừa làm mới (stale-while-revalidate) cho tệp tĩnh
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('/index.html', clone));
          }
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    // ignoreVary: bản cache lúc cài không có header Origin, còn script module của trang thì có
    caches.match(req, { ignoreVary: true }).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

/** Thông báo đẩy: {title, body, url, tag} */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const title = (payload && payload.title) || 'Nhịp';
  const options = {
    body: (payload && payload.body) || '',
    icon: ICON,
    badge: BADGE,
    tag: (payload && payload.tag) || undefined,
    renotify: false,
    data: { url: (payload && payload.url) || '/hom-nay' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || '/hom-nay';
  let target;
  try {
    target = new URL(raw, self.location.origin);
    if (target.origin !== self.location.origin) target = new URL('/hom-nay', self.location.origin);
  } catch (e) {
    target = new URL('/hom-nay', self.location.origin);
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const own = list.filter((c) => new URL(c.url).origin === self.location.origin);
      // navigate() từ chối với cửa sổ chưa do SW này điều khiển: khi đó mở cửa sổ mới tới đúng trang
      const mine = own.find((c) => c.focused) || own[0];
      if (!mine) return self.clients.openWindow(target.href);
      return mine
        .focus()
        .then((c) => (c && 'navigate' in c ? c.navigate(target.href) : null))
        .catch(() => null)
        .then((c) => (c ? c : self.clients.openWindow(target.href)));
    })
  );
});
