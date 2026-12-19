import { ownerBillingUnavailableResponse } from "../../../../../lib/maxintel-server";

export async function GET(): Promise<Response> {
  return ownerBillingUnavailableResponse();
}
