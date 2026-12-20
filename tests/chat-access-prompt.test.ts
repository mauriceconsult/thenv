import { describe, expect, it } from "vitest";
import { accessPrompt, stateFromCode } from "../components/maxintel-chat/prompt";

const actions = { identityLink: "https://example.test/link", billing: "https://example.test/billing" };
const unconfigured = { identityLink: null, billing: null };

describe("chat access prompts", () => {
  it.each([
    ["signed_out", "Sign in to chat"],
    ["no_owner", "Billing owner needed"],
    ["owner_not_member", "Billing owner unavailable"],
    ["owner_not_found", "Maxintel account needed"],
    ["no_subscription", "Subscription needed"],
    ["insufficient_credit", "Insufficient credit"],
    ["chat_disabled", "Chat unavailable"],
    ["chat_not_configured", "Chat not configured"],
    ["rate_limited", "Please retry later"],
    ["service_unavailable", "Chat unavailable"],
  ] as const)("shows the distinct %s prompt", (state, title) => {
    expect(accessPrompt(state, actions, false).title).toBe(title);
    expect(stateFromCode(state)).toBe(state);
  });

  it.each(["no_owner", "owner_not_member"] as const)("only gives admins an owner-management link for %s", (state) => {
    expect(accessPrompt(state, actions, true).action?.href).toBe("/org/billing");
    expect(accessPrompt(state, actions, false).action).toBeUndefined();
  });

  it.each([
    ["owner_not_found", "identityLink"],
    ["no_subscription", "billing"],
    ["insufficient_credit", "billing"],
  ] as const)("uses configured actions and explains missing configuration for %s", (state, key) => {
    expect(accessPrompt(state, actions, false).action?.href).toBe(actions[key]);
    expect(accessPrompt(state, unconfigured, false).action).toBeUndefined();
    expect(accessPrompt(state, unconfigured, false).description).toContain("not configured");
  });

  it("keeps the signed-out prompt independent of organization data", () => {
    expect(accessPrompt("signed_out", unconfigured, false)).toEqual({
      title: "Sign in to chat", description: "Sign in to use Maxintel chat.",
      action: { href: "/sign-in?redirect_url=%2Fchat", label: "Sign in" },
    });
  });
});
