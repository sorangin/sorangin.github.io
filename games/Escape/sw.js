const CACHE_NAME = 'escape-runner-v1';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles.css',
  './src/atlas-data.js',
  './src/audio.js',
  './src/storage.js',
  './src/biomes.js',
  './src/spawner.js',
  './src/game.js',
  './src/ui.js',
  './src/main.js',
  './assets/sprites/atlas_hero.png',
  './assets/sprites/atlas_enemies.png',
  './assets/sprites/atlas_world.png',
  './assets/sprites/atlas_ui.png',
  './assets/backgrounds/bgMainMenu.jpg',
  './assets/backgrounds/bgLvl1.png',
  './assets/backgrounds/bgShadows.png',
  './assets/backgrounds/bgLvl1Clouds.png',
  './assets/backgrounds/sHowToPlayScreen.png',
  './assets/audio/sndArrow.mp3',
  './assets/audio/sndEDead.mp3',
  './assets/audio/sndGold.mp3',
  './assets/audio/sndJump.mp3',
  './assets/audio/sndLand.mp3',
  './assets/audio/sndSlide.mp3',
  './assets/audio/sndSmack.mp3',
  './assets/audio/sndSpit.mp3',
  './assets/audio/sndSwordShing.mp3',
  './assets/audio/sndSwordSwing.mp3',
  './assets/audio/sndMusic1.mp3',
  './assets/audio/sndMusic2.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return resp;
      });
    })
  );
});
