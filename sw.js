// =====================================================
// TCONTROL - Service Worker v1.0
// Estrategia: Network First para la app shell,
//             Cache Only como fallback offline
// =====================================================

const CACHE_NAME = 'tcontrol-v2.04';
const OFFLINE_URL = './offline.html';

// Recursos a pre-cachear en la instalación (app shell)
const PRECACHE_URLS = [
  './index.html',
  './offline.html',
  './manifest.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/images/Logotipo T Control.png',
  './assets/images/logo-blanco.png',
  './assets/images/logo rojo_blanco.png',
  './CSS/index.css',
  './JS/openwa_service.js',
  './JS/tcontrol_core.js',
  './JS/index_core.js',
  './JS/firebase_backend.js',
  './JS/credencial_campo.js',
  './CSS/credencial_campo.css',
  // CDNs críticos (Bootstrap, FontAwesome, Firebase SDKs)
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap',
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&family=Outfit:wght@600;800&display=swap',
  'https://www.gstatic.com/firebasejs/10.11.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore-compat.js',
  // Credencial de campo: el QR debe generarse sin internet
  'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'
];

// ===== INSTALACIÓN =====
self.addEventListener('install', event => {
  console.log('[SW] Instalando TCONTROL PWA...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[SW] Pre-cacheando app shell');
      // Cachear recursos locales de forma obligatoria
      return cache.addAll([
        './index.html',
        './offline.html',
        './manifest.json',
        './assets/icons/icon-192.png',
        './assets/icons/icon-512.png',
        './assets/images/Logotipo T Control.png',
        './assets/images/logo-blanco.png',
        './assets/images/logo rojo_blanco.png',
        './CSS/index.css',
        './JS/openwa_service.js',
        './JS/tcontrol_core.js',
        './JS/index_core.js',
        './JS/firebase_backend.js'
      ]).then(() => {
        // Intentar cachear CDNs pero no fallar si no hay internet
        return Promise.allSettled(
          PRECACHE_URLS.slice(4).map(url =>
            cache.add(url).catch(e => console.warn('[SW] CDN no cacheado:', url))
          )
        );
      });
    }).then(() => self.skipWaiting())
  );
});

// ===== ACTIVACIÓN =====
self.addEventListener('activate', event => {
  console.log('[SW] Activando nueva versión...');
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => {
            console.log('[SW] Eliminando caché antigua:', key);
            return caches.delete(key);
          })
      )
    ).then(() => self.clients.claim())
  );
});

