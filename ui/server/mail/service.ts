import {
  getCachedDetail,
  getCachedSummaries,
  markCachedSummaryAsRead,
  setCachedDetail,
  setCachedSummaries,
  type CachedMailSummary,
} from "@/lib/mail-cache";
import type {
  MailAttachmentMeta,
  MailContextResponse,
  MailDetail,
  MailFilter,
  MailListResponse,
  MailSummary,
  MailView,
  SendAttachmentReference,
  SendMailPayload,
} from "@/lib/mail-types";

import { MailServiceError } from "./errors";

type GmailMessageListItem = {
  id: string;
};

type GmailMessageDetail = {
  id: string;
  threadId?: string;
  snippet?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: {
    body?: {
      data?: string;
    };
    headers?: Array<{ name?: string; value?: string }>;
    parts?: GmailMessagePart[];
  };
};

type GmailMessagePart = {
  mimeType?: string;
  filename?: string;
  body?: {
    data?: string;
    attachmentId?: string;
    size?: number;
  };
  parts?: GmailMessagePart[];
};

type GmailAttachmentResponse = {
  data?: string;
};

function isCachedMailSummary(
  value: CachedMailSummary | null | undefined,
): value is CachedMailSummary {
  return Boolean(value);
}

function getHeaderValue(
  headers: Array<{ name?: string; value?: string }> | undefined,
  name: string,
) {
  return headers?.find((header) => header.name?.toLowerCase() === name)?.value;
}

function getQueryForView(view: MailView) {
  if (view === "sent") {
    return "-in:inbox";
  }
  if (view === "read") {
    return "in:inbox is:read";
  }
  if (view === "unread") {
    return "in:inbox is:unread";
  }
  if (view === "inbox") {
    return "in:inbox";
  }
  return "";
}

function getLabelForView(view: MailView) {
  return view === "sent" ? "SENT" : "INBOX";
}

function formatDateForGmail(dateValue: string) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}/${month}/${day}`;
}

function addOneDay(dateValue: string) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function buildFilterQuery(filter: MailFilter) {
  const queryParts: string[] = ["in:inbox"];
  const senderEmail = filter.senderEmail?.trim() ?? "";
  const senderName = filter.senderName?.trim() ?? "";

  if (senderEmail) {
    queryParts.push(`from:${senderEmail}`);
  }

  if (senderName) {
    queryParts.push(`from:"${senderName.replace(/"/g, '\\"')}"`);
  }

  const afterDate = formatDateForGmail(filter.dateFrom ?? "");
  if (afterDate) {
    queryParts.push(`after:${afterDate}`);
  }

  const inclusiveEndDate = addOneDay(filter.dateTo ?? "");
  if (inclusiveEndDate) {
    const beforeDate = formatDateForGmail(inclusiveEndDate.toISOString());
    if (beforeDate) {
      queryParts.push(`before:${beforeDate}`);
    }
  }

  return queryParts.join(" ");
}

