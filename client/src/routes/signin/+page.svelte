<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { announceSessionChange, clearLegacyGuest, confirmSession, postJson, readLegacyGuest } from '#lib/ui/guest-session.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let username = $state('');
	let checking = $state(true);
	let failed = $state(false);
	let pending = $state(false);
	let error = $state('');

	function openChat() {
		const next = page.url.searchParams.get('next');
		const room = next?.match(/^\/chat\/dm\/([\w-]+)$/);
		const options = { replaceState: true, refreshAll: true };
		return room
			? goto(resolve('/chat/dm/[roomId]', { roomId: room[1] }), options)
			: goto(resolve('/chat/global'), options);
	}

	async function checkSession(signal?: AbortSignal) {
		checking = true;
		failed = false;
		try {
			if (data.sessionError) {
				await refreshAll();
				if (data.sessionError) throw new Error('Session lookup failed');
			}
			if (data.session) {
				await openChat();
				return;
			}
			const legacy = data.mock ? null : readLegacyGuest();
			if (!legacy) return;
			const { token } = legacy;
			const response = await postJson('/api/session/exchange', { token }, signal);
			if (response.status === 401) {
				clearLegacyGuest(token);
				return;
			}
			if (!response.ok) throw new Error('Guest migration failed');
			const { user } = await response.json();
			await confirmSession(user.id, signal);
			clearLegacyGuest(token);
			announceSessionChange();
			await openChat();
		} catch {
			if (!signal?.aborted) failed = true;
		} finally {
			if (!signal?.aborted) checking = false;
		}
	}

	onMount(() => {
		const controller = new AbortController();
		if (data.sessionError) {
			failed = true;
			checking = false;
		} else {
			void checkSession(controller.signal);
		}
		return () => controller.abort();
	});

	async function join(event: SubmitEvent) {
		event.preventDefault();
		if (checking || failed || data.sessionError || pending) return;
		pending = true;
		error = '';
		try {
			const response = await postJson('/api/session/guest', { username });
			if (response.status === 400) throw new Error('Choose a username between 1 and 40 characters.');
			if (!response.ok) throw new Error('Could not join the chat. Try again.');
			const { user } = await response.json();
			await confirmSession(user.id);
			announceSessionChange();
			await openChat();
		} catch (reason) {
			error = reason instanceof Error && !(reason instanceof TypeError) ? reason.message : 'Could not reach the chat service. Try again.';
		} finally {
			pending = false;
		}
	}
</script>

<main class="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-5 p-6">
	{#if data.sessionError || failed}
		<p role="alert">Could not check your session.</p>
		<button class="btn" disabled={checking} onclick={() => checkSession()}>Try again</button>
	{:else}
		<h1 class="text-3xl font-bold">Join the chat</h1>
		<form class="grid gap-4" onsubmit={join}>
			{#if error}<p class="text-error" role="alert">{error}</p>{/if}
			<label for="username" class="font-medium">Username</label>
			<input class="input w-full" id="username" name="username" autocomplete="nickname" maxlength="40" bind:value={username} required />
			<button class="btn btn-primary" disabled={checking || pending}>{pending ? 'Joining…' : 'Join chat'}</button>
		</form>
	{/if}
</main>
