"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useCoAgent } from "@copilotkit/react-core";
import { CopilotChat } from "@copilotkit/react-ui";

import { buildForwardDraft, buildReplyDraft, emptyDraft, toDraft } from "@/lib/compose";
import { fetchMailContext, sendMail } from "@/lib/mail-client";
import type { ComposeDraft, MailSummary } from "@/lib/mail-types";

// ---------------------------------------------------------------------------
// Agent state shared with the Python backend (via the AG-UI STATE_SNAPSHOT).
// ---------------------------------------------------------------------------

export type UiContext =
  | { page: "mail_list"; view: string }
  | { page: "mail_detail"; message_id: string; subject: string; from: string };

type UiAction =
  | { type: "set_view"; view: string }
  | { type: "show_search"; query: string; results: MailSummary[] }
  | { type: "open_email"; message_id: string }
  | { type: "open_compose"; draft: unknown };

type MailAgentState = {
  thread_id?: string;
  turn_id?: string;
  requires_review?: boolean;
  pending_send?: Record<string, unknown> | null;
  ui_actions?: UiAction[];
  // Sent to the backend on every run so the agent knows what the user sees.
  ui_context?: UiContext;
  compose_draft?: ComposeDraft | null;
};

type AgentSearch = { query: string; results: MailSummary[] };

type MailWorkspaceValue = {
  agentSearch: AgentSearch | null;
  clearAgentSearch: () => void;
  refreshTick: number;
  setUiContext: (context: UiContext) => void;
  openNewCompose: () => void;
  openReply: (messageId: string) => Promise<void>;
  openForward: (messageId: string) => Promise<void>;
  isPreparingCompose: boolean;
};

const MailWorkspaceContext = createContext<MailWorkspaceValue | null>(null);

export function useMailWorkspace() {
  const value = useContext(MailWorkspaceContext);
  if (!value) {
    throw new Error("useMailWorkspace must be used inside <MailWorkspace>");
  }
  return value;
}

const COMPOSE_TITLES: Record<ComposeDraft["mode"], string> = {
  new: "New Message",
  reply: "Reply",
  forward: "Forward",
};

