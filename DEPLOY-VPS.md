# Deploy Ketahfidhan ke VPS (Ubuntu + Nginx + MySQL + systemd)

Panduan ini memasang aplikasi SvelteKit dengan **least privilege**:

- Aplikasi berjalan sebagai user non-root `ketahfidhan` (tanpa sudo).
- Aplikasi hanya mendengarkan di `127.0.0.1:3000`.
- MySQL hanya mendengarkan di `127.0.0.1:3306`.
- User MySQL `ktf_app` hanya punya hak pada database `app_ketahfidhan`.
- Nginx menjadi satu-satunya port publik (80/443).
- systemd menjalankan aplikasi dengan hardening.
- TLS/HTTPS memakai Certbot.

> Asumsi: VPS Ubuntu 22.04/24.04, akses root via SSH, domain sudah diarahkan ke IP VPS.
> Ganti semua placeholder `GANTI_...` sebelum menjalankan perintah.

---

## 0. Yang sudah disiapkan di repo

Repo sudah memakai `@sveltejs/adapter-node` (bukan `adapter-auto`), sehingga hasil build bisa dijalankan dengan `node build`.

Cek dari komputer lokal:

```bash
cd "D:\Fix Ini\tahfidh-website"
git log --oneline -3
git push origin master
```

Di VPS nanti pastikan:

```bash
grep adapter vite.config.ts
# harus muncul: import adapter from '@sveltejs/adapter-node';
```

---

## 1. Masuk VPS, update sistem, dan pasang paket dasar

```bash
ssh root@GANTI_IP_VPS

export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a

apt update
apt -y full-upgrade
apt install -y curl ca-certificates gnupg git ufw nginx mysql-server build-essential python3 openssl dnsutils

timedatectl set-timezone Asia/Jakarta
timedatectl
```

Jika `full-upgrade` memasang kernel baru, reboot dulu lalu masuk lagi:

```bash
reboot
```

---

## 2. Pasang Node.js LTS

Gunakan Node.js 24 LTS (bisa juga 22 LTS):

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource_setup.sh
bash /tmp/nodesource_setup.sh
apt install -y nodejs

node -v
npm -v
```

---

## 3. Siapkan variabel dan MySQL least privilege

Jalankan di sesi SSH yang sama. Ganti `DOMAIN` terlebih dahulu.

```bash
export DOMAIN="ketahfidhan.example.com"      # GANTI dengan domain Anda
export APP_USER="ketahfidhan"
export APP_DIR="/var/www/ketahfidhan"
export DB_NAME="app_ketahfidhan"
export DB_USER="ktf_app"
export DB_PASS="$(openssl rand -hex 24)"
export SUPERADMIN_USER="Sup.Admin"
export SUPERADMIN_PASS="$(openssl rand -hex 18)"
export ADMIN_USER="admin"
export ADMIN_PASS="$(openssl rand -hex 18)"
export SEKRETARIS_USER="sekretaris"
export SEKRETARIS_PASS="$(openssl rand -hex 18)"
```

> Simpan nilai sandi di password manager. Perintah `export` hanya berlaku di sesi SSH ini.

Pastikan MySQL aktif:

```bash
systemctl enable --now mysql
mysql -e "SELECT VERSION();"
```

Rapikan akun bawaan:

```bash
mysql <<'SQL'
DELETE FROM mysql.user WHERE User = '';
DROP DATABASE IF EXISTS test;
FLUSH PRIVILEGES;
SQL
```

Buat database dan user aplikasi. User hanya diberi hak yang dibutuhkan aplikasi:

```bash
mysql <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${DB_PASS}';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, DROP
  ON \`${DB_NAME}\`.* TO '${DB_USER}'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL
```

> Jika user `ktf_app` sudah dibuat sebelumnya, pastikan hak `DROP` juga diberikan:
> `mysql -e "GRANT DROP ON \`${DB_NAME}\`.* TO '${DB_USER}'@'127.0.0.1'; FLUSH PRIVILEGES;"`

Cek grant:

```bash
mysql -e "SHOW GRANTS FOR '${DB_USER}'@'127.0.0.1';"
```

Cek MySQL tidak terbuka ke publik:

```bash
ss -lntp | grep 3306
# harus 127.0.0.1:3306, bukan 0.0.0.0:3306
```

Jika masih `0.0.0.0:3306`, edit:

