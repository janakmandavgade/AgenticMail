import { NextResponse } from "next/server";

import { getValidatedServerSession } from "@/lib/server-session";
import { MailServiceError } from "@/server/mail/errors";
import { getAttachmentBuffer } from "@/server/mail/service";

type AttachmentRouteContext = {
  params: Promise<{ id: string; attachmentId: string }>;
};

function sanitizeFilename(filename: string) {
  return filename.replace(/[\\/:*?"<>|]/g, "_");
}

export async function GET(request: Request, context: AttachmentRouteContext) {
  const session = await getValidatedServerSession();

  if (!session?.user || !session.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, attachmentId } = await context.params;
  const { searchParams } = new URL(request.url);
  const filename = sanitizeFilename(
    searchParams.get("filename")?.trim() || "attachment",
  );
  const mimeType =
    searchParams.get("mimeType")?.trim() || "application/octet-stream";

  let attachmentBuffer: Buffer;
  try {
    attachmentBuffer = await getAttachmentBuffer({
      accessToken: session.accessToken,
      messageId: id,
      attachmentId,
    });
  } catch (error) {
    if (error instanceof MailServiceError) {
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: error.status },
      );
    }

    return NextResponse.json(
      { error: "Failed to fetch attachment" },
      { status: 500 },
    );
  }

  return new NextResponse(new Uint8Array(attachmentBuffer), {
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
