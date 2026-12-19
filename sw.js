/* 목양교회 앱 서비스워커 — 자동 갱신 + 웹 푸시(기도 알림) 처리 */

// 빌드마다 아래 값이 바뀝니다(finish-web-build.js 가 배포 시 치환).
// 이 파일의 내용이 배포마다 달라져야 브라우저가 새 서비스워커를 설치하고,
// 열려 있던 앱이 자동으로 한 번 새로고침되어 최신 코드를 받습니다.
const BUILD_ID = '20261219011846';

// 캐시 이름에 빌드 버전을 포함해, 배포마다 이전 캐시(옛 코드)를 정리합니다.
const CACHE = `mokyang-runtime-${BUILD_ID}`;

// 기도 배경음악(BGM) 전용 캐시 — 배포 버전과 무관하게 유지합니다.
// BGM mp3 는 용량이 커서(수십 MB) 매번 다시 받으면 데이터 사용량이 큽니다.
// 기기에 한 번만 받아 두고, 다음부터는 네트워크 없이 캐시에서 재생합니다.
const BGM_CACHE = 'mokyang-bgm-v1';

// 기도 배경음악 경로인지 판별.
// - 현재 위치: 앱과 같은 도메인(GitHub Pages)의 /prayer-bgm/ 아래 mp3
// - 예전 위치: Supabase 공개 버킷 prayer-bgm (전환기 호환)
function isBgmRequest(url) {
  if (url.pathname.includes('/prayer-bgm/')) return true;
  return url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/public/prayer-bgm/');
}

// BGM 파일을 '캐시 우선'으로 제공합니다.
// - 캐시에 없으면 전체 파일을 한 번만 받아 저장합니다.
// - 오디오 요소가 보내는 Range 요청은, 저장된 전체 본문에서 해당 구간(206)을
//   만들어 돌려주므로 네트워크 전송이 발생하지 않습니다(재생·이동 모두 공짜).
// - 저장이 안 되는 환경(용량 초과·CORS 등)에서는 평소대로 네트워크로 내려받아
//   재생에는 지장이 없게 합니다.
async function handleBgm(request) {
  let cache;
  try {
    cache = await caches.open(BGM_CACHE);
  } catch (_e) {
    return fetch(request);
  }
  const key = new Request(request.url, { method: 'GET' }); // Range 무시한 공통 키
  let full = await cache.match(key);
  if (!full) {
    try {
      const res = await fetch(request.url, { mode: 'cors', credentials: 'omit' });
      if (res && res.status === 200) {
        try {
          await cache.put(key, res.clone());
        } catch (_e) {
          /* 용량 초과 등 — 저장만 건너뛰고 이번 응답은 그대로 사용 */
        }
        full = res;
      } else {
        return fetch(request);
      }
    } catch (_e) {
      return fetch(request);
    }
  }
  const range = request.headers.get('range');
  if (!range) return full.clone();
  // 저장된 전체 본문에서 요청 구간을 잘라 206 으로 응답 (네트워크 0)
  let buf;
  try {
    buf = await full.clone().arrayBuffer();
  } catch (_e) {
    return fetch(request);
  }
  const total = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? parseInt(m[1], 10) : 0;
  let end = m[2] ? parseInt(m[2], 10) : total - 1;
  if (!Number.isFinite(start) || start < 0) start = 0;
  if (!Number.isFinite(end) || end >= total) end = total - 1;
  if (start > end) {
    start = 0;
    end = total - 1;
  }
  const body = buf.slice(start, end + 1);
  return new Response(body, {
    status: 206,
    headers: {
      'Content-Type': full.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(body.byteLength),
      'Cache-Control': 'no-cache',
    },
  });
}

self.addEventListener('install', () => {
  // 새 서비스워커를 곧바로 대기 없이 활성화합니다.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // 예전 버전 캐시 정리 (단, BGM 캐시는 배포와 무관하게 유지)
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE && k !== BGM_CACHE).map((k) => caches.delete(k)));
      // 이미 열려 있는 화면들도 이 서비스워커가 바로 제어하도록
      await self.clients.claim();
    })(),
  );
});

// 화면(HTML) 요청인지 판별
function isHtmlRequest(req) {
  if (req.mode === 'navigate') return true;
  const accept = req.headers.get('accept') || '';
  return accept.includes('text/html');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_e) {
    return;
  }

  // 기도 배경음악(BGM)은 용량이 커서, 기기에 한 번만 받아 캐시에서 재생합니다.
  // (다른 도메인이지만 데이터 절약을 위해 특별히 가로챕니다.)
  if (isBgmRequest(url)) {
    event.respondWith(handleBgm(req));
    return;
  }

  // 그 밖의 다른 도메인(예: 유튜브·Supabase API) 요청은 건드리지 않습니다.
  if (url.origin !== self.location.origin) return;

  // 1) HTML(화면 틀)은 항상 '네트워크 우선' — 새 버전을 바로 받습니다.
  //    오프라인일 때만 캐시에 저장해 둔 마지막 화면을 보여줍니다.
  if (isHtmlRequest(req)) {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(CACHE);
          cache.put(req, fresh.clone());
          return fresh;
        } catch (_e) {
          const cached = await caches.match(req);
          return cached || (await caches.match('./index.html')) || Response.error();
        }
      })(),
    );
    return;
  }

  // 2) 그 밖의 같은 도메인 파일(자바스크립트·이미지 등)은
  //    'stale-while-revalidate' — 캐시로 빠르게 보여주고 뒤에서 최신본으로 갱신합니다.
  //    파일 이름에 해시가 붙어 배포마다 주소가 바뀌므로 항상 최신 코드가 로드됩니다.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })(),
  );
});

// 서버(send-reminders 함수)가 보낸 푸시를 받아 알림을 띄웁니다.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_e) {
    data = {};
  }
  const title = data.title || '기도할 시간이에요 🙏';
  const options = {
    body: data.body || '오늘도 기도로 하나님과 만나요.',
    icon: data.icon || './app-icon.png',
    badge: './app-icon.png',
    tag: data.tag || 'prayer-reminder',
    renotify: true,
    requireInteraction: true, // 사용자가 확인할 때까지 알림 유지
    silent: false, // 소리·진동이 울리도록 명시(무음 아님)
    vibrate: [300, 150, 300, 150, 300], // 진동 패턴
    data: { url: data.url || './' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

// 알림을 누르면 앱을 엽니다(이미 열려 있으면 그 창으로).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    }),
  );
});
