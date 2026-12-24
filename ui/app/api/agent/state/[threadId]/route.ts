import { NextResponse } from "next/server";

import { getValidatedServerSession } from "@/lib/server-session";

const agentBaseUrl = process.env.AGENT_BACKEND_URL ?? "http://localhost:8000";

type RouteContext = {
  params: Promise<{ threadId: string }>;
};

export async function GET(_: Request, context: RouteContext) {
  const session = await getValidatedServerSession();
  if (!session?.user) {
    return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
  }

  const params = await context.params;
  const response = await fetch(
    `${agentBaseUrl}/agent/state/${encodeURIComponent(params.threadId)}`,
    { cache: "no-store" },
  );
  const data = await response.json();
  return NextResponse.json(data, { status: response.status });
}
