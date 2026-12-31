"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { ACTIVE_CHAT_KEY, CHATS_KEY } from "@/lib/saved-chats";
import { cn } from "@/lib/utils";
import { usePendingPreference } from "@/components/providers/pending-provider";
import {
  Send,
  Database,
  Bot,
  User,
  Plus,
  Trash2,
  MessageSquare,
  Copy,
  Check,
} from "lucide-react";

const markdownComponents = {
  // Never load images: text in a transaction could get Claude to write one whose
  // address sends your data to another website
  img: ({ alt }: { alt?: string }) => <>{alt}</>,
  p: ({ ...props }) => <p className="mb-2 last:mb-0 leading-relaxed" {...props} />,
  ul: ({ ...props }) => <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0" {...props} />,
  ol: ({ ...props }) => <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0" {...props} />,
  li: ({ ...props }) => <li className="leading-relaxed" {...props} />,
  strong: ({ ...props }) => <strong className="font-semibold" {...props} />,
  a: ({ ...props }) => (
    <a className="underline underline-offset-2 hover:text-finance-blue" target="_blank" rel="noreferrer" {...props} />
  ),
  h1: ({ ...props }) => <h1 className="mb-2 mt-3 text-base font-semibold first:mt-0" {...props} />,
  h2: ({ ...props }) => <h2 className="mb-2 mt-3 text-sm font-semibold first:mt-0" {...props} />,
  h3: ({ ...props }) => <h3 className="mb-1 mt-2 text-sm font-semibold first:mt-0" {...props} />,
  blockquote: ({ ...props }) => (
    <blockquote className="mb-2 border-l-2 border-border pl-3 italic text-muted-foreground last:mb-0" {...props} />
  ),
  code: ({ ...props }) => (
    <code
      className="rounded bg-secondary px-1 py-0.5 font-mono text-xs [pre_&]:rounded-none [pre_&]:bg-transparent [pre_&]:p-0"
      {...props}
    />
  ),
  pre: ({ ...props }) => (
    <pre className="mb-2 overflow-x-auto rounded-md bg-secondary p-2 font-mono text-xs last:mb-0" {...props} />
  ),
  table: ({ ...props }) => (
    <div className="mb-2 overflow-x-auto last:mb-0">
      <table className="w-full border-collapse text-xs" {...props} />
    </div>
  ),
  th: ({ ...props }) => (
    <th className="border border-border px-2 py-1 text-left font-semibold" {...props} />
  ),
  td: ({ ...props }) => <td className="border border-border px-2 py-1" {...props} />,
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable — silently ignore
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
      title="Copy raw markdown"
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  usage?: TokenUsage;
}

interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
}

interface ToolEvent {
  explanation: string;
}

