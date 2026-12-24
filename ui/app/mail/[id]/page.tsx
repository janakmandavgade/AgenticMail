import Link from "next/link";
import { redirect } from "next/navigation";

import { EmailDetailShell } from "@/components/email-detail-shell";
import type { MailDetail } from "@/lib/mail-types";
import { getValidatedServerSession } from "@/lib/server-session";
import { MailServiceError } from "@/server/mail/errors";
import { getMailDetail, markMailAsRead } from "@/server/mail/service";

type EmailDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function EmailDetailPage({ params }: EmailDetailPageProps) {
  const session = await getValidatedServerSession();

  if (!session?.user || !session.accessToken) {
    redirect("/login");
  }

  const { id } = await params;
  const userKey = session.user.email ?? session.user.name ?? "unknown-user";

  try {
    await markMailAsRead({
      accessToken: session.accessToken,
      userKey,
      messageId: id,
    });
  } catch {
    // Read-status update is best effort for detail rendering.
  }

  let detail: MailDetail;
  try {
    detail = await getMailDetail({
      accessToken: session.accessToken,
      userKey,
      messageId: id,
    });
  } catch (error) {
    const message =
      error instanceof MailServiceError
        ? `${error.message}${error.details ? `: ${error.details}` : ""}`
        : "Unknown error";

    return (
      <main className="min-h-screen bg-zinc-50 p-4 md:p-6">
        <section className="mx-auto w-full max-w-4xl rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
          <p className="text-sm text-red-600">Unable to load this email: {message}</p>
          <Link
            href="/mail"
            className="mt-4 inline-flex rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
          >
            Back to inbox
          </Link>
        </section>
      </main>
    );
  }

  return <EmailDetailShell detail={detail} messageId={id} />;
}
