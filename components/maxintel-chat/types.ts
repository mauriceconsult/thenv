export type ChatTheme = "dark" | "light";

export type ChatAccessState =
  | "loading"
  | "ready"
  | "signed_out"
  | "no_organization"
  | "not_member"
  | "not_linked"
  | "billing_required"
  | "no_owner"
  | "owner_not_member"
  | "owner_not_found"
  | "no_subscription"
  | "insufficient_credit"
  | "chat_disabled"
  | "chat_not_configured"
  | "rate_limited"
  | "service_unavailable";

export type ChatActions = {
  identityLink: string | null;
  billing: string | null;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status?: "streaming" | "error" | "stopped";
  errorMessage?: string;
};

export type ChatConversation = {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
};
