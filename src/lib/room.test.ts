import { describe, expect, it } from "vitest";
import {
  MEMBER_COLORS,
  buildInviteUrl,
  createHostPeerId,
  createRoomId,
  normalizeMemberColor,
  normalizeRoomId,
  pickRandomColor,
} from "./room";

describe("room utilities", () => {
  it("creates a 128-bit hexadecimal room id", () => {
    const roomId = createRoomId();

    expect(roomId).toMatch(/^[a-f0-9]{32}$/);
  });

  it("accepts a raw code or a full invitation URL", () => {
    const roomId = "0123456789abcdef0123456789abcdef";

    expect(normalizeRoomId(roomId)).toBe(roomId);
    expect(normalizeRoomId(`https://example.github.io/app/#/join/${roomId}`)).toBe(roomId);
    expect(normalizeRoomId("not-a-room")).toBeNull();
  });

  it("derives a namespaced PeerJS host id", () => {
    expect(createHostPeerId("ABCDEF0123456789ABCDEF0123456789")).toBe(
      "tripchallengeabcdef0123456789abcdef0123456789",
    );
  });

  it("builds a hash-based invitation URL", () => {
    expect(
      buildInviteUrl(
        "0123456789abcdef0123456789abcdef",
        "https://example.github.io/app/?from=test#/old",
      ),
    ).toBe(
      "https://example.github.io/app/?from=test#/join/0123456789abcdef0123456789abcdef",
    );
  });

  it("only accepts colors from the shared member palette", () => {
    expect(normalizeMemberColor(MEMBER_COLORS[0])).toBe(MEMBER_COLORS[0]);
    expect(MEMBER_COLORS).toContain(pickRandomColor());
    expect(MEMBER_COLORS).toContain(normalizeMemberColor("red"));
  });
});
