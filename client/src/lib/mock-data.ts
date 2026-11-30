import type { AuthUser } from "@/models/auth";
import type { Message } from "@/models/models";

export const mockCurrentUser: AuthUser = {
  id: "mock-user-alex",
  displayName: "Alex Rivera",
  email: "alex.rivera@example.com",
};

const mockUserId = mockCurrentUser.id;

export const mockRooms = [
  { id: "global", name: "Global Chat", type: "room" },
  { id: "room:design-review", name: "Design Review", type: "room" },
  { id: "room:release-planning", name: "Release Planning", type: "room" },
  { id: "dm:maya", name: "Maya Chen", type: "dm" },
  { id: "dm:sam", name: "Sam Patel", type: "dm" },
];

const baseTime = new Date("2026-07-09T14:00:00.000Z").getTime();
const minutesAgo = (minutes: number) => baseTime - minutes * 60 * 1000;

export const mockTypingUsers = [
  { userId: "Maya Chen", displayName: "Maya Chen", roomId: "global" },
];

export const mockMessages: Message[] = [
  {
    messageId: "mock-001",
    userId: "Maya Chen",
    content: "Morning. I pulled the latest visual reference notes into the global room so we can check spacing and message density.",
    contentType: "text",
    createdAt: minutesAgo(95),
    roomId: "global",
    status: "read",
    statuses: [{ userId: mockUserId, status: "read", updatedAt: minutesAgo(94) }],
  },
  {
    messageId: "mock-002",
    userId: mockUserId,
    authorDisplayName: mockCurrentUser.displayName,
    content: "Thanks. I want enough history here to test scrolling, compact mode, and the larger bubble layout without depending on the API.",
    contentType: "text",
    createdAt: minutesAgo(88),
    roomId: "global",
    status: "read",
    statuses: [
      { userId: "Maya Chen", status: "read", updatedAt: minutesAgo(87) },
      { userId: "Sam Patel", status: "read", updatedAt: minutesAgo(86) },
    ],
  },
  {
    messageId: "mock-003",
    userId: "Sam Patel",
    content: "This one is intentionally longer so the message wrapping is visible on narrow screens. It should break naturally and keep the timestamp/status row readable.",
    contentType: "text",
    createdAt: minutesAgo(81),
    roomId: "global",
    status: "delivered",
    statuses: [{ userId: mockUserId, status: "read", updatedAt: minutesAgo(80) }],
  },
  {
    messageId: "mock-004",
    userId: "Priya Shah",
    content: "Checklist:\n- sidebar remains usable\n- current-user messages align correctly\n- multiline copy keeps whitespace\n- local sends append at the bottom",
    contentType: "text",
    createdAt: minutesAgo(73),
    roomId: "global",
    status: "read",
    statuses: [{ userId: mockUserId, status: "read", updatedAt: minutesAgo(72) }],
  },
  {
    messageId: "mock-005",
    userId: mockUserId,
    authorDisplayName: mockCurrentUser.displayName,
    content: "I will try a local optimistic send after this. The mock path should keep the interaction visible but avoid sockets entirely.",
    contentType: "text",
    createdAt: minutesAgo(65),
    roomId: "global",
    status: "delivered",
    statuses: [
      { userId: "Maya Chen", status: "delivered", updatedAt: minutesAgo(64) },
      { userId: "Sam Patel", status: "read", updatedAt: minutesAgo(63) },
    ],
  },
  {
    messageId: "mock-006",
    userId: "Maya Chen",
    content: "The read receipt icon should only appear on Alex's messages. Others should render names, colors, and timestamps normally.",
    contentType: "text",
    createdAt: minutesAgo(58),
    roomId: "global",
    status: "read",
    statuses: [{ userId: mockUserId, status: "read", updatedAt: minutesAgo(57) }],
  },
  {
    messageId: "mock-007",
    userId: "Jordan Lee",
    content: "Adding another voice here for color/avatar hashing. This also gives the scroll container a bit more depth.",
    contentType: "text",
    createdAt: minutesAgo(49),
    roomId: "global",
    status: "read",
    statuses: [{ userId: mockUserId, status: "read", updatedAt: minutesAgo(48) }],
  },
  {
    messageId: "mock-008",
    userId: mockUserId,
    authorDisplayName: mockCurrentUser.displayName,
    content: "Compact view should feel closer to a chat log, while large view should still show the same content and statuses.",
    contentType: "text",
    createdAt: minutesAgo(41),
    roomId: "global",
    status: "sent",
    statuses: [{ userId: "Maya Chen", status: "sent", updatedAt: minutesAgo(40) }],
  },
  {
    messageId: "mock-009",
    userId: "Sam Patel",
    content: "Refreshing the page should reset to these canned messages. No database, API service, auth listener, or socket server required.",
    contentType: "text",
    createdAt: minutesAgo(32),
    roomId: "global",
    status: "read",
    statuses: [{ userId: mockUserId, status: "read", updatedAt: minutesAgo(31) }],
  },
  {
    messageId: "mock-010",
    userId: "Maya Chen",
    content: "I am leaving the typing indicator visible so screenshots can capture that state too.",
    contentType: "text",
    createdAt: minutesAgo(22),
    roomId: "global",
    status: "read",
    statuses: [{ userId: mockUserId, status: "read", updatedAt: minutesAgo(21) }],
  },
  {
    messageId: "mock-011",
    userId: mockUserId,
    authorDisplayName: mockCurrentUser.displayName,
    content: "Final seeded message from the current user. Sending another message should append below this with Sent status.",
    contentType: "text",
    createdAt: minutesAgo(12),
    roomId: "global",
    status: "sent",
    statuses: [{ userId: "Maya Chen", status: "sent", updatedAt: minutesAgo(11) }],
  },
  {
    messageId: "mock-012",
    userId: "Priya Shah",
    content: "Looks ready for visual review.",
    contentType: "text",
    createdAt: minutesAgo(5),
    roomId: "global",
    status: "delivered",
    statuses: [{ userId: mockUserId, status: "delivered", updatedAt: minutesAgo(4) }],
  },
];
