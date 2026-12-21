import { frameDocument, isBlockedTree, isShadowRootNode, visitEmbedHosts } from './dom';

/**
 * Keeps a page swapped while it changes: text added later, text changed in place, and single-page
 * apps that replace their content when you navigate. Changes are gathered and handled together
 * shortly after, so a page that updates constantly costs one pass, not one per update.
 * Open shadow roots and same-origin frames are separate trees, so each one is watched on its own.
 * Once the page has used its swaps, the observer detaches until the address changes, so a feed
 * that keeps appending does not keep delivering records.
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
  /** A same-origin frame document was found. Used to give that frame its own card. */
  onFrame?: (doc: Document) => void;
  /** How long to gather changes before scanning them, in milliseconds. */
  delay?: number;
  /** How many changed roots to scan in one flush. The rest run on the next turn. */
  slice?: number;
}

export interface Live {
  start(): void;
  stop(): void;
}

/** After this many failed scans in a row on one page, wordtide stops touching it. */
const MAX_FAILURES = 3;

/** Scans in one flush before yielding. A feed burst then costs several short turns, not one long one. */
export const FLUSH_SLICE = 32;

/** How often to check the address once the observer is detached. */
export const HREF_POLL = 500;

const OBSERVE = { childList: true, subtree: true, characterData: true } as const;

/**
 * A node inside another changed node is covered when that one is scanned.
 * Shadow trees and frame documents are not descendants, so their host or frame element counts too.
 */
function hasChangedAncestor(node: Node, changed: ReadonlySet<Node>): boolean {
  let current: Node | null = node;
  const seen = new Set<Node>();
  while (current && !seen.has(current)) {
    seen.add(current);
    const parent: Node | null = current.parentNode;
    if (parent) {
      if (changed.has(parent)) return true;
      if (isShadowRootNode(parent) && changed.has(parent.host)) return true;
      current = isShadowRootNode(parent) ? parent.host : parent;
      continue;
    }
    let frame: Element | null = null;
    try {
      frame = current.ownerDocument?.defaultView?.frameElement ?? null;
    } catch {
      frame = null;
    }
    if (!frame) return false;
    if (changed.has(frame)) return true;
    current = frame;
  }
  return false;
}

