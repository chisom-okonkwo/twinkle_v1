// One writer per account/note, shared by open editors and automatic resumption.
// Leases keep background recovery from racing an editor or confirmed deletion.
export function createNoteSaveCoordinator() {
  const leases = new Map<string, number>();
  const writes = new Map<string, Promise<unknown>>();
  const jobs = new Map<string, Promise<unknown>>();
  const key = (owner: string, id: string) => `${owner}:${id}`;
  return {
    hold(owner: string, id: string) {
      const k = key(owner, id); leases.set(k, (leases.get(k) ?? 0) + 1);
      let released = false;
      return () => { if (released) return; released = true; const n = (leases.get(k) ?? 1) - 1; if (n) leases.set(k, n); else leases.delete(k); };
    },
    async wait(owner: string, id: string) {
      const k = key(owner, id);
      while (writes.has(k) || jobs.has(k)) await Promise.allSettled([writes.get(k), jobs.get(k)]);
    },
    write<T>(owner: string, id: string, operation: () => Promise<T>): Promise<T> {
      const k = key(owner, id), before = writes.get(k);
      const task = (before ? before.catch(() => {}) : Promise.resolve()).then(operation);
      writes.set(k, task);
      void task.finally(() => { if (writes.get(k) === task) writes.delete(k); }).catch(() => {});
      return task;
    },
    resume<T>(owner: string, id: string, operation: () => Promise<T>): Promise<T> | undefined {
      const k = key(owner, id);
      if (leases.has(k) || writes.has(k) || jobs.has(k)) return;
      const task = Promise.resolve().then(operation);
      jobs.set(k, task);
      void task.finally(() => { if (jobs.get(k) === task) jobs.delete(k); }).catch(() => {});
      return task;
    },
  };
}
export const noteSaveCoordinator = createNoteSaveCoordinator();
