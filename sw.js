/* -------------------------------------------------------------
 * GLACEGARDE - SERVICE WORKER (sw.js)
 * Permet le fonctionnement hors-ligne (cache) et la gestion Push
 * ------------------------------------------------------------- */

const CACHE_NAME = 'glacegarde-v0.0.1';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  'https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&display=swap',
  'https://unpkg.com/lucide@latest'
];

// Installation : Mise en cache des ressources critiques
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Mise en cache des ressources de base');
      return cache.addAll(ASSETS_TO_CACHE);
    }).then(() => self.skipWaiting())
  );
});

// Activation : Nettoyage des anciens caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('[Service Worker] Suppression de l\'ancien cache:', cache);
            return caches.delete(cache);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Interception des requêtes : Stratégie Network-First avec repli sur Cache
// Cela permet d'avoir toujours la dernière version si connecté, et d'utiliser le cache hors-ligne
self.addEventListener('fetch', (event) => {
  // Ignorer les requêtes Firebase et Google Auth pour le cache
  if (event.request.url.includes('firebase') || event.request.url.includes('googleapis') || event.request.url.includes('dicebear')) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // En cas de succès, cloner la réponse et l'ajouter au cache
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        // Si le réseau échoue (ex: dans la cave/garage), servir depuis le cache
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          // Si rien dans le cache, retourner une réponse vide d'erreur
          return new Response('Connexion perdue et ressource non mise en cache.', {
            status: 503,
            statusText: 'Service Unavailable'
          });
        });
      })
  );
});

// Écouteur d'événements de Notifications Push
self.addEventListener('push', (event) => {
  let data = { title: 'GlaceGarde ❄️', body: 'Il y a du nouveau dans votre congélateur.' };
  
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    }
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Clic sur la notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((clientList) => {
      // Si un onglet est déjà ouvert, focus dessus, sinon en ouvrir un nouveau
      for (const client of clientList) {
        if (client.url.includes('index.html') && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow('./index.html');
      }
    })
  );
});
