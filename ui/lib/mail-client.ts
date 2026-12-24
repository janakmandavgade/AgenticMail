"use client";

import type {
  MailContextResponse,
  MailFilter,
  MailListResponse,
  MailView,
  SendMailPayload,
} from "@/lib/mail-types";

function buildErrorMessage(data: { error?: string; details?: string }, fallback: string) {
  if (!data.error) {
    return fallback;
  }
  return data.details ? `${data.error}: ${data.details}` : data.error;
}

function handleUnauthorized(response: Response) {
  if (response.status === 401 && typeof window !== "undefined") {
    window.location.assign("/login");
    throw new Error("Session expired. Redirecting to login.");
  }
}

export async function fetchMailList(params: {
  view: MailView;
  pageToken?: string | null;
  filter?: MailFilter;
  signal?: AbortSignal;
}) {
  const query = new URLSearchParams({ view: params.view });
  if (params.pageToken) {
    query.set("pageToken", params.pageToken);
  }
  if (params.view === "filter" && params.filter) {
    if (params.filter.senderEmail?.trim()) {
      query.set("senderEmail", params.filter.senderEmail.trim());
    }
    if (params.filter.senderName?.trim()) {
      query.set("senderName", params.filter.senderName.trim());
    }
    if (params.filter.dateFrom) {
      query.set("dateFrom", params.filter.dateFrom);
    }
    if (params.filter.dateTo) {
      query.set("dateTo", params.filter.dateTo);
    }
  }

  const response = await fetch(`/api/mails?${query.toString()}`, {
    signal: params.signal,
  });
  handleUnauthorized(response);
  const data = (await response.json()) as MailListResponse & {
    error?: string;
    details?: string;
  };

  if (!response.ok) {
    throw new Error(buildErrorMessage(data, "Unable to fetch mail"));
  }

  return data;
}

export async function fetchMailContext(messageId: string) {
  const response = await fetch(`/api/mails/${messageId}/context`);
  handleUnauthorized(response);
  const data = (await response.json()) as MailContextResponse & {
    error?: string;
    details?: string;
  };

  if (!response.ok) {
    throw new Error(buildErrorMessage(data, "Unable to fetch message context"));
  }

  return data;
}

export async function sendMail(payload: SendMailPayload) {
  const response = await fetch("/api/mails/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  handleUnauthorized(response);

  const data = (await response.json()) as { error?: string; details?: string };
  if (!response.ok) {
    throw new Error(buildErrorMessage(data, "Failed to send email"));
  }
}
