"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useMailWorkspace } from "@/components/mail-workspace";
import type { MailDetail } from "@/lib/mail-types";

type EmailDetailShellProps = {
  detail: MailDetail;
  messageId: string;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function EmailDetailShell({ detail, messageId }: EmailDetailShellProps) {
  const router = useRouter();
  const { setUiContext, openReply, openForward, isPreparingCompose } = useMailWorkspace();

  // Tell the agent which email "this email" refers to.
  useEffect(() => {
    setUiContext({
      page: "mail_detail",
      message_id: messageId,
      subject: detail.subject,
      from: detail.from,
    });
  }, [detail.from, detail.subject, messageId, setUiContext]);

  return (
    <section className="h-full min-h-0 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-4 shadow-sm md:p-6">
      <div className="mb-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => router.push("/mail")}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => void openReply(messageId)}
          disabled={isPreparingCompose}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
        >
          Reply
        </button>
        <button
          type="button"
          onClick={() => void openForward(messageId)}
          disabled={isPreparingCompose}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
        >
          Forward
        </button>
      </div>

      <dl className="space-y-2 text-sm">
        <div>
          <dt className="font-medium text-zinc-700">Subject:</dt>
          <dd className="break-words text-zinc-900">{detail.subject}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-700">From:</dt>
          <dd className="break-words text-zinc-900">{detail.from}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-700">To:</dt>
          <dd className="break-words text-zinc-900">{detail.to}</dd>
        </div>
        <div>
          <dt className="font-medium text-zinc-700">Date:</dt>
          <dd className="text-zinc-900">{detail.date}</dd>
        </div>
      </dl>

      <div className="mt-6">
        <h2 className="text-sm font-medium text-zinc-700">Body:</h2>
        <pre className="mt-2 max-h-[55vh] overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words rounded-md border border-zinc-200 bg-zinc-50 p-4 text-sm leading-6 text-zinc-800">
          {detail.body || "(No body content available)"}
        </pre>
      </div>

      <div className="mt-6">
        <h2 className="text-sm font-medium text-zinc-700">Attachments:</h2>
        {detail.attachments.length === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">No attachments</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {detail.attachments.map((attachment) => (
              <li
                key={attachment.attachmentId}
                className="flex items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-zinc-900">{attachment.filename}</p>
                  <p className="text-xs text-zinc-500">
                    {attachment.mimeType} | {formatBytes(attachment.size)}
                  </p>
                </div>
                <a
                  href={`/api/mails/${messageId}/attachments/${attachment.attachmentId}?filename=${encodeURIComponent(
                    attachment.filename,
                  )}&mimeType=${encodeURIComponent(attachment.mimeType)}`}
                  className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                >
                  Download
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
