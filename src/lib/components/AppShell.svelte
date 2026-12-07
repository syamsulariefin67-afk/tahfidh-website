<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';

	let { user, children }: { user: { id: number; nama: string; username: string; peran: string[] }; children: () => unknown } = $props();
	let sidebarOpen = $state(false);
	let errorMessage = $state('');
	let tema = $state<'terang' | 'gelap'>('terang');
	let openGroups = $state<string[]>(['Utama']);
	let previousPath = $state('');

	const groups = [
		{ title: 'Utama', items: [{ id: 'beranda', name: 'Beranda', href: '/app/beranda', icon: '⌂', roles: [] }] },
		{
			title: 'Data Master',
			items: [
				{ id: 'pengguna', name: 'Pengguna', href: '/app/pengguna', icon: 'أ', roles: ['admin', 'super_admin'] },
				{ id: 'santri', name: 'Santri', href: '/app/santri', icon: '◎', roles: ['admin', 'sekretaris', 'operator', 'super_admin'] },
				{ id: 'kelompok', name: "Kelompok Tasmi'", href: '/app/kelompok', icon: '▦', roles: ['admin', 'super_admin'] }
			]
		},
		{
			title: 'Kegiatan',
			items: [
				{ id: 'setoran', name: 'Setoran Harian', href: '/app/setoran', icon: '✎', roles: ['muhaffidh', 'operator', 'sekretaris', 'admin', 'super_admin'] },
				{ id: 'roling', name: 'Roling Mursyid', href: '/app/roling', icon: '↗', roles: ['mursyid', 'admin', 'super_admin'] },
				{ id: 'pantau', name: 'Pantau Input', href: '/app/pantau', icon: '◷', roles: ['admin', 'sekretaris', 'super_admin'] },
				{ id: 'rekap', name: 'Rekap BMTK', href: '/app/rekap', icon: '◉', roles: [] },
				{ id: 'alihkan', name: 'Alihkan', href: '/app/alihkan', icon: '⇄', roles: ['admin', 'sekretaris', 'super_admin'] }
			]
		},
		{
			title: 'Pengaturan',
			items: [
				{ id: 'pengaturan', name: 'Pengaturan', href: '/app/pengaturan', icon: '⚑', roles: ['admin', 'super_admin'] },
				{ id: 'akun', name: 'Akun Saya', href: '/app/akun', icon: '☺', roles: [] },
				{ id: 'tahun', name: 'Periode & Kalender', href: '/app/tahun', icon: '▤', roles: ['admin', 'sekretaris', 'super_admin'] },
				{ id: 'tutup-mid', name: 'Tutup Mid', href: '/app/tutup-mid', icon: '▣', roles: ['muhaffidh', 'admin', 'super_admin'] },
				{ id: 'koreksi', name: 'Koreksi Posisi', href: '/app/koreksi', icon: '⇄', roles: [] },
				{ id: 'diagnosa', name: 'Diagnosa', href: '/app/diagnosa', icon: '⌕', roles: ['admin', 'super_admin'] }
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
				{ id: 'hasil', name: 'Hasil Periode', href: '/app/hasil', icon: '▣', roles: ['admin', 'sekretaris', 'super_admin', 'mudir'] },
				{ id: 'raport', name: 'Raport Ketahfidhan', href: '/app/raport', icon: '▤', roles: ['admin', 'sekretaris', 'super_admin', 'mudir'] },
				{ id: 'evaluasi', name: 'Evaluasi', href: '/app/evaluasi', icon: '∿', roles: [] }
			]
		}
	];

	const can = (roles: string[]) => !roles.length || roles.some((role) => user.peran.includes(role) || (role === 'mudir' && user.peran.some((item) => item.startsWith('mudir'))));
	const visibleGroups = $derived(groups.map((group) => ({ ...group, items: group.items.filter((item) => can(item.roles)) })).filter((group) => group.items.length));
	const activeGroup = $derived(visibleGroups.find((group) => group.items.some((item) => item.href === page.url.pathname)));
	const activeTitle = $derived(activeGroup?.items.find((item) => item.href === page.url.pathname)?.name || 'Beranda');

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
		openGroups = openGroups.includes(groupTitle) ? [] : [groupTitle];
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

