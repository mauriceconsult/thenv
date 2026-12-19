"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ownerAssignmentError, requestOwnerAssignment } from "./owner-assignment";

type Props = { accountLink: string | null };

export function OwnerTransferForm({ accountLink }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  async function assignOwner(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);
    setLink(null);
    try {
      const response = await requestOwnerAssignment();
      if (!response.ok) {
        const body: unknown = await response.json();
        const error = ownerAssignmentError(typeof body === "object" && body !== null && "code" in body ? body.code : null, accountLink);
        setMessage(error.message);
        setLink(error.link);
        return;
      }
      setMessage("You are the billing owner.");
      router.refresh();
    } catch {
      setMessage("Billing owner could not be updated. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={assignOwner} className="space-y-3 rounded-lg border p-4">
      <p>You can make yourself responsible for this organization's Maxintel billing.</p>
      <button type="submit" disabled={pending} className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
        {pending ? "Updating..." : "Make me the billing owner"}
      </button>
      {message && <p role="status">{message} {link && <a className="underline" href={link}>Link your Maxintel account</a>}</p>}
    </form>
  );
}
