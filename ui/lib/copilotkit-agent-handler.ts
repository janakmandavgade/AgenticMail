// Server-side proxy that forwards one CopilotKit turn to the Python LangGraph backend.

import { getValidatedServerSession } from "@/lib/server-session";

const AGENT_BACKEND_URL = process.env.AGENT_BACKEND_URL ?? "http://localhost:8000";

export type AgentSnapshot = {
  thread_id: string;
  turn_id: string;
  reply: string;
  active_draft: Record<string, unknown>;
  search_query: string;
  search_results: Array<Record<string, unknown>>;
  requires_review: boolean;
  pending_send: Record<string, unknown> | null;
  ui_context: Record<string, unknown>;
  ui_actions: Array<Record<string, unknown>>;
};

export async function forwardToAgent(params: {
  threadId?: string;
  message: string;
  uiContext?: Record<string, unknown> | null;
  draft?: Record<string, unknown> | null;
  signal?: AbortSignal;
}): Promise<AgentSnapshot> {
  // POST /agent/chat with the user's message, UI context and Gmail token; return the new snapshot.
  const session = await getValidatedServerSession();
  if (!session?.user || !session.accessToken) {
    throw new Error("Your Google session expired. Refresh the page and sign in again.");
  }

  const response = await fetch(`${AGENT_BACKEND_URL}/agent/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      thread_id: params.threadId,
      message: params.message,
      access_token: session.accessToken,
      ui_context: { ...(params.uiContext ?? {}), user_email: session.user.email ?? "" },
      draft: params.draft ?? null,
    }),
    cache: "no-store",
    signal: params.signal,
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    detail?: unknown;
    state?: AgentSnapshot;
  };

  if (!response.ok || !data.state) {
    const detail = typeof data.detail === "string" ? data.detail : "";
    throw new Error(data.error || detail || `Agent request failed (${response.status})`);
  }

  return data.state;
}
