<script lang="ts">
	type Tone = 'green' | 'red' | 'amber' | 'blue' | 'neutral';

	let { value, tone }: { value?: unknown; tone?: Tone } = $props();

	const text = $derived(String(value ?? '—'));
	const autoTone = $derived.by<Tone>(() => {
		const lower = text.toLowerCase();
		if (/(nonaktif|tidak|belum|gagal|ditolak|batal|absen|alpa|kurang)/.test(lower)) return 'red';
		if (/(aktif|tercapai|lengkap|ditutup|lulus|sudah|normal|final|disetujui|sesuai|hadir|sah)/.test(lower)) return 'green';
		if (/(sedang|dibuka|terbuka|draft|menunggu|diajukan|rencana|proses|sebagian)/.test(lower)) return 'amber';
		return 'neutral';
	});
	const finalTone = $derived(tone ?? autoTone);
</script>

<span
	class="badge"
	class:green={finalTone === 'green'}
	class:red={finalTone === 'red'}
	class:yellow={finalTone === 'amber'}
	class:blue={finalTone === 'blue'}
>{text}</span>
