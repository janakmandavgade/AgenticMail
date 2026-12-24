import { NextResponse } from "next/server";

import { getValidatedServerSession } from "@/lib/server-session";
import { MailServiceError } from "@/server/mail/errors";
import { searchMailSummaries } from "@/server/mail/service";

export async function GET(request: Request) {
  const session = await getValidatedServerSession();

  if (!session?.user || !session.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const naturalQuery = (searchParams.get("query") ?? "").trim();
    if (!naturalQuery) {
      return NextResponse.json({ error: "query is required" }, { status: 400 });
    }

    const userKey = session.user.email ?? session.user.name ?? "unknown-user";
    const parsedMax = Number(searchParams.get("maxResults") ?? "20");
    const maxResults = Number.isFinite(parsedMax) ? parsedMax : 20;
    const result = await searchMailSummaries({
      accessToken: session.accessToken,
      userKey,
      query: naturalQuery,
      maxResults,
      pageToken: searchParams.get("pageToken") ?? "",
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof MailServiceError) {
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: error.status },
      );
    }

    return NextResponse.json({ error: "Unable to search messages" }, { status: 500 });
  }
}
