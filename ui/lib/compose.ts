import type { ComposeDraft, MailContextResponse } from "@/lib/mail-types";

export function emptyDraft(): ComposeDraft {
  return {
    to: "",
    subject: "",
    body: "",
    mode: "new",
    threadId: "",
    inReplyTo: "",
    references: "",
    attachments: [],
  };
}

// Accepts any agent/state payload and returns a well-formed draft.
export function toDraft(raw: unknown): ComposeDraft {
  const draft = emptyDraft();
  if (!raw || typeof raw !== "object") {
    return draft;
  }
  const value = raw as Record<string, unknown>;
  for (const key of ["to", "subject", "body", "threadId", "inReplyTo", "references"] as const) {
    if (typeof value[key] === "string") {
      draft[key] = value[key] as string;
    }
  }
  if (value.mode === "reply" || value.mode === "forward") {
    draft.mode = value.mode;
  }
  if (Array.isArray(value.attachments)) {
    draft.attachments = value.attachments.filter(
      (item): item is ComposeDraft["attachments"][number] =>
        Boolean(item && typeof item === "object" && "attachmentId" in item),
    );
  }
  return draft;
}

// Pull the bare address out of "Name <addr@x>".
export function extractEmailAddress(value: string) {
  const angle = value.match(/<([^>]+)>/);
  return (angle?.[1] ?? value).trim();
}

export function withPrefix(subject: string, prefix: "Re:" | "Fwd:") {
  const trimmed = subject.trim();
  const lowered = trimmed.toLowerCase();
  if (prefix === "Re:" && lowered.startsWith("re:")) return trimmed;
  if (prefix === "Fwd:" && (lowered.startsWith("fwd:") || lowered.startsWith("fw:"))) return trimmed;
  return `${prefix} ${trimmed}`.trim();
}

function quote(text: string) {
  return text
    .slice(0, 3000)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

// Same rules as the agent: Reply-To beats From; replying to our own mail goes to its recipients.
export function buildReplyDraft(context: MailContextResponse, userEmail: string): ComposeDraft {
  let to = extractEmailAddress(context.replyTo || context.from);
  if (userEmail && to.toLowerCase() === userEmail.toLowerCase() && context.to) {
    to = context.to
      .split(",")
      .map((part) => extractEmailAddress(part))
      .filter(Boolean)
      .join(", ");
  }
  return {
    ...emptyDraft(),
    to,
    subject: withPrefix(context.subject, "Re:"),
    body: `\n\nOn ${context.date}, ${context.from} wrote:\n${quote(context.body || context.snippet)}`,
    mode: "reply",
    threadId: context.threadId,
    inReplyTo: context.messageIdHeader,
    references: [context.references, context.messageIdHeader].filter(Boolean).join(" "),
  };
}

export function buildForwardDraft(context: MailContextResponse): ComposeDraft {
  return {
    ...emptyDraft(),
    subject: withPrefix(context.subject, "Fwd:"),
    body: [
      "",
      "",
      "---------- Forwarded message ---------",
      `From: ${context.from}`,
      `Date: ${context.date}`,
      `Subject: ${context.subject}`,
      `To: ${context.to}`,
      "",
      context.body || context.snippet,
    ].join("\n"),
    mode: "forward",
    attachments: (context.attachments ?? []).map((attachment) => ({
      sourceMessageId: context.id,
      attachmentId: attachment.attachmentId,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      size: attachment.size,
    })),
  };
}
