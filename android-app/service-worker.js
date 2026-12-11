'use strict';

const CACHE = 'shanto-mededu-shell-v3';
const SHELL = ['./', './index.html', './exam.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
const DB = 'shanto-mededu-pending-sync';
const STORE = 'requests';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function queuePost(url, body) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const getAll = store.getAll();
    getAll.onsuccess = () => {
      const duplicate = (getAll.result || []).some(item => item.url === url && item.body === body);
      if (!duplicate) store.add({ url, body, createdAt: Date.now() });
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  try { await self.registration.sync?.register('shanto-mededu-sync'); } catch (_) {}
}

async function flushQueue() {
  const db = await openDb();
  const items = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
  for (const item of items) {
    try {
      const response = await fetch(item.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: item.body,
        mode: 'cors'
      });
      if (!response.ok) continue;
      const result = await response.clone().json();
      if (!result || result.ok !== true) continue;
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(item.id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) { break; }
  }
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('shanto-mededu-') && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'FLUSH_QUEUE') event.waitUntil(flushQueue());
});
self.addEventListener('sync', event => {
  if (event.tag === 'shanto-mededu-sync') event.waitUntil(flushQueue());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method === 'POST' && url.hostname === 'script.google.com') {
    event.respondWith((async () => {
      try {
        return await fetch(request.clone());
      } catch (_) {
        try {
          await queuePost(request.url, await request.clone().text());
          return new Response(JSON.stringify({
            ok: false,
            queued: true,
            error: 'No internet. This sync request has been saved on this device and will retry when internet returns.'
          }), { status: 503, headers: { 'Content-Type': 'application/json' } });
        } catch (error) {
          return new Response(JSON.stringify({ ok: false, queued: false, error: 'Offline and unable to store the pending sync request.' }), {
            status: 507, headers: { 'Content-Type': 'application/json' }
          });
        }
      }
    })());
    return;
  }

  if (request.method === 'GET' && url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && (url.pathname.endsWith('.html') || url.pathname.endsWith('.webmanifest'))) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      } catch (_) {
        if (request.mode === 'navigate') return (await caches.match('./index.html')) || Response.error();
        return Response.error();
      }
    })());
  }
});
