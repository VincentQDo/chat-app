import type { Message, MessageStatus } from '#lib/types.ts';

export const messageLimit = 200;
export type Receipt = MessageStatus & { messageId: string };

const rank = { sent: 0, delivered: 1, read: 2 };

export function withStatuses(message: Message, updates: MessageStatus[]): Message {
  if (!updates.length) return message;
  const statuses = new Map(message.statuses?.map(status => [status.userId, status]));
  for (const update of updates) {
    const previous = statuses.get(update.userId);
    if (!previous || rank[update.status] > rank[previous.status] ||
        (update.status === previous.status && (update.updatedAt ?? 0) >= (previous.updatedAt ?? 0))) {
      statuses.set(update.userId, update);
    }
  }
  return { ...message, statuses: Array.from(statuses.values()) };
}

export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const messages = new Map(current.map(message => [message.messageId, message]));
  for (const message of incoming) {
    const previous = messages.get(message.messageId);
    messages.set(message.messageId, withStatuses(message, previous?.statuses ?? []));
  }
  return Array.from(messages.values())
    .sort((a, b) => a.createdAt - b.createdAt || (a.messageId < b.messageId ? -1 : a.messageId > b.messageId ? 1 : 0))
    .slice(-messageLimit);
}

export function deliveryLabel(message: Message): string {
  const statuses = message.statuses ?? [];
  if (message.status === 'read' || statuses.some(receipt => receipt.status === 'read')) return 'Read';
  if (message.status === 'delivered' || statuses.some(receipt => receipt.status === 'delivered')) return 'Delivered';
  return 'Sent';
}

// A sender can receive a receipt over SSE before its HTTP send resolves with the saved message.
export class ReceiptBuffer {
  #pending = new Map<string, Receipt[]>();

  reconcile(message: Message) {
    const receipts = this.#pending.get(message.messageId);
    if (!receipts) return message;
    this.#pending.delete(message.messageId);
    return withStatuses(message, receipts);
  }

  apply(messages: Message[], receipts: Receipt[]) {
    const known = new Set(messages.map(message => message.messageId));
    const updates = new Map<string, Receipt[]>();
    for (const receipt of receipts) {
      const target = known.has(receipt.messageId) ? updates : this.#pending;
      const existing = target.get(receipt.messageId) ?? [];
      target.set(receipt.messageId, [...existing, receipt].slice(-100));
    }
    while (this.#pending.size > messageLimit) {
      this.#pending.delete(this.#pending.keys().next().value!);
    }
    return messages.map(message => withStatuses(message, updates.get(message.messageId) ?? []));
  }
}
