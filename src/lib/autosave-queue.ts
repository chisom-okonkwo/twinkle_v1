// A failed/uncertain write is retried with the SAME payload before newer edits.
// Only confirmed responses advance the version used for the next write.
export function createAutosaveQueue<T, V>(options: {
  fingerprint: (value: T) => string;
  save: (value: T, previous: V | undefined) => Promise<V>;
  saved: (version: V, value: T, current: boolean) => void;
}) {
  let latest: T | undefined, pending: T | undefined, previous: V | undefined;
  let confirmed: string | undefined, running: Promise<void> | undefined;
  return {
    seed(version: V | undefined, value?: T) { latest = undefined; pending = undefined; previous = version; confirmed = value === undefined ? undefined : options.fingerprint(value); },
    discardUnsent() { if (!running && !pending) latest = undefined; },
    hasPending() { return pending !== undefined; },
    stage(value: T) { latest = value; },
    flush(): Promise<void> {
      if (running) return running;
      const drain = async () => {
        while (latest !== undefined) {
          const value = pending ?? latest;
          const key = options.fingerprint(value);
          if (!pending && key === confirmed) return;
          pending = value;
          const result = await options.save(value, previous);
          previous = result; pending = undefined; confirmed = key;
          options.saved(result, value, options.fingerprint(latest) === key);
        }
      };
      running = drain().finally(() => { running = undefined; });
      return running;
    },
  };
}
