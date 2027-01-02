<script lang="ts">
	import { page, navigating } from '$app/state';
	import { goto, invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { MENU_GROUPS, PERAN_LABEL, idMenuBawaan } from '#lib/menu-akses.js';

	let { user, children }: { user: { id: number; nama: string; orang_id?: string; foto_versi?: string | null; peran: string[]; semua_peran?: string[]; menu_akses?: string[] }; children: () => unknown } = $props();
	let sidebarOpen = $state(false);
	// Halaman pertama setelah login tampil dengan sidebar tersembunyi.
	let sidebarCollapsed = $state(true);
	let accountOpen = $state(false);
	let switching = $state('');
	let errorMessage = $state('');
	let notifOpen = $state(false);
	let notifs = $state<any[]>([]);
	let notifBelum = $state(0);
	let tema = $state<'terang' | 'gelap'>('terang');
	$effect(() => { if (errorMessage) { const pesan = errorMessage; errorMessage = ''; toast.error(pesan); } });
	let drawerLayout = $state(false);
	let openGroups = $state<string[]>(['Utama']);
	let previousPath = $state('');
	let gerakDikurangi = $state(false);
	const sedangNavigasi = $derived(Boolean(navigating.to));

	// Daftar menu bawaan bila halaman tidak mengirim menu_akses (mis. pratinjau).
	const menuAkses = $derived(new Set(user.menu_akses ?? idMenuBawaan(user.peran)));
	const semuaPeran = $derived(user.semua_peran ?? user.peran);
	const peranAktif = $derived(user.peran[0] || '');
	const labelPeran = (kode: string) => PERAN_LABEL[kode as keyof typeof PERAN_LABEL] || kode;
	const visibleGroups = $derived(MENU_GROUPS
		.map((group) => ({ ...group, items: group.items.filter((item) => menuAkses.has(item.id) && !item.segera) }))
		.filter((group) => group.items.length));
	const initials = $derived((user.nama || user.orang_id || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase());
	const fotoUrl = $derived(user.foto_versi ? `/api/orang/akun-saya/foto?v=${encodeURIComponent(user.foto_versi)}` : '');
	const sidebarExpanded = $derived(drawerLayout ? sidebarOpen : !sidebarCollapsed);

	$effect(() => {
		const pathname = page.url.pathname;
		if (pathname === previousPath) return;
		previousPath = pathname;
		const activeGroup = MENU_GROUPS.find((group) => group.items.some((item) => item.href === pathname))?.title;
		if (activeGroup && !openGroups.includes(activeGroup)) openGroups = [...openGroups, activeGroup];
	});

	onMount(() => {
		try {
			const savedTheme = localStorage.getItem('ktf-tema');
			if (savedTheme === 'terang' || savedTheme === 'gelap') tema = savedTheme;
		} catch {
			// Continue with the default theme if browser storage is unavailable.
		}
		applyTheme(tema);
		void muatNotif();
		const notifTimer = setInterval(() => { if (document.visibilityState === 'visible') void muatNotif(); }, 30000);
		const notifFokus = () => { if (document.visibilityState === 'visible') void muatNotif(); };
		window.addEventListener('focus', notifFokus);

		// Sidebar menjadi drawer sampai ukuran tablet agar konten tetap lebar.
		const media = window.matchMedia('(max-width: 1023px)');
		const updateLayout = () => {
			drawerLayout = media.matches;
			if (!drawerLayout) sidebarOpen = false;
		};
		updateLayout();
		media.addEventListener('change', updateLayout);
		const mediaGerak = window.matchMedia('(prefers-reduced-motion: reduce)');
		const updateGerak = () => { gerakDikurangi = mediaGerak.matches; };
		updateGerak();
		mediaGerak.addEventListener('change', updateGerak);
		return () => {
			clearInterval(notifTimer);
			window.removeEventListener('focus', notifFokus);
			media.removeEventListener('change', updateLayout);
			mediaGerak.removeEventListener('change', updateGerak);
		};
	});

	async function muatNotif() {
		try {
			const data: any = await api('/notifikasi');
			notifs = Array.isArray(data?.items) ? data.items : [];
			notifBelum = Number(data?.belum_dibaca) || 0;
		} catch {
			// Gagal memuat notifikasi latar tidak mengganggu halaman.
		}
	}

	async function bukaNotif() {
		notifOpen = !notifOpen;
		accountOpen = false;
		if (notifOpen) await muatNotif();
	}

	async function bacaNotif(item: any) {
		if (item.dibaca_at) return;
		item.dibaca_at = new Date().toISOString();
		notifs = notifs.map((n) => n.id === item.id ? { ...n, dibaca_at: item.dibaca_at } : n);
		notifBelum = Math.max(0, notifBelum - 1);
		try { await api(`/notifikasi/${item.id}/baca`, { method: 'POST', body: {} }); } catch { /* tetap lokal */ }
	}

	async function bacaSemuaNotif() {
		try {
			await api('/notifikasi/baca-semua', { method: 'POST', body: {} });
			const waktu = new Date().toISOString();
			notifs = notifs.map((n) => ({ ...n, dibaca_at: n.dibaca_at || waktu }));
			notifBelum = 0;
		} catch {
			// Biarkan daftar lama tetap tampil bila gagal.
		}
	}

	function waktuNotif(iso: string) {
		const waktu = new Date(String(iso || ''));
		if (!Number.isFinite(waktu.getTime())) return '';
		return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(waktu);
	}

	function applyTheme(value: 'terang' | 'gelap') {
		document.documentElement.setAttribute('data-tema', value);
		try {
			localStorage.setItem('ktf-tema', value);
		} catch {
			// Theme still applies for this visit if browser storage is unavailable.
		}
	}

	function toggleTheme() {
		tema = tema === 'gelap' ? 'terang' : 'gelap';
		applyTheme(tema);
	}

	function toggleGroup(groupTitle: string) {
		openGroups = openGroups.includes(groupTitle) ? [] : [groupTitle];
	}

	function toggleSidebar() {
		if (drawerLayout) sidebarOpen = !sidebarOpen;
		else sidebarCollapsed = !sidebarCollapsed;
	}

	async function gantiPeran(kode: string) {
		if (switching || user.peran.includes(kode)) return;
		switching = kode;
		errorMessage = '';
		try {
			await api('/auth/peran', { method: 'POST', body: { peran: kode } });
			accountOpen = false;
			// Muat ulang data halaman dengan peran baru; layout akan mengalihkan
			// ke Beranda bila halaman aktif tidak diizinkan untuk peran tersebut.
			await invalidateAll();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Gagal mengganti peran.';
		} finally {
			switching = '';
		}
	}

	async function keluar() {
		errorMessage = '';
		try {
			accountOpen = false;
			await api('/auth/logout', { method: 'POST', body: {} });
			await goto('/login');
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Gagal keluar.';
		}
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape') {
			accountOpen = false;
			notifOpen = false;
			sidebarOpen = false;
		}
	}}
	onclick={(event) => {
		if (!(event.target instanceof Element) || !event.target.closest('.account-area')) accountOpen = false;
		if (!(event.target instanceof Element) || !event.target.closest('.notif-area')) notifOpen = false;
	}}
