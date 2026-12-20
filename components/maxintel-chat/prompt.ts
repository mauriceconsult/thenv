import type { ChatAccessState, ChatActions } from "./types";

type Prompt = { title: string; description: string; action?: { href: string; label: string } };

export function accessPrompt(state: ChatAccessState, actions: ChatActions, isAdmin: boolean): Prompt {
  switch (state) {
    case "loading": return { title: "Checking access", description: "Please wait while chat access is checked." };
    case "signed_out": return { title: "Sign in to chat", description: "Sign in to use Maxintel chat.", action: { href: "/sign-in?redirect_url=%2Fchat", label: "Sign in" } };
    case "no_organization": return { title: "Select an organization", description: "Select an organization to use chat." };
    case "not_member": return { title: "Membership required", description: "Your organization membership could not be verified." };
    case "no_owner":
    case "owner_not_member": {
      const description = state === "no_owner" ? "Your organization has no billing owner." : "The billing owner is no longer an organization member.";
      return { title: state === "no_owner" ? "Billing owner needed" : "Billing owner unavailable", description: isAdmin ? description : description + " Ask an organization admin for help.", ...(isAdmin ? { action: { href: "/org/billing", label: "Manage billing owner" } } : {}) };
    }
    case "not_linked":
    case "owner_not_found": return actions.identityLink
      ? { title: "Maxintel account needed", description: "The billing owner needs a linked Maxintel account.", action: { href: actions.identityLink, label: "Link a Maxintel account" } }
      : { title: "Maxintel account needed", description: "The billing owner needs a linked Maxintel account. Account linking is not configured." };
    case "billing_required":
    case "no_subscription": return actions.billing
      ? { title: "Subscription needed", description: "The billing owner needs an active Maxintel subscription.", action: { href: actions.billing, label: "Open billing" } }
      : { title: "Subscription needed", description: "The billing owner needs an active Maxintel subscription. Billing is not configured." };
    case "insufficient_credit": return actions.billing
      ? { title: "Insufficient credit", description: "The billing owner needs more Maxintel credit.", action: { href: actions.billing, label: "Open billing" } }
      : { title: "Insufficient credit", description: "The billing owner needs more Maxintel credit. Billing is not configured." };
    case "ready": return { title: "Chat ready", description: "Chat is ready." };
    case "chat_disabled": return { title: "Chat unavailable", description: "Chat is currently disabled. Please try again later." };
    case "chat_not_configured": return { title: "Chat not configured", description: "Chat is not configured yet. Please try again later." };
    case "rate_limited": return { title: "Please retry later", description: "Too many chat requests. Please wait before trying again." };
    case "service_unavailable": return { title: "Chat unavailable", description: "Chat is not available right now. Please try again later." };
  }
}

export function stateFromChatFailure(status: number, code: unknown): ChatAccessState | null {
  return [401, 402, 403, 404, 409, 429, 503].includes(status) ? stateFromCode(code) : null;
}

export function stateFromCode(code: unknown): ChatAccessState {
  switch (code) {
    case "signed_out": case "no_organization": case "not_member": case "not_linked":
    case "billing_required": case "no_owner": case "owner_not_member": case "owner_not_found":
    case "no_subscription": case "insufficient_credit": case "chat_disabled": case "chat_not_configured": case "rate_limited": case "service_unavailable": return code;
    default: return "service_unavailable";
  }
}
