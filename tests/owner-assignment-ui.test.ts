import { afterEach, expect, it, vi } from "vitest";
import { ownerAssignmentError, requestOwnerAssignment } from "../components/org-billing/owner-assignment";

afterEach(() => vi.unstubAllGlobals());

it("reports a missing link with the configured account action", () => {
  expect(ownerAssignmentError("owner_not_found", "https://example.test/link")).toEqual({
    message: "You have not linked a Maxintel account.", link: "https://example.test/link",
  });
  const missing = ownerAssignmentError("owner_not_found", null);
  expect(missing.message).toContain("not configured");
  expect(missing.link).toBeNull();
});

it("distinguishes an unreviewed mapping from a missing account", () => {
  expect(ownerAssignmentError("mapping_needs_review", "https://example.test/link")).toEqual({
    message: "Your Maxintel account link needs review before you can become the billing owner.", link: null,
  });
});

it("posts only an empty object, without a chosen user or organization", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  await requestOwnerAssignment();
  expect(fetchMock).toHaveBeenCalledWith("/api/org-billing/owner", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  });
});
