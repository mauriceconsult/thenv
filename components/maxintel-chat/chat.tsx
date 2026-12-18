"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageSquarePlus, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { AccessPrompt } from "./access-prompt";
import { ChatInput } from "./chat-input";
import { MessageList } from "./message-list";
import type {
  ChatAccessState,
  ChatActions,
  ChatConversation,
  ChatMessage,
  ChatTheme,
} from "./types";

type ChatProps = {
  theme?: ChatTheme;
};

const emptyActions: ChatActions = { identityLink: null, billing: null };
const historyKey = (userId: string) => `maxintel-chat-history:${userId}`;
const newId = () => crypto.randomUUID();

function parseHistory(value: string | null): ChatConversation[] {
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (conversation): conversation is ChatConversation =>
      typeof conversation === "object" &&
      conversation !== null &&
      typeof conversation.id === "string" &&
      typeof conversation.title === "string" &&
      typeof conversation.updatedAt === "number" &&
      Array.isArray(conversation.messages) &&
      conversation.messages.every(
        (message: ChatMessage) =>
          typeof message.id === "string" &&
          (message.role === "user" || message.role === "assistant") &&
          typeof message.content === "string" &&
          (message.errorMessage === undefined ||
            typeof message.errorMessage === "string") &&
          (message.status === undefined ||
            message.status === "streaming" ||
            message.status === "error" ||
            message.status === "stopped"),
      ),
  ).map((conversation) => ({
    ...conversation,
    messages: conversation.messages.map((message: ChatMessage) =>
      message.status === "streaming"
        ? { ...message, status: "stopped" as const }
        : message,
    ),
  }));
}

function stateFromCode(code: unknown): ChatAccessState {
  switch (code) {
    case "signed_out":
      return "signed_out";
    case "not_linked":
      return "not_linked";
    case "billing_required":
      return "billing_required";
    case "insufficient_credit":
      return "insufficient_credit";
    default:
      return "manager_unavailable";
  }
}

async function readSse(
  response: Response,
  onToken: (token: string) => void,
): Promise<void> {
  if (!response.body) throw new Error("The chat response stream was empty.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processEvent = (block: string) => {
    let eventName = "";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    const payload: unknown = JSON.parse(data.join("\n"));
    if (eventName === "token" && typeof payload === "object" && payload !== null) {
      const token = "delta" in payload ? payload.delta : undefined;
      if (typeof token === "string") onToken(token);
    }
    if (eventName === "error") {
      const message =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : "The chat request failed.";
      throw new Error(message);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) processEvent(block);
      if (done) break;
    }
    if (buffer.trim()) processEvent(buffer);
  } finally {
    reader.releaseLock();
  }
}

