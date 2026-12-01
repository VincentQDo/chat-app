import type { AuthUser, Message, TypingUser } from '#lib/types.ts';
import { mergeMessages, ReceiptBuffer } from './messages';

interface RoomOptions {
  roomId: string;
  user: AuthUser;
  mock: boolean;
  messages: Message[];
  mockTyping: TypingUser[];
  historyError: boolean;
}

type Command =
  | { type: 'receipt-preference'; enabled?: boolean }
  | { type: 'message'; content: string }
  | { type: 'typing:start' | 'typing:stop' }
  | { type: 'read'; statuses: { messageId: string }[] };

export class Room {
  messages = $state.raw<Message[]>([]);
  members = $state.raw<Array<AuthUser & { online: boolean; present: boolean }>>([]);
  typing = $state.raw<TypingUser[]>([]);
  ready = $state(false);
  pending = $state.raw<Message | null>(null);
  unread = $state(0);
  connectionError = $state('');
  historyError = $state(false);
  sendError = $state('');
  earlier = $state(false);
  newer = $state(false);
  paging = $state(false);
  draft = $state('');

  readonly options: RoomOptions;
  readonly #path: string;
  readonly #lifetime = new AbortController();
  #source?: EventSource;
  #historyRequest?: AbortController;
  #streamId?: string;
  #incomingVersion = 0;
  #focused = false;
  #reading = false;
  // Membership is consumed only by the asynchronous read command.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  #visible = new Set<string>();
  preferencePending = $state(false);
  receiptsEnabled = $state<boolean | null>(null);

  visibility(id: string, visible: boolean) {
    if (visible) this.#visible.add(id);
    else this.#visible.delete(id);
    if (visible) void this.#markRead();
  }

  async preference(enabled?: boolean) {
    if (this.preferencePending) return;
    this.preferencePending = true;
    try {
      const response = await this.#command({ type: 'receipt-preference', enabled });
      this.receiptsEnabled = (await response.json()).enabled;
      void this.#markRead();
    } catch {
      this.receiptsEnabled = null;
    } finally {
      this.preferencePending = false;
    }
  }

  #typingSent = false;
  #typingWanted = false;
  #typingPending = false;
  #typingTimer?: ReturnType<typeof setTimeout>;
  #retryTimer?: ReturnType<typeof setTimeout>;
  #retryDelay = 1000;
  #conversationTimer?: ReturnType<typeof setTimeout>;
  #receipts = new ReceiptBuffer();

  constructor(options: RoomOptions) {
    this.options = options;
    this.#path = `/api/rooms/${encodeURIComponent(options.roomId)}`;
    this.messages = mergeMessages([], options.messages);
    this.earlier = !options.mock && options.messages.length >= 100;
    this.typing = options.mock ? options.mockTyping : [];
    this.ready = options.mock;
    this.historyError = options.historyError;
  }

