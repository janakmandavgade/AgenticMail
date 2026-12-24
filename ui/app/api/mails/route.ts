import { NextResponse } from "next/server";

import type { MailView } from "@/lib/mail-types";
import { getValidatedServerSession } from "@/lib/server-session";
import { MailServiceError } from "@/server/mail/errors";
import { listMailSummaries } from "@/server/mail/service";

function parseView(value: string): MailView {
  if (
    value === "inbox" ||
    value === "sent" ||
    value === "read" ||
    value === "unread" ||
    value === "filter"
  ) {
    return value;
  }
  return "inbox";
}

export async function GET(request: Request) {
  const session = await getValidatedServerSession();

  if (!session?.user || !session.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const userKey = session.user.email ?? session.user.name ?? "unknown-user";
    const result = await listMailSummaries({
      accessToken: session.accessToken,
      userKey,
      view: parseView(searchParams.get("view") ?? "inbox"),
      pageToken: searchParams.get("pageToken") ?? "",
      filter: {
        senderEmail: searchParams.get("senderEmail") ?? "",
        senderName: searchParams.get("senderName") ?? "",
        dateFrom: searchParams.get("dateFrom") ?? "",
        dateTo: searchParams.get("dateTo") ?? "",
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof MailServiceError) {
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: error.status },
      );
    }

    return NextResponse.json(
      { error: "Unable to fetch messages" },
      { status: 500 },
    );
  }
}
