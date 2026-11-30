/**
 * Keeps a page swapped while it changes: text added later, text changed in place, and single-page
 * apps that replace their content when you navigate. Changes are gathered and handled together
 * shortly after, so a page that updates constantly costs one pass, not one per update.
 */
export interface LiveOptions {
  /** The subtree to watch. */
  root: Node;
  /** Swaps the prose under a node and returns how many words it swapped. */
  scan: (node: Node) => number;
  /** The page's address. A change means the page's content was replaced, so the page budget starts over. */
  href: () => string;
  /** Called when the address changed, before the changes are scanned. */
  onNavigate: () => void;
  /** Swaps this page can still take. At zero the rest of the changes are not scanned. */
  left: () => number;
  /** How long to gather changes before scanning them, in milliseconds. */
  delay?: number;
}

export interface Live {
  start(): void;
  stop(): void;
}

/** After this many failed scans in a row on one page, wordtide stops touching it. */
const MAX_FAILURES = 3;

/** A node inside another changed node is covered when that one is scanned. */
function hasChangedAncestor(node: Node, changed: ReadonlySet<Node>): boolean {
  for (let parent = node.parentNode; parent; parent = parent.parentNode) if (changed.has(parent)) return true;
  return false;
}

export function createLive(options: LiveOptions): Live {
  const { root, delay = 100 } = options;
  const pending = new Set<Node>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastHref = options.href();
  let failures = 0;

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') pending.add(record.target);
      else for (const node of record.addedNodes) pending.add(node);
    }
    if (pending.size > 0 && timer === undefined) timer = setTimeout(flush, delay);
  });

  function flush() {
    timer = undefined;
    const changed = new Set([...pending].filter((n) => n.isConnected));
    pending.clear();
    const href = options.href();
    if (href !== lastHref) {
      lastHref = href;
      options.onNavigate();
    }
    let failed: unknown;
    let hadFailure = false;
    for (const node of changed) {
      if (options.left() <= 0) break; // the page has used its swaps; the rest of the batch is not worth reading
      if (hasChangedAncestor(node, changed)) continue;
      try {
        options.scan(node);
      } catch (error) {
        // One bad node must not cost the rest of the batch its swaps.
        hadFailure = true;
        failed = error;
      }
    }
    if (!hadFailure) failures = 0;
    else if (++failures >= MAX_FAILURES) {
      stop();
      console.warn('[wordtide] stopped on this page after repeated errors', failed);
    }
    observer.takeRecords(); // our own edits are not new page content
  }

  function start() {
    lastHref = options.href();
    observer.observe(root, { childList: true, subtree: true, characterData: true });
  }

  function stop() {
    observer.disconnect();
    clearTimeout(timer);
    timer = undefined;
    pending.clear();
  }

  return { start, stop };
}
