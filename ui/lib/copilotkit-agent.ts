// Custom CopilotKit AbstractAgent that proxies each chat turn to the Python LangGraph backend
// and emits the AG-UI event stream: RUN_STARTED -> STATE_SNAPSHOT -> TEXT_MESSAGE_* -> RUN_FINISHED.
// The UI reacts to STATE_SNAPSHOT (ui_actions, draft, review flag); no frontend tool calls are used.

import { Observable } from "rxjs";
import { AbstractAgent, type BaseEvent } from "@ag-ui/client";
import { EventType } from "@ag-ui/core";

import { forwardToAgent } from "@/lib/copilotkit-agent-handler";

function lastUserText(messages: Array<{ role?: string; content?: unknown }>): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg?.role !== "user") continue;
    const content = msg.content;
    if (typeof content === "string" && content.trim()) return content;
    if (Array.isArray(content)) {
      const text = content
        .map((part) => {
          if (typeof part === "string") return part;
          if (part && typeof part === "object" && "text" in part) {
            const t = (part as { text?: unknown }).text;
            return typeof t === "string" ? t : "";
          }
          return "";
        })
        .join("");
      if (text.trim()) return text;
    }
  }
  return "";
}

// Fallback reply when the LLM produced no text: describe what happened in the UI.
function describeActions(actions: Array<Record<string, unknown>>, requiresReview: boolean): string {
  if (requiresReview) return "The email is ready in the compose window. Review it and click Approve & Send.";
  const last = actions[actions.length - 1];
  switch (last?.type) {
    case "show_search":
      return "Here are the matching emails in the mail list.";
    case "open_email":
      return "Opened the email.";
    case "open_compose":
      return "The draft is open in the compose window for you to review.";
    case "set_view":
      return `Switched to ${String(last.view ?? "the")} view.`;
    default:
      return "Done.";
  }
}

export class PythonAgentProxy extends AbstractAgent {
  private activeController: AbortController | null = null;

  constructor(config?: { agentId?: string; description?: string }) {
    super({
      agentId: config?.agentId ?? "default",
      description: config?.description ?? "Mail co-agent (Python LangGraph)",
    });
  }

  abortRun(): void {
    this.activeController?.abort();
    this.activeController = null;
  }

  run(input: {
    threadId: string;
    runId: string;
    messages: Array<{ role?: string; content?: unknown }>;
    state?: unknown;
  }): Observable<BaseEvent> {
    return new Observable<BaseEvent>((subscriber) => {
      const controller = new AbortController();
      this.activeController = controller;

      const emitText = (text: string) => {
        const messageId = `msg-${input.runId}`;
        subscriber.next({ type: EventType.TEXT_MESSAGE_START, messageId, role: "assistant", timestamp: Date.now() });
        subscriber.next({ type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta: text, timestamp: Date.now() });
        subscriber.next({ type: EventType.TEXT_MESSAGE_END, messageId, timestamp: Date.now() });
      };
      const finish = (threadId: string) => {
        subscriber.next({ type: EventType.RUN_FINISHED, threadId, runId: input.runId, timestamp: Date.now() });
        subscriber.complete();
      };

      subscriber.next({
        type: EventType.RUN_STARTED,
        threadId: input.threadId,
        runId: input.runId,
        timestamp: Date.now(),
      });

      const text = lastUserText(input.messages ?? []);
      if (!text) {
        emitText("I didn't catch that — could you rephrase?");
        finish(input.threadId);
        return () => controller.abort();
      }

      // The frontend keeps the current page and compose window in agent state; pass them along.
      const clientState = (input.state ?? {}) as {
        ui_context?: Record<string, unknown>;
        compose_draft?: Record<string, unknown> | null;
      };

      forwardToAgent({
        threadId: input.threadId,
        message: text,
        uiContext: clientState.ui_context ?? null,
        draft: clientState.compose_draft ?? null,
        signal: controller.signal,
      })
        .then((snapshot) => {
          subscriber.next({
            type: EventType.STATE_SNAPSHOT,
            snapshot: {
              ...snapshot,
              // Keep the client's compose contents; the UI replaces them via ui_actions if needed.
              compose_draft: clientState.compose_draft ?? null,
            },
            timestamp: Date.now(),
          });
          emitText(snapshot.reply?.trim() || describeActions(snapshot.ui_actions ?? [], snapshot.requires_review));
          finish(input.threadId);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) {
            subscriber.complete();
            return;
          }
          subscriber.next({
            type: EventType.RUN_ERROR,
            message: err instanceof Error ? err.message : "Agent request failed",
            timestamp: Date.now(),
          });
          subscriber.complete();
        });

      return () => {
        controller.abort();
        if (this.activeController === controller) {
          this.activeController = null;
        }
      };
    });
  }
}
