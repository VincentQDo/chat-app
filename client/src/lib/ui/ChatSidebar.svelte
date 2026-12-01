<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getChatPreferences } from './preferences.svelte';

	import type { AuthUser, Conversation } from '#lib/types.ts';
	type Props = {
		user: AuthUser;
		hydrated: boolean;
		mock: boolean;
		conversations: Conversation[];
		listFailed: boolean;
		theme: string;
		themePending: boolean;
		showThemes: boolean;
		onNavigate: () => void;
		onNewChat: () => void;
		onShare: () => void;
		onLogout: () => void;
		onReload: () => void;
		onTheme: (value: string) => void;
	};
	let { user, hydrated, mock, conversations, listFailed, theme, themePending, showThemes, onNavigate, onNewChat, onShare, onLogout, onReload, onTheme }: Props = $props();
	const prefs = getChatPreferences();
	const themeId = $props.id();
	let profile: HTMLDivElement;
	let profileButton: HTMLButtonElement;
	let profileOpen = $state(false);
	let links = $derived.by(() => {
		const counts: Record<string, number> = Object.create(null);
		counts['Global Chat'] = 1;
		for (const { peer } of conversations) {
			counts[peer.displayName] = (counts[peer.displayName] ?? 0) + 1;
		}
		return conversations.map(({ roomId, peer }) => ({
			roomId,
			href: '/chat/dm/' + encodeURIComponent(roomId),
			name: counts[peer.displayName] > 1 ? peer.displayName + ' · ' + peer.id.slice(0, 8) : peer.displayName,
			id: peer.id
		}));
	});

	function choose(action: () => void) {
		profileOpen = false;
		action();
	}
	function dismissProfile(event: KeyboardEvent) {
		if (event.key === 'Escape' && profileOpen) {
			event.preventDefault();
			profileOpen = false;
			profileButton.focus();
		}
	}
</script>

<svelte:window onkeydown={dismissProfile} onpointerdown={event => {
	if (profileOpen && event.target instanceof Node && !profile.contains(event.target)) profileOpen = false;
}} />

<nav aria-label="Chats" class="bg-base-200 text-base-content flex h-full min-h-0 w-full flex-col gap-4 p-3">
	<a class="px-2 py-3 text-lg font-semibold" href={resolve('/chat/global')} onclick={onNavigate}>Banterbox</a>
	{#if !mock}
		<button type="button" class="btn btn-outline justify-start" disabled={!hydrated} onclick={onNewChat}><span aria-hidden="true">+</span> New Chat</button>
	{/if}
	<div class="min-h-0 flex-1 overflow-y-auto">
		<p class="mb-1 px-2 text-sm font-medium opacity-70">Active Chats</p>
		<ul class="menu w-full p-0">
			<li>
				<a href={resolve('/chat/global')} aria-current={page.url.pathname === '/chat/global' ? 'page' : undefined}
					class:menu-active={page.url.pathname === '/chat/global'} onclick={onNavigate}>Global Chat</a>
			</li>
			{#each links as link (link.href)}
				<li><a href={resolve('/chat/dm/[roomId]', { roomId: link.roomId })} title={link.id} aria-current={page.url.pathname === link.href ? 'page' : undefined}
					class:menu-active={page.url.pathname === link.href} onclick={onNavigate}><span class="truncate">{link.name}</span></a></li>
			{/each}
		</ul>
		{#if listFailed}
			<p class="px-2 text-sm" role="alert">Could not load direct messages.</p>
			<button type="button" class="btn btn-ghost btn-sm" disabled={!hydrated} onclick={onReload}>Try again</button>
		{/if}
	</div>
	<div bind:this={profile} class="relative w-full" onfocusout={event => {
		if (event.relatedTarget instanceof Node && !profile.contains(event.relatedTarget)) profileOpen = false;
	}}>
		<button type="button" bind:this={profileButton} class="btn w-full justify-between" aria-label={user.displayName}
			aria-expanded={profileOpen} disabled={!hydrated} onclick={() => profileOpen = !profileOpen}>
			<span class="truncate">{user.displayName}</span><span aria-hidden="true">⌃</span>
		</button>
		{#if profileOpen}
		<div class="absolute bottom-full left-0 z-20 bg-base-100 mb-2 grid w-full gap-3 rounded-box border border-base-300 p-3 shadow-lg">
			<label class="flex items-center justify-between gap-2">
				Compact Mode
				<input type="checkbox" class="toggle toggle-sm" checked={prefs.compact} onchange={e => prefs.setCompact(e.currentTarget.checked)} />
			</label>
			{#if showThemes}
				<div class="flex items-center justify-between gap-2">
					<label for={themeId}>Theme</label>
					<select id={themeId} class="select select-sm w-auto" value={theme} disabled={themePending} onchange={e => onTheme(e.currentTarget.value)}>
						<option value="night">Night</option><option value="light">Light</option>
					</select>
				</div>
			{/if}
			<div role="menu" aria-label="Guest actions" class="grid gap-1">
				{#if !mock}<button type="button" role="menuitem" class="btn btn-ghost justify-start" onclick={() => choose(onShare)}>Share guest ID</button>{/if}
				<button type="button" role="menuitem" class="btn btn-ghost justify-start" onclick={() => choose(onLogout)}>Log out</button>
			</div>
		</div>
		{/if}
	</div>
</nav>