function stripWrappingQuotes(value: string) {
  return value.replace(/^["']|["']$/g, "").trim();
}

function formatDateForNaturalQuery(value: Date) {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}/${month}/${day}`;
}

function addDaysUtc(value: Date, days: number) {
  const next = new Date(value.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function parseNaturalDate(rawValue: string) {
  const cleaned = rawValue.trim().replace(/[.,;!?]+$/g, "");
  if (!cleaned) {
    return null;
  }
  const parsed = new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

function buildNaturalSearchQuery(input: string) {
  const query = input.trim();
  if (!query) {
    return "";
  }

  const lowered = query.toLowerCase();
  const queryParts: string[] = [];
  let remaining = ` ${query} `;

  if (/\bunread\b/i.test(lowered)) {
    queryParts.push("is:unread");
    remaining = remaining.replace(/\bunread\b/gi, " ");
  } else if (/\bis:\s*read\b|\balready read\b|\bread messages?\b/i.test(lowered)) {
    queryParts.push("is:read");
    remaining = remaining.replace(/\bis:\s*read\b|\balready read\b|\bread messages?\b/gi, " ");
  }

  if (/\bsent\b|\boutbox\b/i.test(lowered)) {
    queryParts.push("in:sent");
    remaining = remaining.replace(/\bsent\b|\boutbox\b/gi, " ");
  } else if (/\binbox\b/i.test(lowered)) {
    queryParts.push("in:inbox");
    remaining = remaining.replace(/\binbox\b/gi, " ");
  }

  if (/\bstarred\b/i.test(lowered)) {
    queryParts.push("is:starred");
    remaining = remaining.replace(/\bstarred\b/gi, " ");
  }

  if (/\bimportant\b/i.test(lowered)) {
    queryParts.push("is:important");
    remaining = remaining.replace(/\bimportant\b/gi, " ");
  }

  if (/\battachments?\b|\bwith attachment\b/i.test(lowered)) {
    queryParts.push("has:attachment");
    remaining = remaining.replace(/\battachments?\b|\bwith attachment\b/gi, " ");
  }

  const fromMatch = query.match(/from\s+("[^"]+"|'[^']+'|[^,.;\n]+)/i);
  if (fromMatch?.[1]) {
    const sender = stripWrappingQuotes(fromMatch[1]);
    if (sender.includes("@")) {
      queryParts.push(`from:${sender}`);
    } else if (sender) {
      queryParts.push(`from:"${sender.replace(/"/g, '\\"')}"`);
    }
    remaining = remaining.replace(fromMatch[0], " ");
  }

  const subjectMatch = query.match(/subject\s+(?:is|contains|about)?\s*("[^"]+"|'[^']+'|[^,.;\n]+)/i);
  if (subjectMatch?.[1]) {
    const subject = stripWrappingQuotes(subjectMatch[1]);
    if (subject) {
      queryParts.push(`subject:"${subject.replace(/"/g, '\\"')}"`);
    }
    remaining = remaining.replace(subjectMatch[0], " ");
  }

  if (/\btoday\b/i.test(lowered)) {
    queryParts.push(`after:${formatDateForNaturalQuery(new Date())}`);
    remaining = remaining.replace(/\btoday\b/gi, " ");
  }

  if (/\byesterday\b/i.test(lowered)) {
    const today = new Date();
    const yesterday = addDaysUtc(today, -1);
    queryParts.push(`after:${formatDateForNaturalQuery(yesterday)}`);
    queryParts.push(`before:${formatDateForNaturalQuery(today)}`);
    remaining = remaining.replace(/\byesterday\b/gi, " ");
  }

  const pastDaysMatch = query.match(/\b(?:past|last)\s+(\d{1,3})\s+days?\b/i);
  if (pastDaysMatch?.[1]) {
    const days = Math.max(1, Math.min(365, Number(pastDaysMatch[1])));
    queryParts.push(`newer_than:${days}d`);
    remaining = remaining.replace(pastDaysMatch[0], " ");
  } else if (/\blast week\b/i.test(lowered)) {
    queryParts.push("newer_than:7d");
    remaining = remaining.replace(/\blast week\b/gi, " ");
  } else if (/\blast month\b/i.test(lowered)) {
    queryParts.push("newer_than:30d");
    remaining = remaining.replace(/\blast month\b/gi, " ");
  }

  const sinceMatch = query.match(/\bsince\s+([^,.;\n]+)/i);
  if (sinceMatch?.[1]) {
    const date = parseNaturalDate(sinceMatch[1]);
    if (date) {
      queryParts.push(`after:${formatDateForNaturalQuery(date)}`);
      remaining = remaining.replace(sinceMatch[0], " ");
    }
  }

  const afterMatch = query.match(/\bafter\s+([^,.;\n]+)/i);
  if (afterMatch?.[1]) {
    const date = parseNaturalDate(afterMatch[1]);
    if (date) {
      queryParts.push(`after:${formatDateForNaturalQuery(date)}`);
      remaining = remaining.replace(afterMatch[0], " ");
    }
  }

  const beforeMatch = query.match(/\bbefore\s+([^,.;\n]+)/i);
  if (beforeMatch?.[1]) {
    const date = parseNaturalDate(beforeMatch[1]);
    if (date) {
      queryParts.push(`before:${formatDateForNaturalQuery(date)}`);
      remaining = remaining.replace(beforeMatch[0], " ");
    }
  }

  const onMatch = query.match(/\bon\s+([^,.;\n]+)/i);
  if (onMatch?.[1]) {
    const date = parseNaturalDate(onMatch[1]);
    if (date) {
      const next = addDaysUtc(date, 1);
      queryParts.push(`after:${formatDateForNaturalQuery(date)}`);
      queryParts.push(`before:${formatDateForNaturalQuery(next)}`);
      remaining = remaining.replace(onMatch[0], " ");
    }
  }

  const textTokens = remaining
    .replace(/\b(find|search|show|list|get|emails?|messages?|mail|my|me|please)\b/gi, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);

  if (textTokens.length > 0) {
    queryParts.push(textTokens.map((token) => token.replace(/["]/g, "")).join(" "));
  }

  const built = queryParts.join(" ").trim();
  return built || query;
}

async function fetchGmail(
  accessToken: string,
  url: string,
  init: RequestInit,
  errorMessage: string,
) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const details = await response.text();
    throw new MailServiceError(response.status, errorMessage, details);
  }

  return response;
}

function decodeBase64Url(input: string) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Buffer.from(padded, "base64").toString("utf-8");
}

function decodeBase64UrlToBuffer(input: string) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Buffer.from(padded, "base64");
}