```bash
nano /etc/mysql/mysql.conf.d/mysqld.cnf
# pastikan: bind-address = 127.0.0.1
systemctl restart mysql
```

Tes login user aplikasi (akan diminta sandi `DB_PASS`):

```bash
mysql -h 127.0.0.1 -u "${DB_USER}" -p "${DB_NAME}" \
  -e "SELECT DATABASE() AS db, CURRENT_USER() AS user;"
```

Tes bahwa user tidak bisa melihat database lain:

```bash
mysql -h 127.0.0.1 -u "${DB_USER}" -p -e "SHOW DATABASES;"
# hanya boleh terlihat app_ketahfidhan + information_schema/performance_schema
```

---

## 4. Buat user aplikasi dan ambil kode

```bash
id "$APP_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$APP_USER"

install -d -o "$APP_USER" -g "$APP_USER" -m 755 "$APP_DIR"
sudo -u "$APP_USER" -H git clone https://github.com/syamsulariefin67-afk/tahfidh-website.git "$APP_DIR"
chown -R "$APP_USER":"$APP_USER" "$APP_DIR"
```

Jika folder sudah ada dan berisi repo:

```bash
sudo -u "$APP_USER" -H git -C "$APP_DIR" pull --ff-only
```

Pastikan adapter sudah benar:

```bash
grep adapter "$APP_DIR/vite.config.ts"
```

---

## 5. Buat file `.env`

File ini hanya boleh dibaca user aplikasi:

```bash
sudo -u "$APP_USER" -H tee "$APP_DIR/.env" >/dev/null <<EOF
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
ORIGIN="https://${DOMAIN}"
BODY_SIZE_LIMIT=25M
DATABASE_URL="mysql://${DB_USER}:${DB_PASS}@127.0.0.1:3306/${DB_NAME}"
SUPERADMIN_USERNAME="${SUPERADMIN_USER}"
SUPERADMIN_PASSWORD="${SUPERADMIN_PASS}"
ADMIN_USERNAME="${ADMIN_USER}"
ADMIN_PASSWORD="${ADMIN_PASS}"
SEKRETARIS_USERNAME="${SEKRETARIS_USER}"
SEKRETARIS_PASSWORD="${SEKRETARIS_PASS}"
EOF

chown "$APP_USER":"$APP_USER" "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"
stat -c '%a %U:%G %n' "$APP_DIR/.env"
```

Catat kredensial Super Admin:

```bash
sudo -u "$APP_USER" -H grep -E '^SUPERADMIN_' "$APP_DIR/.env"
```

> Jangan gunakan sandi contoh. Sandi di atas dibuat acak. Jika ingin sandi sendiri,
> gunakan hanya huruf/angka agar aman di `DATABASE_URL` dan `EnvironmentFile`.

---

## 6. Pasang dependensi dan inisialisasi database

```bash
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm ci"
```

### 6A. Database baru (belum ada data)

```bash
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm run seed"
```

`npm run seed` membuat tabel, peran, pengaturan awal, dan akun sistem dari `.env`.
Tidak membuat data contoh.

### 6B. Pindahan dari database lama

Ikuti langkah impor di **bagian 13** (di sana sudah termasuk `npm run akun:sistem`),
lalu lanjut ke build di bagian 7.

> Jangan jalankan `npm run seed` setelah impor data lama, karena pengaturan awal
> bisa menimpa pengaturan yang sudah ada.

---

## 7. Build produksi

```bash
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm run build"
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm prune --omit=dev"

test -f "$APP_DIR/build/index.js" && echo "BUILD OK"
```

`npm prune --omit=dev` membuang dependensi build (Vite, adapter, dll.) tetapi
menyisakan dependensi runtime seperti `mysql2`, `deasync`, dan `xlsx`.

---

## 8. Jalankan aplikasi dengan systemd

Buat unit:

```bash
cat > /etc/systemd/system/ketahfidhan.service <<'UNIT'
[Unit]
Description=Ketahfidhan SvelteKit
After=network-online.target mysql.service
Wants=network-online.target
Requires=mysql.service

[Service]
Type=simple
User=ketahfidhan
Group=ketahfidhan
WorkingDirectory=/var/www/ketahfidhan
EnvironmentFile=/var/www/ketahfidhan/.env
ExecStart=/usr/bin/node build
Restart=always
RestartSec=3
TimeoutStopSec=20
KillSignal=SIGINT
SyslogIdentifier=ketahfidhan

# Hardening
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ProtectHome=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
RestrictRealtime=true
LockPersonality=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT
```

