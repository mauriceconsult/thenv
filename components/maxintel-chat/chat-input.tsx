"use client";

import { Send, Square } from "lucide-react";
import type { ChatTheme } from "./types";

type ChatInputProps = {
  value: string;
  theme: ChatTheme;
  disabled: boolean;
  streaming: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
};

export function ChatInput({
  value,
  theme,
  disabled,
  streaming,
  onChange,
  onSend,
  onStop,
}: ChatInputProps) {
  const dark = theme === "dark";
  const canSend = value.trim().length > 0 && !disabled && !streaming;

  return (
    <div className={`rounded-2xl border p-3 ${dark ? "border-white/10 bg-[#15171b]" : "border-slate-200 bg-white"}`}>
      <label htmlFor="maxintel-chat-input" className="sr-only">
        Message Maxintel
      </label>
      <textarea
        id="maxintel-chat-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            if (canSend) onSend();
          }
        }}
        disabled={disabled || streaming}
        placeholder="Message Maxintel…"
        rows={3}
        className={`w-full resize-none bg-transparent px-1 py-1 outline-none ${dark ? "placeholder:text-slate-500" : "placeholder:text-slate-400"}`}
      />
      <div className="mt-2 flex items-center justify-between">
        <p className={`text-xs ${dark ? "text-slate-500" : "text-slate-400"}`}>
          Enter to send · Shift+Enter for a new line
        </p>
        {streaming ? (
          <button
            onClick={onStop}
            aria-label="Stop response"
            className="inline-flex items-center gap-2 rounded-lg bg-red-500 px-3 py-2 text-sm font-medium text-white"
          >
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            Stop
          </button>
        ) : (
          <button
            onClick={onSend}
            disabled={!canSend}
            aria-label="Send message"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            Send
          </button>
        )}
      </div>
    </div>
  );
}
