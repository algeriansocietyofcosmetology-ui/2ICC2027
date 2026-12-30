/* Service worker — ICC 2027
   · Coquille de l'application en cache : elle s'ouvre même sans réseau.
   · Pages : réseau d'abord, cache en secours. Fichiers statiques : cache puis mise à jour en arrière-plan.
   · Les appels /api (POST) ne passent jamais par le cache : le programme hors ligne est conservé par la page elle-même.
   Changer VERSION à chaque mise à jour importante force le renouvellement du cache. */
const VERSION = 'icc27-v6';
const SHELL = ['/', '/icc', '/asco.webmanifest', '/assets/asco-app/icon-192.png', '/config.js', '/i18n.js', '/i18n-en.js', '/lib/programme.js', '/manifest.webmanifest',
  '/soumission', '/assets/logo-asco-symbole.png', '/assets/logo-asco-blanc.png',
  '/assets/app/icon-192.png', '/assets/app/icon-512.png', '/assets/app/apple-touch-icon.png', '/assets/app/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION && k !== VERSION + '-fonts').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api')) return;
  // Polices Google : cache d'abord
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(VERSION + '-fonts').then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req); if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // Pages : réseau d'abord (programme toujours à jour), cache si hors ligne
  if (req.mode === 'navigate') {
    const key = /^\/soumission/.test(url.pathname) ? '/soumission' : /^\/icc/.test(url.pathname) ? '/icc' : '/';
    e.respondWith(fetch(req).then(res => { const cp = res.clone(); if (res.ok) caches.open(VERSION).then(c => c.put(key, cp)); return res; })
      .catch(() => caches.match(key).then(r => r || caches.match(req))));
    return;
  }
  // Scripts et configuration : réseau d'abord (jamais d'ancienne version après une mise à jour), cache si hors ligne
  if (/\.(js|webmanifest)$/.test(url.pathname)) {
    e.respondWith(caches.open(VERSION).then(c => fetch(req).then(res => { if (res && res.ok) c.put(req, res.clone()); return res; }).catch(() => c.match(req, { ignoreSearch: true }))));
    return;
  }
  // Images et autres fichiers statiques : cache puis mise à jour en arrière-plan
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res && res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});

/* Notifications push du portail ASCo */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'ASCo', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'ASCo', { body: d.body || '', icon: '/assets/asco-app/icon-192.png', badge: '/assets/asco-app/icon-192.png', tag: d.tag || undefined, data: { url: d.url || '/' }, lang: 'fr' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const w = list.find(c => new URL(c.url).origin === self.location.origin && 'focus' in c);
    if (w) { w.navigate(url).catch(() => null); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
