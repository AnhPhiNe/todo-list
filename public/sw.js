const CACHE_NAME = 'nhip-pwa-v12';
// Vite thay giá trị này bằng mã băm của bản build, để mỗi lần phát hành sw.js đổi byte và trình duyệt cài lại (cache sẵn chunk mới)
const BUILD_ID = 'dev';
const CORE_ASSETS = ['/index.html', '/boot-sky.js?v=e9', '/chu/chu.css?v=1', '/chu/newsreader-latin.woff2', '/chu/newsreader-vietnamese.woff2', '/chu/newsreader-nghieng-latin.woff2', '/chu/newsreader-nghieng-vietnamese.woff2', '/chu/dm-latin.woff2', '/chu/dm-latin-ext.woff2', '/mo-canh.js?v=e11', '/mo/vit-dawn.webp?v=2', '/mo/vit-day.webp?v=2', '/mo/vit-sunset.webp?v=2', '/mo/vit-night.webp?v=2', '/mo/vit-rain.webp?v=2', '/manifest.webmanifest', '/favicon.svg?v=e2', '/icon-192.png', '/icon-192.png?v=e2', '/badge-96.png', '/notify/transparent.png'];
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
  await cache.addAll(CORE_ASSETS.map((u) => new Request(u, { cache: 'reload' })));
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
  if (url.pathname.startsWith('/tai/')) return false; // tệp cài app Android, không được lưu nhầm thành trang chủ
  if (url.pathname.startsWith('/_vercel/')) return false; // Vercel Analytics, luôn lấy bản mới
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
        .catch(async () => (await caches.match('/index.html')) || new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nhịp — Ngoại tuyến</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;background:#0B1427;color:#fff;font-family:system-ui,sans-serif;text-align:center;padding:24px"><p>Bạn đang ngoại tuyến. Hãy kiểm tra kết nối rồi tải lại trang nhé.</p></body></html>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
    );
    return;
  }

  event.respondWith(
    // ignoreVary: bản cache lúc cài không có header Origin, còn script module của trang thì có
    caches.match(req, { ignoreVary: true }).then((cached) => {
      // tệp /assets/ có mã băm trong tên: nội dung không bao giờ đổi, có sẵn thì khỏi hỏi lại máy chủ
      if (cached && new URL(req.url).pathname.startsWith('/assets/')) return cached;
      const networkFetch = fetch(req)
        .then((res) => {
          // file cũ không còn trên máy chủ thì nhận về trang HTML: không lưu dưới tên file đó
          if (res && res.status === 200 && res.type === 'basic' && !(res.headers.get('content-type') || '').includes('text/html')) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => cached || new Response('', { status: 503, statusText: 'Offline' }));
      return cached || networkFetch;
    })
  );
});

function skyImageForNow() {
  const hr = new Date().getHours();
  if (hr >= 5 && hr < 10) return '/notify/sky-morning.png';
  if (hr >= 10 && hr < 16) return '/notify/sky-day.png';
  if (hr >= 16 && hr < 19) return '/notify/sky-sunset.png';
  return '/notify/sky-night.png';
}

