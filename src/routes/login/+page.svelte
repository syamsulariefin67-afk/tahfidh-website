<script lang="ts">
 import { goto } from '$app/navigation';
 import { api } from '#lib/api.js';
 import './login.css';
 let username = $state(''); let password = $state(''); let ingat = $state(true);
 let lihat = $state(false); let info = $state(''); let err = $state(''); let loading = $state(false);
 async function masuk(e: SubmitEvent) {
  e.preventDefault(); err = ''; info = ''; loading = true;
  try {
   const data = await api('/auth/login', { method: 'POST', body: { username: username.trim(), password, ingat_saya: ingat } });
   await goto(data.user.must_change_password ? '/ganti-sandi' : '/app/beranda');
  } catch (error) { err = error instanceof Error ? error.message : 'Tidak dapat masuk.'; }
  finally { loading = false; }
 }
</script>
<svelte:head><title>Masuk · Sistem Ketahfidhan</title></svelte:head>
    <div class="masuk-halaman">
      <section class="masuk-samping">
        <div class="masuk-merek">
          <span class="masuk-logo"><img src="/logo-kufi.png" class="logo-kufi" alt="Logo Ketahfidhan" /></span>
          <div>
            <strong>Sistem Ketahfidhan</strong>
            <span>Ma'had Tahfidh Al-Qur'an</span>
          </div>
        </div>

        <div class="masuk-isi">
          <span class="masuk-label">Portal Internal</span>
          <h1>Data ketahfidhan yang tertib, dalam satu sistem.</h1>
          <p>
            Pencatatan setoran, kehadiran, rekap BMTK, dan raport santri
            Ma'had Tahfidh Al-Qur'an dalam satu alur kerja.
          </p>

          <ul class="masuk-poin">
            <li>
              <span class="nomor">01</span>
              <div><strong>Setoran &amp; kehadiran</strong><span class="desk">Pagi, sore, dan malam dalam satu catatan.</span></div>
            </li>
            <li>
              <span class="nomor">02</span>
              <div><strong>Rekap BMTK</strong><span class="desk">Ziyadah dan absensi per periode, siap diunduh.</span></div>
            </li>
            <li>
              <span class="nomor">03</span>
              <div><strong>Raport ketahfidhan</strong><span class="desk">Nilai proses dan hasil UHQ yang dapat ditelusuri.</span></div>
            </li>
          </ul>
        </div>

        <div class="masuk-kaki">
          <span>Pondok Pesantren Al-Amien Prenduan</span>
          <span>TA 2026/2027</span>
        </div>
      </section>

      <section class="masuk-kanan">
        <div class="masuk-atas">
          <span>Butuh bantuan?</span>
          <button type="button" onclick={() => info = 'Hubungi Admin BMTK untuk bantuan akun atau reset kata sandi.'}>Hubungi Admin BMTK</button>
        </div>

        <div class="ms-form">
          <div class="ms-form-head">
            <h2>Masuk ke sistem</h2>
            <p class="ms-sub">Gunakan akun yang diberikan oleh Admin BMTK.</p>
          </div>

          {#if err}<div class="ms-pesan galat" role="alert">{err}</div>{/if}
          {#if info}<div class="ms-pesan info" role="status">{info}</div>{/if}

          <form onsubmit={masuk}>
            <div><label class="label" for="login-username">Username</label>
              <input
                class="ms-input" id="login-username"
                bind:value={username}
                placeholder="Masukkan username"
                autocomplete="username"
                
                required
              />
            </div>

            <div><label class="label" for="login-password">Kata sandi</label>
              <div class="ms-sandi">
                <input
                  id="login-password"
                  class="ms-input"
                  type={lihat ? 'text' : 'password'}
                  bind:value={password}
                  placeholder="Masukkan kata sandi"
                  autocomplete="current-password"
                  required
                />
                <button type="button" aria-label={lihat ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} onclick={() => lihat = !lihat}>
                  {lihat ? '◉' : '◌'}
                </button>
              </div>
            </div>

            <div class="ms-pilihan">
              <label class="ms-ingat">
                <input type="checkbox" bind:checked={ingat} />
                Ingat saya
              </label>
              <button type="button" class="ms-lupa" onclick={() => info = 'Lupa sandi? Admin BMTK dapat meresetnya ke sandi awal.'}>Lupa kata sandi?</button>
            </div>

            <button class="ms-masuk" disabled={loading}>
              {loading ? 'Memeriksa…' : 'Masuk'} <span aria-hidden="true">→</span>
            </button>
          </form>

          <div class="ms-info">
            Akses terbatas untuk pengelola ketahfidhan. Setiap aktivitas pencatatan tercatat di sistem.
          </div>
        </div>

        <footer class="ms-kaki">
          <span>© 2026 Sistem Ketahfidhan</span>
          <button type="button" onclick={() => info = 'Panduan akses: gunakan username dan kata sandi dari Admin BMTK.'}>Panduan akses</button>
        </footer>
      </section>
    </div>


