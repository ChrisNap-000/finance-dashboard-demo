import { afterEach, describe, expect, it, vi } from "vitest";
import { ACTIVE_CHAT_KEY, CHATS_KEY, clearSavedChats } from "@/lib/saved-chats";

afterEach(() => vi.unstubAllGlobals());

describe("clearSavedChats", () => {
  it("removes the chats and leaves other settings", () => {
    const stored = new Map([[CHATS_KEY, "[]"], [ACTIVE_CHAT_KEY, "1"], ["require_sign_in", "true"]]);
    vi.stubGlobal("localStorage", { removeItem: (key: string) => stored.delete(key) });
    clearSavedChats();
    expect([...stored.keys()]).toEqual(["require_sign_in"]);
  });

  it("doesn't stop a sign-out when storage is blocked", () => {
    vi.stubGlobal("localStorage", { removeItem: () => { throw new Error("blocked"); } });
    expect(clearSavedChats).not.toThrow();
  });
});
