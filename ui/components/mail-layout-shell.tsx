"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { fetchMailList } from "@/lib/mail-client";
import type { MailSummary } from "@/lib/mail-types";
import {
  MailSidebar,
  type MailFilterDraft,
  type MailView,
} from "@/components/mail-sidebar";
import { useMailWorkspace } from "@/components/mail-workspace";

type MailLayoutShellProps = {
  userName: string;
  userEmail?: string | null;
};

const SUPPORTED_VIEWS: MailView[] = ["inbox", "sent", "read", "unread", "filter"];
const EMPTY_FILTER: MailFilterDraft = { senderEmail: "", senderName: "", dateFrom: "", dateTo: "" };

function parseView(value: string | null): MailView {
  return SUPPORTED_VIEWS.find((view) => view === value) ?? "inbox";
}

export function MailLayoutShell({ userName, userEmail }: MailLayoutShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const workspace = useMailWorkspace();
  const { agentSearch, clearAgentSearch, setUiContext } = workspace;

  // The URL (?view=) is the source of truth so the agent can switch views from any page.
  const activeView = parseView(searchParams.get("view"));

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [filterDraft, setFilterDraft] = useState<MailFilterDraft>(EMPTY_FILTER);
  const [appliedFilter, setAppliedFilter] = useState<MailFilterDraft>(EMPTY_FILTER);
  const [paginationView, setPaginationView] = useState<MailView>(activeView);
  const [previousPageCursors, setPreviousPageCursors] = useState<string[]>([]);
  const [currentPageCursor, setCurrentPageCursor] = useState<string | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [messages, setMessages] = useState<MailSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const hasLoadedOnceRef = useRef(false);
  const latestRequestRef = useRef(0);
  const lastFetchedViewRef = useRef<MailView | null>(null);

  // View changed (sidebar or agent): back to page 1.
  if (paginationView !== activeView) {
    setPaginationView(activeView);
    setPreviousPageCursors([]);
    setCurrentPageCursor(null);
    setPageNumber(1);
    setTotalPages(1);
    setNextPageToken(null);
  }

  useEffect(() => {
    setUiContext({ page: "mail_list", view: agentSearch ? `search: ${agentSearch.query}` : activeView });
  }, [activeView, agentSearch, setUiContext]);

  useEffect(() => {
    const previousView = lastFetchedViewRef.current;
    const isLocalView = (v: MailView) => v === "inbox" || v === "read" || v === "unread";
    // inbox/read/unread are client-side filters over the same page: no refetch on switch.
    const isLocalViewSwitch =
      hasLoadedOnceRef.current &&
      currentPageCursor === null &&
      pageNumber === 1 &&
      isLocalView(activeView) &&
      previousView !== null &&
      isLocalView(previousView) &&
      activeView !== previousView;

    if (isLocalViewSwitch) {
      lastFetchedViewRef.current = activeView;
      setIsFetching(false);
      return;
    }

    const controller = new AbortController();
    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;

    async function loadMails() {
      if (!hasLoadedOnceRef.current) {
        setIsLoading(true);
      }
      setIsFetching(true);
      setError(null);

      try {
        const data = await fetchMailList({
          // read/unread are filtered locally from the inbox page.
          view: activeView === "read" || activeView === "unread" ? "inbox" : activeView,
          pageToken: currentPageCursor,
          filter: activeView === "filter" ? appliedFilter : undefined,
          signal: controller.signal,
        });
        if (controller.signal.aborted || latestRequestRef.current !== requestId) {
          return;
        }

        const resolvedNextToken = data.nextPageToken ?? null;
        setMessages(data.messages ?? []);
        setNextPageToken(resolvedNextToken);
        hasLoadedOnceRef.current = true;
        lastFetchedViewRef.current = activeView;
        setTotalPages(resolvedNextToken ? pageNumber + 1 : Math.max(1, pageNumber));
      } catch (fetchError) {
        if (controller.signal.aborted || latestRequestRef.current !== requestId) {
          return;
        }
        setError(fetchError instanceof Error ? fetchError.message : "Unable to fetch mail");
        setMessages([]);
        setNextPageToken(null);
      } finally {
        if (!controller.signal.aborted && latestRequestRef.current === requestId) {
          setIsLoading(false);
          setIsFetching(false);
        }
      }
    }

    void loadMails();
    return () => controller.abort();
    // workspace.refreshTick bumps after an email is sent from the compose window.
  }, [activeView, appliedFilter, currentPageCursor, pageNumber, refreshTick, workspace.refreshTick]);

  const isInboxLiveMode = activeView === "inbox" && currentPageCursor === null && !agentSearch;
  useEffect(() => {
    if (!isInboxLiveMode) {
      return;
    }
    const intervalId = window.setInterval(() => setRefreshTick((value) => value + 1), 15000);
    return () => window.clearInterval(intervalId);
  }, [isInboxLiveMode]);

  function handleViewChange(view: MailView) {
    clearAgentSearch();
    if (view !== "filter") {
      setAppliedFilter(EMPTY_FILTER);
    }
    setIsMenuOpen(false);
    router.push(`/mail?view=${view}`);
  }

  function handleApplyFilter() {
    clearAgentSearch();
    setAppliedFilter(filterDraft);
    setIsMenuOpen(false);
    router.push("/mail?view=filter");
  }

  function handleFilterFieldChange(field: keyof MailFilterDraft, value: string) {
    setFilterDraft((prev) => ({ ...prev, [field]: value }));
  }

  function handlePreviousPage() {
    if (previousPageCursors.length === 0 || pageNumber <= 1) {
      return;
    }
    setError(null);
    const newHistory = [...previousPageCursors];
    const previousCursor = newHistory.pop() ?? null;
    setPreviousPageCursors(newHistory);
    setCurrentPageCursor(previousCursor || null);
    setPageNumber((value) => Math.max(1, value - 1));
    setIsMenuOpen(false);
  }

  function handleNextPage() {
    if (!nextPageToken || pageNumber >= totalPages) {
      return;
    }
    setError(null);
    setPreviousPageCursors((prev) => [...prev, currentPageCursor ?? ""]);
    setCurrentPageCursor(nextPageToken);
    setPageNumber((value) => value + 1);
    setIsMenuOpen(false);
  }

  const canGoPrevious = pageNumber > 1 && previousPageCursors.length > 0;
  const canGoNext = Boolean(nextPageToken);

  // Agent search results take over the list until cleared.
  const visibleMessages = useMemo(() => {
    if (agentSearch) {
      return agentSearch.results;
    }
    if (activeView === "read") {
      return messages.filter((message) => !message.isUnread);
    }
    if (activeView === "unread") {
      return messages.filter((message) => message.isUnread);
    }
    return messages;
  }, [agentSearch, activeView, messages]);

  const activeViewLabel =
    activeView === "sent"
      ? "Sent"
      : activeView === "read"
        ? "All Read"
        : activeView === "unread"
          ? "All Unread"
          : activeView === "filter"
            ? "Filter"
            : "Inbox";
  const showLoader = !agentSearch && (isLoading || isFetching);
  const showError = !agentSearch && error && !showLoader;

  const sidebar = (
    <MailSidebar
      activeView={activeView}
      filterDraft={filterDraft}
      onFilterFieldChange={handleFilterFieldChange}
      onCompose={workspace.openNewCompose}
      onViewChange={handleViewChange}
      onApplyFilter={handleApplyFilter}
      onPreviousPage={handlePreviousPage}
      onNextPage={handleNextPage}
      pageNumber={pageNumber}
      totalPages={totalPages}
      canGoPrevious={canGoPrevious}
      canGoNext={canGoNext}
    />
  );

  return (
    <div className="grid h-full w-full min-h-0 gap-3 xl:grid-cols-[30%_minmax(0,1fr)]">
      <div className="hidden h-full xl:block">{sidebar}</div>

      <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white p-4 shadow-sm md:p-6">
        <div className="mb-4 flex items-center justify-between xl:hidden">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={() => setIsMenuOpen(true)}
            className="rounded-md border border-zinc-300 p-2 text-zinc-700 hover:bg-zinc-100"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="M3 6h18M3 12h18M3 18h18" />
            </svg>
          </button>
        </div>

        <h1 className="text-2xl font-semibold text-zinc-900">Welcome, {userName}</h1>
        <p className="mt-1 text-sm text-zinc-600">Signed in as {userEmail ?? "unknown"}.</p>

        {agentSearch ? (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
            <span className="min-w-0 truncate">
              Agent search: <span className="font-mono">{agentSearch.query}</span> ({agentSearch.results.length})
            </span>
            <button
              type="button"
              onClick={clearAgentSearch}
              className="shrink-0 rounded border border-sky-300 bg-white px-2 py-0.5 text-xs hover:bg-sky-100"
            >
              Clear
            </button>
          </div>
        ) : (
          <p className="mt-1 text-sm font-medium text-zinc-800">View: {activeViewLabel}</p>
        )}

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto overflow-x-hidden rounded-md border border-zinc-200">
          {showLoader ? (
            <div
              role="status"
              aria-live="polite"
              className="flex h-full min-h-32 items-center justify-center gap-2 p-4 text-sm text-zinc-600"
            >
              <span aria-hidden className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-700" />
              <span>Loading messages…</span>
            </div>
          ) : null}

          {showError ? <p className="p-4 text-sm text-red-600">{error}</p> : null}

          {!showLoader && !showError && visibleMessages.length === 0 ? (
            <p className="p-4 text-sm text-zinc-600">No emails found.</p>
          ) : null}

          {!showLoader && !showError && visibleMessages.length > 0 ? (
            <ul className="divide-y divide-zinc-200">
              {visibleMessages.map((message) => (
                <li key={message.id} className="px-3 py-2.5">
                  <div className="flex items-start gap-3 rounded-md p-1 hover:bg-zinc-100">
                    <Link href={`/mail/${message.id}`} className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p
                          className={`text-sm ${
                            message.isUnread ? "font-semibold text-zinc-900" : "text-zinc-800"
                          } min-w-0 basis-1/2 truncate`}
                          title={message.subject}
                        >
                          {message.subject}
                        </p>
                        <span className="max-w-36 shrink-0 truncate text-[11px] text-zinc-500">{message.date}</span>
                      </div>
                      <p className="truncate text-xs text-zinc-700" title={message.from}>
                        {message.from}
                      </p>
                      <p className="truncate text-xs text-zinc-500" title={message.snippet}>
                        {message.snippet}
                      </p>
                    </Link>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void workspace.openReply(message.id)}
                        disabled={workspace.isPreparingCompose}
                        className="rounded border border-zinc-300 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-200"
                      >
                        Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => void workspace.openForward(message.id)}
                        disabled={workspace.isPreparingCompose}
                        className="rounded border border-zinc-300 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-200"
                      >
                        Forward
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      {isMenuOpen ? (
        <div className="fixed inset-0 z-50 xl:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setIsMenuOpen(false)}
            className="absolute inset-0 bg-black/35"
          />
          <div className="absolute inset-y-0 left-0 w-[78%] max-w-xs p-2">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setIsMenuOpen(false)}
                className="rounded-md border border-zinc-300 bg-white p-2 text-zinc-700 hover:bg-zinc-100"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="h-[calc(100%-2.5rem)]">{sidebar}</div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
