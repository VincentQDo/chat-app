<script lang="ts">
  import type { PageProps } from './$types';
  import ChatRoom from '#lib/chat/ChatRoom.svelte';

  let { data }: PageProps = $props();
</script>

{#if data.session}
  {#key data.roomId + '/' + data.session.user.id}
    <ChatRoom options={{ roomId: data.roomId, user: data.session.user, mock: data.mock, messages: data.messages,
      mockTyping: data.mockTyping, historyError: data.historyError }} />
  {/key}
{/if}
