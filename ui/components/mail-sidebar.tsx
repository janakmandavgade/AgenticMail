"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";

export type MailView = "inbox" | "sent" | "read" | "unread" | "filter";
export type MailFilterDraft = {
  senderEmail: string;
  senderName: string;
  dateFrom: string;
  dateTo: string;
};

type MailSidebarProps = {
  activeView: MailView;
  filterDraft: MailFilterDraft;
  onFilterFieldChange: (field: keyof MailFilterDraft, value: string) => void;
  onCompose: () => void;
  onViewChange: (view: MailView) => void;
  onApplyFilter: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  pageNumber: number;
  totalPages: number;
  canGoPrevious: boolean;
  canGoNext: boolean;
};

type NavItem = {
  key: MailView;
  label: string;
};

const navItems: NavItem[] = [
  { key: "inbox", label: "Inbox" },
  { key: "sent", label: "Sent" },
  { key: "read", label: "All Read" },
  { key: "unread", label: "All Unread" },
  { key: "filter", label: "Filter" },
];

export function MailSidebar({
  activeView,
  filterDraft,
  onFilterFieldChange,
  onCompose,
  onViewChange,
  onApplyFilter,
  onPreviousPage,
  onNextPage,
  pageNumber,
  totalPages,
  canGoPrevious,
  canGoNext,
}: MailSidebarProps) {
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);
    try {
      const signOutPromise = signOut({ callbackUrl: "/login", redirect: false });
      const timeoutPromise = new Promise<null>((resolve) =>
        window.setTimeout(() => resolve(null), 1500),
      );
      const result = await Promise.race([signOutPromise, timeoutPromise]);
      const target =
        result && typeof result === "object" && "url" in result && result.url
          ? String(result.url)
          : "/login";
      window.location.assign(target);
    } catch {
      window.location.assign("/login");
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <aside className="flex h-full w-full flex-col rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
      <h2 className="px-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
        Mail
      </h2>
      <button
        type="button"
        onClick={onCompose}
        className="mt-3 rounded-md bg-emerald-600 px-3 py-2 text-center text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
      >
        + Compose
      </button>

      <nav className="mt-3 flex flex-col gap-1">
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onViewChange(item.key)}
            className={`rounded-md px-3 py-2 text-left text-sm font-medium transition ${
              activeView === item.key
                ? "bg-zinc-900 text-white"
                : "text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {activeView === "filter" ? (
        <div className="mt-3 space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-2">
          <label className="text-xs font-medium text-zinc-800" htmlFor="sender-email">
            Sender Email
          </label>
          <input
            id="sender-email"
            type="text"
            value={filterDraft.senderEmail}
            onChange={(event) =>
              onFilterFieldChange("senderEmail", event.target.value)
            }
            placeholder="name@example.com"
            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
          />
          <label className="text-xs font-medium text-zinc-800" htmlFor="sender-name">
            Sender Name
          </label>
          <input
            id="sender-name"
            type="text"
            value={filterDraft.senderName}
            onChange={(event) =>
              onFilterFieldChange("senderName", event.target.value)
            }
            placeholder="John Doe"
            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-500 outline-none focus:border-zinc-500"
          />
          <label className="text-xs font-medium text-zinc-800" htmlFor="date-from">
            Date From
          </label>
          <input
            id="date-from"
            type="date"
            value={filterDraft.dateFrom}
            onChange={(event) => onFilterFieldChange("dateFrom", event.target.value)}
            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 outline-none focus:border-zinc-500"
          />
          <label className="text-xs font-medium text-zinc-800" htmlFor="date-to">
            Date To
          </label>
          <input
            id="date-to"
            type="date"
            value={filterDraft.dateTo}
            onChange={(event) => onFilterFieldChange("dateTo", event.target.value)}
            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 outline-none focus:border-zinc-500"
          />
          <button
            type="button"
            onClick={onApplyFilter}
            className="mt-2 w-full rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-black"
          >
            Apply Filter
          </button>
        </div>
      ) : null}

      <div className="mt-auto">
        <div className="mb-3 flex items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 p-2">
          <button
            type="button"
            aria-label="Previous page"
            onClick={onPreviousPage}
            disabled={!canGoPrevious}
            className="rounded p-1 text-zinc-700 hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <span className="text-xs font-medium text-zinc-600">
            Page {pageNumber} / {totalPages}
          </span>
          <button
            type="button"
            aria-label="Next page"
            onClick={onNextPage}
            disabled={!canGoNext}
            className="rounded p-1 text-zinc-700 hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={isSigningOut}
          className="block w-full rounded-md border border-zinc-300 px-3 py-2 text-center text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSigningOut ? "Signing out..." : "Sign out"}
        </button>
      </div>
    </aside>
  );
}
