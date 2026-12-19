import { ownerBillingUnavailableResponse } from "../../../../lib/maxintel-server";

export async function POST(): Promise<Response> {
  return ownerBillingUnavailableResponse();
}
