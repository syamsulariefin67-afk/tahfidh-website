/* Service worker Halaqah: menampilkan Web Push dan menangani klik notifikasi. */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { judul: 'Halaqah', pesan: event.data ? event.data.text() : '' };
  }
  const judul = data.judul || 'Halaqah';
  const opsi = {
    body: data.pesan || '',
    icon: '/logo-halaqah-192.png',
    badge: '/favicon-48x48.png',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    data: { tautan: data.tautan || '/app/beranda', jenis: data.jenis || 'umum' },
  };
  event.waitUntil(self.registration.showNotification(judul, opsi));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const tautan = event.notification.data?.tautan || '/app/beranda';
  const tujuan = new URL(tautan, self.location.origin);
  event.waitUntil((async () => {
    const semua = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const klien of semua) {
      try {
        if ('focus' in klien) await klien.focus();
        if ('navigate' in klien && new URL(klien.url).href !== tujuan.href) await klien.navigate(tujuan.href);
        return;
      } catch {
        // Coba klien lain atau buka jendela baru.
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(tujuan.href);
  })());
});
