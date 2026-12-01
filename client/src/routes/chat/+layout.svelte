<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto, invalidate, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';
	import ChatSidebar from '#lib/ui/ChatSidebar.svelte';
	import GuestDialogs from '#lib/ui/GuestDialogs.svelte';
	import { announceSessionChange, clearLegacyGuest, postJson } from '#lib/ui/guest-session.ts';

	let { data, children }: LayoutProps = $props();
	let drawer = $state<HTMLDialogElement>();
	let dialogs = $state<ReturnType<typeof GuestDialogs>>();
	let hydrated = $state(false);
	onMount(() => { hydrated = true; });

	let desktopOpen = $state(true);
	let mobileOpen = $state(false);
	let feedback = $state('');
	let logoutPending = false;
	let themePending = $state(false);
	let selectedTheme = $state<string | null>(null);

	let roomId = $derived(page.params.roomId);
	let title = $derived(roomId
		? data.conversations.find(room => room.roomId === roomId)?.peer.displayName || 'Direct message'
		: 'Global Chat');

	function toggleSidebar() {
		if (!window.matchMedia('(max-width: 767px)').matches) {
			desktopOpen = !desktopOpen;
			return;
		}
		if (drawer?.open) drawer.close();
		else {
			mobileOpen = true;
			drawer?.showModal();
		}
	}

	function closeDrawer() {
		if (drawer?.open) drawer.close();
	}

	function keyboardShortcut(event: KeyboardEvent) {
		if (event.key.toLowerCase() === 'b' && (event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			toggleSidebar();
		}
	}

	async function logout() {
		if (logoutPending) return;
		logoutPending = true;
		feedback = '';
		try {
			const res = await postJson('/api/session/logout', {});
			if (!res.ok) throw new Error('Sign-out failed');
			if (!data.mock) clearLegacyGuest();
			announceSessionChange();
			await goto(resolve('/signin'), { refreshAll: true, replaceState: true });
		} catch {
			feedback = 'Could not sign out. Try again.';
		} finally {
			logoutPending = false;
		}
	}

	async function setTheme(theme: string) {
		if (themePending || !data.themeSwitcherEnabled) return;
		themePending = true;
		feedback = '';
		try {
			const res = await postJson('/api/theme', { theme });
			if (!res.ok) throw new Error('Theme update failed');
			document.documentElement.dataset.theme = theme;
			selectedTheme = theme;
		} catch {
			feedback = 'Could not save your theme. Try again.';
		} finally {
			themePending = false;
		}
	}
</script>

<svelte:window onkeydown={keyboardShortcut} />

{#snippet sidebar()}
	{#if data.session}
		<ChatSidebar
			user={data.session.user}
			{hydrated}
			mock={data.mock}
			conversations={data.conversations}
			listFailed={data.conversationsError}
			theme={selectedTheme ?? data.theme}
			themePending={themePending}
			showThemes={data.themeSwitcherEnabled}
			onNavigate={closeDrawer}
			onNewChat={() => { closeDrawer(); dialogs?.openNewChat(); }}
			onShare={() => { closeDrawer(); dialogs?.openShare(); }}
			onLogout={logout}
			onTheme={setTheme}
			onReload={() => invalidate('app:conversations')}
		/>
	{/if}
{/snippet}

{#if data.sessionError}
	<main class="grid justify-items-center gap-3 p-6">
		<p role="alert">Could not check your session.</p>
		<button class="btn" disabled={!hydrated} onclick={() => refreshAll()}>Try again</button>
	</main>
{:else if data.session}
	<div class="bg-base-200 flex h-dvh min-h-0">
		{#if desktopOpen}
			<aside class="hidden w-64 shrink-0 md:block">{@render sidebar()}</aside>
		{/if}
		<main class="bg-base-100 flex min-w-0 flex-1 flex-col overflow-hidden md:m-2 md:rounded-box">
			<header class="border-base-300 flex min-h-14 shrink-0 items-center gap-2 border-b px-2">
				<button type="button" class="btn btn-ghost btn-square" aria-label="Toggle Sidebar" disabled={!hydrated} onclick={toggleSidebar}>
					<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="size-5">
						<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M9 4v16"></path>
					</svg>
				</button>
				<h1 class="truncate text-lg font-semibold">{title}</h1>
			</header>
			{#if feedback}<p role="alert" class="text-error px-3">{feedback}</p>{/if}
			{@render children()}
		</main>
	</div>
	<dialog bind:this={drawer} class="modal modal-start" aria-label="Sidebar" onclose={() => mobileOpen = false}>
		<div class="modal-box bg-base-200 flex h-dvh w-72 max-w-[88vw] flex-col p-0">
			<form method="dialog" class="flex justify-end p-1"><button class="btn btn-ghost btn-sm">Close sidebar</button></form>
			{#if mobileOpen}{@render sidebar()}{/if}
		</div>
		<form method="dialog" class="modal-backdrop"><button aria-label="Dismiss sidebar">Close</button></form>
	</dialog>
	<GuestDialogs guestId={data.session.user.id} bind:this={dialogs} />
{/if}
