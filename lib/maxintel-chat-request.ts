import { z } from "zod";

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
}).strict();

const chatRequestSchema = z.object({
  messages: z.array(messageSchema).min(1).max(20),
}).strict().superRefine(({ messages }, context) => {
  if (messages.reduce((total, message) => total + message.content.length, 0) > 4000) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Chat history exceeds 4000 characters" });
  }
  if (messages[messages.length - 1]?.role !== "user") {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "The final message must be from the user" });
  }
});

export async function readMaxintelChatBody(request: Request): Promise<string | null> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return body + decoder.decode();
      size += value.byteLength;
      if (size > 65536) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export type MaxintelChatRequest = z.infer<typeof chatRequestSchema>;

export function parseMaxintelChatRequest(input: unknown) {
  return chatRequestSchema.safeParse(input);
}