function findBodyData(parts: GmailMessagePart[] | undefined): string | null {
  if (!parts || parts.length === 0) {
    return null;
  }

  for (const part of parts) {
    if (part.mimeType === "text/plain" && part.body?.data) {
      return part.body.data;
    }

    const nestedData = findBodyData(part.parts);
    if (nestedData) {
      return nestedData;
    }
  }

  for (const part of parts) {
    if (part.mimeType === "text/html" && part.body?.data) {
      return part.body.data;
    }
  }

  return null;
}

function collectAttachments(parts: GmailMessagePart[] | undefined): MailAttachmentMeta[] {
  if (!parts || parts.length === 0) {
    return [];
  }

  const attachments: MailAttachmentMeta[] = [];
  for (const part of parts) {
    if (part.parts?.length) {
      attachments.push(...collectAttachments(part.parts));
    }

    const attachmentId = part.body?.attachmentId;
    const filename = part.filename?.trim();
    if (!attachmentId || !filename) {
      continue;
    }

    attachments.push({
      attachmentId,
      filename,
      mimeType: part.mimeType ?? "application/octet-stream",
      size: part.body?.size ?? 0,
    });
  }

  return attachments;
}

export async function listMailSummaries(params: {
  accessToken: string;
  userKey: string;
  view: MailView;
  pageToken?: string;
  filter?: MailFilter;
}): Promise<MailListResponse> {
  const gmailQuery =
    params.view === "filter"
      ? buildFilterQuery(params.filter ?? {})
      : getQueryForView(params.view);

  // ponytail: 25 instead of 50 — halves the per-page metadata burst on a
  // cold cache (Gmail does N+1 metadata calls per page), and the user is
  // paginating anyway. Bump back up if it hurts UX.
  const listParams = new URLSearchParams({
    maxResults: "25",
    labelIds: getLabelForView(params.view),
  });

  if (params.pageToken) {
    listParams.set("pageToken", params.pageToken);
  }

  if (gmailQuery) {
    listParams.set("q", gmailQuery);
  }

  const listResponse = await fetchGmail(
    params.accessToken,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${listParams.toString()}`,
    {},
    "Unable to fetch messages",
  );

  const listJson = (await listResponse.json()) as {
    messages?: GmailMessageListItem[];
    nextPageToken?: string;
    resultSizeEstimate?: number;
  };

  const ids = (listJson.messages ?? []).map((message) => message.id);
  const cachedById = getCachedSummaries(params.userKey, ids);
  const invalidIdSet = new Set(
    ids.filter((id) => {
      const cached = cachedById.get(id);
      return cached ? !Array.isArray(cached.labelIds) : false;
    }),
  );
  const missingIds = ids.filter((id) => !cachedById.has(id) || invalidIdSet.has(id));

  const fetchedMissing = await Promise.all(
    missingIds.map(async (id) => {
      const detailResponse = await fetchGmail(
        params.accessToken,
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        {},
        "Unable to fetch message metadata",
      );

      const messageJson = (await detailResponse.json()) as GmailMessageDetail;
      const headers = messageJson.payload?.headers;

      return {
        id: messageJson.id,
        subject: getHeaderValue(headers, "subject") ?? "(No Subject)",
        from: getHeaderValue(headers, "from") ?? "Unknown Sender",
        date: getHeaderValue(headers, "date") ?? "",
        snippet: messageJson.snippet ?? "",
        isUnread: Boolean(messageJson.labelIds?.includes("UNREAD")),
        labelIds: messageJson.labelIds ?? [],
        internalDate: messageJson.internalDate ?? "",
        cachedAt: Date.now(),
      } satisfies CachedMailSummary;
    }),
  );

  if (fetchedMissing.length > 0) {
    setCachedSummaries(params.userKey, fetchedMissing);
  }

  const fetchedById = new Map(fetchedMissing.map((message) => [message.id, message]));
  const detailedMessages = ids
    .map((id) =>
      invalidIdSet.has(id)
        ? fetchedById.get(id) ?? null
        : cachedById.get(id) ?? fetchedById.get(id) ?? null,
    )
    .filter(isCachedMailSummary);

  const responseMessages: MailSummary[] = detailedMessages.map((message) => {
    const labelIds = Array.isArray(message.labelIds) ? message.labelIds : [];
    return {
      id: message.id,
      subject: message.subject,
      from: message.from,
      date: message.date,
      snippet: message.snippet,
      isUnread: message.isUnread,
      isInbox: labelIds.includes("INBOX"),
      isSent: labelIds.includes("SENT"),
      internalDate: message.internalDate,
    };
  });

  const filteredMessages =
    params.view === "sent"
      ? responseMessages.filter((message) => message.isSent && !message.isInbox)
      : params.view === "inbox"
        ? responseMessages.filter((message) => message.isInbox)
        : params.view === "read"
          ? responseMessages.filter((message) => !message.isUnread)
          : params.view === "unread"
            ? responseMessages.filter((message) => message.isUnread)
            : responseMessages;

  return {
    messages: filteredMessages,
    nextPageToken: listJson.nextPageToken ?? null,
    resultSizeEstimate: listJson.resultSizeEstimate ?? 0,
  };
}

export async function searchMailSummaries(params: {
  accessToken: string;
  userKey: string;
  query: string;
  maxResults?: number;
  pageToken?: string;
}): Promise<MailListResponse & { gmailQuery: string }> {
  const gmailQuery = buildNaturalSearchQuery(params.query);
  const cappedMaxResults = Math.max(1, Math.min(50, params.maxResults ?? 20));
  const listParams = new URLSearchParams({
    maxResults: String(cappedMaxResults),
    q: gmailQuery,
  });

  if (params.pageToken) {
    listParams.set("pageToken", params.pageToken);
  }

  const listResponse = await fetchGmail(
    params.accessToken,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${listParams.toString()}`,
    {},
    "Unable to search messages",
  );

  const listJson = (await listResponse.json()) as {
    messages?: GmailMessageListItem[];
    nextPageToken?: string;
    resultSizeEstimate?: number;
  };

  const ids = (listJson.messages ?? []).map((message) => message.id);
  const cachedById = getCachedSummaries(params.userKey, ids);
  const invalidIdSet = new Set(
    ids.filter((id) => {
      const cached = cachedById.get(id);
      return cached ? !Array.isArray(cached.labelIds) : false;
    }),
  );
  const missingIds = ids.filter((id) => !cachedById.has(id) || invalidIdSet.has(id));

  const fetchedMissing = await Promise.all(
    missingIds.map(async (id) => {
      const detailResponse = await fetchGmail(
        params.accessToken,
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        {},
        "Unable to fetch message metadata",
      );

      const messageJson = (await detailResponse.json()) as GmailMessageDetail;
      const headers = messageJson.payload?.headers;

      return {
        id: messageJson.id,
        subject: getHeaderValue(headers, "subject") ?? "(No Subject)",
        from: getHeaderValue(headers, "from") ?? "Unknown Sender",
        date: getHeaderValue(headers, "date") ?? "",
        snippet: messageJson.snippet ?? "",
        isUnread: Boolean(messageJson.labelIds?.includes("UNREAD")),
        labelIds: messageJson.labelIds ?? [],
        internalDate: messageJson.internalDate ?? "",
        cachedAt: Date.now(),
      } satisfies CachedMailSummary;
    }),
  );

  if (fetchedMissing.length > 0) {
    setCachedSummaries(params.userKey, fetchedMissing);
  }

  const fetchedById = new Map(fetchedMissing.map((message) => [message.id, message]));
  const detailedMessages = ids
    .map((id) =>
      invalidIdSet.has(id)
        ? fetchedById.get(id) ?? null
        : cachedById.get(id) ?? fetchedById.get(id) ?? null,
    )
    .filter(isCachedMailSummary);

  const responseMessages: MailSummary[] = detailedMessages.map((message) => {
    const labelIds = Array.isArray(message.labelIds) ? message.labelIds : [];
    return {
      id: message.id,
      subject: message.subject,
      from: message.from,
      date: message.date,
      snippet: message.snippet,
      isUnread: message.isUnread,
      isInbox: labelIds.includes("INBOX"),
      isSent: labelIds.includes("SENT"),
      internalDate: message.internalDate,
    };
  });

  return {
    messages: responseMessages,
    nextPageToken: listJson.nextPageToken ?? null,
    resultSizeEstimate: listJson.resultSizeEstimate ?? 0,
    gmailQuery,
  };
}

