export const ROOM_ID_PATTERN = /^[a-f0-9]{32}$/i;

export const MEMBER_COLORS = [
  "#d95d39",
  "#e09f3e",
  "#4f8f6f",
  "#3b82a0",
  "#7161a8",
  "#b35c7a",
  "#9a6b3f",
  "#557a46",
  "#c46a8a",
  "#477998",
] as const;

export type MemberRole = "host" | "guest";

export interface Member {
  id: string;
  role: MemberRole;
  label: string;
  color: string;
}

export type RoomStatus =
  | "idle"
  | "creating"
  | "joining"
  | "connected"
  | "ended"
  | "error";

export type RoomMode = "host" | "guest";

export function randomHex(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(values, (value) => value.toString(16).padStart(2, "0")).join("");
}

export function createRoomId(): string {
  return randomHex(16);
}

export function normalizeRoomId(input: string): string | null {
  const match = input.trim().match(/[a-f0-9]{32}/i);
  return match ? match[0].toLowerCase() : null;
}

export function createHostPeerId(roomId: string): string {
  const normalized = normalizeRoomId(roomId);
  if (!normalized) {
    throw new Error("Invalid room id");
  }

  return `tripchallenge${normalized}`;
}

export function buildInviteUrl(roomId: string, currentUrl: string): string {
  const normalized = normalizeRoomId(roomId);
  if (!normalized) {
    throw new Error("Invalid room id");
  }

  const url = new URL(currentUrl);
  url.hash = `/join/${normalized}`;
  return url.href;
}

export function pickRandomColor(): string {
  const index = crypto.getRandomValues(new Uint32Array(1))[0] % MEMBER_COLORS.length;
  return MEMBER_COLORS[index];
}

export function normalizeMemberColor(value: unknown): string {
  return typeof value === "string" && MEMBER_COLORS.includes(value as (typeof MEMBER_COLORS)[number])
    ? value
    : pickRandomColor();
}
