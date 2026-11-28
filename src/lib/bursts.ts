import { getSupabase } from "./supabase";
import { type BurstRequest, createBurstsRepository } from "./bursts-repository";
import { withDeadline } from "./capture-network";
export type {
  BurstCard,
  BurstCommand,
  BurstRequest,
  BurstSaved,
  BurstsSnapshot,
} from "./bursts-repository";
export const readBursts = (
  request: BurstRequest = { command: "read" },
  signal?: AbortSignal,
) =>
  withDeadline(
    (inner) => createBurstsRepository(getSupabase()).state(request, inner),
    15000,
    signal,
  );
export const readBurstSaved = (
  hidden = false,
  offset = 0,
  signal?: AbortSignal,
) =>
  withDeadline(
    (inner) =>
      createBurstsRepository(getSupabase()).saved(hidden, offset, inner),
    15000,
    signal,
  );