> Jika `APP_USER` atau `APP_DIR` diubah dari default, sesuaikan juga `User`,
> `Group`, `WorkingDirectory`, dan `EnvironmentFile` di unit tersebut.

Aktifkan:

```bash
systemctl daemon-reload
systemctl enable --now ketahfidhan
systemctl status ketahfidhan --no-pager
journalctl -u ketahfidhan -n 50 --no-pager
```

Tes aplikasi langsung di VPS:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/login
# harus 200
```

Cek port:

```bash
ss -lntp | grep 3000
# harus 127.0.0.1:3000
```

---

## 9. Konfigurasi Nginx

Buat konfigurasi:

```bash
cat > /etc/nginx/sites-available/ketahfidhan <<'NGINX'
server {
    listen 80;
    listen [::]:80;
    server_name DOMAIN;

    client_max_body_size 26m;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }
}
NGINX

sed -i "s/DOMAIN/${DOMAIN}/g" /etc/nginx/sites-available/ketahfidhan
ln -sf /etc/nginx/sites-available/ketahfidhan /etc/nginx/sites-enabled/ketahfidhan
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl reload nginx
```

Tes lewat Nginx:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -H "Host: ${DOMAIN}" http://127.0.0.1/login
# harus 200
```

---

## 10. DNS dan HTTPS

Pastikan A record domain mengarah ke IP VPS:

```bash
dig +short "$DOMAIN"
# harus menampilkan IP VPS
```

Pasang sertifikat:

```bash
apt install -y certbot python3-certbot-nginx

certbot --nginx -d "$DOMAIN" --redirect \
  -m "admin@${DOMAIN}" --agree-tos --no-eff-email
```

Tes HTTPS:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' "https://${DOMAIN}/login"
# harus 200
```

Cek perpanjangan otomatis:

```bash
systemctl list-timers | grep certbot
certbot renew --dry-run
```

---

## 11. Firewall

```bash
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status verbose
```

Cek tidak ada port sensitif yang terbuka:

```bash
ss -lntp | grep -E ':(3000|3306)\b'
# keduanya harus 127.0.0.1
```

---

## 12. Verifikasi akhir

```bash
systemctl is-active ketahfidhan
systemctl is-enabled ketahfidhan
systemctl status ketahfidhan --no-pager

curl -sS -o /dev/null -w 'app  %{http_code}\n' http://127.0.0.1:3000/login
curl -sS -o /dev/null -w 'http %{http_code}\n' "http://${DOMAIN}/login"   # 301 ke HTTPS
curl -sS -o /dev/null -w 'https %{http_code}\n' "https://${DOMAIN}/login" # 200

mysql -e "SHOW GRANTS FOR '${DB_USER}'@'127.0.0.1';"
```

Lalu buka browser:

1. `https://DOMAIN/login`
2. Login dengan NIA atau username akun sistem (Super Admin `99000001` / `Sup.Admin`, Admin `88000001` / `Admin`, Sekretaris `77000001` / `Sekretaris`) dan sandi masing-masing. Pengguna biasa hanya bisa login dengan NIA.
3. Ganti sandi bila diminta.
4. Pastikan DevTools → Application → Cookies menunjukkan cookie `ktf_sessi`
   dengan `HttpOnly` dan `Secure`.

---

## 13. Pindahkan data dari MySQL lokal (opsional)

Di komputer lokal (Windows + XAMPP), buat dump:

```powershell
C:\xampp\mysql\bin\mysqldump.exe -u root -p --single-transaction --quick --routines --triggers --no-tablespaces app_ketahfidhan > ketahfidhan.sql
```

Upload ke VPS:

```powershell
scp ketahfidhan.sql root@GANTI_IP_VPS:/tmp/ketahfidhan.sql
```

Di VPS, impor sebelum build (bagian 7). Jangan jalankan `npm run seed` untuk data lama:

```bash
mysql "$DB_NAME" < /tmp/ketahfidhan.sql
rm -f /tmp/ketahfidhan.sql

sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm run akun:sistem"
```

Setelah itu lanjut build (bagian 7) dan jalankan service (bagian 8).

---

## 14. Cara update aplikasi

```bash
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && git pull --ff-only"
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm ci && npm run build && npm prune --omit=dev"
systemctl restart ketahfidhan
systemctl status ketahfidhan --no-pager
```

