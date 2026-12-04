<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';

	let { user, children }: { user: { id: number; nama: string; username: string; peran: string[] }; children: () => unknown } = $props();
	let sidebarOpen = $state(false);
	let search = $state('');
	let searchError = $state('');
	let errorMessage = $state('');
	let tema = $state<'terang' | 'gelap'>('terang');
	let openGroups = $state<string[]>(['Utama']);
	let previousPath = $state('');

	const groups = [
		{ title: 'Utama', items: [{ id: 'beranda', name: 'Beranda', href: '/app/beranda', icon: '⌂', roles: [] }] },
		{
			title: 'Data Master',
			items: [
				{ id: 'asatidz', name: 'Asatidz', href: '/app/asatidz', icon: 'أ', roles: ['admin', 'super_admin'] },
				{ id: 'santri', name: 'Santri', href: '/app/santri', icon: '◉', roles: ['admin', 'sekretaris', 'operator', 'super_admin'] },
				{ id: 'kelompok', name: "Kelompok Tasmi'", href: '/app/kelompok', icon: '▦', roles: ['admin', 'super_admin'] }
			]
		},
		{
			title: 'Kegiatan',
			items: [
				{ id: 'setoran', name: 'Setoran Harian', href: '/app/setoran', icon: '✎', roles: ['muhaffidh', 'operator', 'sekretaris', 'admin', 'super_admin'] },
				{ id: 'roling', name: 'Roling', href: '/app/roling', icon: '↗', roles: ['mursyid', 'admin', 'super_admin'] },
				{ id: 'rekap', name: 'Rekap BMTK', href: '/app/rekap', icon: '◉', roles: [] },
				{ id: 'alihkan', name: 'Alihkan', href: '/app/alihkan', icon: '⇄', roles: ['admin', 'sekretaris', 'super_admin'] }
			]
		},
		{
			title: 'Pengaturan',
			items: [
				{ id: 'pengaturan', name: 'Pengaturan', href: '/app/pengaturan', icon: '⚑', roles: ['admin', 'super_admin'] },
				{ id: 'akun', name: 'Akun Saya', href: '/app/akun', icon: '☺', roles: [] },
				{ id: 'tahun', name: 'Kalender Pendidikan', href: '/app/tahun', icon: '▤', roles: ['admin', 'sekretaris', 'super_admin'] },
				{ id: 'koreksi', name: 'Koreksi Posisi', href: '/app/koreksi', icon: '⇄', roles: [] }
			]
		},
		{
			title: 'UHQ',
			items: [
				{ id: 'uhq', name: 'UHQ', href: '/app/uhq', icon: '❖', roles: ['sekretaris', 'operator', 'admin', 'super_admin'] },
				{ id: 'uhq-nonformal', name: 'UHQ Non-Formal', href: '/app/uhq-nonformal', icon: '❖', roles: ['sekretaris', 'admin', 'super_admin'] },
				{ id: 'target-uhq', name: 'Target UHQ', href: '/app/target-uhq', icon: '✓', roles: ['sekretaris', 'admin', 'super_admin'] },
				{ id: 'hasil-uhq', name: 'Hasil UHQ', href: '/app/hasil-uhq', icon: '▣', roles: ['sekretaris', 'admin', 'super_admin'] }
			]
		},
		{
			title: 'Raport Ketahfidhan',
			items: [
				{ id: 'rubrik', name: 'Rubrik Mid', href: '/app/rubrik', icon: '☑', roles: ['muhaffidh', 'admin', 'sekretaris', 'super_admin'] },
				{ id: 'target', name: 'Target Santri', href: '/app/target', icon: '✓', roles: ['admin', 'sekretaris', 'super_admin'] },
				{ id: 'hasil', name: 'Hasil & Raport', href: '/app/hasil', icon: '▣', roles: ['admin', 'sekretaris', 'super_admin', 'mudir'] },
				{ id: 'evaluasi', name: 'Evaluasi', href: '/app/evaluasi', icon: '∿', roles: [] }
			]
		}
	];

	const can = (roles: string[]) => !roles.length || roles.some((role) => user.peran.includes(role) || (role === 'mudir' && user.peran.some((item) => item.startsWith('mudir'))));
	const visibleGroups = $derived(groups.map((group) => ({ ...group, items: group.items.filter((item) => can(item.roles)) })).filter((group) => group.items.length));
	const firstName = $derived(String(user.nama || '').trim().split(/\s+/)[0] || user.username);
	const tanggal = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' }).format(new Date());

	$effect(() => {
		const pathname = page.url.pathname;
		if (pathname === previousPath) return;
		previousPath = pathname;
		const activeGroup = groups.find((group) => group.items.some((item) => item.href === pathname))?.title;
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
	});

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
		openGroups = openGroups.includes(groupTitle) ? openGroups.filter((item) => item !== groupTitle) : [...openGroups, groupTitle];
	}

	function cariMenu(event: SubmitEvent) {
		event.preventDefault();
		const query = search.trim().toLowerCase();
		if (!query) return;
		const match = groups.flatMap((group) => group.items).find((item) => can(item.roles) && item.name.toLowerCase().includes(query));
		if (!match) {
			searchError = 'Menu tidak ditemukan.';
			return;
		}
		searchError = '';
		search = '';
		sidebarOpen = false;
		void goto(match.href);
	}

	async function keluar() {
		errorMessage = '';
		try {
			await api('/auth/logout', { method: 'POST', body: {} });
			await goto('/login');
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Gagal keluar.';
		}
	}
</script>

