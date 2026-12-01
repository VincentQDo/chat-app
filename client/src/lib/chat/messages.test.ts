import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Message } from '#lib/types.ts';
import { deliveryLabel, mergeMessages, messageLimit, ReceiptBuffer } from './messages.ts';

function message(index: number): Message {
  return { messageId: String(index), userId: 'sender', roomId: 'global', content: String(index), createdAt: index };
}

test('a late history response preserves live messages and newer receipts', () => {
  const live = { ...message(1), statuses: [{ userId: 'reader', status: 'read' as const, updatedAt: 5 }] };
  const history = { ...message(1), statuses: [{ userId: 'reader', status: 'delivered' as const, updatedAt: 2 }] };
  const result = mergeMessages([live, message(2)], [history]);
  assert.deepEqual(result.map(row => row.messageId), ['1', '2']);
  assert.equal(deliveryLabel(result[0]), 'Read');
  assert.deepEqual(result[0].statuses, live.statuses);
});

test('repeated reconnects keep one copy of the newest messages within the retention limit', () => {
  const rows = Array.from({ length: messageLimit + 20 }, (_, i) => message(i));
  const result = mergeMessages(mergeMessages([], rows), rows.slice(0, 100).reverse());
  assert.deepEqual(result.map(row => row.messageId), rows.slice(-messageLimit).map(row => row.messageId));
});

test('receipts delivered before a send acknowledgment are applied when the message arrives', () => {
  const buffer = new ReceiptBuffer();
  const receipt = { messageId: '1', userId: 'peer', status: 'read' as const };
  assert.deepEqual(buffer.apply([], [receipt]), []);
  assert.equal(deliveryLabel(buffer.reconcile(message(1))), 'Read');
  assert.equal(deliveryLabel(buffer.reconcile(message(1))), 'Sent');
});
