export type MailView = "inbox" | "sent" | "read" | "unread" | "filter";

export type MailFilter = {
  senderEmail?: string;
  senderName?: string;
  dateFrom?: string;
  dateTo?: string;
};

export type MailSummary = {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  isUnread: boolean;
  isInbox: boolean;
  isSent: boolean;
  internalDate: string;
};

export type MailListResponse = {
  messages: MailSummary[];
  nextPageToken: string | null;
  resultSizeEstimate: number;
};

export type MailAttachmentMeta = {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
};

export type MailContextResponse = {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  replyTo: string;
  to: string;
  date: string;
  messageIdHeader: string;
  references: string;
  body: string;
  snippet: string;
  attachments: MailAttachmentMeta[];
};

export type SendAttachmentReference = {
  sourceMessageId: string;
  attachmentId: string;
  filename: string;
  mimeType?: string;
};

export type SendMailPayload = {
  to: string;
  subject: string;
  body: string;
  attachments?: SendAttachmentReference[];
  // Reply threading: keeps the reply in the original Gmail conversation.
  threadId?: string;
  inReplyTo?: string;
  references?: string;
};

export type ComposeMode = "new" | "reply" | "forward";

export type ComposeAttachment = SendAttachmentReference & { size?: number };

export type ComposeDraft = {
  to: string;
  subject: string;
  body: string;
  mode: ComposeMode;
  threadId: string;
  inReplyTo: string;
  references: string;
  attachments: ComposeAttachment[];
};

export type MailDetail = {
  id: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  body: string;
  snippet: string;
  attachments: MailAttachmentMeta[];
};
