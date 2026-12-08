/** Track choices used to live in localStorage (yomi.tracks.<profileId>); the server keeps them now. */
export function removeLegacyTrackChoices(storage: Storage): void {
  try {
    const stale: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith("yomi.tracks.")) stale.push(k);
    }
    for (const k of stale) storage.removeItem(k);
  } catch {
    /* a blocked store: nothing to clean */
  }
}
