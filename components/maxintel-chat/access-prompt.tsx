"use client";

import { accessPrompt } from "./prompt";
import type { ChatAccessState, ChatActions, ChatTheme } from "./types";

type Props = {
  state: ChatAccessState;
  actions: ChatActions;
  theme: ChatTheme;
  isAdmin: boolean;
  onRetry: () => void;
};

export function AccessPrompt({ state, actions, theme, isAdmin, onRetry }: Props) {
  const prompt = accessPrompt(state, actions, isAdmin);
  return (
    <section role="status" className={"w-full max-w-md rounded-2xl border p-6 text-center " + (theme === "dark" ? "border-white/10 bg-[#15171b]" : "border-slate-200 bg-white")}>
      <h2 className="text-xl font-semibold">{prompt.title}</h2>
      <p className="mt-3 text-sm">{prompt.description}</p>
      {prompt.action && <a className="mt-4 inline-block rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950" href={prompt.action.href}>{prompt.action.label}</a>}
      {state !== "signed_out" && state !== "loading" && <button className="ml-3 mt-4 text-sm underline" onClick={onRetry}>Try again</button>}
    </section>
  );
}