Jika hanya mengubah kredensial akun sistem di `.env`:

```bash
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm run akun:sistem"
systemctl restart ketahfidhan
```

---

## 15. Backup database harian (opsional)

```bash
cat > /etc/cron.daily/ketahfidhan-backup <<'SH'
#!/bin/sh
set -eu
umask 077
mkdir -p /var/backups/ketahfidhan
mysqldump --single-transaction --quick --routines --triggers --no-tablespaces app_ketahfidhan \
  | gzip > "/var/backups/ketahfidhan/app_$(date +%F).sql.gz"
find /var/backups/ketahfidhan -type f -mtime +14 -delete
SH

chmod 700 /etc/cron.daily/ketahfidhan-backup
```

Tes manual:

```bash
run-parts --test /etc/cron.daily | grep ketahfidhan
/etc/cron.daily/ketahfidhan-backup
ls -lh /var/backups/ketahfidhan
```

---

## 16. Hardening SSH (opsional, lakukan hati-hati)

Buat user sudo baru dan pastikan login SSH key berhasil sebelum menonaktifkan root.
Jika root belum punya `/root/.ssh/authorized_keys`, pasang SSH key dulu; jangan
lanjut ke penonaktifan root sebelum key `deploy` terbukti bisa login.

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy

install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
```

Tes dari terminal lain:

```bash
ssh deploy@GANTI_IP_VPS
sudo -v
```

Jika berhasil, baru nonaktifkan root/password login:

```bash
cat > /etc/ssh/sshd_config.d/99-hardening.conf <<'SSH'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
SSH

sshd -t
systemctl reload ssh
```

> Jangan lakukan langkah ini sebelum login key sebagai `deploy` benar-benar berhasil.

---

## 17. Troubleshooting

### Service gagal start

```bash
systemctl status ketahfidhan --no-pager
journalctl -u ketahfidhan -xe --no-pager
```

Penyebab umum:

- `Invalid environment variables: DATABASE_URL` → `.env` tidak terbaca systemd.
  Cek `EnvironmentFile` dan jalankan `systemctl daemon-reload`.
- `ECONNREFUSED 127.0.0.1:3306` → MySQL mati atau bind address salah.
- `Access denied for user 'ktf_app'` → sandi/URL grant tidak cocok.

### Nginx 502 Bad Gateway

```bash
systemctl status ketahfidhan
ss -lntp | grep 3000
curl -v http://127.0.0.1:3000/login
```

### Login berhasil tetapi cookie tidak tersimpan

- Akses harus lewat HTTPS.
- `ORIGIN` harus sama persis dengan domain, misalnya `https://domain.com`
  (tanpa trailing slash).
- Setelah mengubah `.env`, jalankan `systemctl restart ketahfidhan`.

### Upload/impor gagal 413

Naikkan dua tempat:

- Nginx: `client_max_body_size 26m;`
- `.env`: `BODY_SIZE_LIMIT=25M`

lalu reload Nginx dan restart service.

### Build kehabisan memori (VPS kecil)

Tambahkan swap 2 GB:

```bash
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
free -h
```

### `deasync` gagal dikompilasi

Pastikan `build-essential` dan `python3` terpasang, lalu:

```bash
sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm rebuild deasync"
```

Jika masih gagal pada Node 24, ganti ke Node 22 LTS:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
bash /tmp/nodesource_setup.sh
apt install -y nodejs
node -v

sudo -u "$APP_USER" -H bash -lc "cd '$APP_DIR' && npm ci && npm run build && npm prune --omit=dev"
systemctl restart ketahfidhan
```

### Cek environment service tanpa membocorkan sandi

```bash
systemctl cat ketahfidhan | grep -E 'EnvironmentFile|ExecStart|User|Group'
```

---

## 18. Catatan keamanan

- Repo ini **publik**. File `codex-session-*.md` ikut terpublikasi; hapus dari repo
  jika berisi catatan internal yang tidak boleh dibaca publik.
- Aplikasi menyimpan sandi terlihat di kolom `sandi_terlihat` untuk kebutuhan admin.
  Lindungi database dan file backup.
- Jangan pernah commit `.env`.
- Gunakan sandi unik untuk MySQL, Super Admin, Admin, dan Sekretaris.
- Jalankan update keamanan rutin:

```bash
apt update && apt -y upgrade
```
