import { COLLECTION_PAGE_SIZE, type MediaFilter, type NoteSummary } from './collection-repository.ts';

type Page = { items: NoteSummary[]; total: number; hasMore: boolean; nextOffset: number };
export const FILTER_CACHE_AGE = 30_000;
export const collectionScope = (owner: string, revision: number, filter: MediaFilter, query = '') =>
  JSON.stringify([owner, revision, filter, query]);

// Only confirmed first pages: at most four filters × 30 notes, never drafts or
// search queries. The cache belongs to one mounted collection/account session.
export function createCollectionFilterCache() {
  let owner: string | undefined, revision: number | undefined;
  const pages = new Map<MediaFilter, { page: Page; receivedAt: number }>();
  function activate(nextOwner: string, nextRevision: number) {
    if (owner !== nextOwner || revision !== nextRevision) {
      pages.clear(); owner = nextOwner; revision = nextRevision;
    }
  }
  return {
    activate,
    read(nextOwner: string, nextRevision: number, filter: MediaFilter, now = Date.now()) {
      activate(nextOwner, nextRevision);
      const entry = pages.get(filter);
      if (!entry) return;
      const age = now - entry.receivedAt, fresh = age >= 0 && age < FILTER_CACHE_AGE;
      // An old empty page cannot establish that the current collection is empty.
      if (!fresh && !entry.page.items.length) return;
      return { page: { ...entry.page, items: entry.page.items.slice() }, receivedAt: entry.receivedAt, fresh };
    },
    remember(nextOwner: string, nextRevision: number, filter: MediaFilter, page: Page, now = Date.now()) {
      // A late response must never reactivate a previous account/revision.
      if (owner !== nextOwner || revision !== nextRevision) return;
      pages.set(filter, { receivedAt: now, page: { ...page,
        items: page.items.slice(0, COLLECTION_PAGE_SIZE),
        nextOffset: Math.min(page.nextOffset, COLLECTION_PAGE_SIZE),
        hasMore: page.hasMore || page.items.length > COLLECTION_PAGE_SIZE,
      } });
    },
    clear() { pages.clear(); owner = undefined; revision = undefined; },
  };
}

// Empty UI requires a successful result for this exact account/revision/filter
// and query. A quiet refresh or cancelled request alone can never establish it.
export function collectionEmptyState({ confirmed, loading, waiting, error, idle }: {
  confirmed: boolean; loading: boolean; waiting: boolean; error: boolean; idle: boolean;
}) {
  if (idle) return 'idle';
  if (error) return 'error';
  return !confirmed || loading || waiting ? 'loading' : 'empty';
}
