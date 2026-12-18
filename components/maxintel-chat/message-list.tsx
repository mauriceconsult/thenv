"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { RotateCcw } from "lucide-react";
import type { ChatMessage, ChatTheme } from "./types";

type MessageListProps = {
  messages: ChatMessage[];
  theme: ChatTheme;
  onRetry: () => void;
};

export function MessageList({ messages, theme, onRetry }: MessageListProps) {
  const dark = theme === "dark";

  if (messages.length === 0) {
    return (
      <div className={`flex h-full min-h-64 items-center justify-center px-6 text-center ${dark ? "text-slate-400" : "text-slate-500"}`}>
        <div>
          <h2 className={`text-2xl font-semibold ${dark ? "text-white" : "text-slate-900"}`}>
            What would you like to work on?
          </h2>
          <p className="mt-2">Ask a question to start a new conversation.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {messages.map((message, index) => {
        const isUser = message.role === "user";
        const canRetry =
          !isUser &&
          index === messages.length - 1 &&
          message.status !== "streaming" &&
          messages[index - 1]?.role === "user";

        return (
          <article
            key={message.id}
            className={`flex ${isUser ? "justify-end" : "justify-start"}`}
          >
            <div className={`max-w-[min(90%,48rem)] ${isUser ? "rounded-2xl bg-amber-300 px-4 py-3 text-slate-950" : ""}`}>
              {isUser ? (
                <p className="whitespace-pre-wrap break-words">{message.content}</p>
              ) : (
                <div className={`break-words [&_a]:underline [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_code]:rounded [&_code]:bg-black/10 [&_code]:px-1 [&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:text-2xl [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-xl [&_h3]:mb-2 [&_h3]:mt-3 [&_li]:ml-5 [&_li]:list-disc [&_ol_li]:list-decimal [&_p]:mb-3 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-black/10 [&_pre]:p-3 [&_table]:w-full [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2 ${dark ? "text-slate-100 [&_blockquote]:border-white/30 [&_td]:border-white/15 [&_th]:border-white/15" : "text-slate-800 [&_blockquote]:border-slate-300 [&_td]:border-slate-200 [&_th]:border-slate-200"}`}>
                  {message.content ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {message.content}
                    </ReactMarkdown>
                  ) : message.status === "streaming" ? (
                    <span className={dark ? "text-slate-400" : "text-slate-500"}>
                      Thinking…
                    </span>
                  ) : null}
                </div>
              )}
              {message.status === "error" && (
                <p className="mt-2 text-sm text-red-500">
                  {message.errorMessage || "The response did not finish. You can retry it."}
                </p>
              )}
              {message.status === "stopped" && !message.content && (
                <p className={`mt-2 text-sm ${dark ? "text-slate-400" : "text-slate-500"}`}>
                  Generation stopped.
                </p>
              )}
              {canRetry && (
                <button
                  onClick={onRetry}
                  className={`mt-2 inline-flex items-center gap-1 text-sm underline ${dark ? "text-slate-400" : "text-slate-600"}`}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
