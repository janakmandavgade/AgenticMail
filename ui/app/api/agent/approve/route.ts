import { NextResponse } from "next/server";

import { getValidatedServerSession } from "@/lib/server-session";

const agentBaseUrl = process.env.AGENT_BACKEND_URL ?? "http://localhost:8000";

// Records the outcome of an agent-requested send ("sent" after the UI delivered it, or "rejected").
export async function POST(request: Request) {
  const session = await getValidatedServerSession();
  if (!session?.user || !session.accessToken) {
    return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    thread_id?: string;
    decision?: "sent" | "rejected";
    draft?: Record<string, unknown>;
  };

  if (!body.thread_id) {
    return NextResponse.json({ detail: "thread_id is required" }, { status: 400 });
  }

  const response = await fetch(`${agentBaseUrl}/agent/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      thread_id: body.thread_id,
      decision: body.decision === "rejected" ? "rejected" : "sent",
      draft: body.draft ?? null,
    }),
    cache: "no-store",
  });

  const data = await response.json().catch(() => ({}));
  return NextResponse.json(data, { status: response.status });
}