export async function getMailContext(params: {
  accessToken: string;
  messageId: string;
}): Promise<MailContextResponse> {
  const response = await fetchGmail(
    params.accessToken,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${params.messageId}?format=full`,
    {},
    "Unable to fetch message context",
  );

  const message = (await response.json()) as GmailMessageDetail;
  const headers = message.payload?.headers;
  const bodyData = findBodyData(message.payload?.parts) ?? message.payload?.body?.data ?? "";
  const body = bodyData ? decodeBase64Url(bodyData) : message.snippet ?? "";

  return {
    id: params.messageId,
    threadId: message.threadId ?? "",
    subject: getHeaderValue(headers, "subject") ?? "(No Subject)",
    from: getHeaderValue(headers, "from") ?? "Unknown Sender",
    replyTo: getHeaderValue(headers, "reply-to") ?? "",
    to: getHeaderValue(headers, "to") ?? "",
    date: getHeaderValue(headers, "date") ?? "",
    messageIdHeader: getHeaderValue(headers, "message-id") ?? "",
    references: getHeaderValue(headers, "references") ?? "",
    body,
    snippet: message.snippet ?? "",
    attachments: collectAttachments(message.payload?.parts),
  };
}

export async function markMailAsRead(params: {
  accessToken: string;
  userKey: string;
  messageId: string;
}) {
  const response = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${params.messageId}/modify`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ removeLabelIds: ["UNREAD"] }),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    const details = await response.text();
    throw new MailServiceError(response.status, "Unable to mark message as read", details);
  }

  markCachedSummaryAsRead(params.userKey, params.messageId);
}

