<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import type { LayoutProps } from './$types';
	import { provideChatPreferences } from '#lib/ui/preferences.svelte.ts';
	import { clearLegacyGuest, readLegacyGuest, watchSessionChanges } from '#lib/ui/guest-session.ts';

	let { data, children }: LayoutProps = $props();
	const preferences = provideChatPreferences();

	onMount(() => {
		preferences.restore();
		return watchSessionChanges(() => void refreshAll());
	});

	$effect(() => {
		if (data.session && !data.mock) {
			const legacy = readLegacyGuest();
			if (legacy?.id === data.session.user.id) clearLegacyGuest(legacy.token);
		}
	});
</script>

<svelte:head>
	<title>Banter Box</title>
	<meta name="description" content="A place for banter" />
</svelte:head>

{@render children()}
