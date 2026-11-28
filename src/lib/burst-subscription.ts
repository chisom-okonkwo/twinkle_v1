import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
let sequence = 0;
// Supabase reuses channels by topic. A unique lease prevents reattaching .on()
// to a joined channel while asynchronous cleanup of an earlier mount finishes.
export function listenForBurstChanges(client: SupabaseClient<Database>, userId: string,
  change: (signal: { current_card_id?: string | null }) => void) {
  let stopped = false;
  const channel = client.channel(`bursts:${userId}:${++sequence}`);
  try {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'burst_signals', filter: 'user_id=eq.' + userId }, payload => {
      if (!stopped) change(payload.new as { current_card_id?: string | null });
    }).subscribe();
  } catch {
    // The existing polling fallback keeps the experience available.
    stopped = true;
    void client.removeChannel(channel).catch(() => {});
  }
  return () => { if (stopped) return; stopped = true; void client.removeChannel(channel).catch(() => {}); };
}