export async function getMailDetail(params: {
  accessToken: string;
  userKey: string;
  messageId: string;
}): Promise<MailDetail> {
  const cached = getCachedDetail(params.userKey, params.messageId);
  if (cached && Array.isArray(cached.attachments)) {
    return {
      id: cached.id,
      subject: cached.subject,
      from: cached.from,
      to: cached.to,
      date: cached.date,
      body: cached.body,
      snippet: cached.snippet,
      attachments: cached.attachments,
    };
  }

  const response = await fetchGmail(
    params.accessToken,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${params.messageId}?format=full`,
    {},
    "Unable to fetch message detail",
  );
  const message = (await response.json()) as GmailMessageDetail;
  const headers = message.payload?.headers;
  const bodyData = findBodyData(message.payload?.parts) ?? message.payload?.body?.data ?? "";
  const body = bodyData ? decodeBase64Url(bodyData) : message.snippet ?? "";
  const detail: MailDetail = {
    id: params.messageId,
    subject: getHeaderValue(headers, "subject") ?? "(No Subject)",
    from: getHeaderValue(headers, "from") ?? "Unknown Sender",
    to: getHeaderValue(headers, "to") ?? "Unknown Recipient",
    date: getHeaderValue(headers, "date") ?? "Unknown Date",
    body,
    snippet: message.snippet ?? "",
    attachments: collectAttachments(message.payload?.parts),
  };

  setCachedDetail(params.userKey, detail);
  return detail;
}

export async function getAttachmentBuffer(params: {
  accessToken: string;
  messageId: string;
  attachmentId: string;
}) {
  const response = await fetchGmail(
    params.accessToken,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${params.messageId}/attachments/${params.attachmentId}`,
    {},
    "Failed to fetch attachment",
  );

  const attachment = (await response.json()) as GmailAttachmentResponse;
  return decodeBase64UrlToBuffer(attachment.data ?? "");
}