  connect(refreshConversations: () => void, sessionEnded: () => void) {
    if (this.options.mock || this.#lifetime.signal.aborted) return;
    const source = new EventSource(`${this.#path}/events`);
    this.#source = source;
    const refreshList = () => {
      if (this.#conversationTimer) return;
      this.#conversationTimer = setTimeout(() => {
        this.#conversationTimer = undefined;
        refreshConversations();
      }, 100);
    };

    source.addEventListener('ready', event => {
      const { streamId, members } = JSON.parse(event.data);
      this.#streamId = streamId;
      this.members = members;
      this.ready = true;
      this.connectionError = '';
      this.#retryDelay = 1000;
      this.typing = [];
      this.#typingSent = false;
      this.#typingWanted = false;
      void this.preference();
      refreshList();
      void this.refreshHistory();
    });
    source.addEventListener('room:joined', event => {
      const member = JSON.parse(event.data);
      this.members = [...this.members.filter(user => user.id !== member.id), member];
    });
    source.addEventListener('room:left', event => {
      const { id } = JSON.parse(event.data);
      this.members = this.options.roomId === 'global'
        ? this.members.filter(user => user.id !== id)
        : this.members.map(user => user.id === id ? { ...user, present: false } : user);
    });
    source.addEventListener('presence', event => {
      const { id, online } = JSON.parse(event.data);
      this.members = this.members.map(user => user.id === id ? { ...user, online } : user);
    });
    source.addEventListener('message', event => {
      const { message } = JSON.parse(event.data) as { message?: Message };
      if (!message || message.roomId !== this.options.roomId) return;
      this.#incomingVersion++;
      const unseen = !this.messages.some(item => item.messageId === message.messageId);
      if (!this.newer) this.#receive([message]);
      if (!unseen || message.userId === this.options.user.id) return;
      if (this.#focused && !document.hidden) void this.#markRead();
      else {
        this.unread++;
        if ('Notification' in window && Notification.permission === 'granted') {
          try { new Notification('New message', { body: message.content }); } catch { /* Unsupported on some mobile browsers. */ }
        }
      }
    });
    const onReceipts = (event: MessageEvent) => {
      const data = JSON.parse(event.data);
      if (data.roomId === this.options.roomId) this.messages = this.#receipts.apply(this.messages, data.success.statuses);
    };
    source.addEventListener('read', onReceipts);
    source.addEventListener('delivered', onReceipts);
    source.addEventListener('typing:start', event => {
      const user = JSON.parse(event.data) as TypingUser;
      if (user.roomId === this.options.roomId && user.userId !== this.options.user.id &&
          !this.typing.some(current => current.userId === user.userId)) {
        this.typing = [...this.typing, user].slice(-30);
      }
    });
    source.addEventListener('typing:stop', event => {
      const user = JSON.parse(event.data) as TypingUser;
      if (user.roomId === this.options.roomId) this.typing = this.typing.filter(item => item.userId !== user.userId);
    });
    source.addEventListener('conversations:changed', refreshList);
    source.addEventListener('receipt-preference', event => {
      this.receiptsEnabled = JSON.parse(event.data).enabled;
      void this.#markRead();
    });
    source.addEventListener('session:ended', () => {
      this.dispose();
      sessionEnded();
    });
    source.onerror = () => {
      this.ready = false;
      this.#streamId = undefined;
      this.#historyRequest?.abort();
      this.typing = [];
      this.connectionError = 'Reconnecting…';
      if (source.readyState === EventSource.CLOSED && !this.#lifetime.signal.aborted) {
        // Browsers stop retrying after some HTTP errors (including an initial 503).
        clearTimeout(this.#retryTimer);
        this.#retryTimer = setTimeout(async () => {
          const status = await this.refreshHistory();
          if (this.#lifetime.signal.aborted) return;
          if (status === 401) {
            this.dispose();
            sessionEnded();
          } else if (status === 404) {
            this.connectionError = 'Chat room unavailable.';
          } else {
            this.connect(refreshConversations, sessionEnded);
          }
        }, this.#retryDelay);
        this.#retryDelay = Math.min(this.#retryDelay * 2, 15000);
      }
    };
  }

  dispose() {
    this.#source?.close();
    clearTimeout(this.#typingTimer);
    clearTimeout(this.#conversationTimer);
    clearTimeout(this.#retryTimer);
    this.#historyRequest?.abort();
    this.#lifetime.abort();
    this.ready = false;
  }

  #receive(items: Message[]) {
    if (this.messages.length >= 200 && items.some(row => !this.messages.some(old => old.messageId === row.messageId))) this.earlier = true;
    this.messages = mergeMessages(this.messages, items.map(message => this.#receipts.reconcile(message)));
  }

  async page(direction: 'before' | 'after') {
    const edge = direction === 'before' ? this.messages.at(0) : this.messages.at(-1);
    if (!edge || this.paging) return;
    const version = this.#incomingVersion;
    this.paging = true;
    this.#historyRequest?.abort();
    try {
      const query = "cursor=" + encodeURIComponent(`${direction}:${edge.createdAt}:${edge.messageId}`);
      const response = await fetch(this.#path + '/messages?' + query, {
        signal: AbortSignal.any([this.#lifetime.signal, AbortSignal.timeout(15000)])
      });
      if (!response.ok) throw new Error('History unavailable');
      const rows: Message[] = await response.json();
      if (direction === 'before') {
        const previous = this.messages.slice(0, 200 - rows.length);
        this.newer ||= previous.length < this.messages.length;
        this.messages = mergeMessages(previous, rows);
        this.earlier = rows.length === 100;
      } else {
        this.earlier ||= this.messages.length + rows.length > 200;
        this.#receive(rows);
        // A live event can arrive after the database selects the last page.
        this.newer = rows.length === 100 || version !== this.#incomingVersion;
      }
      this.historyError = false;
    } catch {
      this.historyError = true;
    } finally {
      this.paging = false;
    }
  }

  async refreshHistory() {
    this.#historyRequest?.abort();
    const request = new AbortController();
    this.#historyRequest = request;
    try {
      const response = await fetch(`${this.#path}/messages`, {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(15000)]), cache: 'no-store',
      });
      if (!response.ok) {
        if (!request.signal.aborted) this.historyError = true;
        return response.status;
      }
      const history: Message[] = await response.json();
      if (request.signal.aborted) return;
      if (!this.newer && !this.paging) {
        if (history.length >= 100 && !history.some(row => this.messages.some(old => old.messageId === row.messageId))) {
          const last = history.at(-1)!;
          this.messages = this.messages.filter(row => row.createdAt >= last.createdAt);
        }
        this.#receive(history);
        this.earlier ||= history.length >= 100;
      }
      this.historyError = false;
      if (this.#focused) void this.#markRead();
      return response.status;
    } catch {
      if (!request.signal.aborted) this.historyError = true;
    }
  }

  async #command(command: Command): Promise<Response> {
    if (!this.#streamId) throw new Error('Reconnect to send');
    const response = await fetch(`${this.#path}/commands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ streamId: this.#streamId, ...command }),
      signal: AbortSignal.any([this.#lifetime.signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok) throw new Error('Chat command failed');
    return response;
  }

  focus(focused: boolean) {
    this.#focused = focused;
    if (focused) {
      this.unread = 0;
      void this.#markRead();
    } else {
      this.#setTyping(false);
    }
  }

  async #markRead() {
    if (this.#reading || !this.ready || !this.receiptsEnabled || document.hidden) return;
    this.#reading = true;
    try {
      while (this.receiptsEnabled && document.hasFocus() && !document.hidden && this.ready) {
        const unread = this.messages.filter(message => this.#visible.has(message.messageId) && message.userId !== this.options.user.id &&
          !message.statuses?.some(s => s.userId === this.options.user.id && s.status === 'read')).slice(0, 100);
        if (!unread.length) return;
        const ids = unread.map(({ messageId }) => ({ messageId }));
        const response = await this.#command({ type: 'read', statuses: ids });
        const { statuses } = await response.json();
        if (!statuses.length) return;
        this.messages = this.#receipts.apply(this.messages, statuses);
      }
    } catch {
      // A reconnect, refocus or incoming message will retry outstanding reads.
    } finally {
      this.#reading = false;
    }
  }

  input(value: string) {
    this.draft = value;
    clearTimeout(this.#typingTimer);
    this.#setTyping(Boolean(value.trim()));
    if (value.trim()) this.#typingTimer = setTimeout(() => this.#setTyping(false), 3000);
  }

  #setTyping(wanted: boolean) {
    this.#typingWanted = wanted;
    if (!this.options.mock && this.ready && !this.#typingPending) void this.#flushTyping();
  }

  async #flushTyping() {
    this.#typingPending = true;
    try {
      while (this.ready && this.#typingSent !== this.#typingWanted) {
        const wanted = this.#typingWanted;
        await this.#command({ type: wanted ? 'typing:start' : 'typing:stop' });
        this.#typingSent = wanted;
      }
    } catch {
      // Typing is transient and will be sent again on the next input.
    } finally {
      this.#typingPending = false;
    }
  }

  async send() {
    const draft = this.draft;
    const content = draft.trim();
    if (!content || this.pending || !this.ready) return;
    const outgoing: Message = {
      messageId: crypto.randomUUID(),
      userId: this.options.user.id,
      authorDisplayName: this.options.user.displayName,
      roomId: this.options.roomId, content, createdAt: Date.now(), status: 'sent',
    };
    this.pending = outgoing;
    this.sendError = '';
    this.#setTyping(false);
    clearTimeout(this.#typingTimer);
    try {
      if (this.options.mock) {
        this.#receive([outgoing]);
      } else {
        const response = await this.#command({ type: 'message', content });
        const { message } = await response.json();
        this.#incomingVersion++;
        if (!this.newer) this.#receive([message]);
      }
      if (this.draft === draft) this.draft = '';
    } catch {
      if (!this.#lifetime.signal.aborted) this.sendError = 'Delivery could not be confirmed. Check the conversation before resending.';
    } finally {
      this.pending = null;
    }
  }
}
