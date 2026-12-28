<script lang="ts">
	let { w = '100%', h = 12, r = 6, kelas = '' }: {
		w?: string | number;
		h?: string | number;
		r?: string | number;
		kelas?: string;
	} = $props();
	const ukuran = (nilai: string | number) => (typeof nilai === 'number' ? `${nilai}px` : nilai);
</script>

<span
	class={`ds-skeleton ${kelas}`}
	style={`width:${ukuran(w)};height:${ukuran(h)};border-radius:${ukuran(r)}`}
	aria-hidden="true"
></span>
