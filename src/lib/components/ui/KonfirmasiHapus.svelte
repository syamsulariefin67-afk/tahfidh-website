<script lang="ts">
	import Button from './Button.svelte';

	let {
		judul = 'Hapus data',
		entitas = 'data',
		jumlahTampil = 0,
		labelTampil = '',
		labelSemua = '',
		keteranganTampil = '',
		keteranganSemua = '',
		softTampil = false,
		onclose,
		onkonfirmasi
	}: {
		judul?: string;
		entitas?: string;
		jumlahTampil?: number;
		labelTampil?: string;
		labelSemua?: string;
		keteranganTampil?: string;
		keteranganSemua?: string;
		softTampil?: boolean;
		onclose: () => void;
		onkonfirmasi: (mode: 'semua' | 'tampil') => Promise<void> | void;
	} = $props();

	let mode = $state<'semua' | 'tampil'>(jumlahTampil > 0 ? 'tampil' : 'semua');
	let teks = $state('');
	let busy = $state(false);
	let galat = $state('');
	const siap = $derived(teks.trim().toUpperCase() === 'HAPUS');

	async function kirim() {
		if (!siap || busy) return;
		busy = true;
		galat = '';
		try {
			await onkonfirmasi(mode);
		} catch (error) {
			galat = error instanceof Error ? error.message : 'Data gagal dihapus.';
		} finally {
			busy = false;
		}
	}
</script>

<div class="dialog-latar fixed inset-0 z-[120] grid place-items-center p-4" role="presentation">
	<div
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="hapus-judul"
		class="dialog-panel w-full max-w-lg rounded-2xl bg-white p-5"
	>
		<div class="flex items-start gap-3">
			<span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-100 text-xl font-bold text-rose-700">!</span>
			<div>
				<h3 id="hapus-judul" class="text-base font-semibold text-ink">{judul}</h3>
				<p class="mt-1 text-sm text-muted">{softTampil && mode === 'tampil' ? `${entitas} hanya disembunyikan dari daftar; setoran dan riwayat operasional tetap tersimpan.` : 'Pilih cakupan data yang akan dihapus. Tindakan ini permanen.'}</p>
			</div>
		</div>

		<div class="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm leading-6 text-rose-800">
			{#if softTampil && mode === 'tampil'}
				<strong>Perhatian:</strong> {entitas} akan hilang dari tampilan, tetapi setoran harian dan riwayat terkait <strong>tidak dihapus</strong>
			{:else}
				<strong>Peringatan keras:</strong> data yang dihapus{entitas ? ` (${entitas})` : ''} tidak dapat dikembalikan.
				Pastikan Anda sudah membuat cadangan (backup) bila data ini masih dibutuhkan.
			{/if}
		</div>

		<fieldset class="mt-4">
			<legend class="text-[11px] font-bold uppercase tracking-wide text-muted">Cakupan hapus</legend>
			<div class="mt-2 space-y-2">
				<label
					class={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-3 text-sm transition ${mode === 'tampil' ? 'border-leaf bg-[#f2faf5]' : 'border-line'} ${jumlahTampil === 0 ? 'opacity-50' : ''}`}
				>
					<input type="radio" bind:group={mode} value="tampil" disabled={jumlahTampil === 0} class="mt-1 accent-leaf" />
					<span>
						<strong>{labelTampil || `Hanya data yang tampil (${jumlahTampil})`}</strong>
						<span class="mt-0.5 block text-xs text-muted">
							{keteranganTampil || `Menghapus ${entitas} yang lolos filter/pencarian saat ini saja.`}
						</span>
					</span>
				</label>

				<label
					class={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-3 text-sm transition ${mode === 'semua' ? 'border-rose-300 bg-rose-50' : 'border-line'}`}
				>
					<input type="radio" bind:group={mode} value="semua" class="mt-1 accent-rose-600" />
					<span>
						<strong>{labelSemua || `Semua ${entitas} beserta data terkait`}</strong>
						<span class="mt-0.5 block text-xs text-muted">
							{keteranganSemua || `Menghapus seluruh ${entitas} pada bagian ini, termasuk riwayat yang bergantung padanya.`}
						</span>
					</span>
				</label>
			</div>
		</fieldset>

		<label class="mt-4 block text-sm font-medium text-ink">
			Ketik <strong class="text-rose-700">HAPUS</strong> untuk melanjutkan
			<input
				bind:value={teks}
				type="text"
				autocomplete="off"
				spellcheck="false"
				placeholder="HAPUS"
				class="mt-1.5 w-full rounded-xl border border-line px-3 py-2.5 uppercase tracking-widest"
				onkeydown={(event) => { if (event.key === 'Enter') void kirim(); }}
			/>
		</label>

		{#if galat}<p role="alert" class="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{galat}</p>{/if}

		<div class="mt-5 flex justify-end gap-2">
			<Button variant="secondary" onclick={onclose} disabled={busy}>Batal</Button>
			<button type="button" class="tombol-hapus" onclick={kirim} disabled={!siap || busy}>
				{busy ? 'Memproses…' : softTampil && mode === 'tampil' ? 'Sembunyikan dari daftar' : 'Hapus permanen'}
			</button>
		</div>
	</div>
</div>

<style>
	.tombol-hapus {
		background: #b4233b;
		border: 1px solid #8f1b2e;
		color: #fff;
		font-weight: 650;
		cursor: pointer;
	}

	.tombol-hapus:hover:not(:disabled) {
		background: #8f1b2e;
	}

	.tombol-hapus:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
</style>
