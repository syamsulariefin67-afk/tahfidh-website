<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.js';
	import { toast } from '#lib/toast.js';
	import { tanggalKey } from '#lib/tanggal.js';
	import Button from '../ui/Button.svelte';
	import DateField from '../ui/DateField.svelte';
	import SkeletonTabel from '../ui/SkeletonTabel.svelte';

	type BarisLog = {
		id: number;
		tabel: string;
		ref_id: string | null;
		aksi: string;
		detail: string | null;
		alasan: string | null;
		oleh: string | null;
		created_at: string;
	};

	type OpsiLog = { tabel: string[]; aksi: string[]; oleh: string[] };

	let baris = $state<BarisLog[]>([]);
	let total = $state(0);
	let halaman = $state(1);
	let jumlahHalaman = $state(1);
	let ukuran = $state(25);
	let opsi = $state<OpsiLog>({ tabel: [], aksi: [], oleh: [] });
	let statistik = $state({ total: 0, mb: 0 });
	let memuat = $state(true);
	let galat = $state('');
	let pesan = $state('');
	$effect(() => { if (pesan) { const teks = pesan; pesan = ''; toast.success(teks); } });
	$effect(() => { if (galat) { const teks = galat; galat = ''; toast.error(teks); } });
	let detailId = $state<number | null>(null);

	let cari = $state('');
	let filterTabel = $state('');
	let filterAksi = $state('');
	let filterOleh = $state('');
	let dari = $state('');
	let sampai = $state('');

	let panelBersih = $state(false);
	let batasBersih = $state('');
	let konfirmasiBersih = $state<{ mode: 'sebelum'; sebelum: string } | { mode: 'semua' } | null>(null);
	let konfirmasiSemua = $state('');
	let membersihkan = $state(false);

	const LABEL_TABEL: Record<string, string> = {
		santri: 'Santri',
		penempatan: 'Penempatan',
		orang: 'Pengguna / Orang',
		kelompok: "Kelompok Tasmi'",
		setoran_harian: 'Setoran Harian',
		permintaan_edit_setoran: 'Permintaan Edit Setoran',
		permintaan_edit_roling: 'Permintaan Edit Roling',
		roling: 'Roling',
		periode: 'Periode',
		foto_profil: 'Foto Profil',
		akun: 'Akun',
		tahun_ajaran: 'Tahun Ajaran',
		pengaturan: 'Pengaturan',
		wilayah: 'Wilayah',
		sistem: 'Sistem',
		log_perubahan: 'Log Perubahan',
		uhq: 'UHQ',
		uhq_hasil: 'Hasil UHQ'
	};

	const LABEL_AKSI: Record<string, string> = {
		tambah: 'Tambah',
		ubah: 'Ubah',
		hapus: 'Hapus',
		impor: 'Impor',
		impor_penempatan: 'Impor Penempatan',
		simpan: 'Simpan',
		simpan_pagi: 'Simpan Pagi',
		simpan_sore: 'Simpan Sore',
		simpan_hari: 'Simpan Hari',
		simpan_grup_pagi: 'Simpan Grup Pagi',
		simpan_grup_sore: 'Simpan Grup Sore',
		ganti_sandi: 'Ganti Sandi',
		reset_sandi: 'Reset Sandi',
		kunci_akun: 'Kunci Akun',
		buka_kunci: 'Buka Kunci',
		aktifkan: 'Aktifkan',
		tutup: 'Tutup',
		buka: 'Buka',
		setujui: 'Setujui',
		tolak: 'Tolak',
		ajukan: 'Ajukan',
		buka_edit: 'Buka Edit',
		selesai_edit: 'Selesai Edit',
		hitung: 'Hitung',
		terbit: 'Terbit',
		sahkan: 'Sahkan',
		cetak: 'Cetak',
		sembunyikan: 'Sembunyikan',
		hapus_semua: 'Hapus Semua',
		hapus_tampil: 'Hapus Tampil',
		pindah: 'Pindah',
		bubarkan: 'Bubarkan',
		unggah: 'Unggah',
		bersihkan: 'Bersihkan',
		finalkan: 'Finalkan',
		buka_final: 'Buka Final',
		koreksi_nilai: 'Koreksi Nilai',
		ubah_mursyid: 'Ubah Mursyid',
		alasan_input: 'Alasan Input',
		tambah_awal: 'Tambah Awal'
	};

	function labelTabel(nilai: string) {
		return LABEL_TABEL[nilai] || nilai.replace(/_/g, ' ');
	}

	function labelAksi(nilai: string) {
		return LABEL_AKSI[nilai] || nilai.replace(/_/g, ' ');
	}

	function waktu(nilai: string) {
		const tanggal = new Date(nilai);
		if (Number.isNaN(tanggal.getTime())) return nilai || '—';
		return tanggal.toLocaleString('id-ID', {
			day: '2-digit',
			month: 'short',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function detailRapi(nilai: string) {
		try {
			return JSON.stringify(JSON.parse(nilai), null, 2);
		} catch {
			return nilai;
		}
	}

	function parameter(halamanBaru = halaman, tanpaPagination = false) {
		const q = new URLSearchParams();
		if (cari.trim()) q.set('cari', cari.trim());
		if (filterTabel) q.set('tabel', filterTabel);
		if (filterAksi) q.set('aksi', filterAksi);
		if (filterOleh) q.set('oleh', filterOleh);
		if (dari) q.set('dari', dari);
		if (sampai) q.set('sampai', sampai);
		if (!tanpaPagination) {
			q.set('halaman', String(halamanBaru));
			q.set('ukuran', String(ukuran));
		}
		return q.toString();
	}

	async function muat(halamanBaru = halaman) {
		memuat = true;
		galat = '';
		try {
			const data = await api(`/log?${parameter(halamanBaru)}`);
			baris = data.baris;
			total = data.total;
			halaman = data.halaman;
			jumlahHalaman = data.jumlah_halaman;
			opsi = data.opsi;
			statistik = data.statistik;
			detailId = null;
		} catch (error) {
			galat = error instanceof Error ? error.message : 'Log perubahan gagal dimuat.';
		} finally {
			memuat = false;
		}
	}

	function terapkan() {
		void muat(1);
	}

	function reset() {
		cari = '';
		filterTabel = '';
		filterAksi = '';
		filterOleh = '';
		dari = '';
		sampai = '';
		pesan = '';
		void muat(1);
	}

	function ekspor() {
		if (typeof window === 'undefined') return;
		window.location.href = `/api/log/ekspor?${parameter(1, true)}`;
	}

	function presetBersih(bulan: number) {
		const tanggal = new Date();
		tanggal.setMonth(tanggal.getMonth() - bulan);
		batasBersih = tanggalKey(tanggal);
		konfirmasiBersih = null;
	}

	function siapkanBersih() {
		if (!batasBersih) {
			galat = 'Pilih tanggal batas terlebih dahulu.';
			return;
		}
		galat = '';
		pesan = '';
		konfirmasiBersih = { mode: 'sebelum', sebelum: batasBersih };
	}

	function siapkanSemua() {
		if (konfirmasiSemua.trim().toUpperCase() !== 'HAPUS') {
			galat = 'Ketik HAPUS untuk mengonfirmasi penghapusan semua log.';
			return;
		}
		galat = '';
		pesan = '';
		konfirmasiBersih = { mode: 'semua' };
	}

	async function jalankanBersih() {
		if (!konfirmasiBersih) return;
		membersihkan = true;
		galat = '';
		pesan = '';
		try {
			const data = konfirmasiBersih.mode === 'semua'
				? await api('/log/bersihkan', { method: 'POST', body: { semua: true, konfirmasi: 'HAPUS' } })
				: await api('/log/bersihkan', { method: 'POST', body: { sebelum: konfirmasiBersih.sebelum } });
			pesan = `${data.jumlah.toLocaleString('id-ID')} log dibersihkan.`;
			konfirmasiBersih = null;
			konfirmasiSemua = '';
			batasBersih = '';
			await muat(1);
		} catch (error) {
			galat = error instanceof Error ? error.message : 'Log gagal dibersihkan.';
		} finally {
			membersihkan = false;
		}
	}

	onMount(() => {
		void muat(1);
	});
</script>

<div class="log-layout">
	<header class="log-head">
		<div>
			<h2 class="text-xl font-semibold text-white">Log Perubahan</h2>
			<p class="mt-1 text-sm text-white">Riwayat perubahan data dan tindakan penting. Hanya Super Admin yang dapat melihat dan membersihkan log.</p>
		</div>
		<div class="log-head-aksi">
			<span class="log-chip">{statistik.total.toLocaleString('id-ID')} baris</span>
			<span class="log-chip">{statistik.mb.toLocaleString('id-ID')} MB</span>
			<Button variant="secondary" type="button" onclick={ekspor}>Ekspor CSV</Button>
			<Button variant="secondary" type="button" onclick={() => (panelBersih = !panelBersih)}>
				{panelBersih ? 'Tutup pembersihan' : 'Bersihkan log'}
			</Button>
		</div>
	</header>

	{#if panelBersih}
		<section class="log-bersih" aria-label="Bersihkan log">
			<div class="log-bersih-head">
				<div>
					<h3>Bersihkan log</h3>
					<p>Log yang dihapus tidak dapat dipulihkan. Gunakan tanggal batas untuk menyisakan log terbaru.</p>
				</div>
				<button type="button" class="log-tutup" aria-label="Tutup pembersihan" onclick={() => (panelBersih = false)}>×</button>
			</div>

			<div class="log-bersih-isi">
				<div class="log-bersih-kolom">
					<label for="log-batas">Hapus log sebelum tanggal</label>
					<DateField bind:value={batasBersih} />
					<div class="log-preset">
						<button type="button" onclick={() => presetBersih(6)}>6 bulan lalu</button>
						<button type="button" onclick={() => presetBersih(12)}>1 tahun lalu</button>
						<button type="button" onclick={() => presetBersih(24)}>2 tahun lalu</button>
					</div>
					<Button variant="secondary" type="button" onclick={siapkanBersih} disabled={membersihkan}>
						Bersihkan sebelum tanggal
					</Button>
				</div>

				<div class="log-bersih-kolom log-bersih-semua">
					<label for="log-semua">Hapus semua log</label>
					<input
						id="log-semua"
						bind:value={konfirmasiSemua}
						placeholder="Ketik HAPUS untuk konfirmasi"
						autocomplete="off"
					/>
					<Button variant="secondary" type="button" onclick={siapkanSemua} disabled={membersihkan}>
						Hapus semua log
					</Button>
				</div>
			</div>

			{#if konfirmasiBersih}
				<div class="log-konfirmasi" role="alert">
					<p>
						{#if konfirmasiBersih.mode === 'semua'}
							Yakin menghapus <strong>semua log</strong>? Tindakan ini tidak dapat dibatalkan.
						{:else}
							Yakin menghapus log <strong>sebelum {konfirmasiBersih.sebelum}</strong>? Tindakan ini tidak dapat dibatalkan.
						{/if}
					</p>
					<div class="log-konfirmasi-aksi">
						<Button variant="danger" type="button" onclick={jalankanBersih} disabled={membersihkan}>
							{membersihkan ? 'Membersihkan…' : 'Ya, bersihkan'}
						</Button>
						<Button variant="secondary" type="button" onclick={() => (konfirmasiBersih = null)} disabled={membersihkan}>
							Batal
						</Button>
					</div>
				</div>
			{/if}
		</section>
	{/if}


	<section class="log-card" aria-busy={memuat}>
		<header class="log-card-head">
			<div>
				<h3>Riwayat perubahan</h3>
				<p>{total.toLocaleString('id-ID')} baris cocok dengan filter.</p>
			</div>
			<div class="log-card-aksi">
				<span class="log-chip">Halaman {halaman} / {jumlahHalaman}</span>
			</div>
		</header>

		<div class="log-filter">
			<div class="log-filter-cari">
				<input
					type="search"
					bind:value={cari}
					placeholder="Cari tabel, aksi, referensi, pengguna, alasan…"
					aria-label="Cari log"
					onkeydown={(event) => {
						if (event.key === 'Enter') terapkan();
					}}
				/>
			</div>
			<div class="log-filter-item">
				<label for="log-tabel">Tabel</label>
				<select id="log-tabel" bind:value={filterTabel}>
					<option value="">Semua tabel</option>
					{#each opsi.tabel as item}<option value={item}>{labelTabel(item)}</option>{/each}
				</select>
			</div>
			<div class="log-filter-item">
				<label for="log-aksi">Aksi</label>
				<select id="log-aksi" bind:value={filterAksi}>
					<option value="">Semua aksi</option>
					{#each opsi.aksi as item}<option value={item}>{labelAksi(item)}</option>{/each}
				</select>
			</div>
			<div class="log-filter-item">
				<label for="log-oleh">Pengguna</label>
				<select id="log-oleh" bind:value={filterOleh}>
					<option value="">Semua pengguna</option>
					{#each opsi.oleh as item}<option value={item}>{item}</option>{/each}
				</select>
			</div>
			<div class="log-filter-item">
				<span class="log-filter-label">Dari tanggal</span>
				<DateField bind:value={dari} />
			</div>
			<div class="log-filter-item">
				<span class="log-filter-label">Sampai tanggal</span>
				<DateField bind:value={sampai} />
			</div>
			<div class="log-filter-aksi">
				<Button type="button" onclick={terapkan} disabled={memuat}>Terapkan</Button>
				<Button variant="secondary" type="button" onclick={reset} disabled={memuat}>Reset</Button>
			</div>
		</div>

		<div class="log-isi">
			{#if memuat}
				<div class="p-4"><SkeletonTabel baris={6} kolom={5} /></div>
			{:else if !baris.length}
				<p class="log-kosong">Tidak ada log yang cocok dengan filter.</p>
			{:else}
				<table class="log-tabel">
					<thead>
						<tr>
							<th>Waktu</th>
							<th>Tabel</th>
							<th>Aksi</th>
							<th>Referensi</th>
							<th>Oleh</th>
							<th>Alasan</th>
							<th>Detail</th>
						</tr>
					</thead>
					<tbody>
						{#each baris as item (item.id)}
							<tr>
								<td class="log-waktu">{waktu(item.created_at)}</td>
								<td><span class="log-tabel-nama">{labelTabel(item.tabel)}</span></td>
								<td><span class="log-aksi">{labelAksi(item.aksi)}</span></td>
								<td class="log-ref">{item.ref_id || '—'}</td>
								<td>{item.oleh || '—'}</td>
								<td class="log-alasan">{item.alasan || '—'}</td>
								<td>
									{#if item.detail}
										<button
											type="button"
											class="log-detail-tombol"
											aria-expanded={detailId === item.id}
											onclick={() => (detailId = detailId === item.id ? null : item.id)}
										>
											{detailId === item.id ? 'Tutup' : 'Lihat'}
										</button>
									{:else}
										—
									{/if}
								</td>
							</tr>
							{#if detailId === item.id && item.detail}
								<tr class="log-detail-baris">
									<td colspan="7"><pre class="log-detail">{detailRapi(item.detail)}</pre></td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			{/if}
		</div>

		<footer class="log-kaki">
			<div class="log-kaki-info">
				Menampilkan {baris.length ? ((halaman - 1) * ukuran + 1).toLocaleString('id-ID') : 0}–{((halaman - 1) * ukuran + baris.length).toLocaleString('id-ID')} dari {total.toLocaleString('id-ID')}
			</div>
			<div class="log-kaki-aksi">
				<div class="log-ukuran">
					<span class="log-ukuran-label">Baris</span>
					<select aria-label="Baris per halaman" bind:value={ukuran} onchange={() => muat(1)}>
						<option value={25}>25</option>
						<option value={50}>50</option>
						<option value={100}>100</option>
					</select>
				</div>
				<Button variant="secondary" size="sm" type="button" onclick={() => muat(halaman - 1)} disabled={memuat || halaman <= 1}>
					Sebelumnya
				</Button>
				<Button variant="secondary" size="sm" type="button" onclick={() => muat(halaman + 1)} disabled={memuat || halaman >= jumlahHalaman}>
					Berikutnya
				</Button>
			</div>
		</footer>
	</section>
</div>

<style>
	.log-layout {
		display: flex;
		flex-direction: column;
		gap: var(--ds-section-gap, 16px);
		min-height: 0;
	}
	.log-head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 8px 16px;
		flex: 0 0 auto;
	}
	.log-head-aksi {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.log-chip {
		display: inline-flex;
		align-items: center;
		padding: 3px 10px;
		border-radius: var(--ds-radius-badge, 999px);
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 600;
	}
	.log-pesan {
		flex: 0 0 auto;
		margin: 0;
		padding: 9px 12px;
		border: 1px solid #bfe3cb;
		background: #eefaf2;
		color: #0a5c2e;
		font-size: 12.5px;
		font-weight: 600;
	}
	.log-pesan-galat {
		border-color: #f0c4cb;
		background: #fff5f6;
		color: #b4233b;
	}

	.log-bersih {
		flex: 0 0 auto;
		border: 1px solid #f0d9a8;
		background: #fffaf0;
		padding: 14px 16px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.log-bersih-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	.log-bersih-head h3 {
		margin: 0;
		color: var(--color-ink);
		font-size: var(--ds-font-h3, 16px);
		font-weight: 600;
	}
	.log-bersih-head p {
		margin: 2px 0 0;
		color: var(--color-muted);
		font-size: 12px;
		line-height: 1.45;
	}
	.log-tutup {
		border: 0;
		background: transparent;
		color: var(--color-muted);
		cursor: pointer;
		font-size: 22px;
		line-height: 1;
		padding: 0 4px;
	}
	.log-tutup:hover { color: var(--color-ink); }
	.log-bersih-isi {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 16px;
	}
	.log-bersih-kolom {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: flex-start;
	}
	.log-bersih-kolom label {
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}
	.log-bersih-kolom :global(.date-field) { width: 100%; }
	.log-bersih-kolom input[type='text'],
	.log-bersih-kolom input:not([type]) {
		width: 100%;
		min-height: var(--ds-control-height, 38px);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		padding: 0 12px;
		color: var(--color-ink);
	}
	.log-preset {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.log-preset button {
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		color: var(--color-ink);
		padding: 4px 8px;
		font-size: 11px;
		font-weight: 600;
		cursor: pointer;
	}
	.log-preset button:hover { border-color: var(--color-leaf); color: var(--color-leaf); }
	.log-bersih-semua {
		border-left: 1px solid #f0d9a8;
		padding-left: 16px;
	}
	.log-konfirmasi {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		border: 1px solid #e9b7be;
		background: #fff5f6;
		padding: 10px 12px;
	}
	.log-konfirmasi p {
		margin: 0;
		color: #8f1f32;
		font-size: 12.5px;
	}
	.log-konfirmasi-aksi { display: flex; flex-wrap: wrap; gap: 8px; }

	.log-card {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-card, 0);
		background: var(--color-paper);
	}
	.log-card-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 14px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--color-line);
		flex: 0 0 auto;
	}
	.log-card-head h3 {
		margin: 0;
		color: var(--color-ink);
		font-size: var(--ds-font-h3, 16px);
		font-weight: 600;
		line-height: 1.25;
	}
	.log-card-head p {
		margin: 2px 0 0;
		color: var(--color-muted);
		font-size: 12px;
	}
	.log-card-aksi { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-left: auto; }

	.log-filter {
		display: grid;
		grid-template-columns: minmax(180px, 1.6fr) repeat(3, minmax(130px, 1fr)) repeat(2, minmax(130px, 1fr)) auto;
		gap: 10px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--color-line);
		background: var(--color-cream);
		align-items: end;
	}
	/* Kolom pencarian tetap tampil penuh; aturan global hanya menyisakan ikon. */
	.log-filter-cari input,
	.log-filter-cari input:focus,
	.log-filter-cari input:not(:placeholder-shown) {
		width: 100% !important;
		min-width: 0 !important;
		height: var(--ds-control-height, 40px) !important;
		min-height: var(--ds-control-height, 40px) !important;
		padding: 0 12px !important;
		border: 1px solid var(--color-line) !important;
		border-radius: var(--ds-radius-control, 0) !important;
		background: var(--color-paper) !important;
		background-image: none !important;
		color: var(--color-ink) !important;
		caret-color: var(--color-leaf);
		cursor: text;
	}
	.log-filter-item {
		display: flex;
		flex-direction: column;
		gap: 5px;
		min-width: 0;
	}
	.log-filter-item label,
	.log-filter-label {
		color: var(--color-muted);
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}
	.log-filter-item select {
		width: 100%;
		min-height: var(--ds-control-height, 38px);
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		padding: 0 8px;
		color: var(--color-ink);
	}
	.log-filter-aksi {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: flex-end;
	}

	.log-isi {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
	}
	.log-tabel {
		width: 100%;
		min-width: 860px;
		border-collapse: collapse;
		font-size: 12px;
	}
	.log-tabel th {
		position: sticky;
		top: 0;
		z-index: 2;
		padding: 9px 10px;
		border-bottom: 1px solid var(--color-line);
		background: var(--color-cream);
		color: var(--color-muted);
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.03em;
		text-align: left;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.log-tabel td {
		padding: 9px 10px;
		border-bottom: 1px solid var(--color-line);
		color: var(--color-ink);
		vertical-align: top;
	}
	.log-tabel tbody tr:hover { background: #f7fbf8; }
	.log-waktu { white-space: nowrap; color: var(--color-muted) !important; }
	.log-tabel-nama { font-weight: 600; }
	.log-aksi {
		display: inline-block;
		padding: 2px 7px;
		border-radius: var(--ds-radius-badge, 999px);
		background: #e5f5e9;
		color: #006b24;
		font-size: 10.5px;
		font-weight: 700;
		white-space: nowrap;
	}
	.log-ref { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; }
	.log-alasan { max-width: 220px; overflow-wrap: anywhere; }
	.log-detail-tombol {
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		color: var(--color-leaf);
		padding: 3px 8px;
		font-size: 11px;
		font-weight: 700;
		cursor: pointer;
	}
	.log-detail-tombol:hover { border-color: var(--color-leaf); }
	.log-detail-baris td { background: #fbfdfb; padding: 0 10px 10px; }
	.log-detail {
		margin: 0;
		max-height: 260px;
		overflow: auto;
		padding: 10px 12px;
		border: 1px solid var(--color-line);
		background: var(--color-cream);
		color: var(--color-ink);
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		font-size: 11px;
		line-height: 1.45;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.log-kosong {
		margin: 0;
		padding: 28px 16px;
		color: var(--color-muted);
		font-size: 13px;
		text-align: center;
	}

	.log-kaki {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 14px;
		padding: 10px 16px;
		border-top: 1px solid var(--color-line);
		flex: 0 0 auto;
	}
	.log-kaki-info { color: var(--color-muted); font-size: 12px; }
	.log-kaki-aksi { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.log-ukuran {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 600;
		line-height: 1;
	}
	.log-ukuran-label { white-space: nowrap; }
	.log-kaki-aksi .log-ukuran select {
		/* Aturan global memakai variabel ini; nilainya diturunkan khusus di footer. */
		--ds-control-height: 34px;
		--ds-font-body: 12px;
		--ds-control-padding-x: 6px;
		width: auto !important;
		min-width: 62px;
		margin-top: 0 !important;
		border: 1px solid var(--color-line);
		border-radius: var(--ds-radius-control, 0);
		background: var(--color-paper);
		color: var(--color-ink);
		font-weight: 600 !important;
	}

	@media (max-width: 1200px) {
		.log-filter { grid-template-columns: repeat(3, minmax(150px, 1fr)); }
		.log-filter-aksi { justify-content: flex-start; }
	}
	@media (max-width: 720px) {
		.log-filter { grid-template-columns: 1fr; }
		.log-bersih-semua { border-left: 0; padding-left: 0; border-top: 1px solid #f0d9a8; padding-top: 12px; }
	}
</style>