<div class="shell">
	{#if sidebarOpen}<button aria-label="Tutup navigasi" class="fixed inset-0 z-40 bg-forest/40 md:hidden" onclick={() => sidebarOpen = false}></button>{/if}
	<aside class={`sidebar ${sidebarOpen ? 'buka' : ''}`}>
		<div class="border-b border-line px-4 pb-3.5 pt-1">
			<div class="flex items-center gap-2.5">
				<span class="inline-flex shrink-0 bg-white p-1"><img src="/logo-kufi.png" alt="" class="h-[34px] w-[34px] object-cover" /></span>
				<div class="flex min-w-0 flex-col gap-0.5"><strong class="block truncate text-[12.5px] font-extrabold leading-tight tracking-[-.01em]">Sistem Ketahfidhan</strong><small class="truncate text-[9.5px] leading-tight text-muted">Ma'had Tahfidh Al-Qur'an</small></div>
			</div>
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

	<div class="utama">
		<header class="topbar">
			<button aria-label="Buka navigasi" onclick={() => sidebarOpen = true} class="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-white text-base text-ink md:hidden">☰</button>
			<div class="min-w-0 flex-1">
				<h1 class="top-title">{user.nama || user.username}</h1>
				<p class="top-subtitle">{activeTitle} · {activeGroup?.title || 'Sistem Ketahfidhan'}</p>
			</div>
			<div class="flex shrink-0 items-center gap-2">
				<button aria-label={tema === 'gelap' ? 'Ubah ke tema terang' : 'Ubah ke tema gelap'} onclick={toggleTheme} class="rounded-lg border border-line bg-cream px-2.5 py-1.5 text-xs font-bold text-ink transition hover:bg-krim">{tema === 'gelap' ? '☀ Terang' : '☾ Gelap'}</button>
				<button onclick={keluar} class="rounded-lg border border-line bg-cream px-2.5 py-1.5 text-xs font-bold text-ink transition hover:bg-krim">Keluar</button>
			</div>
		</header>
		{#if errorMessage}<p role="alert" class="mx-4 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 lg:mx-5">{errorMessage}</p>{/if}
		<main class="konten">
			<div class="halaman" data-halaman={page.url.pathname.split('/').pop()}>
				{@render children()}
			</div>
		</main>
	</div>
</div>

<style>
	.shell { display:flex; height:100dvh; overflow:hidden; background:#f3f5f3; }
	.sidebar { width:238px; flex-shrink:0; display:flex; flex-direction:column; height:100%; overflow-y:auto; padding:14px 10px; background:var(--color-paper); border-right:1px solid #dfe5e0; color:var(--color-ink); z-index:50; }
	.sidebar :global(nav a[aria-current='page']) { background:#eaf2ed; border-left:2px solid #1f5c48; border-radius:5px; color:#1f5c48; font-weight:650; }
	.sidebar :global(nav a) { font-size:12.5px; border-radius:5px; }
	.sidebar :global(nav button) { font-size:9.5px; }
	.utama { flex:1; min-width:0; display:flex; flex-direction:column; height:100%; overflow:hidden; }
	.topbar { display:flex; align-items:center; gap:16px; flex-shrink:0; padding:12px 24px; background:#f3f5f3; border-bottom:1px solid #dfe5e0; }
	.top-title { font-size:18px; font-weight:650; letter-spacing:-.02em; }
	.top-subtitle { margin-top:2px; color:#68746d; font-size:11.5px; }
	.konten { width:100%; max-width:1600px; margin:0 auto; padding:16px 24px 20px; flex:1; min-height:0; display:flex; overflow:hidden; }
	.halaman { width:100%; min-width:0; min-height:0; overflow:auto; }
	.halaman:has(> :global(.people-page)) { overflow:hidden; }
	.halaman:has(> :global(section > .overflow-x-auto > table)),
	.halaman:has(> :global(section.overflow-x-auto > table)) { display:flex; flex-direction:column; }
	.halaman:has(> :global(section > .overflow-x-auto > table)) > :global(:not(section:has(> .overflow-x-auto > table))),
	.halaman:has(> :global(section.overflow-x-auto > table)) > :global(:not(section.overflow-x-auto:has(> table))) { flex-shrink:0; }
	.halaman > :global(section:has(> .overflow-x-auto > table)) { display:flex; flex-direction:column; flex:1 1 0; min-height:160px; overflow:hidden; }
	.halaman > :global(section > .overflow-x-auto:has(> table)) { flex:1 1 auto; min-height:0; overflow:auto; }
	.halaman > :global(section.overflow-x-auto:has(> table)) { flex:1 1 0; min-height:160px; overflow:auto; }
	.halaman > :global(section > .overflow-x-auto > table > thead th),
	.halaman > :global(section.overflow-x-auto > table > thead th) { position:sticky; top:0; z-index:1; background:var(--color-cream); }
	.halaman[data-halaman='rubrik'] { display:flex; flex-direction:column; }
	.halaman[data-halaman='rubrik'] > :global(:not(section.space-y-4)) { flex-shrink:0; }
	.halaman[data-halaman='rubrik'] > :global(section.space-y-4) { flex:1; min-height:0; overflow:auto; }
	.halaman[data-halaman='kelompok'] > :global(section.daftar-kelompok) { max-height:45dvh; overflow:auto; }
	.halaman[data-halaman='uhq'] :global(.overflow-x-auto:has(> table)) { max-height:40dvh; overflow:auto; }
	.halaman[data-halaman='uhq'] :global(.overflow-x-auto > table > thead th) { position:sticky; top:0; z-index:1; background:var(--color-cream); }
	.halaman[data-halaman='setoran']:has(> :global(section.initial-data)) { display:flex; flex-direction:column; }
	.halaman[data-halaman='setoran'] > :global(section.initial-data) { flex:1; min-height:160px; display:flex; flex-direction:column; }
	.halaman[data-halaman='setoran'] > :global(section.initial-data > .space-y-3) { min-height:0; overflow:auto; }
	:global(html[data-tema='gelap']) .shell, :global(html[data-tema='gelap']) .topbar { background:#0d1411; }
	@media (max-width:767px) { .sidebar { position:fixed; inset:0 auto 0 0; transform:translateX(-100%); transition:transform .2s; } .sidebar.buka { transform:translateX(0); } .topbar { padding:12px 16px; } .konten { padding:14px 16px; } }
</style>
