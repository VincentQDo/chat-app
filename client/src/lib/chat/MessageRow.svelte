<script lang="ts">
  import type { AuthUser, Message } from '#lib/types.ts';
  import { deliveryLabel } from './messages';

  interface Props {
    message: Message;
    user: AuthUser;
    online?: boolean;
    compact: boolean;
    pending?: boolean;
    clock: Intl.DateTimeFormat;
  }
  let { message, user, online, compact, clock, pending = false }: Props = $props();
  const mine = $derived(message.userId === user.id);
  const name = $derived(mine ? user.displayName : message.authorDisplayName || message.userId);
</script>

<article data-message={message.messageId} class={compact ? 'grid min-w-0 grid-cols-[2rem_1fr] gap-x-3 py-1.5' : `chat ${mine ? 'chat-end' : 'chat-start'}`}>
  <div class={compact ? 'row-span-2' : 'chat-image avatar'}>
    <span aria-hidden="true" class="grid size-8 place-items-center rounded-full bg-base-300 text-xs font-semibold text-base-content">
      {Array.from(name)[0]?.toUpperCase() || '?'}
    </span>
  </div>
  <header class={`flex min-w-0 flex-wrap items-baseline gap-x-2 ${compact ? '' : 'chat-header mb-1'}`}>
    <span class="break-all text-sm font-semibold">{name}{mine ? ' (You)' : ''}</span>
    {#if online !== undefined}
      <span class="status" class:status-success={online} aria-label={online ? 'Online' : 'Away'} title={online ? 'Online' : 'Away'} role="img"></span>
    {/if}
    <time class="text-xs text-base-content/70" datetime={new Date(message.createdAt).toISOString()}>{clock.format(message.createdAt)}</time>
    {#if compact && mine}<span class="text-xs text-base-content/70">{pending ? 'Sending…' : deliveryLabel(message)}</span>{/if}
  </header>
  <p class={`min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${compact ? 'text-sm' : `chat-bubble ${mine ? 'chat-bubble-primary' : ''}`}`}>{message.content}</p>
  {#if !compact && mine}<span class="chat-footer mt-1 text-xs text-base-content/70">{pending ? 'Sending…' : deliveryLabel(message)}</span>{/if}
  {#if mine && message.statuses?.some(s => s.status === 'read' && s.userId !== user.id)}
    <details class="text-xs"><summary>Read by {message.statuses.filter(s => s.status === 'read' && s.userId !== user.id).length}</summary>
      <ul>{#each message.statuses.filter(s => s.status === 'read' && s.userId !== user.id) as receipt (receipt.userId)}
        <li>{receipt.displayName || receipt.userId}{#if receipt.updatedAt} · {clock.format(receipt.updatedAt)}{/if}</li>
      {/each}</ul>
    </details>
  {/if}
</article>