export function MaxintelChat({ theme = "dark" }: ChatProps) {
  const { userId, isLoaded } = useAuth();
  const [access, setAccess] = useState<ChatAccessState>("loading");
  const [actions, setActions] = useState<ChatActions>(emptyActions);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [historyOwner, setHistoryOwner] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const dark = theme === "dark";

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeId) ?? null,
    [activeId, conversations],
  );

  useEffect(() => {
    if (!isLoaded) return;
    if (!userId) {
      setConversations([]);
      setActiveId(null);
      setHistoryOwner(null);
      setAccess("signed_out");
      setActions(emptyActions);
      return;
    }

    setAccess("loading");
    setHistoryOwner(null);
    try {
      const saved = parseHistory(localStorage.getItem(historyKey(userId)));
      setConversations(saved);
      setActiveId(saved[0]?.id ?? null);
      setHistoryError(null);
    } catch (error) {
      console.error("[maxintel-chat] Failed to load local history", error);
      setConversations([]);
      setActiveId(null);
      setHistoryError("Saved conversations could not be loaded in this browser.");
    }
    setHistoryOwner(userId);

    let cancelled = false;
    fetch("/api/maxintel/chat/access", { cache: "no-store" })
      .then(async (response) => {
        const body: unknown = await response.json();
        if (cancelled) return;
        if (typeof body !== "object" || body === null) {
          setAccess("manager_unavailable");
          return;
        }
        if ("actions" in body && typeof body.actions === "object" && body.actions) {
          setActions({
            identityLink:
              "identityLink" in body.actions &&
              typeof body.actions.identityLink === "string"
                ? body.actions.identityLink
                : null,
            billing:
              "billing" in body.actions && typeof body.actions.billing === "string"
                ? body.actions.billing
                : null,
          });
        }
        if (response.ok) {
          setAccess("ready");
        } else {
          setAccess(
            "code" in body ? stateFromCode(body.code) : "manager_unavailable",
          );
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error("[maxintel-chat] Access check failed", error);
        setAccess("manager_unavailable");
      });

    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, [isLoaded, userId]);

  useEffect(() => {
    if (!userId || historyOwner !== userId) return;
    try {
      localStorage.setItem(historyKey(userId), JSON.stringify(conversations));
      setHistoryError(null);
    } catch (error) {
      console.error("[maxintel-chat] Failed to save local history", error);
      setHistoryError("Conversation history could not be saved in this browser.");
    }
  }, [conversations, historyOwner, userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConversation?.messages]);

  const refreshAccess = useCallback(async () => {
    setAccess("loading");
    try {
      const response = await fetch("/api/maxintel/chat/access", {
        cache: "no-store",
      });
      const body: unknown = await response.json();
      if (typeof body !== "object" || body === null) {
        setAccess("manager_unavailable");
        return;
      }
      if ("actions" in body && typeof body.actions === "object" && body.actions) {
        setActions({
          identityLink:
            "identityLink" in body.actions &&
            typeof body.actions.identityLink === "string"
              ? body.actions.identityLink
              : null,
          billing:
            "billing" in body.actions && typeof body.actions.billing === "string"
              ? body.actions.billing
              : null,
        });
      }
      setAccess(
        response.ok
          ? "ready"
          : "code" in body
            ? stateFromCode(body.code)
            : "manager_unavailable",
      );
    } catch (error) {
      console.error("[maxintel-chat] Access retry failed", error);
      setAccess("manager_unavailable");
    }
  }, []);

  const updateConversation = useCallback(
    (conversationId: string, update: (conversation: ChatConversation) => ChatConversation) => {
      setConversations((current) =>
        current
          .map((conversation) =>
            conversation.id === conversationId ? update(conversation) : conversation,
          )
          .sort((left, right) => right.updatedAt - left.updatedAt),
      );
    },
    [],
  );

  const streamReply = useCallback(
    async (
      conversationId: string,
      messageId: string,
      history: ChatMessage[],
      assistantId: string,
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      updateConversation(conversationId, (conversation) => ({
        ...conversation,
        updatedAt: Date.now(),
        messages: [
          ...conversation.messages,
          { id: assistantId, role: "assistant", content: "", status: "streaming" },
        ],
      }));

      try {
        const response = await fetch("/api/maxintel/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId,
            messageId,
            messages: history
              .filter((message) => message.status !== "streaming")
              .slice(-40)
              .map(({ role, content }) => ({ role, content })),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let body: unknown = null;
          try {
            body = await response.json();
          } catch {
            body = null;
          }
          if (response.status === 401 || response.status === 402 || response.status === 503) {
            const code =
              typeof body === "object" && body !== null && "code" in body
                ? body.code
                : undefined;
            setAccess(stateFromCode(code));
          }
          const errorMessage =
            typeof body === "object" &&
            body !== null &&
            "error" in body &&
            typeof body.error === "string"
              ? body.error
              : `Chat request failed (${response.status}).`;
          throw new Error(errorMessage);
        }

        await readSse(response, (token) => {
          updateConversation(conversationId, (conversation) => ({
            ...conversation,
            updatedAt: Date.now(),
            messages: conversation.messages.map((message) =>
              message.id === assistantId
                ? { ...message, content: message.content + token }
                : message,
            ),
          }));
        });
        updateConversation(conversationId, (conversation) => ({
          ...conversation,
          messages: conversation.messages.map((message) =>
            message.id === assistantId
              ? { ...message, status: undefined }
              : message,
          ),
        }));
      } catch (error) {
        if (controller.signal.aborted) {
          updateConversation(conversationId, (conversation) => ({
            ...conversation,
            messages: conversation.messages.map((message) =>
              message.id === assistantId
                ? { ...message, status: "stopped" }
                : message,
            ),
          }));
        } else {
          console.error("[maxintel-chat] Stream failed", error);
          const errorMessage =
            error instanceof Error ? error.message : "The response failed.";
          updateConversation(conversationId, (conversation) => ({
            ...conversation,
            messages: conversation.messages.map((message) =>
              message.id === assistantId
                ? { ...message, status: "error", errorMessage }
                : message,
            ),
          }));
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [updateConversation],
  );

  const sendMessage = useCallback(
    (text: string, retry = false) => {
      const content = text.trim();
      if (!content || isStreaming || access !== "ready") return;

      const conversationId = activeConversation?.id ?? newId();
      const conversation =
        activeConversation ??
        ({
          id: conversationId,
          title: content.slice(0, 60),
          updatedAt: Date.now(),
          messages: [],
        } satisfies ChatConversation);

      let history = conversation.messages;
      let nextConversation = conversation;
      if (retry) {
        const lastUserIndex = history.map((message) => message.role).lastIndexOf("user");
        if (lastUserIndex < 0) return;
        history = history.slice(0, lastUserIndex + 1);
        nextConversation = { ...conversation, messages: history };
      } else {
        const userMessage: ChatMessage = {
          id: newId(),
          role: "user",
          content,
        };
        history = [...history, userMessage];
        nextConversation = {
          ...conversation,
          updatedAt: Date.now(),
          messages: history,
        };
        setInput("");
      }

      setConversations((current) => {
        const exists = current.some((item) => item.id === conversationId);
        const next = exists
          ? current.map((item) =>
              item.id === conversationId ? nextConversation : item,
            )
          : [nextConversation, ...current];
        return next.sort((left, right) => right.updatedAt - left.updatedAt);
      });
      setActiveId(conversationId);
      void streamReply(conversationId, newId(), history, newId());
    },
    [access, activeConversation, isStreaming, streamReply],
  );

  const startNewConversation = () => {
    if (isStreaming) return;
    setActiveId(null);
    setInput("");
  };

  const removeConversation = (conversationId: string) => {
    if (isStreaming) return;
    const remaining = conversations.filter(
      (conversation) => conversation.id !== conversationId,
    );
    setConversations(remaining);
    if (activeId === conversationId) setActiveId(remaining[0]?.id ?? null);
  };

  const visibleAccess: ChatAccessState = !isLoaded
    ? "loading"
    : !userId
      ? "signed_out"
      : historyOwner !== userId
        ? "loading"
        : access;
  const visibleConversations =
    historyOwner === userId ? conversations : [];
  const visibleConversation =
    historyOwner === userId ? activeConversation : null;
  const accessBlocked = visibleAccess !== "ready";
  return (
    <main
      data-chat-theme={theme}
      className={`min-h-screen ${dark ? "bg-[#0d0f12] text-slate-100" : "bg-slate-50 text-slate-900"}`}
    >
      <div className="relative mx-auto flex min-h-screen max-w-[1500px]">
        {sidebarOpen && (
          <aside className={`absolute inset-y-0 left-0 z-20 w-64 shrink-0 border-r p-4 md:relative ${dark ? "border-white/10 bg-[#101216]" : "border-slate-200 bg-white"}`}>
            <div className="flex items-center justify-between">
              <a href="/chat" className="font-semibold tracking-tight">Maxintel</a>
              <button
                onClick={() => setSidebarOpen(false)}
                aria-label="Hide conversation history"
                className="rounded-md p-1.5 hover:bg-black/5"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <button
              onClick={startNewConversation}
              disabled={isStreaming}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border border-current/15 px-3 py-2 text-sm font-medium disabled:opacity-40"
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              New conversation
            </button>
            <h2 className={`mb-2 mt-7 text-xs font-semibold uppercase tracking-wide ${dark ? "text-slate-500" : "text-slate-400"}`}>
              Recent
            </h2>
            <nav aria-label="Conversation history" className="space-y-1">
              {visibleConversations.map((conversation) => (
                <div key={conversation.id} className="group flex items-center gap-1">
                  <button
                    onClick={() => !isStreaming && setActiveId(conversation.id)}
                    disabled={isStreaming}
                    className={`min-w-0 flex-1 truncate rounded-md px-2 py-2 text-left text-sm ${activeId === conversation.id ? (dark ? "bg-white/10" : "bg-slate-100") : "hover:bg-black/5"}`}
                  >
                    {conversation.title || "New conversation"}
                  </button>
                  <button
                    onClick={() => removeConversation(conversation.id)}
                    disabled={isStreaming}
                    aria-label={`Delete ${conversation.title || "conversation"}`}
                    className="rounded px-1.5 py-1 text-xs opacity-0 hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100"
                  >
                    ×
                  </button>
                </div>
              ))}
            </nav>
          </aside>
        )}

        <section className="flex min-w-0 flex-1 flex-col">
          <header className={`flex h-16 shrink-0 items-center gap-3 border-b px-4 ${dark ? "border-white/10" : "border-slate-200"}`}>
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                aria-label="Show conversation history"
                className="rounded-md p-2 hover:bg-black/5"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <h1 className="font-medium">Chat</h1>
          </header>

          {accessBlocked ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <AccessPrompt
                state={visibleAccess}
                actions={actions}
                theme={theme}
                onRetry={() => void refreshAccess()}
              />
            </div>
          ) : (
            <>
              {historyError && (
                <p role="status" className="px-6 pt-3 text-center text-sm text-amber-500">
                  {historyError}
                </p>
              )}
              <div className="flex-1 overflow-y-auto px-4 py-8 md:px-8">
                <div className="mx-auto max-w-3xl">
                  <MessageList
                    messages={visibleConversation?.messages ?? []}
                    theme={theme}
                    onRetry={() => {
                      const lastUser = [...(visibleConversation?.messages ?? [])]
                        .reverse()
                        .find((message) => message.role === "user");
                      if (lastUser) sendMessage(lastUser.content, true);
                    }}
                  />
                  <div ref={bottomRef} />
                </div>
              </div>
              <div className="px-4 pb-5 md:px-8">
                <div className="mx-auto max-w-3xl">
                  <ChatInput
                    value={input}
                    theme={theme}
                    disabled={access !== "ready"}
                    streaming={isStreaming}
                    onChange={setInput}
                    onSend={() => sendMessage(input)}
                    onStop={() => abortRef.current?.abort()}
                  />
                  <p className={`mt-2 text-center text-xs ${dark ? "text-slate-500" : "text-slate-400"}`}>
                    Conversation history is saved in this browser for your signed-in account.
                  </p>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