function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(CHATS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSessions(sessions: ChatSession[]) {
  localStorage.setItem(CHATS_KEY, JSON.stringify(sessions));
}

function generateTitle(messages: Message[]): string {
  const first = messages.find((m) => m.role === "user");
  if (!first) return "New Chat";
  return first.content.length > 40
    ? first.content.slice(0, 40) + "..."
    : first.content;
}

export function AskClaude() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [currentTool, setCurrentTool] = useState<ToolEvent | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { includePending } = usePendingPreference();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Load sessions from localStorage on mount
  useEffect(() => {
    const loaded = loadSessions();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- saved chats live in localStorage, which only exists in the browser
    setSessions(loaded);
    const savedActiveId = localStorage.getItem(ACTIVE_CHAT_KEY);
    if (savedActiveId) {
      const active = loaded.find((s) => s.id === savedActiveId);
      if (active) {
        setActiveId(active.id);
        setMessages(active.messages);
      }
    }
  }, []);

  // Save messages to active session whenever they change
  const saveToSession = useCallback(
    (msgs: Message[]) => {
      if (msgs.length === 0) return;
      setSessions((prev) => {
        let updated: ChatSession[];
        if (activeId) {
          updated = prev.map((s) =>
            s.id === activeId
              ? { ...s, messages: msgs, title: generateTitle(msgs), updatedAt: Date.now() }
              : s
          );
        } else {
          const newId = Date.now().toString();
          const newSession: ChatSession = {
            id: newId,
            title: generateTitle(msgs),
            messages: msgs,
            updatedAt: Date.now(),
          };
          updated = [newSession, ...prev];
          setActiveId(newId);
          localStorage.setItem(ACTIVE_CHAT_KEY, newId);
        }
        saveSessions(updated);
        return updated;
      });
    },
    [activeId]
  );

  const startNewChat = () => {
    setMessages([]);
    setActiveId(null);
    localStorage.removeItem(ACTIVE_CHAT_KEY);
  };

  const switchToSession = (session: ChatSession) => {
    setMessages(session.messages);
    setActiveId(session.id);
    localStorage.setItem(ACTIVE_CHAT_KEY, session.id);
  };

  const deleteSession = (id: string) => {
    setSessions((prev) => {
      const updated = prev.filter((s) => s.id !== id);
      saveSessions(updated);
      return updated;
    });
    if (activeId === id) {
      startNewChat();
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, currentTool]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    const userMessage: Message = { role: "user", content: trimmed };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput("");
    setLoading(true);
    setCurrentTool(null);
    let errorText = "An error occurred. Please try again.";

    try {
      const apiMessages = updatedMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMessages, includePending }),
      });

      if (!response.ok) {
        // Access refusals explain themselves; other failures stay generic.
        if (response.status === 403) {
          errorText = (await response.json()).error;
        }
        throw new Error("Chat request failed");
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error("No response stream");

      const decoder = new TextDecoder();
      let assistantText = "";
      let usage: TokenUsage | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6);

          try {
            const event = JSON.parse(jsonStr);

            if (event.type === "text") {
              assistantText += event.text;
              setMessages([
                ...updatedMessages,
                { role: "assistant", content: assistantText },
              ]);
            } else if (event.type === "tool_use") {
              setCurrentTool({ explanation: event.explanation });
            } else if (event.type === "usage") {
              usage = {
                input_tokens: event.input_tokens,
                output_tokens: event.output_tokens,
              };
            } else if (event.type === "done") {
              setCurrentTool(null);
            }
          } catch {
            // skip malformed JSON
          }
        }
      }

      const finalMessages = assistantText
        ? [...updatedMessages, { role: "assistant" as const, content: assistantText, usage }]
        : [...updatedMessages, { role: "assistant" as const, content: "I wasn't able to generate a response. Please try again." }];

      setMessages(finalMessages);
      saveToSession(finalMessages);
    } catch {
      const errorMessages = [
        ...updatedMessages,
        { role: "assistant" as const, content: errorText },
      ];
      setMessages(errorMessages);
      saveToSession(errorMessages);
    } finally {
      setLoading(false);
      setCurrentTool(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div className="flex h-full gap-4">
      {/* Chat History Sidebar */}
      {sessions.length > 0 && (
        <div className="hidden min-h-0 w-56 shrink-0 flex-col border-r border-border pr-4 md:flex">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-muted-foreground">History</h3>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={startNewChat}>
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto">
            {sessions
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .map((session) => (
                <div
                  key={session.id}
                  className={cn(
                    "group flex items-center gap-2 rounded-md px-2 py-1.5 text-xs cursor-pointer transition-colors",
                    activeId === session.id
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:bg-accent/50"
                  )}
                  onClick={() => switchToSession(session)}
                >
                  <MessageSquare className="h-3 w-3 shrink-0" />
                  <span className="flex-1 truncate">{session.title}</span>
                  <button
                    className="hidden shrink-0 text-muted-foreground hover:text-destructive group-hover:block"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSession(session.id);
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Main Chat Area */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-4 pb-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-finance-green/20 mb-4">
              <Bot className="h-6 w-6 text-finance-green-light" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Ask Claude</h3>
            <p className="text-sm text-muted-foreground max-w-md">
              Ask questions about your finances. Claude can query your
              transaction history, account balances, and investment data.
            </p>
            <div className="mt-6 grid gap-2 text-xs text-muted-foreground">
              <p>&ldquo;What did I spend on groceries last month?&rdquo;</p>
              <p>&ldquo;What&apos;s my total balance across all accounts?&rdquo;</p>
              <p>&ldquo;Show me my top 5 vendors by spending&rdquo;</p>
            </div>
          </div>
        )}

        {messages.map((message, i) => (
          <div
            key={i}
            className={cn(
              "flex gap-3",
              message.role === "user" ? "justify-end" : "justify-start"
            )}
          >
            {message.role === "assistant" && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-finance-green/20">
                <Bot className="h-4 w-4 text-finance-green-light" />
              </div>
            )}
            <Card
              className={cn(
                "max-w-[80%] gap-0 py-0",
                message.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-card"
              )}
            >
              <CardContent className="p-3">
                {message.role === "assistant" ? (
                  <div className="text-sm">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {message.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                )}
              </CardContent>
              {message.role === "assistant" && message.content && (
                <CardFooter className="justify-between px-3 py-1.5 text-xs">
                  {message.usage ? (
                    <span
                      className="text-muted-foreground"
                      title={`Input: ${message.usage.input_tokens.toLocaleString()} · Output: ${message.usage.output_tokens.toLocaleString()}`}
                    >
                      {(message.usage.input_tokens + message.usage.output_tokens).toLocaleString()} tokens
                    </span>
                  ) : (
                    <span />
                  )}
                  <CopyButton text={message.content} />
                </CardFooter>
              )}
            </Card>
            {message.role === "user" && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary">
                <User className="h-4 w-4 text-muted-foreground" />
              </div>
            )}
          </div>
        ))}

        {currentTool && (
          <div className="flex gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-finance-blue/20">
              <Database className="h-4 w-4 text-finance-blue" />
            </div>
            <Card className="bg-secondary/50 border-finance-blue/20">
              <CardContent className="flex items-center gap-2 p-3">
                <div className="h-2 w-2 animate-pulse rounded-full bg-finance-blue" />
                <p className="text-xs text-muted-foreground">
                  Querying: {currentTool.explanation}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {loading && !currentTool && messages[messages.length - 1]?.role === "user" && (
          <div className="flex gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-finance-green/20">
              <Bot className="h-4 w-4 text-finance-green-light" />
            </div>
            <Card className="bg-card">
              <CardContent className="p-3">
                <div className="flex gap-1">
                  <div className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: "0ms" }} />
                  <div className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: "150ms" }} />
                  <div className="h-2 w-2 animate-bounce rounded-full bg-muted-foreground" style={{ animationDelay: "300ms" }} />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex justify-center gap-2 pt-4 border-t border-border">
        <Textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about your finances..."
          className="min-h-[44px] max-h-[120px] max-w-2xl resize-none"
          rows={1}
          disabled={loading}
        />
        <Button
          type="submit"
          size="icon"
          disabled={loading || !input.trim()}
          className="shrink-0"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
      </div>
    </div>
  );
}
