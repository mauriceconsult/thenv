export function ownerAssignmentError(code: unknown, accountLink: string | null): { message: string; link: string | null } {
  if (code === "owner_not_found") {
    return {
      message: accountLink ? "You have not linked a Maxintel account." : "You have not linked a Maxintel account. Account linking is not configured.",
      link: accountLink,
    };
  }
  if (code === "mapping_needs_review") return { message: "Your Maxintel account link needs review before you can become the billing owner.", link: null };
  if (code === "forbidden") return { message: "Only an organization admin can make themselves the billing owner.", link: null };
  if (code === "signed_out") return { message: "Sign in again before assigning the billing owner.", link: null };
  return { message: "Billing owner could not be updated. Please try again.", link: null };
}

export async function requestOwnerAssignment(): Promise<Response> {
  return fetch("/api/org-billing/owner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}
