/** `storage.local` key for a pack's English sources. Pages that load `PACKS` write it; the badge inlines the same `keys:<pack>` string so the worker does not import this module. */
export function packKeysStorageKey(pack: string): string {
  return `keys:${pack}`;
}
