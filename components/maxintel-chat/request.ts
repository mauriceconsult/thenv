import type { ChatMessage } from "./types";

type RequestMessage = Pick<ChatMessage, "role" | "content">;

export function createChatMessages(history: ChatMessage[]): RequestMessage[] | null {
  const eligible = history.filter((message) => message.status !== "streaming" && message.status !== "error" && message.content.length > 0);
  const last = eligible[eligible.length - 1];
  if (!last || last.role !== "user" || last.content.length > 4000) return null;
  const messages: RequestMessage[] = [];
  let length = 0;
  for (let index = eligible.length - 1; index >= 0 && messages.length < 20; index--) {
    const message = eligible[index];
    if (length + message.content.length > 4000) break;
    messages.unshift({ role: message.role, content: message.content });
    length += message.content.length;
  }
  return messages;
}
