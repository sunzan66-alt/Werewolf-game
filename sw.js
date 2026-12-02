// Service Worker — Werewolf Party: Village of Secrets
// ทำให้เล่นออฟไลน์ได้ (offline-capable PWA) สำหรับ Play Store (TWA) และการติดตั้งบนมือถือ
//
// วิธีอัปเดตแคชเมื่อมีเนื้อหาใหม่:
//   บั๊มเลข CACHE_NAME (เช่น 'wwp-cache-v1' -> 'wwp-cache-v2') ทุกครั้งที่ต้องการบังคับให้ผู้เล่น
//   ได้ไฟล์เกมเวอร์ชันล่าสุดตอนออฟไลน์ (ไม่จำเป็นต้องบั๊มทุกครั้งที่ bump verbadge — ตอนออนไลน์
//   ระบบจะดึงไฟล์ล่าสุดจากเน็ตเวิร์กอยู่แล้วผ่านกลยุทธ์ network-first ด้านล่าง)
// v3 — ทิ้งแคช v1/v2 ทั้งหมดตอน activate เผื่อเครื่องไหนเคยเก็บ response 206 (ไฟล์ไม่ครบ) ไว้
const CACHE_NAME = 'wwp-cache-v3';

// ไฟล์ core ที่ต้องแคชไว้ให้เล่นออฟไลน์ได้ — ใช้ชื่อไฟล์ "คงที่" (werewolf-v3_0_0.html) ที่ชี้ไปยัง
// เวอร์ชันล่าสุดเสมอ ไม่ต้องแก้ไฟล์นี้ทุกครั้งที่ bump verbadge ของเกม
const APP_SHELL = [
  './werewolf-v3_0_0.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch((err) => console.warn('[sw] app shell cache failed (non-fatal):', err))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; // ไม่ยุ่งกับ POST/อื่นๆ
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // ไม่แคช cross-origin
  // Range request — ปล่อยให้วิ่งตรงไปเน็ตเวิร์ก อย่าให้แคชมาตอบแทน
  // (ตัวเช็คเวอร์ชันในเกมใช้ Range ดึงแค่ช่วงต้นไฟล์ ถ้าโดนแคชดักจะได้เวอร์ชันเก่าเสมอ)
  if (req.headers.get('range')) return;

  // หน้าเกม (navigation) — network-first: ออนไลน์ได้เวอร์ชันล่าสุดเสมอ, ออฟไลน์ใช้แคชล่าสุดที่มี
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    // cache:'reload' บังคับข้าม HTTP cache ของเบราว์เซอร์ (iOS มักคืนไฟล์เก่าตาม max-age ของ GitHub Pages)
    event.respondWith(
      fetch(req.url, { cache: 'reload', credentials: 'same-origin' })
        .catch(() => fetch(req))
        .then((res) => {
          // แคชเฉพาะ 200 เต็ม ๆ — 206/อื่น ๆ คือไฟล์ไม่ครบ แคชไปจะทำให้เกมจอว่าง
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./werewolf-v3_0_0.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./werewolf-v3_0_0.html').then((c) => (c && c.status === 200) ? c : Response.error()))
    );
    return;
  }

  // ไฟล์ static อื่นๆ (icons/manifest) — cache-first, อัปเดตเงียบๆ ในพื้นหลัง
  event.respondWith(
    caches.match(req).then((cachedRaw) => {
      const cached = (cachedRaw && cachedRaw.status === 200) ? cachedRaw : null;   // ของที่แคชไว้ไม่ครบ ถือว่าไม่มี
      const network = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
