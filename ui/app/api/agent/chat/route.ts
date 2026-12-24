import { NextResponse } from "next/server";

import { getValidatedServerSession } from "@/lib/server-session";

const agentBaseUrl = process.env.AGENT_BACKEND_URL ?? "http://localhost:8000";

export async function POST(request: Request) {
  const session = await getValidatedServerSession();
  if (!session?.user || !session.accessToken) {
    return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    thread_id?: string;
    message?: string;
  };

  if (!body.message?.trim()) {
    return NextResponse.json({ detail: "message is required" }, { status: 400 });
  }

  const response = await fetch(`${agentBaseUrl}/agent/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      thread_id: body.thread_id,
      message: body.message,
      access_token: session.accessToken,
    }),
    cache: "no-store",
  });

  const data = await response.json();
  return NextResponse.json(data, { status: response.status });
}
