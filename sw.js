/* Service worker Arsip Cahaya Affiliate.
   App shell di-cache agar aplikasi bisa dibuka offline.
   Route /unduh/<id>.mp4 men-streaming video TikTok sebagai unduhan
   browser (mulai seketika, progres bawaan browser).
   Naikkan versi CACHE setiap index.html diperbarui. */
const CACHE = 'cahaya-v3';
const SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function namaBerkas(judul) {
  const bersih = String(judul || 'video')
    .replace(/[^\p{L}\p{N} _-]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return (bersih || 'video') + '.mp4';
}

async function unduhVideo(id, judul) {
  try {
    const api = 'https://www.tikwm.com/api/?url=' +
      encodeURIComponent('https://www.tiktok.com/@/video/' + id);
    const r = await fetch(api);
    const j = await r.json();
    // play (bukan hdplay): file lebih kecil, unduhan lebih cepat mulai.
    const mp4 = j && j.code === 0 && j.data ? (j.data.play || j.data.hdplay) : '';
    if (!mp4) throw new Error('tidak tersedia');
    const vr = await fetch(mp4);
    if (!vr.ok || !vr.body) throw new Error('gagal ambil file');
    const nama = namaBerkas(judul);
    const headers = new Headers({
      'Content-Type': 'video/mp4',
      'Content-Disposition': 'attachment; filename="' + nama.replace(/[^\x20-\x7E]/g, '_') +
        '"; filename*=UTF-8\'\'' + encodeURIComponent(nama)
    });
    // Content-Length sengaja tidak diteruskan: sebagian browser
    // membatalkan unduhan streaming dari service worker bila header
    // ini ada; progres tetap tampil dari byte yang diterima.
    // Body diteruskan streaming apa adanya — tidak di-blob dulu.
    return new Response(vr.body, { status: 200, headers });
  } catch (e) {
    return new Response(
      '<!doctype html><html lang="id"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Video tidak tersedia</title>' +
      '<body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 20px;color:#16265c">' +
      '<h1 style="font-size:20px">Video sudah tidak tersedia di TikTok</h1>' +
      '<p>Video ini mungkin sudah dihapus atau dijadikan privat oleh pemiliknya.</p>' +
      '<p><a href="/" style="color:#9a4a08;font-weight:700">Kembali ke Arsip Cahaya</a></p>',
      { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Lintas-origin (mis. analytics) biarkan lewat jaringan, jangan di-cache.
  if (url.origin !== self.location.origin) return;

  // Unduhan video: streaming langsung, tidak pernah masuk cache.
  const unduh = url.pathname.match(/^\/unduh\/(\d+)\.mp4$/);
  if (unduh) {
    event.respondWith(unduhVideo(unduh[1], url.searchParams.get('judul')));
    return;
  }

  // Navigasi: network-first agar selalu dapat versi terbaru,
  // fallback ke cache saat offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Aset app shell: cache-first, isi cache bila belum ada.
  event.respondWith(
    caches.match(request).then(cached =>
      cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })
    )
  );
});
