// M A — service worker بدون كاش: التطبيق بيحمّل من الشبكة كل مرة عشان أي تحديث يوصل فورًا
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
// no fetch handler: the browser loads everything from the network as usual
