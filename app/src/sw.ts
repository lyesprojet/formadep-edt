/// <reference lib="webworker" />
// Service worker : app disponible hors ligne, cache des données, notifications push.
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope;

// Fichiers de l'app (liste injectée au build par vite-plugin-pwa).
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Toute ouverture de page (y compris ?date=... depuis une notification) sert l'app en cache.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
self.skipWaiting();
clientsClaim();

// Données : réseau d'abord, cache si hors ligne.
registerRoute(
  ({ url }) => url.pathname.endsWith('/data/edt.json') || url.pathname.endsWith('/data/changements.json'),
  new NetworkFirst({ cacheName: 'donnees-edt', networkTimeoutSeconds: 6 }),
);

interface ContenuNotification {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

self.addEventListener('push', (event) => {
  let contenu: ContenuNotification = { title: 'Emploi du temps', body: 'Ton emploi du temps a changé.' };
  try {
    if (event.data) contenu = { ...contenu, ...(event.data.json() as ContenuNotification) };
  } catch {
    if (event.data) contenu.body = event.data.text();
  }
  const url = new URL(contenu.url ?? './', self.registration.scope).toString();
  event.waitUntil(
    self.registration.showNotification(contenu.title, {
      body: contenu.body,
      tag: contenu.tag,
      icon: new URL('pwa-192.png', self.registration.scope).toString(),
      badge: new URL('pwa-192.png', self.registration.scope).toString(),
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url: string = event.notification.data?.url ?? self.registration.scope;
  const date = new URL(url).searchParams.get('date');
  event.waitUntil(
    (async () => {
      const fenetres = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const ouverte = fenetres.find((c) => c.url.startsWith(self.registration.scope));
      if (ouverte) {
        await ouverte.focus();
        if (date) ouverte.postMessage({ type: 'ouvrir-date', date });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