export function createLive(options: LiveOptions): Live {
  const { root, delay = 100 } = options;
  const slice = Math.max(1, options.slice ?? FLUSH_SLICE);
  const pending = new Set<Node>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hrefTimer: ReturnType<typeof setInterval> | undefined;
  let lastHref = options.href();
  let failures = 0;
  let observed = new Set<Node>();
  let seenDocs = new WeakSet<Document>();
  const frameListeners = new Map<HTMLIFrameElement, () => void>();
  let flushing = false;
  let waitingForHref = false;
  let paused = false;

  const observer = new MutationObserver((records) => {
    // The page has used its swaps: drop the observer so a feed that keeps appending
    // does not queue records. A poll still notices a new address.
    if (options.left() <= 0 && options.href() === lastHref) {
      pause();
      return;
    }
    for (const record of records) {
      if (record.type === 'characterData') pending.add(record.target);
      else for (const node of record.addedNodes) pending.add(node);
    }
    schedule();
  });

  function schedule(soon = false) {
    if (timer !== undefined) return;
    if (pending.size === 0 && !waitingForHref) return;
    timer = setTimeout(flush, soon ? 0 : delay);
  }

  function finish(more: boolean) {
    flushing = false;
    if (!paused) observer.takeRecords(); // our own edits are not new page content
    if (more) schedule(true);
  }

  function startHrefWatch() {
    if (hrefTimer !== undefined) return;
    hrefTimer = setInterval(() => {
      if (options.href() === lastHref) return;
      waitingForHref = true;
      schedule(true);
    }, HREF_POLL);
  }

  function stopHrefWatch() {
    if (hrefTimer === undefined) return;
    clearInterval(hrefTimer);
    hrefTimer = undefined;
  }

  function pause() {
    if (paused) return;
    paused = true;
    waitingForHref = true;
    observer.disconnect();
    pending.clear();
    clearFrames();
    startHrefWatch();
  }

  function resume() {
    if (!paused) return;
    paused = false;
    waitingForHref = false;
    stopHrefWatch();
    observed = new Set();
    seenDocs = new WeakSet();
    clearFrames();
    observeRoot(root);
  }

  function flush() {
    timer = undefined;
    flushing = true;
    waitingForHref = false;
    const href = options.href();
    if (href !== lastHref) {
      lastHref = href;
      options.onNavigate();
      // Mutations during the spent-cap window were dropped. Scan the tree, not only a later sibling.
      pending.add(root);
      resume();
    }
    if (options.left() <= 0) {
      pending.clear();
      pause();
      finish(false);
      return;
    }
    const changed = new Set([...pending].filter((n) => n.isConnected));
    pending.clear();
    const roots: Node[] = [];
    for (const node of changed) {
      if (hasChangedAncestor(node, changed)) continue;
      roots.push(node);
    }
    let failed: unknown;
    let hadFailure = false;
    let scanned = 0;
    for (const node of roots) {
      if (options.left() <= 0) break;
      if (scanned >= slice) {
        pending.add(node);
        continue;
      }
      watchEmbedded(node);
      try {
        options.scan(node);
      } catch (error) {
        // One bad node must not cost the rest of the batch its swaps.
        hadFailure = true;
        failed = error;
      }
      scanned++;
    }
    if (options.left() <= 0) pending.clear();
    if (!hadFailure) failures = 0;
    else if (++failures >= MAX_FAILURES) {
      stop();
      console.warn('[wordtide] stopped on this page after repeated errors', failed);
      return;
    }
    if (options.left() <= 0) pause();
    finish(pending.size > 0);
  }

  function watchEmbedded(node: Node) {
    visitEmbedHosts(node, (el) => {
      if (el.shadowRoot) watchShadow(el.shadowRoot);
      if (el.tagName === 'IFRAME') watchFrame(el as HTMLIFrameElement);
    });
  }

  function watchShadow(shadow: ShadowRoot) {
    if (observed.has(shadow)) return;
    observed.add(shadow);
    observer.observe(shadow, OBSERVE);
    watchEmbedded(shadow);
  }

  function watchFrame(frame: HTMLIFrameElement) {
    if (frameListeners.has(frame) || isBlockedTree(frame)) return;
    const onLoad = () => noteFrame(frame, true);
    frameListeners.set(frame, onLoad);
    frame.addEventListener('load', onLoad);
    // A frame that already finished loading will not fire load again.
    const ready = frameDocument(frame)?.readyState;
    noteFrame(frame, ready === 'interactive' || ready === 'complete');
  }

  function noteFrame(frame: HTMLIFrameElement, fromLoad: boolean) {
    if (paused || isBlockedTree(frame)) return;
    const doc = frameDocument(frame);
    const target = doc?.documentElement;
    if (!doc || !target) return;
    if (!seenDocs.has(doc)) {
      seenDocs.add(doc);
      options.onFrame?.(doc);
      observeRoot(target);
    }
    // A document we saw while it was still loading needs a scan when load fires.
    if (!fromLoad) return;
    pending.add(target);
    if (!flushing) schedule();
  }

  function observeRoot(target: Node) {
    if (observed.has(target)) return;
    observed.add(target);
    observer.observe(target, OBSERVE);
    watchEmbedded(target);
  }

  function start() {
    lastHref = options.href();
    observed = new Set();
    seenDocs = new WeakSet();
    waitingForHref = false;
    paused = false;
    clearFrames();
    stopHrefWatch();
    if (options.left() <= 0) {
      pause();
      return;
    }
    observeRoot(root);
  }

  function clearFrames() {
    for (const [frame, onLoad] of frameListeners) frame.removeEventListener('load', onLoad);
    frameListeners.clear();
  }

  function stop() {
    observer.disconnect();
    clearTimeout(timer);
    timer = undefined;
    stopHrefWatch();
    pending.clear();
    waitingForHref = false;
    flushing = false;
    paused = false;
    clearFrames();
    observed = new Set();
  }

  return { start, stop };
}
