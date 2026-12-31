import { describe, expect, it } from "vitest";
import { askClaudeDenial } from "@/lib/ask-claude-access";

const allowed = {
  userId: "owner",
  ownerId: "owner",
  verified: true,
};

describe("askClaudeDenial", () => {
  it("allows the owner after MFA", () => {
    expect(askClaudeDenial(allowed)).toBeNull();
  });

  it("refuses a visitor who is not signed in", () => {
    expect(askClaudeDenial({ ...allowed, userId: null })?.status).toBe(401);
  });

  it("refuses any other user", () => {
    expect(askClaudeDenial({ ...allowed, userId: "someone-else" })?.status).toBe(403);
  });

  it("refuses everyone when the owner is not configured", () => {
    for (const ownerId of [undefined, "", "  "]) {
      expect(askClaudeDenial({ ...allowed, ownerId })?.status).toBe(403);
    }
  });

  it("refuses the owner until the session is verified", () => {
    expect(askClaudeDenial({ ...allowed, verified: false })?.status).toBe(403);
  });
});
