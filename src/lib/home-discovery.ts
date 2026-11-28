import { createHomeDiscoveryRepository } from "./home-discovery-repository";
import { withDeadline } from "./capture-network";
import { getSupabase } from "./supabase";
export type {
  HomeDiscovery,
  HomeDiscoverySnapshot,
} from "./home-discovery-repository";
export const readHomeDiscovery = (id?: string, signal?: AbortSignal) =>
  withDeadline(
    (inner) => createHomeDiscoveryRepository(getSupabase()).read(id, inner),
    12000,
    signal,
  );
export const respondHomeDiscovery = (
  id: string,
  action: "shown" | "viewed" | "dismissed" | "not_useful",
  signal?: AbortSignal,
) =>
  withDeadline(
    (inner) =>
      createHomeDiscoveryRepository(getSupabase()).respond(id, action, inner),
    12000,
    signal,
  );