<div class="min-h-screen bg-sand md:flex md:gap-4 md:p-4 xl:mx-auto xl:max-w-[1500px]">
	{#if sidebarOpen}<button aria-label="Tutup navigasi" class="fixed inset-0 z-40 bg-forest/40 md:hidden" onclick={() => sidebarOpen = false}></button>{/if}
	<aside class={`fixed inset-y-0 left-0 z-50 flex w-[220px] flex-col overflow-y-auto rounded-r-[18px] border border-line/60 bg-white py-4 text-ink shadow-[0_8px_30px_#1e2d2314] transition-transform md:sticky md:top-4 md:h-[calc(100vh-2rem)] md:translate-x-0 md:rounded-[22px] ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
		<div class="border-b border-line px-4 pb-3.5 pt-1">
			<div class="flex items-center gap-2.5">
				<span class="inline-flex shrink-0 bg-white p-1"><img src="/logo-kufi.png" alt="" class="h-[34px] w-[34px] object-cover" /></span>
				<div class="flex min-w-0 flex-col gap-0.5"><strong class="block truncate text-[12.5px] font-extrabold leading-tight tracking-[-.01em]">Sistem Ketahfidhan</strong><small class="truncate text-[9.5px] leading-tight text-muted">Ma'had Tahfidh Al-Qur'an</small></div>
			</div>
			<form onsubmit={cariMenu} class="mt-3 flex items-center rounded-lg border border-line bg-cream py-1 pl-3 pr-1 lg:hidden">
				<input bind:value={search} oninput={() => searchError = ''} placeholder="Cari menu…" aria-label="Cari menu" class="min-w-0 flex-1 border-0 bg-transparent text-xs text-ink outline-none placeholder:text-muted" />
				<button type="submit" aria-label="Cari" class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-leaf text-xs text-white">⌕</button>
			</form>
		</div>
		<nav class="flex-1 px-2.5 py-2">
			{#each visibleGroups as group}
				<section class="mb-1.5">
					<button type="button" aria-expanded={openGroups.includes(group.title)} onclick={() => toggleGroup(group.title)} class="flex w-full items-center justify-between px-2 py-1.5 text-left text-[10px] font-extrabold uppercase tracking-[.07em] text-muted hover:text-leaf">
						<span>{group.title}</span><span aria-hidden="true" class="text-[11px] opacity-70">{openGroups.includes(group.title) ? '▾' : '▸'}</span>
					</button>
					{#if openGroups.includes(group.title)}
						<div>
							{#each group.items as item}
								<a href={item.href} aria-current={page.url.pathname === item.href ? 'page' : undefined} onclick={() => sidebarOpen = false} class={`mb-0.5 flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] transition ${page.url.pathname === item.href ? 'bg-leaf font-bold text-white' : 'text-ink hover:bg-cream hover:text-leaf'}`}>
									<span class="w-[18px] text-center text-[15px] opacity-90">{item.icon}</span><span>{item.name}</span>
								</a>
							{/each}
						</div>
					{/if}
				</section>
			{/each}
		</nav>
		<div class="flex items-center gap-2.5 border-t border-line px-3 py-2.5">
			<div class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-leaf text-sm font-extrabold text-white">{user.nama?.[0] || '?'}</div>
			<div class="min-w-0 flex-1"><p class="truncate text-xs font-bold">{user.nama}</p><p class="truncate text-[10px] text-muted">{user.peran.join(', ')}</p></div>
		</div>
	</aside>

	<div class="flex min-h-[calc(100vh-2rem)] min-w-0 flex-1 flex-col">
		<header class="sticky top-0 z-20 flex flex-wrap items-center gap-3 bg-sand/95 px-4 py-3.5 backdrop-blur lg:gap-4 lg:px-5">
			<button aria-label="Buka navigasi" onclick={() => sidebarOpen = true} class="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-white text-base text-ink md:hidden">☰</button>
			<div class="min-w-0 flex-1">
				<h1 class="truncate text-xl font-semibold tracking-[-.02em] text-ink">Hello, {firstName}!</h1>
				<p class="mt-0.5 truncate text-xs text-muted">Jelajahi informasi dan aktivitas ketahfidhan Anda · {tanggal}</p>
			</div>
			<form onsubmit={cariMenu} class="hidden items-center rounded-full border border-line bg-white py-1 pl-4 pr-1 lg:flex">
				<input bind:value={search} oninput={() => searchError = ''} placeholder="Cari menu…" aria-label="Cari menu" class="w-44 min-w-0 border-0 bg-transparent text-xs text-ink outline-none placeholder:text-muted" />
				<button type="submit" aria-label="Cari" class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-leaf text-white">⌕</button>
			</form>
			<div class="flex shrink-0 items-center gap-2">
				<button aria-label={tema === 'gelap' ? 'Ubah ke tema terang' : 'Ubah ke tema gelap'} onclick={toggleTheme} class="rounded-lg border border-line bg-cream px-2.5 py-1.5 text-xs font-bold text-ink transition hover:bg-krim">{tema === 'gelap' ? '☀ Terang' : '☾ Gelap'}</button>
				<button onclick={keluar} class="rounded-lg border border-line bg-cream px-2.5 py-1.5 text-xs font-bold text-ink transition hover:bg-krim">Keluar</button>
			</div>
		</header>
		{#if searchError}<p role="alert" class="mx-4 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 lg:mx-5">{searchError}</p>{/if}
		{#if errorMessage}<p role="alert" class="mx-4 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 lg:mx-5">{errorMessage}</p>{/if}
		<main class="min-w-0 flex-1 px-4 pb-6 lg:px-5">
			{@render children()}
		</main>
	</div>
</div>