function fmtShortMinutes(min) {
  const m = Math.max(1, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return r + 'p';
  return r ? h + 'g' + (r < 10 ? '0' : '') + r : h + 'g';
}

function isMobileUa() {
  try {
    return /Android|iPhone|iPad|iPod|Mobile/i.test((self.navigator && self.navigator.userAgent) || '');
  } catch (e) {
    return false;
  }
}

/** Suy icon thực vật, ảnh bầu trời và nút thao tác nhanh trên màn hình khóa từ {title, body, url, tag}. */
function buildRichPushOptions(payload, title) {
  const rawUrl = (payload && payload.url) || '/hom-nay';
  const rawTag = (payload && payload.tag) || '';
  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl, self.location.origin);
    if (parsedUrl.origin !== self.location.origin) parsedUrl = new URL('/hom-nay', self.location.origin);
  } catch (e) {
    parsedUrl = new URL('/hom-nay', self.location.origin);
  }

  const nParam = parsedUrl.searchParams.get('n') || '';
  const pSlug = parsedUrl.searchParams.get('p') || '';
  const durMin = Number(parsedUrl.searchParams.get('m') || 0);
  const kind =
    nParam ||
    (rawTag.indexOf('digest:') === 0
      ? 'digest'
      : rawTag.indexOf('habit:') === 0
        ? 'habit'
        : rawTag.indexOf('task:') === 0
          ? 'task'
          : '');

  // Dọn các tham số nội bộ khỏi URL đích khi người dùng chạm thẳng vào thẻ thông báo
  parsedUrl.searchParams.delete('n');
  parsedUrl.searchParams.delete('p');
  parsedUrl.searchParams.delete('m');
  const cleanUrl = parsedUrl.pathname + (parsedUrl.search || '');

  const mobile = isMobileUa();
  const validSlug = ['hoc', 'viec', 'sk', 'canhan'].indexOf(pSlug) >= 0 ? pSlug : 'canhan';
  const desktopIcon =
    (payload && payload.icon) ||
    (kind === 'digest'
      ? '/notify/icon-sun.png'
      : kind === 'habit'
        ? '/notify/icon-habit.png'
        : kind === 'task'
          ? '/notify/icon-' + validSlug + '.png'
          : ICON);
  // Chrome Android sinh icon chữ cái khi không có icon lớn; dùng bitmap trong suốt cho vị trí đó.
  // Riêng Bản tin nhịp sáng (1 lần/ngày) kèm ảnh bầu trời đồi hoa khi mở rộng.
  const image = (payload && payload.image) || (kind === 'digest' ? skyImageForNow() : undefined);
  const tag = rawTag.indexOf('digest:') === 0 ? 'nhip-today-digest' : rawTag || undefined;

  let actions = [];
  let actionUrls = {};
  if (kind === 'task') {
    // tiêu đề dạng "14:00 · Tên việc": nút Tập trung chỉ lấy tên việc
    const fp = new URLSearchParams({ task: title.replace(/^\d{1,2}:\d{2} · /, '') });
    // khóa nhắc dạng task:<mã việc>:<ngày>:<phút>: gửi kèm mã để hai việc trùng tên không lẫn nhau
    const idMatch = /^task:(.+):\d{4}-\d{2}-\d{2}:\d+$/.exec(rawTag);
    if (idMatch) fp.set('id', idMatch[1]);
    if (durMin >= 5 && durMin <= 720) fp.set('min', String(Math.round(durMin)));
    if (pSlug) fp.set('p', validSlug);
    actions = [
      { action: 'focus', title: durMin >= 5 ? 'Tập trung ' + fmtShortMinutes(durMin) : 'Bắt đầu tập trung' },
      { action: 'calendar', title: 'Xem Lịch' },
    ];
    actionUrls = { focus: '/tap-trung?' + fp.toString(), calendar: '/lich' };
  } else if (kind === 'habit') {
    actions = [
      { action: 'habits', title: 'Mở Thói quen' },
      { action: 'today', title: 'Mở Hôm nay' },
    ];
    actionUrls = { habits: '/thoi-quen', today: '/hom-nay' };
  } else if (kind === 'digest') {
    actions = [
      { action: 'today', title: 'Mở Hôm nay' },
      { action: 'calendar', title: 'Xem Lịch ngày' },
    ];
    actionUrls = { today: '/hom-nay', calendar: '/lich' };
  }

  const base = {
    body: (payload && payload.body) || '',
    badge: BADGE,
    tag,
    renotify: false,
    data: { url: cleanUrl || '/hom-nay', actionUrls },
  };
  if (/Android/i.test(self.navigator?.userAgent || '')) base.icon = '/notify/transparent.png';
  else if (!mobile) base.icon = desktopIcon;
  const rich = Object.assign({}, base, image ? { image } : {}, actions.length ? { actions } : {});
  return { rich, base };
}

/** Thông báo đẩy: {title, body, url, tag} */
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const title = (payload && payload.title) || 'Nhịp';
  const built = buildRichPushOptions(payload, title);
  event.waitUntil(
    self.registration
      .showNotification(title, built.rich)
      .catch(() => self.registration.showNotification(title, built.base))
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const actionUrls = data.actionUrls || {};
  const raw = (event.action && actionUrls[event.action]) || data.url || '/hom-nay';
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
      // mở mới từ thông báo thì vào thẳng, không chạy cảnh mở app (boot-sky.js đọc #vao rồi bỏ đi)
      const moi = () => {
        target.hash = 'vao';
        return self.clients.openWindow(target.href);
      };
      if (!mine) return moi();
      return mine
        .focus()
        .then((c) => (c && 'navigate' in c ? c.navigate(target.href) : null))
        .catch(() => null)
        .then((c) => (c ? c : moi()));
    })
  );
});
