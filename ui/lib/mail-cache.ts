export type CachedMailSummary = {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  isUnread: boolean;
  labelIds: string[];
  internalDate: string;
  cachedAt: number;
};

export type CachedAttachment = {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
};

export type CachedMailDetail = {
  id: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  body: string;
  snippet: string;
  attachments: CachedAttachment[];
  cachedAt: number;
};

const SUMMARY_CACHE_LIMIT = 1000;
const DETAIL_CACHE_LIMIT = 300;
const CACHE_TTL_MS = 5 * 60 * 1000;

type UserMailCache = {
  summaries: Map<string, CachedMailSummary>;
  details: Map<string, CachedMailDetail>;
};

type CacheRoot = Map<string, UserMailCache>;

declare global {
  var __mailCacheRoot: CacheRoot | undefined;
}

function getRoot(): CacheRoot {
  if (!globalThis.__mailCacheRoot) {
    globalThis.__mailCacheRoot = new Map();
  }

  return globalThis.__mailCacheRoot;
}

function getUserCache(userKey: string): UserMailCache {
  const root = getRoot();
  const existing = root.get(userKey);

  if (existing) {
    return existing;
  }

  const created: UserMailCache = {
    summaries: new Map(),
    details: new Map(),
  };
  root.set(userKey, created);
  return created;
}

function isFresh(cachedAt: number) {
  return Date.now() - cachedAt <= CACHE_TTL_MS;
}

function touchAndTrim<T>(store: Map<string, T>, key: string, value: T, limit: number) {
  if (store.has(key)) {
    store.delete(key);
  }

  store.set(key, value);

  while (store.size > limit) {
    const oldestKey = store.keys().next().value as string | undefined;
    if (!oldestKey) {
      break;
    }
    store.delete(oldestKey);
  }
}

export function getCachedSummaries(userKey: string, ids: string[]) {
  const userCache = getUserCache(userKey);
  const found = new Map<string, CachedMailSummary>();

  for (const id of ids) {
    const item = userCache.summaries.get(id);
    if (!item || !isFresh(item.cachedAt)) {
      continue;
    }

    touchAndTrim(userCache.summaries, id, item, SUMMARY_CACHE_LIMIT);
    found.set(id, item);
  }

  return found;
}

export function setCachedSummaries(userKey: string, summaries: CachedMailSummary[]) {
  const userCache = getUserCache(userKey);
  for (const summary of summaries) {
    touchAndTrim(userCache.summaries, summary.id, summary, SUMMARY_CACHE_LIMIT);
  }
}

export function markCachedSummaryAsRead(userKey: string, id: string) {
  const userCache = getUserCache(userKey);
  const existing = userCache.summaries.get(id);

  if (!existing) {
    return;
  }

  touchAndTrim(
    userCache.summaries,
    id,
    {
      ...existing,
      isUnread: false,
      cachedAt: Date.now(),
    },
    SUMMARY_CACHE_LIMIT,
  );
}

export function getCachedDetail(userKey: string, id: string) {
  const userCache = getUserCache(userKey);
  const cached = userCache.details.get(id);

  if (!cached || !isFresh(cached.cachedAt)) {
    return null;
  }

  touchAndTrim(userCache.details, id, cached, DETAIL_CACHE_LIMIT);
  return cached;
}

export function setCachedDetail(
  userKey: string,
  detail: Omit<CachedMailDetail, "cachedAt">,
) {
  const userCache = getUserCache(userKey);
  touchAndTrim(
    userCache.details,
    detail.id,
    { ...detail, cachedAt: Date.now() },
    DETAIL_CACHE_LIMIT,
  );
}