/>

<div class="shell">
	<header class="topbar">
		<div class="brand-area">
			<button type="button" aria-label="Tampilkan atau sembunyikan navigasi" aria-expanded={sidebarExpanded} onclick={toggleSidebar} class="sidebar-toggle" class:aktif={sidebarExpanded}>
				<span class="garis"></span><span class="garis"></span><span class="garis"></span>
			</button>
			<a href="/app/beranda" class="brand-link">
				<span class="brand-logo"><img src={tema === 'gelap' ? '/logo-halaqah-putih.png' : '/logo-halaqah.png'} alt="" /></span>
				<span class="brand-copy"><strong>Halaqah.</strong><small>Ma'had Tahfidh Al-Qur'an</small><small>Pondok Pesantren Al-Amien Prenduan</small></span>
			</a>
		</div>
		<div class="topbar-actions">
		<div class="notif-area">
			<button type="button" class="notif-trigger" aria-label={`Notifikasi${notifBelum ? `, ${notifBelum} belum dibaca` : ''}`} aria-expanded={notifOpen} title="Notifikasi" onclick={bukaNotif}>
				<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
				{#if notifBelum > 0}<span class="notif-badge">{notifBelum > 99 ? '99+' : notifBelum}</span>{/if}
			</button>
			{#if notifOpen}
				<div class="notif-menu" role="dialog" aria-label="Notifikasi">
					<div class="notif-head">
						<strong>Notifikasi</strong>
						{#if notifBelum > 0}<button type="button" onclick={bacaSemuaNotif}>Tandai semua dibaca</button>{/if}
					</div>
					<div class="notif-list">
						{#each notifs as item (item.id)}
							<a class="notif-item" class:belum={!item.dibaca_at} href={item.tautan || '/app/beranda'} onclick={() => bacaNotif(item)}>
								<span class="notif-dot" aria-hidden="true"></span>
								<span class="notif-copy">
									<strong>{item.judul}</strong>
									<p>{item.pesan}</p>
									<small>{waktuNotif(item.created_at)}</small>
								</span>
							</a>
						{:else}
							<p class="notif-kosong">Belum ada notifikasi.</p>
						{/each}
					</div>
					<a class="notif-foot" href="/app/akun" onclick={() => (notifOpen = false)}>Atur notifikasi HP</a>
				</div>
			{/if}
		</div>
		<div class="account-area">
			<button type="button" class="account-trigger" aria-label="Menu akun" aria-expanded={accountOpen} onclick={() => { accountOpen = !accountOpen; notifOpen = false; }}>
				<span class="avatar" class:foto={Boolean(fotoUrl)}>{#if fotoUrl}<img src={fotoUrl} alt="" />{:else}{initials}{/if}</span>
				<span class="account-copy"><strong>{user.nama || user.orang_id}</strong><small>{user.orang_id}</small></span>
				<span class="account-chevron" aria-hidden="true">{accountOpen ? '▴' : '▾'}</span>
			</button>
			{#if accountOpen}
				<div class="account-menu" role="menu" aria-label="Menu akun">
					<div class="account-menu-heading"><span class="avatar" class:foto={Boolean(fotoUrl)}>{#if fotoUrl}<img src={fotoUrl} alt="" />{:else}{initials}{/if}</span><span><strong>{user.nama || user.orang_id}</strong><small>{user.orang_id}{peranAktif ? ` · ${labelPeran(peranAktif)}` : ''}</small></span></div>
					{#if semuaPeran.length > 1}
						<div class="menu-divider"></div>
						<div class="role-switch" role="group" aria-label="Pilih peran aktif">
							<p class="role-switch-label">Peran aktif</p>
							{#each semuaPeran as kode}
								<button type="button" role="menuitemradio" aria-checked={user.peran.includes(kode)} class="role-option" class:aktif={user.peran.includes(kode)} disabled={switching !== ''} onclick={() => gantiPeran(kode)}>
									<span class="role-check" aria-hidden="true">{user.peran.includes(kode) ? '✓' : ''}</span>
									<span>{labelPeran(kode)}</span>
									{#if switching === kode}<span class="role-loading" aria-hidden="true">…</span>{/if}
								</button>
							{/each}
						</div>
					{/if}
					<div class="menu-divider"></div>
					<button type="button" role="menuitem" onclick={toggleTheme}>{tema === 'gelap' ? '☀' : '☾'} <span>{tema === 'gelap' ? 'Tema terang' : 'Tema gelap'}</span></button>
					<a role="menuitem" href="/app/akun" onclick={() => (accountOpen = false)}>☺ <span>Akun Saya</span></a>
					<button type="button" role="menuitem" class="logout-item" onclick={keluar}>↪ <span>Keluar</span></button>
				</div>
			{/if}
		</div>
		</div>
	</header>

	<div class="workspace">
		{#if sidebarOpen}<button aria-label="Tutup navigasi" class="workspace-overlay" onclick={() => (sidebarOpen = false)}></button>{/if}
		<aside class={`sidebar ${sidebarOpen ? 'buka' : ''} ${sidebarCollapsed ? 'tersembunyi' : ''}`}>
			<nav class="flex-1 px-2.5 py-3">
				{#each visibleGroups as group}
					<section class="mb-1.5">
						<button type="button" aria-expanded={openGroups.includes(group.title)} onclick={() => toggleGroup(group.title)} class="nav-group-toggle">
							<span>{group.title}</span><span aria-hidden="true" class="text-[11px] opacity-70">{openGroups.includes(group.title) ? '▾' : '▸'}</span>
						</button>
						{#if openGroups.includes(group.title)}
							<div>
								{#each group.items as item}
									<a href={item.href} aria-current={page.url.pathname === item.href ? 'page' : undefined} onclick={() => (sidebarOpen = false)} class={`nav-item ${page.url.pathname === item.href ? 'aktif' : ''} ${item.segera ? 'segera' : ''}`}>
										<span class="nav-icon">{item.icon}</span>
										<span class="nav-label">{item.name}</span>
									</a>
								{/each}
							</div>
						{/if}
					</section>
				{/each}
			</nav>
		</aside>

		<div class="utama">
			{#if sedangNavigasi}<div class="nav-progress" role="progressbar" aria-label="Memuat halaman"><span></span></div>{/if}
			<main class="konten">
				{#key page.url.pathname}
					<div
						class="halaman"
						data-halaman={page.url.pathname.split('/').pop()}
						in:fly={{ y: gerakDikurangi ? 0 : 8, opacity: 0, duration: gerakDikurangi ? 0 : 200 }}
					>
						{@render children()}
					</div>
				{/key}
			</main>
		</div>
	</div>
</div>

<style>
	.shell {
		position:relative;
		isolation:isolate;
		display:flex;
		flex-direction:column;
		height:100dvh;
		overflow:hidden;
		background:linear-gradient(135deg, #fffefa 0%, #fafbf7 50%, #f6f9f3 100%);
	}
	/* Ambient sage/gold statis: latar terang dan tenang, tanpa gerakan otomatis. */
	.shell::before {
		content:'';
		position:absolute;
		inset:0;
		z-index:0;
		pointer-events:none;
		background:
			radial-gradient(ellipse at 12% 16%, rgb(197 174 111 / .08) 0%, transparent 38%),
			radial-gradient(ellipse at 87% 78%, rgb(133 171 128 / .08) 0%, transparent 43%),
			radial-gradient(ellipse at 56% 0%, rgb(255 255 255 / .58) 0%, transparent 42%);
	}
	.topbar { position:relative; z-index:60; display:flex; align-items:center; justify-content:space-between; gap:16px; flex-shrink:0; height:var(--ds-topbar-height, 64px); padding:0 22px; background:var(--color-paper); border-bottom:1px solid var(--color-line); box-shadow:0 2px 10px rgb(31 65 43 / .045); }
	.brand-area,.brand-link { display:flex; align-items:center; }
	.brand-area { gap:14px; min-width:0; }
	.brand-link { gap:10px; min-width:0; text-decoration:none; color:#0b6b34; }
	.brand-logo { display:grid; place-items:center; width:48px; height:48px; flex-shrink:0; overflow:hidden; background:transparent; }
	.brand-logo img { display:block; width:46px; height:46px; object-fit:contain; }
	.brand-copy { min-width:0; }
	.brand-copy strong,.brand-copy small { display:block; white-space:nowrap; }
	.brand-copy strong { font-size:18px; font-weight:750; letter-spacing:-.015em; line-height:1.08; color:#0a5c2e; }
	.brand-copy small { margin-top:1px; color:#648072; font-size:8.8px; line-height:1.28; }
	.brand-copy small + small { margin-top:0; }
	.sidebar-toggle { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; width:34px; height:34px; padding:0; border:0; border-radius:0; background:transparent; cursor:pointer; }
 	.sidebar-toggle .garis { display:block; width:19px; height:2px; background:var(--color-leaf); transition:transform .24s ease, opacity .18s ease, background .15s ease; }
 	.sidebar-toggle:hover .garis { background:var(--color-ember); }
	.sidebar-toggle.aktif .garis:nth-child(1) { transform:translateY(6px) rotate(45deg); }
	.sidebar-toggle.aktif .garis:nth-child(2) { opacity:0; transform:scaleX(.4); }
	.sidebar-toggle.aktif .garis:nth-child(3) { transform:translateY(-6px) rotate(-45deg); }
	.topbar-actions { position:relative; display:flex; align-items:center; gap:8px; flex-shrink:0; }
	.notif-area { position:relative; }
	.notif-trigger { position:relative; display:grid; place-items:center; width:36px; height:36px; padding:0; border:1px solid transparent; background:transparent; color:#28483a; cursor:pointer; transition:background .15s,border-color .15s; }
	.notif-trigger:hover,.notif-trigger[aria-expanded='true'] { border-color:#bfe3cb; background:#effaf2; }
	.notif-trigger svg { display:block; width:20px; height:20px; }
	.notif-badge { position:absolute; top:0; right:-1px; display:grid; place-items:center; min-width:16px; height:16px; padding:0 4px; border-radius:999px; background:#c24459; color:#fff; font-size:9px; font-weight:750; line-height:1; box-shadow:0 0 0 2px var(--color-paper); }
	.notif-menu { position:absolute; top:calc(100% + 9px); right:0; z-index:85; width:min(360px, calc(100vw - 24px)); overflow:hidden; border:1px solid var(--color-line); border-radius:12px; background:var(--color-paper); box-shadow:0 12px 32px rgb(23 40 30 / .16); }
	.notif-head { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:10px 12px; border-bottom:1px solid var(--color-line); background:var(--color-cream); }
	.notif-head strong { color:var(--color-ink); font-size:12px; font-weight:700; }
	.notif-head button { border:0; background:transparent; color:var(--color-leaf); font-size:10px; font-weight:650; cursor:pointer; }
	.notif-list { max-height:min(360px, 60vh); overflow:auto; }
	.notif-item { display:flex; align-items:flex-start; gap:8px; padding:10px 12px; border-bottom:1px solid var(--color-line); color:inherit; text-decoration:none; cursor:pointer; }
	.notif-item:hover { background:var(--color-cream); }
	.notif-item:last-child { border-bottom:0; }
	.notif-dot { width:7px; height:7px; flex:0 0 auto; margin-top:5px; border-radius:50%; background:var(--color-line); }
	.notif-item.belum .notif-dot { background:#c24459; }
	.notif-copy { display:block; min-width:0; }
	.notif-copy strong { display:block; color:var(--color-ink); font-size:11.5px; font-weight:650; line-height:1.3; }
	.notif-copy p { margin:2px 0 0; color:var(--color-muted); font-size:10.5px; line-height:1.45; overflow-wrap:anywhere; }
	.notif-copy small { display:block; margin-top:3px; color:var(--color-muted); font-size:9.5px; opacity:.8; }
	.notif-kosong { margin:0; padding:24px 12px; color:var(--color-muted); text-align:center; font-size:11.5px; }
	.notif-foot { display:block; padding:9px 12px; border-top:1px solid var(--color-line); background:var(--color-cream); color:var(--color-leaf); text-align:center; font-size:11px; font-weight:650; text-decoration:none; }
	.notif-foot:hover { text-decoration:underline; }
	.account-area { position:relative; }
	.account-trigger { display:flex; align-items:center; gap:9px; padding:4px 7px 4px 4px; border:1px solid transparent; border-radius:0; background:transparent; text-align:left; cursor:pointer; transition:background .15s,border-color .15s; }
	.account-trigger:hover,.account-trigger[aria-expanded='true'] { border-color:#bfe3cb; background:#effaf2; }
	.avatar { display:grid; place-items:center; width:34px; height:34px; flex-shrink:0; border-radius:50%; background:var(--color-leaf); color:#fff; font-size:11px; font-weight:750; }
	.account-trigger .avatar { border:2px solid #ffffff; background:var(--color-leaf); color:#ffffff; box-shadow:0 2px 7px rgb(0 102 41 / .22); }
	/* Foto profil mengisi lingkaran avatar dengan outline hijau. */
	.avatar.foto { padding:0; overflow:hidden; border:2px solid var(--color-leaf); background:var(--color-cream); }
	.avatar.foto img { display:block; width:100%; height:100%; object-fit:cover; border-radius:50%; }
	.account-copy strong,.account-copy small { display:block; max-width:190px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
	.account-trigger .account-copy strong { color:#123c29; font-size:11px; font-weight: 600; }
	.account-trigger .account-copy small { margin-top:1px; color:#648072; font-size:9.5px; }
	.account-chevron { margin-left:3px; color:#517566; font-size:11px; }
	.account-menu { position:absolute; top:calc(100% + 9px); right:0; z-index:80; width:230px; padding:8px; border:1px solid var(--color-line); border-radius:12px; background:var(--color-paper); box-shadow:0 12px 32px rgb(23 40 30 / .13); }
	.account-menu-heading { display:flex; align-items:center; gap:9px; padding:7px; }
	.account-menu-heading strong,.account-menu-heading small { display:block; max-width:155px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
	.account-menu-heading strong { color:var(--color-ink); font-size:11px; font-weight: 600; }
	.account-menu-heading small { margin-top:2px; color:var(--color-muted); font-size:10px; }
	.menu-divider { height:1px; margin:5px 0; background:var(--color-line); }
	.role-switch { padding:2px 0 3px; }
	.role-switch-label { margin:2px 9px 5px; color:var(--color-muted); font-size:9px; font-weight:750; letter-spacing:.08em; text-transform:uppercase; }
	.role-option { display:flex; align-items:center; gap:8px; width:100%; padding:8px 9px; border:0; border-radius:8px; background:transparent; color:var(--color-ink); text-align:left; font-size:11.5px; cursor:pointer; }
	.role-option:hover { background:var(--color-cream); }
	.role-option.aktif { background:#e5f5e9; color:var(--color-leaf); font-weight:650; }
	.role-option:disabled { opacity:.65; cursor:default; }
	.role-check { display:grid; place-items:center; width:14px; height:14px; flex-shrink:0; color:var(--color-leaf); font-size:11px; }
	.role-loading { margin-left:auto; }
	.account-menu > button,.account-menu > a { display:flex; align-items:center; gap:9px; width:100%; padding:9px; border:0; border-radius:0; background:transparent; color:var(--color-ink); text-align:left; text-decoration:none; font-size:11.5px; cursor:pointer; }
	.account-menu > button:hover,.account-menu > a:hover { background:var(--color-cream); }
	.account-menu > .logout-item { color:#c24459; }
	.nav-progress { position:fixed; top:0; left:0; right:0; height:3px; z-index:200; overflow:hidden; pointer-events:none; }
	.nav-progress span { display:block; width:38%; height:100%; border-radius:0 999px 999px 0; background:linear-gradient(90deg, color-mix(in srgb, var(--color-leaf) 70%, white), var(--color-leaf)); animation:nav-progress-move 1s ease-in-out infinite; }
	@keyframes nav-progress-move { from { transform:translateX(-110%); } to { transform:translateX(290%); } }
	@media (prefers-reduced-motion: reduce) {
		.nav-progress span { width:100%; animation:none; opacity:.65; }
	}
	.workspace { position:relative; z-index:1; display:flex; flex:1; min-height:0; overflow:hidden; }
	.workspace-overlay { display:none; }
	.sidebar { width:var(--ds-sidebar-width, 228px); flex:0 0 var(--ds-sidebar-width, 228px); display:flex; flex-direction:column; height:100%; overflow-x:hidden; overflow-y:auto; padding:10px 12px 16px; background:#173d2b; border-right:1px solid rgb(15 48 31 / .18); color:#eef6ef; z-index:50; transition:width .2s ease,flex-basis .2s ease,padding .2s ease,border .2s ease; scrollbar-color:rgb(214 234 217 / .32) transparent; }
	.sidebar.tersembunyi { width:0; flex-basis:0; padding-left:0; padding-right:0; border-right:0; }
	.nav-group-toggle { display:flex; align-items:center; justify-content:space-between; width:100%; padding:11px 10px 8px; border:0; background:transparent; color:#a9c2ad; text-align:left; font-size:9.5px; font-weight:750; letter-spacing:.09em; text-transform:uppercase; cursor:pointer; }
	.nav-group-toggle:hover { color:#e7f5e9; }
	.nav-item { display:flex; align-items:center; gap:10px; margin-bottom:4px; padding:10px 11px; border-radius:10px; color:#e6efe7; text-decoration:none; font-size:12.5px; transition:background .15s,color .15s; }
	.nav-item:hover { background:rgb(255 255 255 / .085); color:#ffffff; }
	.nav-item.aktif { background:#16834a; color:#ffffff; font-weight:650; box-shadow:inset 3px 0 0 #9cdaa9; }
	.nav-item.segera { color:#9bb4a0; }
	.nav-label { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
	.nav-icon { display:grid; place-items:center; width:20px; flex-shrink:0; color:#a9c2ad; font-size:14px; }
	.nav-item.aktif .nav-icon { color:#ffffff; }
	.utama { flex:1; min-width:0; display:flex; flex-direction:column; height:100%; overflow:hidden; background:transparent; }
	.konten { width:100%; max-width:var(--ds-content-max, 1500px); margin:0 auto; padding:20px 0 24px var(--ds-page-gutter, 24px); flex:1; min-height:0; display:flex; overflow:hidden; }
	.halaman { width:100%; min-width:0; min-height:0; padding-right:var(--ds-page-gutter, 24px); overflow:auto; scrollbar-gutter:stable; }
	/* Halaman Periode & Kalender mengisi tepat satu layar tanpa scroll halaman;
	   kartu-kartu mengatur scroll internalnya sendiri. */
	.utama:has(> .konten > .halaman[data-halaman='tahun']) { overflow:hidden; }
	.halaman[data-halaman='tahun'] { display:flex; flex-direction:column; min-height:0; overflow:hidden; scrollbar-gutter:auto; }
	@media (max-width:1023px) {
		.utama:has(> .konten > .halaman[data-halaman='tahun']) { overflow-y:auto; }
		.utama:has(> .konten > .halaman[data-halaman='tahun']) > .konten { flex:0 0 auto; min-height:auto; overflow:visible; }
		.halaman[data-halaman='tahun'] { display:block; overflow:visible; }
	}
	.halaman:has(> :global(section > .overflow-x-auto > table)),
	.halaman:has(> :global(section.overflow-x-auto > table)) { display:flex; flex-direction:column; }
	.halaman:has(> :global(section > .overflow-x-auto > table)) > :global(:not(section:has(> .overflow-x-auto > table))),
	.halaman:has(> :global(section.overflow-x-auto > table)) > :global(:not(section.overflow-x-auto:has(> table))) { flex-shrink:0; }
	/* Kartu tabel mengikuti tinggi isinya; halaman yang memegang scroll bila isinya panjang. */
	.halaman > :global(section:has(> .overflow-x-auto > table)) { display:flex; flex-direction:column; flex:0 0 auto; min-height:0; overflow:hidden; }
	.halaman > :global(section > .overflow-x-auto:has(> table)) { flex:0 0 auto; min-height:0; overflow:auto; }
	.halaman > :global(section.overflow-x-auto:has(> table)) { flex:0 0 auto; min-height:0; overflow:auto; }
	.halaman > :global(section > .overflow-x-auto > table > thead th),
	.halaman > :global(section.overflow-x-auto > table > thead th) { position:sticky; top:0; z-index:1; background:var(--color-cream); }
	.halaman[data-halaman='rubrik'] { display:flex; flex-direction:column; }
	.halaman[data-halaman='rubrik'] > :global(:not(section.space-y-4)) { flex-shrink:0; }
	.halaman[data-halaman='rubrik'] > :global(section.space-y-4) { flex:0 0 auto; min-height:0; overflow:visible; }
	.halaman[data-halaman='uhq'] :global(.overflow-x-auto:has(> table)) { overflow:auto; }
	.halaman[data-halaman='uhq'] :global(.overflow-x-auto > table > thead th) { position:sticky; top:0; z-index:1; background:var(--color-cream); }
	.halaman[data-halaman='setoran']:has(> :global(section.initial-data)) { display:flex; flex-direction:column; }
	.halaman[data-halaman='setoran'] > :global(section.initial-data) { flex:0 0 auto; min-height:0; display:flex; flex-direction:column; }
	.halaman[data-halaman='setoran'] > :global(section.initial-data > .space-y-3) { min-height:0; overflow:visible; }
	/* Pantau Input: kartu-kartu mengisi tepat satu layar; tabel menggulir di dalam kartunya. */
	.halaman[data-halaman='pantau'] { display:flex; flex-direction:column; min-height:0; overflow:hidden; scrollbar-gutter:auto; }
	.halaman[data-halaman='pantau'] > :global(:not(.pantau-cards)) { flex:0 0 auto; }
	.halaman[data-halaman='pantau'] > :global(.pantau-cards) { flex:1 1 auto; min-height:0; }
	@media (max-width:1023px) {
		.halaman[data-halaman='pantau'] { display:block; overflow:auto; }
		.halaman[data-halaman='pantau'] > :global(.pantau-cards) { display:block; }
	}
	/* Rekap BMTK: halaman mengisi tepat satu layar; kartu tabel menyesuaikan tinggi isinya. */
	.halaman[data-halaman='rekap'] { display:flex; flex-direction:column; min-height:0; overflow:hidden; scrollbar-gutter:auto; }
	.halaman[data-halaman='rekap'] > :global(:not(.rekap-layout)) { flex:0 0 auto; }
	.halaman[data-halaman='rekap'] > :global(.rekap-layout) { flex:1 1 auto; min-height:0; }
	@media (max-width:1023px) {
		.halaman[data-halaman='rekap'] { display:block; overflow:auto; scrollbar-gutter:stable; }
		.halaman[data-halaman='rekap'] > :global(.rekap-layout) { display:block; }
	}
	/* Pengaturan: halaman mengisi tepat satu layar; daftar wilayah menggulir di dalam kartunya. */
	.halaman[data-halaman='pengaturan'] { display:flex; flex-direction:column; min-height:0; overflow:hidden; scrollbar-gutter:auto; }
	.halaman[data-halaman='pengaturan'] > :global(:not(.pengaturan-layout)) { flex:0 0 auto; }
	.halaman[data-halaman='pengaturan'] > :global(.pengaturan-layout) { flex:1 1 auto; min-height:0; }
	@media (max-width:1023px) {
		.halaman[data-halaman='pengaturan'] { display:block; overflow:auto; scrollbar-gutter:stable; }
		.halaman[data-halaman='pengaturan'] > :global(.pengaturan-layout) { display:block; }
	}
	/* Hak Akses: kartu matriks mengisi tepat satu layar; area matriks menggulir sendiri. */
	.halaman[data-halaman='hak-akses'] { display:flex; flex-direction:column; min-height:0; overflow:hidden; scrollbar-gutter:auto; }
	.halaman[data-halaman='hak-akses'] > :global(:not(.hak-layout)) { flex:0 0 auto; }
	.halaman[data-halaman='hak-akses'] > :global(.hak-layout) { flex:1 1 auto; min-height:0; }
	@media (max-width:1023px) {
		.halaman[data-halaman='hak-akses'] { display:block; overflow:auto; scrollbar-gutter:stable; }
		.halaman[data-halaman='hak-akses'] > :global(.hak-layout) { display:block; }
		.halaman[data-halaman='hak-akses'] :global(.hak-card) { min-height:420px; }
	}
	/* Log Perubahan: halaman tidak ikut menggulir; daftar log menggulir di dalam tabel. */
	.halaman[data-halaman='log-perubahan'] { display:flex; flex-direction:column; min-height:0; overflow:hidden; scrollbar-gutter:auto; }
	.halaman[data-halaman='log-perubahan'] > :global(:not(.log-layout)) { flex:0 0 auto; }
	.halaman[data-halaman='log-perubahan'] > :global(.log-layout) { flex:1 1 auto; min-height:0; }
	@media (max-width:1023px) {
		.halaman[data-halaman='log-perubahan'] { display:block; overflow:auto; scrollbar-gutter:stable; }
		.halaman[data-halaman='log-perubahan'] > :global(.log-layout) { display:block; }
		.halaman[data-halaman='log-perubahan'] :global(.log-card) { min-height:420px; }
	}
	:global(html[data-tema='gelap']) .shell { background:linear-gradient(135deg, #111b15 0%, #1c3325 48%, #10251a 100%); }
	:global(html[data-tema='gelap']) .shell::before {
		background:
			radial-gradient(ellipse at 14% 20%, rgb(191 174 124 / .08) 0%, transparent 38%),
			radial-gradient(ellipse at 84% 76%, rgb(107 151 107 / .17) 0%, transparent 43%),
			radial-gradient(ellipse at 58% 0%, rgb(210 222 190 / .05) 0%, transparent 42%);
	}
	:global(html[data-tema='gelap']) .topbar { background:#0e1d16; border-bottom-color:#1d392b; box-shadow:0 2px 10px rgb(0 0 0 / .3); }
	:global(html[data-tema='gelap']) .brand-copy strong { color:#e8f7ed; }
	:global(html[data-tema='gelap']) .brand-copy small { color:#9cb9a9; }
 	:global(html[data-tema='gelap']) .sidebar-toggle .garis { background:var(--color-leaf); }
	:global(html[data-tema='gelap']) .account-trigger .account-copy strong { color:#eefaf2; }
	:global(html[data-tema='gelap']) .account-trigger .account-copy small { color:#9cb9a9; }
	:global(html[data-tema='gelap']) .account-chevron { color:#9cb9a9; }
	:global(html[data-tema='gelap']) .account-trigger:hover,
	:global(html[data-tema='gelap']) .account-trigger[aria-expanded='true'] { border-color:#2b5540; background:#16302430; }
	:global(html[data-tema='gelap']) .sidebar { background:#0d2117; border-right-color:#203a2b; }
	:global(html[data-tema='gelap']) .nav-item.aktif { background:#1b6d3e; color:#f2fbf4; box-shadow:inset 3px 0 0 #72bf87; }
	:global(html[data-tema='gelap']) .nav-item.aktif .nav-icon { color:#009933; }
	:global(html[data-tema='gelap']) .notif-trigger { color:#cfe5d6; }
	:global(html[data-tema='gelap']) .notif-trigger:hover,
	:global(html[data-tema='gelap']) .notif-trigger[aria-expanded='true'] { border-color:#2b5540; background:#16302430; }
	:global(html[data-tema='gelap']) .notif-menu { border-color:var(--color-line); background:var(--color-paper); }
	:global(html[data-tema='gelap']) .notif-badge { box-shadow:0 0 0 2px #0e1d16; }
	:global(html[data-tema='gelap']) .account-menu { border-color:var(--color-line); background:var(--color-paper); }
	:global(html[data-tema='gelap']) .account-menu > button:hover,
	:global(html[data-tema='gelap']) .account-menu > a:hover { background:var(--color-cream); }
	/* Tablet portrait dan HP memakai drawer agar area konten tidak terpotong sidebar. */
	@media (max-width:1023px) {
		.sidebar { position:fixed; top:var(--ds-topbar-height, 64px); bottom:0; left:0; width:min(280px,86vw); max-width:280px; height:auto; padding:10px 12px 14px; transform:translateX(-105%); transition:transform .2s ease; box-shadow:8px 0 28px rgb(20 35 27 / .08); overscroll-behavior:contain; }
		.sidebar.tersembunyi { width:min(280px,86vw); max-width:280px; padding:10px 12px 14px; border-right:1px solid var(--color-line); }
		.sidebar.buka { transform:translateX(0); }
		.workspace-overlay { position:fixed; inset:var(--ds-topbar-height, 64px) 0 0; z-index:45; display:block; border:0; background:rgb(10 25 17 / .25); }
	}
	@media (max-width:767px) {
		.topbar { height:var(--ds-topbar-height-mobile, 58px); padding:0 12px; }
		.brand-area { gap:8px; }
		.brand-link { gap:7px; }
		.brand-logo { width:39px; height:39px; }
		.brand-logo img { width:37px; height:37px; }
		.brand-copy strong { font-size:15px; }
		.brand-copy small { font-size:7.5px; line-height:1.22; }
		.account-copy { display:none; }
		.topbar-actions { gap:2px; }
		.notif-trigger { width:33px; height:33px; }
		.notif-menu { position:fixed; top:calc(var(--ds-topbar-height-mobile, 58px) + 8px); right:12px; left:12px; width:auto; max-width:none; }
		.notif-list { max-height:min(52vh, 380px); }
		.sidebar { top:var(--ds-topbar-height-mobile, 58px); }
		.workspace-overlay { inset:var(--ds-topbar-height-mobile, 58px) 0 0; }
		.account-menu { width:min(230px, calc(100vw - 24px)); }
		.konten { padding:14px 0 16px var(--ds-page-gutter-mobile, 16px); }
		.halaman { padding-right:var(--ds-page-gutter-mobile, 16px); }
	}
	@media (max-width:380px) {
		.topbar { gap:6px; }
		.brand-area { gap:5px; }
		.brand-link { gap:5px; }
		.brand-logo { width:34px; height:34px; }
		.brand-logo img { width:32px; height:32px; }
		.brand-copy strong { font-size:14px; }
		.brand-copy small { font-size:6.8px; }
		.notif-trigger { width:31px; height:31px; }
		.account-trigger { padding:2px; }
	}
</style>
