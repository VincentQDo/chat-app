<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { postJson } from './guest-session';

	let { guestId }: { guestId: string } = $props();
	let share: HTMLDialogElement;
	let create: HTMLDialogElement;
	let sharedId: HTMLInputElement;
	let recipientId = $state('');
	let feedback = $state('');
	let error = $state('');
	let pending = $state(false);
	let request: AbortController | undefined;

	export function openShare() {
		feedback = '';
		share.showModal();
		sharedId.select();
	}
	export function openNewChat() {
		recipientId = '';
		error = '';
		pending = false;
		create.showModal();
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(guestId);
			feedback = 'Copied guest ID.';
		} catch {
			sharedId.focus();
			sharedId.select();
			feedback = 'Copy the selected guest ID.';
		}
	}
	async function startChat(event: SubmitEvent) {
		event.preventDefault();
		if (pending) return;
		const controller = new AbortController();
		request = controller;
		pending = true;
		error = '';
		try {
			const res = await postJson('/api/conversations', { recipientId: recipientId.trim() }, controller.signal);
			if (res.status === 401) {
				await goto(resolve('/signin'), { invalidateAll: true });
				return;
			}
			if (res.status === 404) throw new Error('No guest found with that ID.');
			if (res.status === 400) throw new Error('Enter another guest’s ID.');
			if (!res.ok) throw new Error('Could not start this chat. Try again.');
			const { roomId } = await res.json();
			if (controller.signal.aborted) return;
			create.close();
			await goto(resolve('/chat/dm/[roomId]', { roomId }), { invalidateAll: true });
		} catch (reason) {
			if (!controller.signal.aborted) error = reason instanceof Error && !(reason instanceof TypeError) ? reason.message : 'Could not reach the chat service. Try again.';
		} finally {
			if (request === controller) pending = false;
		}
	}
</script>

<dialog class="modal" aria-labelledby="share-heading" bind:this={share}>
	<div class="modal-box grid gap-4">
		<h2 id="share-heading" class="text-xl font-semibold">Share guest ID</h2>
		<p>Give this ID to someone who wants to message you.</p>
		<label for="share-id">Your guest ID</label>
		<input id="share-id" class="input w-full" bind:this={sharedId} value={guestId} readonly onfocus={e => e.currentTarget.select()} />
		<button class="btn btn-primary" onclick={copy}>Copy ID</button>
		{#if feedback}<p role="status">{feedback}</p>{/if}
		<form method="dialog"><button class="btn btn-ghost w-full">Close</button></form>
	</div>
</dialog>

<dialog class="modal" aria-labelledby="new-heading" bind:this={create} onclose={() => request?.abort()}>
	<div class="modal-box">
		<h2 id="new-heading" class="text-xl font-semibold">New direct message</h2>
		<p class="mt-2">Ask the other guest to share their guest ID from their profile menu.</p>
		<form class="mt-4 grid gap-3" onsubmit={startChat}>
			<label for="recipient">Recipient guest ID</label>
			<input id="recipient" class="input w-full" name="recipientId" autocapitalize="none" autocomplete="off" spellcheck="false" required bind:value={recipientId} />
			{#if error}<p role="alert" class="text-error">{error}</p>{/if}
			<button type="submit" class="btn btn-primary" disabled={pending}>{pending ? 'Opening chat…' : 'Start chat'}</button>
			<button type="button" class="btn btn-ghost" onclick={() => create.close()}>Close</button>
		</form>
	</div>
</dialog>
