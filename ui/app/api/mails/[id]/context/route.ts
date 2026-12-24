import { NextResponse } from "next/server";

import { getValidatedServerSession } from "@/lib/server-session";
import { MailServiceError } from "@/server/mail/errors";
import { getMailContext } from "@/server/mail/service";

type ContextRouteParams = {
  params: Promise<{ id: string }>;
};

export async function GET(_: Request, context: ContextRouteParams) {
  const session = await getValidatedServerSession();

  if (!session?.user || !session.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const result = await getMailContext({
      accessToken: session.accessToken,
      messageId: id,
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
      { error: "Unable to fetch message context" },
      { status: 500 },
    );
  }
}