function toBase64Url(input: string | Buffer) {
  const buffer = typeof input === "string" ? Buffer.from(input, "utf-8") : input;
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlToBase64(input: string) {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  return normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
}

function foldBase64(base64: string) {
  return base64.match(/.{1,76}/g)?.join("\r\n") ?? base64;
}

function sanitizeFilename(filename: string) {
  return filename.replace(/[\\/:*?"<>|]/g, "_");
}

export async function sendMail(params: {
  accessToken: string;
  payload: SendMailPayload;
}) {
  const to = params.payload.to?.trim();
  const subject = params.payload.subject?.trim();
  const body = params.payload.body ?? "";
  const attachments = Array.isArray(params.payload.attachments)
    ? params.payload.attachments.filter(
        (attachment) =>
          attachment.sourceMessageId &&
          attachment.attachmentId &&
          attachment.filename,
      )
    : [];

  if (!to || !subject) {
    throw new MailServiceError(400, "To and Subject are required.");
  }

  const headerLines = buildHeaderLines({
    to,
    subject,
    inReplyTo: params.payload.inReplyTo,
    references: params.payload.references,
  });

  let rawMessage = [
    ...headerLines,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    foldBase64(Buffer.from(body, "utf-8").toString("base64")),
  ].join("\r\n");

  if (attachments.length > 0) {
    rawMessage = await buildMultipartMessage(params.accessToken, {
      headerLines,
      body,
      attachments,
    });
  }

  const threadId = params.payload.threadId?.trim();

  await fetchGmail(
    params.accessToken,
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        raw: toBase64Url(rawMessage),
        ...(threadId ? { threadId } : {}),
      }),
    },
    "Failed to send email",
  );
}

// RFC 2047 encode non-ASCII header values (e.g. subjects with emoji or accents).
function encodeHeaderValue(value: string) {
  return /^[\x20-\x7e]*$/.test(value)
    ? value
    : `=?UTF-8?B?${Buffer.from(value, "utf-8").toString("base64")}?=`;
}

function stripLineBreaks(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function buildHeaderLines(params: {
  to: string;
  subject: string;
  inReplyTo?: string;
  references?: string;
}) {
  const lines = [
    `To: ${stripLineBreaks(params.to)}`,
    `Subject: ${encodeHeaderValue(stripLineBreaks(params.subject))}`,
    "MIME-Version: 1.0",
  ];
  const inReplyTo = stripLineBreaks(params.inReplyTo ?? "");
  const references = stripLineBreaks(params.references ?? "");
  if (inReplyTo) {
    lines.push(`In-Reply-To: ${inReplyTo}`);
  }
  if (references) {
    lines.push(`References: ${references}`);
  }
  return lines;
}

async function buildMultipartMessage(
  accessToken: string,
  params: {
    headerLines: string[];
    body: string;
    attachments: SendAttachmentReference[];
  },
) {
  const boundary = `boundary_${Math.random().toString(36).slice(2, 10)}`;
  const attachmentParts: string[] = [];

  for (const attachment of params.attachments) {
    const response = await fetchGmail(
      accessToken,
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${attachment.sourceMessageId}/attachments/${attachment.attachmentId}`,
      {},
      "Failed to load attachment for sending",
    );
    const attachmentData = (await response.json()) as GmailAttachmentResponse;
    const base64Payload = foldBase64(base64UrlToBase64(attachmentData.data ?? ""));
    const safeFilename = sanitizeFilename(attachment.filename);
    const mimeType = attachment.mimeType?.trim() || "application/octet-stream";

    attachmentParts.push(
      `--${boundary}`,
      `Content-Type: ${mimeType}; name="${safeFilename}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${safeFilename}"`,
      "",
      base64Payload,
      "",
    );
  }

  return [
    ...params.headerLines,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    foldBase64(Buffer.from(params.body, "utf-8").toString("base64")),
    "",
    ...attachmentParts,
    `--${boundary}--`,
    "",
  ].join("\r\n");
}
