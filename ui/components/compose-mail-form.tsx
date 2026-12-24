"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ComposeMailForm() {
  const router = useRouter();
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsSubmitting(true);

    const response = await fetch("/api/mails/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        to,
        subject,
        body,
      }),
    });

    const data = (await response.json()) as {
      error?: string;
      details?: string;
    };

    setIsSubmitting(false);

    if (!response.ok) {
      setError(data.error ? `${data.error}${data.details ? `: ${data.details}` : ""}` : "Failed to send email.");
      return;
    }

    setSuccess("Email sent successfully.");
    setTimeout(() => {
      router.push("/mail");
      router.refresh();
    }, 700);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-800">
          To
          <input
            value={to}
            onChange={(event) => setTo(event.target.value)}
            type="email"
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500"
            placeholder="recipient@example.com"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-zinc-800">
          Subject
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            type="text"
            required
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500"
            placeholder="Subject"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium text-zinc-800">
        Body
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={12}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500"
          placeholder="Write your email..."
        />
      </label>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {success ? <p className="text-sm text-emerald-600">{success}</p> : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {isSubmitting ? "Sending..." : "Send"}
        </button>
        <Link
          href="/mail"
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
