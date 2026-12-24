"use client";

import type { AgentResponse } from "@/lib/agent-types";

async function parseAgentResponse(response: Response): Promise<AgentResponse> {
  if (response.status === 401 && typeof window !== "undefined") {
    window.location.assign("/login");
    throw new Error("Session expired. Redirecting to login.");
  }

  const data = (await response.json()) as AgentResponse & { detail?: string };
  if (!response.ok) {
    throw new Error(data.detail || "Agent request failed");
  }
  return data;
}

export async function sendAgentMessage(params: {
  threadId?: string;
  message: string;
}) {
  const response = await fetch("/api/agent/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      thread_id: params.threadId,
      message: params.message,
    }),
  });
  return parseAgentResponse(response);
}

export async function approveAgentSend(params: { threadId: string }) {
  const response = await fetch("/api/agent/approve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ thread_id: params.threadId }),
  });
  return parseAgentResponse(response);
}

export async function fetchAgentState(threadId: string) {
  const response = await fetch(`/api/agent/state/${encodeURIComponent(threadId)}`);
  return parseAgentResponse(response);
}
