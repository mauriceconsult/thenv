export function ownerBillingUnavailableResponse(): Response {
  return Response.json(
    {
      error: "Organization billing is not available yet",
      code: "manager_unavailable",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