function sameJson(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function MailWorkspace({
  userEmail,
  children,
}: {
  userEmail: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const coAgent = useCoAgent<MailAgentState>({ name: "default", initialState: {} });
  const agentState = coAgent.state ?? {};

  const [uiContext, setUiContextState] = useState<UiContext>({ page: "mail_list", view: "inbox" });
  const [agentSearch, setAgentSearch] = useState<AgentSearch | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [draft, setDraft] = useState<ComposeDraft | null>(null);
  const [isPreparingCompose, setIsPreparingCompose] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [composeError, setComposeError] = useState("");
  const [notice, setNotice] = useState("");
  // Ignore whatever turn was already in the agent state when this workspace mounted.
  const processedTurnRef = useRef<string | undefined>(agentState.turn_id);

  const requiresReview = Boolean(agentState.requires_review) && draft !== null;

  const setUiContext = useCallback((context: UiContext) => {
    setUiContextState((prev) => (sameJson(prev, context) ? prev : context));
  }, []);

  // Keep page + compose contents in agent state so the next run carries them to the backend.
  // Re-applied after every snapshot because STATE_SNAPSHOT replaces the whole state.
  useEffect(() => {
    if (sameJson(agentState.ui_context, uiContext) && sameJson(agentState.compose_draft, draft)) {
      return;
    }
    coAgent.setState((prev) => ({ ...(prev ?? {}), ui_context: uiContext, compose_draft: draft }));
  }, [agentState.ui_context, agentState.compose_draft, uiContext, draft, coAgent]);

  // Replay the agent's UI commands once per turn, in order.
  useEffect(() => {
    const turnId = agentState.turn_id;
    if (!turnId || processedTurnRef.current === turnId) {
      return;
    }
    processedTurnRef.current = turnId;

    for (const action of agentState.ui_actions ?? []) {
      switch (action.type) {
        case "set_view":
          setAgentSearch(null);
          router.push(`/mail?view=${encodeURIComponent(action.view)}`);
          break;
        case "show_search":
          setAgentSearch({ query: action.query, results: action.results ?? [] });
          if (pathname !== "/mail") {
            router.push("/mail");
          }
          break;
        case "open_email":
          router.push(`/mail/${encodeURIComponent(action.message_id)}`);
          break;
        case "open_compose":
          setDraft(toDraft(action.draft));
          setComposeError("");
          setNotice("");
          break;
      }
    }
  }, [agentState.turn_id, agentState.ui_actions, pathname, router]);

  const prepareFromMessage = useCallback(
    async (messageId: string, mode: "reply" | "forward") => {
      setIsPreparingCompose(true);
      setComposeError("");
      setNotice("");
      try {
        const context = await fetchMailContext(messageId);
        setDraft(mode === "reply" ? buildReplyDraft(context, userEmail) : buildForwardDraft(context));
      } catch (error) {
        setDraft({ ...emptyDraft(), mode });
        setComposeError(error instanceof Error ? error.message : "Unable to load the email.");
      } finally {
        setIsPreparingCompose(false);
      }
    },
    [userEmail],
  );

  async function reportSendOutcome(decision: "sent" | "rejected", finalDraft: ComposeDraft) {
    const threadId = agentState.thread_id ?? coAgent.threadId;
    coAgent.setState((prev) => ({ ...(prev ?? {}), requires_review: false, pending_send: null }));
    if (!threadId) return;
    try {
      await fetch("/api/agent/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread_id: threadId, decision, draft: finalDraft }),
      });
    } catch {
      // The email itself already went out (or was cancelled); history sync is best effort.
    }
  }

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setIsSending(true);
    setComposeError("");
    try {
      await sendMail({
        to: draft.to,
        subject: draft.subject,
        body: draft.body,
        attachments: draft.attachments.map(({ sourceMessageId, attachmentId, filename, mimeType }) => ({
          sourceMessageId,
          attachmentId,
          filename,
          mimeType,
        })),
        threadId: draft.threadId || undefined,
        inReplyTo: draft.inReplyTo || undefined,
        references: draft.references || undefined,
      });
      if (requiresReview) {
        void reportSendOutcome("sent", draft);
      }
      setNotice(`Email sent to ${draft.to}.`);
      setDraft(null);
      setRefreshTick((value) => value + 1);
    } catch (error) {
      setComposeError(error instanceof Error ? error.message : "Failed to send email.");
    } finally {
      setIsSending(false);
    }
  }

  function handleClose() {
    if (requiresReview && draft) {
      void reportSendOutcome("rejected", draft);
    }
    setDraft(null);
    setComposeError("");
  }

  function updateDraft(field: "to" | "subject" | "body", value: string) {
    setDraft((prev) => (prev ? { ...prev, [field]: value } : prev));
  }

  // Auto-hide the "sent" notice.
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const contextValue = useMemo<MailWorkspaceValue>(
    () => ({
      agentSearch,
      clearAgentSearch: () => setAgentSearch(null),
      refreshTick,
      setUiContext,
      openNewCompose: () => {
        setDraft(emptyDraft());
        setComposeError("");
        setNotice("");
      },
      openReply: (messageId) => prepareFromMessage(messageId, "reply"),
      openForward: (messageId) => prepareFromMessage(messageId, "forward"),
      isPreparingCompose,
    }),
    [agentSearch, refreshTick, setUiContext, prepareFromMessage, isPreparingCompose],
  );

  const chatHint =
    uiContext.page === "mail_detail"
      ? "Try: “reply saying I'll join”, “forward this to bob@example.com”, “summarize it”, “go back”."
      : "Try: “find unread emails from last week”, “open the latest email from Alice”, “draft an email to bob@example.com about Friday”.";

  return (
    <MailWorkspaceContext.Provider value={contextValue}>
      <main className="h-screen w-screen overflow-hidden bg-zinc-50 p-2 md:p-3">
        <div className="grid h-full w-full min-h-0 gap-3 xl:grid-cols-[minmax(0,1fr)_32%]">
          <div className="h-full min-h-0">{children}</div>

          <section className="mail-agent-panel hidden h-full min-h-0 flex-col overflow-hidden rounded-xl border border-zinc-300 bg-white p-2 shadow-sm xl:flex">
            <CopilotChat
              labels={{ title: "Mail Co-Agent", initial: `Ask me to search, open, reply, forward, draft or send. ${chatHint}` }}
              className="h-full min-h-0"
            />
          </section>
        </div>

        {notice ? (
          <div
            role="status"
            className="fixed bottom-3 left-3 z-50 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 shadow"
          >
            {notice}
          </div>
        ) : null}

        {draft || isPreparingCompose ? (
          <section className="fixed bottom-3 right-3 z-40 w-[min(92vw,34rem)] rounded-xl border border-zinc-300 bg-white shadow-2xl xl:right-[calc(32vw+0.75rem)]">
            <div className="flex items-center justify-between rounded-t-xl border-b border-zinc-200 bg-zinc-50 px-3 py-2">
              <h3 className="text-sm font-semibold text-zinc-800">
                {draft ? COMPOSE_TITLES[draft.mode] : "Compose"}
              </h3>
              <button
                type="button"
                onClick={handleClose}
                className="rounded p-1 text-zinc-600 hover:bg-zinc-200"
                aria-label="Close compose"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {isPreparingCompose || !draft ? (
              <div className="p-3 text-xs text-zinc-600">Loading message…</div>
            ) : (
              <form onSubmit={handleSend} className="space-y-3 p-3">
                {requiresReview ? (
                  <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    The agent wants to send this email. Review or edit it, then click
                    <span className="font-semibold"> Approve &amp; Send</span>, or Cancel.
                  </div>
                ) : null}
                <input
                  type="email"
                  multiple
                  required
                  value={draft.to}
                  onChange={(event) => updateDraft("to", event.target.value)}
                  placeholder="To"
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500"
                />
                <input
                  type="text"
                  required
                  value={draft.subject}
                  onChange={(event) => updateDraft("subject", event.target.value)}
                  placeholder="Subject"
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500"
                />
                <textarea
                  rows={10}
                  value={draft.body}
                  onChange={(event) => updateDraft("body", event.target.value)}
                  placeholder="Write your message"
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500"
                />

                {draft.attachments.length > 0 ? (
                  <div className="rounded-md border border-zinc-200 bg-zinc-50 p-2">
                    <p className="mb-1 text-xs font-medium text-zinc-700">
                      Attachments ({draft.attachments.length})
                    </p>
                    <ul className="space-y-1">
                      {draft.attachments.map((attachment) => (
                        <li
                          key={`${attachment.sourceMessageId}-${attachment.attachmentId}`}
                          className="flex items-center justify-between gap-2 rounded bg-white px-2 py-1"
                        >
                          <span className="truncate text-xs text-zinc-700">{attachment.filename}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      attachments: prev.attachments.filter(
                                        (item) => item.attachmentId !== attachment.attachmentId,
                                      ),
                                    }
                                  : prev,
                              )
                            }
                            className="rounded border border-zinc-300 px-1.5 py-0.5 text-[10px] text-zinc-700 hover:bg-zinc-100"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {composeError ? <p className="text-xs text-red-600">{composeError}</p> : null}

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={isSending}
                    className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {isSending ? "Sending..." : requiresReview ? "Approve & Send" : "Send"}
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-800 hover:bg-zinc-100"
                  >
                    {requiresReview ? "Cancel" : "Close"}
                  </button>
                </div>
              </form>
            )}
          </section>
        ) : null}
      </main>
    </MailWorkspaceContext.Provider>
  );
}
