import { expect, it } from "vitest";
import { createChatMessages } from "../components/maxintel-chat/request";
import type { ChatMessage } from "../components/maxintel-chat/types";

function message(index: number, content = "x"): ChatMessage {
  return { id: String(index), role: index % 2 ? "assistant" : "user", content };
}

it("sends only role and content, retaining the most recent 20 messages", () => {
  const history = Array.from({ length: 25 }, (_, index) => message(index));
  const result = createChatMessages(history);
  expect(result).toHaveLength(20);
  expect(result?.[0]).toEqual({ role: "assistant", content: "x" });
  expect(result?.[19]).toEqual({ role: "user", content: "x" });
  expect(result?.every((entry) => Object.keys(entry).sort().join(",") === "content,role")).toBe(true);
});

it("stays within 4,000 aggregate characters and keeps the final user message", () => {
  const result = createChatMessages([message(0, "x".repeat(2001)), message(1, "y".repeat(1000)), message(2, "z".repeat(3000))]);
  expect(result).toEqual([{ role: "assistant", content: "y".repeat(1000) }, { role: "user", content: "z".repeat(3000) }]);
});

it("rejects an oversized final message and ignores failed or empty prior replies", () => {
  expect(createChatMessages([message(0, "x".repeat(4001))])).toBeNull();
  expect(createChatMessages([message(0), { ...message(1), status: "error" }, message(2)])).toEqual([
    { role: "user", content: "x" }, { role: "user", content: "x" },
  ]);
  expect(createChatMessages([message(1)])).toBeNull();
});
