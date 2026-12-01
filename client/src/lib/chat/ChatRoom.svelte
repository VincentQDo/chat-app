<script lang="ts">
  import { goto, invalidate } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onMount, tick, untrack } from 'svelte';
  import { getChatPreferences } from '#lib/ui/preferences.svelte.ts';
  import { Room } from './room.svelte';
  import MessageRow from './MessageRow.svelte';

  let { options }: { options: ConstructorParameters<typeof Room>[0] } = $props();
  const room = new Room(untrack(() => options));
  const preferences = getChatPreferences();
  const timeFormat: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  let clock = $state.raw(new Intl.DateTimeFormat('en-US', { ...timeFormat, timeZone: 'UTC' }));
  let scroller: HTMLDivElement;
  let transcript: HTMLDivElement;
  let editor: HTMLTextAreaElement;
  let roster = $state<HTMLDialogElement>();
  const present = $derived(room.members.filter(member => member.present).length);
  const online = $derived(new Set(room.members.filter(user => user.online).map(user => user.id)));
  let followMessages = true;

  const typingText = $derived.by(() => {
    const names = room.typing.map(user => user.displayName);
    if (names.length === 0) return '';
    if (names.length === 1) return `${names[0]} is typing…`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
    return `${names[0]} and ${names.length - 1} others are typing…`;
  });

  onMount(() => {
    clock = new Intl.DateTimeFormat(undefined, timeFormat);
    room.connect(
      () => void invalidate('app:conversations'),
      () => void goto(resolve('/signin'), { replaceState: true, refreshAll: true }),
    );
    const resize = new ResizeObserver(() => {
      if (followMessages) scroller.scrollTop = scroller.scrollHeight;
    });
    resize.observe(transcript);
    return () => {
      observer?.disconnect();
      resize.disconnect();
      room.dispose();
    };
  });

  async function loadPage(direction: 'before' | 'after') {
    const rows = Array.from(transcript.querySelectorAll<HTMLElement>('[data-message]'));
    const top = scroller.getBoundingClientRect().top;
    const anchor = rows.find(row => row.getBoundingClientRect().bottom > top);
    const position = anchor?.getBoundingClientRect().top;
    followMessages = false;
    await room.page(direction);
    await tick();
    if (anchor?.isConnected && position !== undefined) scroller.scrollTop += anchor.getBoundingClientRect().top - position;
  }

  let observer: IntersectionObserver | undefined;
  function observeRow(element: HTMLElement) {
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) room.visibility((entry.target as HTMLElement).dataset.id!, entry.isIntersecting);
    }, { root: scroller });
    observer.observe(element);
    return () => {
      observer?.unobserve(element);
      room.visibility(element.dataset.id!, false);
    };
  }

  function syncFocus() {
    room.focus(!document.hidden && document.hasFocus());
  }

  async function send(event?: SubmitEvent) {
    event?.preventDefault();
    followMessages = true;
    await room.send();
    await tick();
    if (editor) editor.style.height = '';
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') editor.blur();
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && window.matchMedia('(min-width: 768px)').matches) {
      event.preventDefault();
      void send();
    }
  }

  function input() {
    room.input(editor.value);
    editor.style.height = 'auto';
    editor.style.height = `${editor.scrollHeight}px`;
  }
</script>

<svelte:head><title>{room.unread ? `(${room.unread}) ` : ''}Banter Box</title></svelte:head>
<svelte:document onvisibilitychange={syncFocus} />
<svelte:window onfocus={syncFocus} onblur={() => room.focus(false)} />

<div class="flex min-h-0 flex-1 flex-col">
  {#if !options.mock}
    {#snippet members()}
      <ul class="max-h-56 overflow-y-auto">{#each room.members as member (member.id)}
        <li>{member.displayName} · {member.online ? 'Online' : 'Offline'}</li>
      {/each}</ul>
    {/snippet}
    <div class="flex justify-end px-3">
      <details class="hidden sm:block"><summary class="btn btn-ghost btn-sm">{present} in room</summary>{@render members()}</details>
      <button class="btn btn-ghost btn-sm sm:hidden" disabled={!room.ready} onclick={() => roster?.showModal()}>{present} in room</button>
    </div>
    <dialog bind:this={roster} class="modal modal-bottom" aria-label="Room members">
      <div class="modal-box"><h2 class="font-bold">Room members</h2>{@render members()}
        <form method="dialog"><button class="btn">Close</button></form>
      </div>
    </dialog>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users can scroll the transcript) -->
  <div bind:this={scroller} role="log" aria-label="Message history" aria-live="off" tabindex="0"
    class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6"
    onscroll={() => followMessages = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 100}>
    <div bind:this={transcript} class="mx-auto w-full max-w-4xl">
      {#if room.earlier}<button class="btn btn-sm" disabled={room.paging} onclick={() => loadPage('before')}>Load earlier</button>{/if}
      {#each room.messages as message (message.messageId)}
        <div data-id={message.messageId} {@attach observeRow}><MessageRow {message} online={options.mock || !room.ready ? undefined : online.has(message.authorPresenceId ?? '')} user={room.options.user} compact={preferences.compact} {clock} /></div>
      {/each}
      {#if room.newer}<button class="btn btn-sm" disabled={room.paging} onclick={() => loadPage('after')}>Load newer</button>{/if}
      {#if room.pending}
        <MessageRow message={room.pending} user={room.options.user} compact={preferences.compact} {clock} pending />
      {/if}
      {#if !room.messages.length && !room.pending && !room.historyError}
        <p class="py-5 text-sm text-base-content/70">No messages yet.</p>
      {/if}
      {#if typingText}<p class="mt-2 text-sm text-base-content/70" role="status">{typingText}</p>{/if}
    </div>
  </div>
  <footer class="shrink-0 border-t border-base-300 bg-base-100 p-3 sm:px-6">
    <div class="mx-auto w-full max-w-4xl">
      {#if !options.mock}
        <label class="label text-xs"><input class="checkbox checkbox-xs" type="checkbox" checked={room.receiptsEnabled === true}
          disabled={!room.ready || room.preferencePending || room.receiptsEnabled === null} onchange={e => room.preference(e.currentTarget.checked)} /> Send read receipts</label>
        {#if room.ready && room.receiptsEnabled === null && !room.preferencePending}
          <button class="link text-xs" onclick={() => room.preference()}>Retry receipt settings</button>
        {/if}
      {/if}
      {#if room.historyError}
        <p role="status" class="mb-2 text-sm">Message history is unavailable.
          <button class="link" onclick={() => room.refreshHistory()}>Retry</button>
        </p>
      {/if}
      {#if room.connectionError || room.sendError}
        <p class="mb-2 text-sm text-base-content/80" role="status">{room.sendError || room.connectionError}</p>
      {/if}
      <form class="flex items-end gap-2" onsubmit={send}>
        <textarea class="textarea min-h-10 max-h-32 min-w-0 flex-1 resize-none text-base"
          bind:this={editor} value={room.draft} aria-label="Message" placeholder="Type your message here..." rows="1" maxlength="2000"
          oninput={input} onkeydown={keydown} onfocus={() => room.focus(true)} onblur={() => room.focus(false)}></textarea>
        <button type="submit" aria-label="Send message" class="btn btn-primary"
          disabled={!room.ready || !!room.pending || !room.draft.trim()}>Send</button>
      </form>
    </div>
  </footer>
</div>
