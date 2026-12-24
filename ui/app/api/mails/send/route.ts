import { NextResponse } from "next/server";

import type { SendMailPayload } from "@/lib/mail-types";
import { getValidatedServerSession } from "@/lib/server-session";
import { MailServiceError } from "@/server/mail/errors";
import { sendMail } from "@/server/mail/service";

export async function POST(request: Request) {
  const session = await getValidatedServerSession();

  if (!session?.user || !session.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const payload = (await request.json()) as SendMailPayload;
    await sendMail({
      accessToken: session.accessToken,
      payload,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof MailServiceError) {
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: error.status },
      );
    }

    return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
  }
}