// ===== ESTRATEGIA DE FETCH =====
self.addEventListener('fetch', event => {
  // ── 0. Solo interceptar peticiones GET ──
  // Cache API solo soporta GET. Las peticiones POST/PUT/DELETE no son cacheables.
  if (event.request.method !== 'GET') {
    return;
  }

  const url = new URL(event.request.url);

  // ── 1. Ignorar extensiones de Chrome y esquemas no soportados ──
  if (!url.protocol.startsWith('http')) {
    return;
  }

  // ── 2. Solicitudes a APIs externas, Google Sheets, Firestore, Drive y OpenWA ──
  if (url.hostname.includes('script.google.com') ||
      url.hostname.includes('googleapis.com') ||
      url.hostname.includes('firebaseio.com') ||
      url.hostname.includes('googleusercontent.com') ||
      url.hostname.includes('drive.google.com') ||
      url.hostname === '192.168.10.129' ||
      url.hostname.includes('trycloudflare.com') ||
      url.hostname.endsWith('tcontrolapp.com') ||
      (url.hostname.includes('cloudflare.com') && url.hostname !== 'cdnjs.cloudflare.com') || // cdnjs sí se cachea (paso 4)
      url.port === '2785' ||
      url.port === '8081') {
    // No interceptamos — el navegador maneja directamente
    return;
  }

  // ── 3. Solicitudes de script tags (JSONP) ──
  if (event.request.destination === 'script' && url.hostname.includes('google')) {
    return;
  }

  // ── 4. Assets estáticos (Imágenes, Fuentes, CSS, CDNs): Stale-While-Revalidate ──
  const esAssetEstatico = url.pathname.includes('/assets/') ||
                          url.pathname.endsWith('.png') ||
                          url.pathname.endsWith('.jpg') ||
                          url.pathname.endsWith('.svg') ||
                          url.pathname.endsWith('.woff2') ||
                          url.hostname.includes('fonts.googleapis.com') ||
                          url.hostname.includes('fonts.gstatic.com') ||
                          url.hostname.includes('cdnjs.cloudflare.com');

  if (esAssetEstatico) {
    event.respondWith(
      caches.match(event.request).then(cachedResponse => {
        const fetchPromise = fetch(event.request)
          .then(networkResponse => {
            if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone).catch(() => {}));
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);

        return cachedResponse || fetchPromise;
      })
    );
    return;
  }

  // ── 4b. JS y CSS propios con ?v=: salen de la caché al instante y se refrescan en segundo plano ──
  // (cada versión es otra URL, así que un cambio publicado con ?v= nuevo llega de inmediato; si alguien olvida subir ?v=, llega en la siguiente apertura)
  const esVersionado = url.origin === self.location.origin && /\.(js|css)$/.test(url.pathname) && url.searchParams.has('v');
  if (esVersionado) {
    event.respondWith(caches.open(CACHE_NAME).then(async cache => {
      const guardado = await cache.match(event.request);
      const red = fetch(event.request).then(async resp => {
        if (resp && resp.status === 200) {
          try {
            const claves = await cache.keys();   // quita versiones viejas del mismo archivo
            await Promise.all(claves.filter(k => { const u = new URL(k.url); return u.pathname === url.pathname && u.search !== url.search; }).map(k => cache.delete(k)));
            await cache.put(event.request, resp.clone());
          } catch (e) { /* sin espacio: se sirve igual */ }
        }
        return resp;
      }).catch(() => guardado || new Response('', { status: 503, statusText: 'Service Unavailable' }));
      if (guardado) { event.waitUntil(red.catch(() => { })); return guardado; }
      return red;
    }));
    return;
  }

  // ── 5. App Shell y navegación: Network First con fallback a caché y offline ──
  event.respondWith(
    fetch(event.request)
      .then(networkResponse => {
        if (networkResponse && networkResponse.status === 200 && event.request.method === 'GET') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, responseClone).catch(() => {});
          });
        }
        return networkResponse;
      })
      .catch(() => {
        // Una copia que llegó por redirección (Cloudflare quita el .html) no sirve para navegar: se reconstruye
        const limpiar = r => (r && r.redirected) ? new Response(r.body, { status: r.status, headers: r.headers }) : r;
        return caches.match(event.request).then(cachedResponse => {
          if (cachedResponse) {
            return limpiar(cachedResponse);
          }
          if (event.request.mode === 'navigate') {
            // Con Cloudflare la app se guarda como './' y no como './index.html' (y la actualización forzada borra la copia inicial)
            return caches.match('./index.html', { ignoreSearch: true })
              .then(r => r || caches.match('./', { ignoreSearch: true }))
              .then(r => r || caches.match(OFFLINE_URL))
              .then(r => limpiar(r) || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
          }
          return new Response('', {
            status: 503,
            statusText: 'Service Unavailable'
          });
        });
      })
  );
});

// ===== AVISOS EMERGENTES (Web Push vía FCM) =====
// El servidor envía mensajes solo con "data": {titulo, texto, enlace(JSON), tag}.
self.addEventListener('push', event => {
  let carga = {};
  try { carga = event.data ? event.data.json() : {}; } catch (e) { carga = {}; }
  const d = carga.data || carga.notification || carga || {};
  const titulo = d.titulo || d.title || 'TCONTROL';
  const opciones = {
    body: d.texto || d.body || '',
    icon: './assets/icons/icon-192.png',
    badge: './assets/icons/icon-192.png',
    tag: d.tag || 'tcontrol-aviso',
    renotify: true,
    silent: false,
    vibrate: [250, 120, 250, 120, 400], // Android: patrón de vibración (iOS y escritorio lo ignoran)
    timestamp: Date.now(),
    data: { enlace: d.enlace || '' }
  };
  event.waitUntil(self.registration.showNotification(titulo, opciones));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const crudo = (event.notification.data && event.notification.data.enlace) || '';
  let enlace = null;
  try { enlace = crudo ? JSON.parse(crudo) : null; } catch (e) { enlace = null; }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
      const abierta = lista.find(c => c.url.indexOf(self.registration.scope) === 0);
      if (abierta) {
        abierta.postMessage({ type: 'PUSH_ABRIR', enlace });
        return abierta.focus();
      }
      const url = './index.html' + (enlace ? '?abrir=' + encodeURIComponent(JSON.stringify(enlace)) : '');
      return self.clients.openWindow(url);
    })
  );
});

// ===== MENSAJES DESDE LA APP =====
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'FORCE_PURGE_CACHE') {
    event.waitUntil(
      caches.keys()
        .then(keys => Promise.all(keys.map(k => caches.delete(k))))
        .then(() => self.skipWaiting())
        .then(() => {
          if (event.ports && event.ports[0]) {
            event.ports[0].postMessage({ success: true, version: CACHE_NAME });
          }
        })
    );
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
