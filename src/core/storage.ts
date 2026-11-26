export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/** A prefixed wrapper around a Storage: a missing/blocked/full store never throws. `backend` is called on every use. */
export function createStorage(backend: () => Storage, prefix = "yomi."): KeyValueStore {
  return {
    get(key) {
      try {
        return backend().getItem(prefix + key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        backend().setItem(prefix + key, value);
      } catch {
        /* ignore */
      }
    },
    remove(key) {
      try {
        backend().removeItem(prefix + key);
      } catch {
        /* ignore */
      }
    },
  };
}

export const storage: KeyValueStore = createStorage(() => localStorage);
