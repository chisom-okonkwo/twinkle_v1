import {
  createCollectionRepository,
  type MediaFilter,
} from "./collection-repository";
import { getSupabase } from "./supabase";
import { withDeadline } from "./capture-network";
export type { MediaFilter, NoteSummary } from "./collection-repository";
export const readCollection = (
  filter: MediaFilter,
  query = "",
  offset = 0,
  signal?: AbortSignal,
) =>
  withDeadline(
    (inner) =>
      createCollectionRepository(getSupabase()).read(
        filter,
        query,
        offset,
        inner,
      ),
    15000,
    signal,
  );
