// Ask Claude keeps its chats in this browser only. They contain balances and
// transactions, so they are removed whenever the session ends.

export const CHATS_KEY = "claude-chat-sessions";
export const ACTIVE_CHAT_KEY = "claude-chat-active";

export function clearSavedChats() {
  try {
    localStorage.removeItem(CHATS_KEY);
    localStorage.removeItem(ACTIVE_CHAT_KEY);
  } catch {
    // Storage blocked, so no chats were saved
  }
}
