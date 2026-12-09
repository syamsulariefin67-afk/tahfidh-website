<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { BARIS_PER_HALAMAN, paginasiDinamis } from '#lib/actions/paginasi.js';
	import { batasTahunAktif } from '#lib/tahun-ajaran.js';
	import Button from '../ui/Button.svelte';
	import StatusBadge from '../ui/StatusBadge.svelte';
	import DateField from '../ui/DateField.svelte';
	import GroupPicker from '../ui/GroupPicker.svelte';
	import { formatTanggal, formatTanggalSingkat, hariIniJakarta } from '#lib/tanggal.js';
	let { user }: { user: { orang_id: string; peran: string[] } } = $props();

	const today = hariIniJakarta();
	const sessionOrder = ['pagi', 'sore', 'malam'];
	const sessionNames: Record<string, string> = { pagi: 'Pagi', sore: 'Sore', malam: 'Malam' };
	const attendance = ['H', 'A', 'I', 'S'];

	let rows = $state<any[]>([]);
	let page = $state(1);
	let pageSize = $state(BARIS_PER_HALAMAN);
	const pageRows = $derived(rows.slice((page - 1) * pageSize, page * pageSize));
	const pageCount = $derived(Math.max(1, Math.ceil(rows.length / pageSize)));
	let groups = $state<any[]>([]);
	let groupId = $state('');
	let date = $state(today);
	let calendar = $state<any>(null);
	let sessionConfig = $state<any>(null);
	let initialValues = $state<Record<string, any>>({});
	let saving = $state('');
	let loading = $state(true);
	let errorMessage = $state('');
	let notice = $state('');
	let transfers = $state<any[]>([]);
	let batasTanggal = $state<{ min: string; max: string } | null>(null);
	let editRequests = $state<any[]>([]);
	let editDialogOpen = $state(false);
	let editReason = $state('');
	let editSaving = $state(false);
	let requestBusy = $state<string | number>('');
	const mayChooseGroup = $derived(user.peran.some((role) => ['super_admin', 'admin', 'sekretaris'].includes(role)));
	const ownGroupOnly = $derived(user.peran.includes('muhaffidh') && !mayChooseGroup);
	const bebasTanggal = $derived(user.peran.some((role) => ['super_admin', 'admin', 'sekretaris', 'operator'].includes(role)));
	const canApproveEdit = $derived(user.peran.some((role) => ['super_admin', 'admin'].includes(role)));
	const activeTransfer = $derived(transfers.find((item) => String(item.kelompok_id) === String(groupId) && item.status === 'Aktif' && item.mulai <= date && item.selesai >= date));
	const kelompokAktif = $derived(groups.find((group) => String(group.id) === String(groupId)) || null);
	const isKhotiminGroup = $derived(
		String(kelompokAktif?.program || '').toLowerCase() === 'khotimin' ||
		String(kelompokAktif?.jenis || '').toLowerCase() === 'khotimin'
	);
	const needsEditPermission = $derived(!bebasTanggal && date !== today);
	const izinEdit = $derived(editRequests.find((row) => String(row.kelompok_id) === String(groupId) && row.tanggal === date && row.status === 'disetujui') || null);
	const permintaanMenunggu = $derived(editRequests.find((row) => String(row.kelompok_id) === String(groupId) && row.tanggal === date && row.status === 'diajukan') || null);
	const permintaanDitolak = $derived(editRequests.find((row) => String(row.kelompok_id) === String(groupId) && row.tanggal === date && row.status === 'ditolak') || null);
	const dateLocked = $derived(needsEditPermission && !izinEdit);
	const pendingRequests = $derived(editRequests.filter((row) => row.status === 'diajukan'));
	const ownEditRequests = $derived(editRequests.filter((row) => !canApproveEdit).slice(0, 6));
	const activeSessions = $derived((sessionConfig?.katalog || []).filter((item: any) => Boolean(item.aktif)).sort((a: any, b: any) => a.urutan - b.urutan));
	const availableSessions = $derived(activeSessions.filter((item: any) => Number(calendar?.efektif) === 1 && Number(calendar?.[`sesi_${item.id}`])));
	const incompleteStudents = $derived(isKhotiminGroup ? [] : rows.filter((row) => !Number(row.posisi_kini_k) || !Number(row.roling_posisi)));
	const missingAttendance = $derived(rows.flatMap((row) => availableSessions.filter((s: any) => !attendance.includes(row[`hadir_${s.id}`])).map((s: any) => `${row.nama} (${namaSesi(s.id)})`)));

	onMount(() => { void init(); });

	async function init() {
		loading = true; errorMessage = '';
		try {
			void batasTahunAktif().then((batas) => { batasTanggal = batas; });
			[groups, transfers] = await Promise.all([api('/master/kelompok'), api('/master/alihan').catch(() => [])]);
			await muatPermintaanEdit();
			if (ownGroupOnly) groupId = String(groups.find((group) => String(group.muhaffidh_id) === String(user.orang_id) && Number(group.aktif) !== 0)?.id || '');
			if (groupId) await muatSetoran();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Kelompok belum dapat dimuat.'; }
		finally { loading = false; }
	}

	async function muatSetoran() {
		if (!date || !groupId) { rows = []; return; }
		loading = true; errorMessage = '';
		try {
			const result = await api(`/operasional/setoran?tanggal=${encodeURIComponent(date)}&kelompok=${encodeURIComponent(groupId)}`);
			rows = (result.santri || []).map((row: any) => {
				const next = { ...row };
				const khotimin = String(next.program_kelompok || '').toLowerCase() === 'khotimin' || String(next.jenis_kelompok || '').toLowerCase() === 'khotimin';
				for (const sesi of sessionOrder) {
					if (!Number(row[`absen_${sesi}`])) next[`hadir_${sesi}`] = '';
					next[`ziyadah_${sesi}`] = khotimin ? 0 : Number(row[`ziyadah_${sesi}`] || 0);
					next[`murajaah_${sesi}`] = row[`murajaah_${sesi}`] || '';
				}
				return next;
			});
			page = 1; calendar = result.kalender; sessionConfig = result.config;
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Data setoran belum dapat dimuat.'; }
		finally { loading = false; }
	}

	async function muatPermintaanEdit() {
		try { editRequests = await api('/operasional/permintaan-edit'); }
		catch { editRequests = []; }
	}

	function bukaAjukanEdit() {
		editReason = '';
		editDialogOpen = true;
	}

	async function kirimAjukanEdit(event: SubmitEvent) {
		event.preventDefault();
		if (editSaving || !editReason.trim()) return;
		editSaving = true;
		errorMessage = '';
		try {
			await api('/operasional/permintaan-edit', { method: 'POST', body: { tanggal: date, kelompok_id: groupId, alasan: editReason.trim() } });
			editDialogOpen = false;
			notice = `Permintaan edit ${formatTanggal(date)} dikirim. Menunggu persetujuan admin.`;
			await muatPermintaanEdit();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Permintaan edit belum dapat dikirim.';
		} finally { editSaving = false; }
	}

	async function setujuiEdit(row: any) {
		requestBusy = row.id;
		errorMessage = '';
		try {
			await api(`/operasional/permintaan-edit/${row.id}/setujui`, { method: 'POST', body: {} });
			notice = `Edit ${formatTanggal(row.tanggal)} untuk ${row.nama_kelompok || 'kelompok'} disetujui.`;
			await muatPermintaanEdit();
			if (String(row.kelompok_id) === String(groupId) && row.tanggal === date) await muatSetoran();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Permintaan edit belum dapat disetujui.';
		} finally { requestBusy = ''; }
	}

	async function tolakEdit(row: any) {
		const catatan = window.prompt(`Alasan menolak edit ${formatTanggal(row.tanggal)}?`, '');
		if (catatan === null) return;
		if (!catatan.trim()) { errorMessage = 'Alasan penolakan wajib diisi.'; return; }
		requestBusy = row.id;
		errorMessage = '';
		try {
			await api(`/operasional/permintaan-edit/${row.id}/tolak`, { method: 'POST', body: { catatan: catatan.trim() } });
			notice = 'Permintaan edit ditolak.';
			await muatPermintaanEdit();
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : 'Permintaan edit belum dapat ditolak.';
		} finally { requestBusy = ''; }
	}

	function posisiHalaman(juz: unknown, halaman: unknown) {
		const j = Number(juz);
		const h = Math.min(Math.max(Number(halaman) || 1, 1), 20);
		if (j === 30) return h;
		if (j >= 1 && j <= 29) return 21 + (j - 1) * 20 + (h - 1);
		return 0;
	}
	function formatPosisi(value: unknown) {
		const n = Math.min(Math.max(Math.round(Number(value) || 0), 0), 600);
		if (!n) return '—';
		if (n <= 20) return `30.${String(n).padStart(2, '0')}`;
		const rest = n - 20;
		const juz = Math.min(29, Math.floor((rest - 1) / 20) + 1);
		const halaman = juz === 29 && rest > 580 ? 20 : ((rest - 1) % 20) + 1;
		return `${juz}.${String(halaman).padStart(2, '0')}`;
	}
	function initialValue(nis: string, key: string) { return initialValues[nis]?.[key] ?? (key.endsWith('_hal') ? '1' : ''); }
	function ubahInitial(nis: string, key: string, value: string) { initialValues = { ...initialValues, [nis]: { ...(initialValues[nis] || {}), [key]: value } }; }
	function ubahBaris(nis: string, key: string, value: string | number) { rows = rows.map((row) => row.nis === nis ? { ...row, [key]: value } : row); }
	function namaSesi(id: string) { return activeSessions.find((item: any) => item.id === id)?.nama || sessionNames[id] || id; }
	function statusRow(row: any) {
		const ada = availableSessions.some((s: any) => (!isKhotiminGroup && Number(row[`ziyadah_${s.id}`] || 0) > 0) || String(row[`murajaah_${s.id}`] || '').trim());
		const lengkap = availableSessions.every((s: any) => attendance.includes(row[`hadir_${s.id}`]));
		if (!lengkap) return 'Belum lengkap';
		return ada ? 'Tercatat' : 'Hadir/absen';
	}

	async function simpanDataAwal(student: any) {
		if (activeTransfer) { errorMessage = 'Kelompok sedang dialihkan, setoran tidak dapat diinput.'; return; }
		if (dateLocked) { errorMessage = `Tanggal ${formatTanggal(date)} terkunci. Ajukan edit dan tunggu persetujuan admin.`; return; }
		const values = initialValues[student.nis] || {};
		const perluPosisi = !Number(student.posisi_kini_k);
		const perluRoling = !Number(student.roling_posisi);
		const posisi = perluPosisi ? posisiHalaman(values.posisi_juz, values.posisi_hal) : 0;
		const roling = perluRoling ? posisiHalaman(values.rolling_juz, values.rolling_hal) : 0;
		if (perluPosisi && !posisi) { errorMessage = `Pilih juz dan halaman hafalan akhir untuk ${student.nama}.`; return; }
		if (perluRoling && !roling) { errorMessage = `Pilih juz dan halaman roling awal untuk ${student.nama}.`; return; }
		saving = student.nis; errorMessage = '';
		try {
			if (perluPosisi) await api(`/santri/${encodeURIComponent(student.nis)}`, { method: 'PUT', body: { posisi_awal_k: posisi, posisi_kini_k: posisi } });
			if (perluRoling) await api('/operasional/roling', { method: 'POST', body: { nis: student.nis, tanggal: date, posisi_dari: roling, posisi_sampai: roling, bentuk: 'Maju', hasil: 'Awal', kelancaran: 'A', fashohah: 'A', tajwid: 'A', catatan: 'Data awal' } });
			initialValues = { ...initialValues, [student.nis]: undefined };
			notice = `Data awal ${student.nama} tersimpan.`; await muatSetoran();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Data awal belum dapat disimpan.'; }
		finally { saving = ''; }
	}

	function isiSemuaHadir() {
		if (dateLocked) return;
		rows = rows.map((row) => {
			const next = { ...row };
			for (const s of availableSessions) if (!attendance.includes(next[`hadir_${s.id}`])) next[`hadir_${s.id}`] = 'H';
			return next;
		});
		notice = 'Santri yang belum diisi ditandai hadir. Periksa lalu simpan.';
	}

	async function simpanHari() {
		if (!groupId || !rows.length || !availableSessions.length) return;
		if (activeTransfer) { errorMessage = 'Kelompok sedang dialihkan, setoran tidak dapat diinput.'; return; }
		if (dateLocked) { errorMessage = `Tanggal ${formatTanggal(date)} terkunci. Ajukan edit dan tunggu persetujuan admin.`; return; }
		if (missingAttendance.length) { errorMessage = `Pilih kehadiran semua santri untuk setiap sesi aktif sebelum menyimpan. Belum lengkap: ${missingAttendance.slice(0, 4).join(', ')}.`; return; }
		for (const row of rows) {
			for (const s of availableSessions) {
				const mur = String(row[`murajaah_${s.id}`] || '').trim();
				if (mur && !/^\d{1,2}\.\d{2}\s*-\s*\d{1,2}\.\d{2}$/.test(mur)) { errorMessage = `Format murajaah ${row.nama} (${namaSesi(s.id)}) tidak valid. Gunakan 1.01 - 1.05.`; return; }
				if (!isKhotiminGroup && Number(row[`ziyadah_${s.id}`] || 0) > 0 && row[`hadir_${s.id}`] !== 'H') { errorMessage = `Ziyadah ${row.nama} (${namaSesi(s.id)}) hanya boleh bila hadir (H).`; return; }
			}
		}
		errorMessage = ''; saving = 'hari';
		try {
			const result = await api('/operasional/setoran/simpan-hari', { method: 'POST', body: {
				tanggal: date, kelompok_id: groupId,
				entries: rows.map((row) => {
					const entry: any = { nis: row.nis };
					for (const s of availableSessions) {
						entry[`hadir_${s.id}`] = row[`hadir_${s.id}`];
						entry[`ziyadah_${s.id}`] = isKhotiminGroup ? 0 : Number(row[`ziyadah_${s.id}`] || 0);
						entry[`murajaah_${s.id}`] = row[`murajaah_${s.id}`] || '';
					}
					return entry;
				})
			} });
			notice = result?.pesan || 'Setoran tersimpan.'; await muatSetoran();
		} catch (error) { errorMessage = error instanceof Error ? error.message : 'Setoran belum dapat disimpan.'; }
		finally { saving = ''; }
	}
</script>

<div class="mb-5"><h2 class="text-xl font-semibold text-white">Setoran Harian</h2><p class="mt-1 text-sm text-white">Pilih tanggal dan kelompok. Semua sesi yang aktif ditampilkan dalam satu tampilan, lalu disimpan sekaligus.</p></div>
{#if errorMessage}<div role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>{/if}
{#if notice}<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>{/if}

{#if canApproveEdit && pendingRequests.length}
	<section class="mb-4 overflow-hidden rounded-2xl border border-line bg-white">
		<div class="border-b border-line p-4"><h3 class="font-semibold text-ink">Permintaan edit setoran · {pendingRequests.length} menunggu</h3><p class="mt-1 text-xs text-muted">Setujui agar muhaffidh dapat memperbaiki setoran pada tanggal lampau. Setelah disetujui, muhaffidh mengisi ulang lalu menyimpan seperti biasa.</p></div>
		<div class="overflow-x-auto">
			<table class="w-full min-w-[820px] text-left text-sm">
				<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Diajukan</th><th class="px-4 py-3">Tanggal</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Pemohon</th><th class="px-4 py-3">Alasan</th><th class="px-4 py-3">Aksi</th></tr></thead>
				<tbody class="divide-y divide-line">
					{#each pendingRequests as row}
						<tr>
							<td class="px-4 py-3 text-xs text-muted">{formatTanggalSingkat(row.created_at)}</td>
							<td class="px-4 py-3 font-medium text-ink">{formatTanggal(row.tanggal)}</td>
							<td class="px-4 py-3">{row.nama_kelompok || row.kode_kelompok || '—'}<span class="block text-xs text-muted">{row.nama_muhaffidh || '—'}</span></td>
							<td class="px-4 py-3">{row.diajukan_oleh || '—'}</td>
							<td class="px-4 py-3 max-w-[280px] whitespace-pre-line text-xs text-muted">{row.alasan}</td>
							<td class="px-4 py-3"><div class="flex flex-wrap gap-2"><Button size="sm" onclick={() => setujuiEdit(row)} disabled={requestBusy === row.id}>{requestBusy === row.id ? 'Memproses…' : 'Setujui'}</Button><button type="button" onclick={() => tolakEdit(row)} disabled={requestBusy === row.id} class="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold disabled:opacity-50">Tolak</button></div></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

{#if !canApproveEdit && ownEditRequests.length}
	<section class="mb-4 overflow-hidden rounded-2xl border border-line bg-white">
		<div class="border-b border-line p-4"><h3 class="font-semibold text-ink">Status permintaan edit Anda</h3><p class="mt-1 text-xs text-muted">Permintaan izin mengedit setoran tanggal lampau.</p></div>
		<div class="overflow-x-auto">
			<table class="w-full min-w-[760px] text-left text-sm">
				<thead class="bg-cream text-xs uppercase text-muted"><tr><th class="px-4 py-3">Tanggal</th><th class="px-4 py-3">Kelompok</th><th class="px-4 py-3">Alasan</th><th class="px-4 py-3">Diajukan</th><th class="px-4 py-3">Status</th><th class="px-4 py-3">Catatan admin</th></tr></thead>
				<tbody class="divide-y divide-line">
					{#each ownEditRequests as row}
						<tr>
							<td class="px-4 py-3 font-medium text-ink">{formatTanggal(row.tanggal)}</td>
							<td class="px-4 py-3">{row.nama_kelompok || row.kode_kelompok || '—'}</td>
							<td class="px-4 py-3 text-xs text-muted">{row.alasan}</td>
							<td class="px-4 py-3 text-xs text-muted">{formatTanggalSingkat(row.created_at)}</td>
							<td class="px-4 py-3"><StatusBadge value={row.status === 'diajukan' ? 'Menunggu' : row.status === 'disetujui' ? 'Disetujui' : 'Ditolak'} /></td>
							<td class="px-4 py-3 text-xs text-muted">{row.catatan || (row.diputuskan_oleh ? `oleh ${row.diputuskan_oleh}` : '—')}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/if}

<section class="mb-4 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2">
	<label class="text-sm font-medium">Tanggal
		<DateField bind:value={date} min={batasTanggal?.min} max={ownGroupOnly ? today : batasTanggal?.max} onchange={muatSetoran} />
	</label>
	<label class="text-sm font-medium">Kelompok
		{#if ownGroupOnly}
			<span class="mt-1.5 block w-full rounded-xl border border-line bg-white px-3 py-2.5">{kelompokAktif?.nama || 'Kelompok Anda belum ditemukan'}<span class="mt-0.5 block text-xs text-muted">{kelompokAktif?.nama_muhaffidh || '—'}</span></span>
		{:else}
			<div class="mt-1.5"><GroupPicker bind:value={groupId} groups={groups} onchange={muatSetoran} /></div>
		{/if}
	</label>
</section>

{#if needsEditPermission}
	{#if izinEdit}
		<div class="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><strong>Edit disetujui.</strong> Perubahan setoran tanggal {formatTanggal(date)} sudah diizinkan{izinEdit.diputuskan_oleh ? ` oleh ${izinEdit.diputuskan_oleh}` : ''}.</div>
	{:else if permintaanMenunggu}
		<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Menunggu persetujuan admin.</strong> Permintaan edit tanggal {formatTanggal(date)} diajukan {formatTanggalSingkat(permintaanMenunggu.created_at)}. Alasan: {permintaanMenunggu.alasan}</div>
	{:else}
		<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div>
					<strong>Tanggal ini sudah lewat.</strong>
					<p class="mt-1">Muhaffidh hanya dapat mengisi setoran hari ini ({formatTanggal(today)}). Minta izin admin untuk mengedit tanggal {formatTanggal(date)}.</p>
					{#if permintaanDitolak}<p class="mt-1 text-rose-800">Permintaan sebelumnya ditolak: {permintaanDitolak.catatan || 'tanpa catatan'}.</p>{/if}
				</div>
				<Button size="sm" onclick={bukaAjukanEdit}>Ajukan edit</Button>
			</div>
		</div>
	{/if}
{/if}

{#if editDialogOpen}
	<div role="dialog" aria-modal="true" aria-label="Ajukan edit setoran" tabindex="-1" class="dialog-latar fixed inset-0 z-50 grid place-items-center bg-forest/40 p-4">
		<form onsubmit={kirimAjukanEdit} class="dialog-panel w-full max-w-lg rounded-2xl bg-white p-5">
			<button type="button" class="dialog-x" aria-label="Tutup dialog" title="Tutup" onclick={() => (editDialogOpen = false)}>×</button>
			<h3 class="text-lg font-semibold text-ink">Ajukan edit setoran</h3>
			<p class="mt-2 text-sm text-muted">Tanggal <strong class="text-ink">{formatTanggal(date)}</strong> · {kelompokAktif?.nama || '—'}</p>
			<label class="mt-4 block text-sm font-medium">Alasan pengajuan<textarea bind:value={editReason} required rows="3" placeholder="mis. lupa mencatat setoran karena sesi terlewat" class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5"></textarea></label>
			<div class="mt-4 flex justify-end gap-2"><Button type="button" variant="secondary" onclick={() => (editDialogOpen = false)} disabled={editSaving}>Batal</Button><Button type="submit" disabled={editSaving || !editReason.trim()}>{editSaving ? 'Mengirim…' : 'Kirim permintaan'}</Button></div>
		</form>
	</div>
{/if}

{#if activeTransfer}<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">Kelompok sedang dialihkan{activeTransfer.nama_penerima ? ` kepada ${activeTransfer.nama_penerima}` : ''} sampai {formatTanggalSingkat(activeTransfer.selesai)}. Input setoran tidak dapat dilakukan selama masa alihan.</div>{/if}

{#if loading}<section class="rounded-2xl border border-line bg-white p-10 text-center text-sm text-muted">Memuat data setoran…</section>
{:else if !groupId}<section class="rounded-2xl border border-line bg-white p-8 text-center text-sm text-muted">Pilih kelompok untuk menampilkan setoran.</section>
{:else if incompleteStudents.length}
	<section class="rounded-2xl border border-amber-200 bg-amber-50 p-5">
		<div class="mb-4"><h3 class="font-semibold text-amber-950">Lengkapi data awal santri</h3><p class="mt-1 text-sm text-amber-900">Hafalan akhir dan roling awal wajib tersedia untuk seluruh anggota kelompok sebelum setoran harian bisa diinput. {incompleteStudents.length} santri belum lengkap.</p></div>
		<div class="space-y-3">{#each incompleteStudents as student}<article class="rounded-xl border border-amber-200 bg-white p-4"><div class="flex flex-wrap items-start justify-between gap-3"><div><h4 class="font-semibold text-ink">{student.nama}</h4><p class="mt-1 text-xs text-muted">{student.nis} · {student.kelas}</p></div><Button size="sm" onclick={() => simpanDataAwal(student)} disabled={saving === student.nis || !!activeTransfer || dateLocked}>{saving === student.nis ? 'Menyimpan…' : 'Simpan data awal'}</Button></div>
			<div class="mt-4 grid gap-3 md:grid-cols-2">
				<div class="rounded-lg bg-cream p-3"><p class="mb-2 text-xs font-semibold text-muted">Hafalan akhir {Number(student.posisi_kini_k) ? `· ${formatPosisi(student.posisi_kini_k)}` : ''}</p>{#if !Number(student.posisi_kini_k)}<div class="grid grid-cols-2 gap-2"><label class="text-xs">Juz<select value={initialValue(student.nis, 'posisi_juz')} onchange={(event) => ubahInitial(student.nis, 'posisi_juz', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2"><option value="">Pilih juz</option>{#each Array.from({ length: 30 }, (_, index) => index + 1) as juz}<option value={juz}>{juz}</option>{/each}</select></label><label class="text-xs">Halaman<select value={initialValue(student.nis, 'posisi_hal')} onchange={(event) => ubahInitial(student.nis, 'posisi_hal', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2">{#each Array.from({ length: 20 }, (_, index) => index + 1) as halaman}<option value={halaman}>{halaman}</option>{/each}</select></label></div>{:else}<p class="text-sm font-medium text-ink">{formatPosisi(student.posisi_kini_k)}</p>{/if}</div>
				<div class="rounded-lg bg-cream p-3"><p class="mb-2 text-xs font-semibold text-muted">Roling awal {Number(student.roling_posisi) ? `· ${formatPosisi(student.roling_posisi)}` : ''}</p>{#if !Number(student.roling_posisi)}<div class="grid grid-cols-2 gap-2"><label class="text-xs">Juz<select value={initialValue(student.nis, 'rolling_juz')} onchange={(event) => ubahInitial(student.nis, 'rolling_juz', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2"><option value="">Pilih juz</option>{#each Array.from({ length: 30 }, (_, index) => index + 1) as juz}<option value={juz}>{juz}</option>{/each}</select></label><label class="text-xs">Halaman<select value={initialValue(student.nis, 'rolling_hal')} onchange={(event) => ubahInitial(student.nis, 'rolling_hal', event.currentTarget.value)} class="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2">{#each [1, 5, 10, 15, 20] as halaman}<option value={halaman}>{halaman}</option>{/each}</select></label></div>{:else}<p class="text-sm font-medium text-ink">{formatPosisi(student.roling_posisi)}</p>{/if}</div>
			</div>
		</article>{/each}</div>
	</section>
{:else if !availableSessions.length}
	<section class="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950"><h3 class="font-semibold">Tidak ada sesi aktif untuk tanggal ini</h3><p class="mt-1">Periksa kalender tanggal {formatTanggal(date)} atau pengaturan sesi Tasmi'.</p></section>
{:else}
	{#if missingAttendance.length}<div class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Periksa absensi:</strong> {missingAttendance.length} isian belum lengkap, misalnya {missingAttendance.slice(0, 4).join(', ')}.</div>{/if}
	<section class="overflow-hidden rounded-2xl border border-line bg-white">
		<div class="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
			<div><h3 class="font-semibold text-ink">Daftar santri · {rows.length}</h3><p class="mt-1 text-xs text-muted">{#if isKhotiminGroup}<span class="font-semibold text-leaf">Kelompok Khotimin</span> · cukup isi murajaah; ziyadah tidak diwajibkan. {:else}Sesi aktif: {availableSessions.map((s: any) => namaSesi(s.id)).join(', ')}. Satu tombol menyimpan seluruh sesi aktif.{/if}</p></div>
			<div class="flex flex-wrap gap-2">
				<Button type="button" variant="secondary" onclick={isiSemuaHadir} disabled={!!activeTransfer || dateLocked || !rows.length}>Semua hadir</Button>
				<Button type="button" onclick={simpanHari} disabled={saving === 'hari' || !!activeTransfer || dateLocked || !rows.length || missingAttendance.length > 0}>{saving === 'hari' ? 'Menyimpan…' : 'Simpan seluruh kelompok'}</Button>
			</div>
		</div>
		<div class="overflow-x-auto" use:paginasiDinamis={{ onSize: (n) => { pageSize = n; if (page > pageCount) page = pageCount; }, data: rows.length }}>
			<table class="w-full min-w-[980px] text-left text-sm">
				<thead class="bg-cream text-xs uppercase text-muted">
					<tr>
						<th class="p-3">No.</th><th class="p-3">Nama</th><th class="p-3">Hafalan</th>
						{#each availableSessions as s}<th class="p-3">{namaSesi(s.id)} hadir</th>{#if !isKhotiminGroup}<th class="p-3">Ziyadah {namaSesi(s.id).toLowerCase()}</th>{/if}<th class="p-3">Murajaah {namaSesi(s.id).toLowerCase()}</th>{/each}
						<th class="p-3">Status</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-line">
					{#each pageRows as row, index}
						<tr>
							<td class="p-3">{(page - 1) * pageSize + index + 1}</td>
							<td class="p-3"><div class="font-medium text-ink">{row.nama}</div><div class="text-xs text-muted">{row.nis} · {row.kelas || '—'}</div></td>
							<td class="p-3">{formatPosisi(row.posisi_kini_k)}</td>
							{#each availableSessions as s}
								<td class="p-2"><select value={row[`hadir_${s.id}`]} disabled={dateLocked} onchange={(e) => ubahBaris(row.nis, `hadir_${s.id}`, e.currentTarget.value)} class="w-full rounded-lg border border-line bg-white px-2 py-2 text-sm disabled:bg-sand disabled:opacity-70"><option value="">Pilih</option>{#each attendance as value}<option value={value}>{value}</option>{/each}</select></td>
								{#if !isKhotiminGroup}<td class="p-2"><input type="number" min="0" value={row[`ziyadah_${s.id}`]} disabled={dateLocked} oninput={(e) => ubahBaris(row.nis, `ziyadah_${s.id}`, Number(e.currentTarget.value || 0))} class="w-20 rounded-lg border border-line px-2 py-2 text-sm disabled:bg-sand disabled:opacity-70" /></td>{/if}
								<td class="p-2"><input value={row[`murajaah_${s.id}`]} disabled={dateLocked} oninput={(e) => ubahBaris(row.nis, `murajaah_${s.id}`, e.currentTarget.value)} placeholder="1.01 - 1.05" class="w-36 rounded-lg border border-line px-2 py-2 text-sm disabled:bg-sand disabled:opacity-70" /></td>
							{/each}
							<td class="p-3 text-xs text-muted"><StatusBadge value={statusRow(row)} /></td>
						</tr>
					{:else}<tr><td colspan={3 + availableSessions.length * (isKhotiminGroup ? 2 : 3) + 1} class="p-8 text-center text-muted">Belum ada santri di kelompok ini.</td></tr>{/each}
				</tbody>
			</table>
		</div>
		<div data-paginasi class="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted"><span>Menampilkan {rows.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, rows.length)} dari {rows.length}</span><div class="flex items-center gap-2"><button type="button" disabled={page <= 1} onclick={() => page--} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span class="pagination-active" aria-current="page">Halaman {page}/{pageCount}</span><button type="button" disabled={page >= pageCount} onclick={() => page++} class="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div></div>
	</section>
{/if}
