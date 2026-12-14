import type { Swap } from './swap';

/** Class on every swapped word. Its `data-source` is the pack key, `data-original` the page text, `data-target` the word shown, `data-reading` how to read it. */
export const SWAP_CLASS = 'wordtide-word';

const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'BUTTON',
  'CODE', 'PRE', 'KBD', 'SAMP', 'VAR', 'SVG', 'MATH', 'CANVAS', 'IFRAME', 'TITLE', 'HEAD',
]);

const SVG_NS = 'http://www.w3.org/2000/svg';
const MATHML_NS = 'http://www.w3.org/1998/Math/MathML';

/** Our card. Its shadow root holds buttons, which are not part of the page. */
const CARD_TAG = 'WORDTIDE-CARD';

/**
 * `instanceof` is false for a node from another frame, so every check below uses
 * `nodeType` and `tagName`, which still work there.
 */
export function isElementNode(node: Node | null): node is Element {
  return node?.nodeType === Node.ELEMENT_NODE;
}

export function isShadowRootNode(node: Node | null): node is ShadowRoot {
  return node?.nodeType === Node.DOCUMENT_FRAGMENT_NODE && 'host' in node;
}

function isIframeElement(node: Node): node is HTMLIFrameElement {
  return isElementNode(node) && node.tagName === 'IFRAME';
}

function isQueryRoot(node: Node): node is Element | Document | DocumentFragment {
  const type = node.nodeType;
  return type === Node.ELEMENT_NODE || type === Node.DOCUMENT_NODE || type === Node.DOCUMENT_FRAGMENT_NODE;
}

/** The element that contains `node`, stepping from a shadow tree out to its host. */
function elementParent(node: Node): Element | null {
  const parent = node.parentNode;
  if (isElementNode(parent)) return parent;
  if (isShadowRootNode(parent)) return parent.host;
  return null;
}

function isSkipped(start: Element | null): boolean {
  let languageFound = false;
  for (let node = start; node; node = elementParent(node)) {
    if (node.tagName === CARD_TAG || SKIP_TAGS.has(node.tagName.toUpperCase())) return true;
    if (node.namespaceURI === SVG_NS || node.namespaceURI === MATHML_NS) return true;
    if (node.classList.contains(SWAP_CLASS)) return true;
    if ('isContentEditable' in node && node.isContentEditable) return true;
    const editable = node.getAttribute('contenteditable');
    if (editable !== null && editable !== 'false') return true;
    if (node.getAttribute('translate') === 'no' || node.getAttribute('aria-hidden') === 'true') return true;
    // The nearest declaration wins, even if it explicitly leaves the language unknown.
    // Keep walking for the existing skip rules when the language allows a swap.
    if (!languageFound) {
      const language = node.getAttribute('lang');
      if (language !== null) {
        languageFound = true;
        const tag = language.trim().toLowerCase();
        if (/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/.test(tag)) {
          const primary = tag.split('-', 1)[0];
          if (primary !== 'en' && primary !== 'und') return true;
        }
      }
    }
  }
  return false;
}

function isReadable(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE && !!node.nodeValue?.trim() && !isSkipped(elementParent(node));
}

function ownerDoc(node: Node): Document {
  if (node.nodeType === Node.DOCUMENT_NODE) return node as Document;
  const doc = node.ownerDocument;
  if (!doc) throw new Error('Node is not in a document');
  return doc;
}

/**
 * Document inside a same-origin frame. Cross-origin frames throw or return null;
 * either way the caller leaves them alone.
 */
export function frameDocument(frame: HTMLIFrameElement): Document | null {
  try {
    const doc = frame.contentDocument;
    if (!doc || doc === frame.ownerDocument) return null;
    return doc;
  } catch {
    return null;
  }
}

function embedsContent(root: Node): boolean {
  if (isIframeElement(root)) return true;
  if (isElementNode(root) && root.tagName !== CARD_TAG && root.shadowRoot) return true;
  if (!isQueryRoot(root)) return false;
  if (root.querySelector('iframe')) return true;
  for (const el of root.querySelectorAll('*')) {
    if (el.tagName === CARD_TAG) continue;
    if (el.shadowRoot) return true;
  }
  return false;
}

function collectLight(root: Node, nodes: Text[]): void {
  const walker = ownerDoc(root).createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (isReadable(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
}

function collectFrame(frame: HTMLIFrameElement, nodes: Text[], seenDocs: Set<Document>): void {
  const doc = frameDocument(frame);
  if (!doc || seenDocs.has(doc)) return;
  seenDocs.add(doc);
  const start = doc.body ?? doc.documentElement;
  if (start) collectDeep(start, nodes, seenDocs);
}

/** Tree order, descending into open shadow roots and same-origin frames. */
function collectDeep(root: Node, nodes: Text[], seenDocs: Set<Document>): void {
  if (root.nodeType === Node.TEXT_NODE) {
    if (isReadable(root)) nodes.push(root as Text);
    return;
  }
  if (isElementNode(root) && root.tagName === CARD_TAG) return;
  if (isIframeElement(root)) {
    collectFrame(root, nodes, seenDocs);
    return;
  }
  if (isElementNode(root) && root.shadowRoot) collectDeep(root.shadowRoot, nodes, seenDocs);

  const walker = ownerDoc(root).createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return isReadable(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      const el = node as Element;
      if (el.tagName === CARD_TAG) return NodeFilter.FILTER_REJECT;
      if (el.shadowRoot || el.tagName === 'IFRAME') return NodeFilter.FILTER_ACCEPT;
      return NodeFilter.FILTER_SKIP;
    },
  });
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    if (current.nodeType === Node.TEXT_NODE) nodes.push(current as Text);
    else {
      const el = current as Element;
      if (el.shadowRoot) collectDeep(el.shadowRoot, nodes, seenDocs);
      if (el.tagName === 'IFRAME') collectFrame(el as HTMLIFrameElement, nodes, seenDocs);
    }
  }
}

/** Text nodes at or under `root` a reader would see as prose, in document order. */
export function readableTextNodes(root: Node): Text[] {
  if (isElementNode(root) && root.tagName === CARD_TAG) return [];
  if (root.nodeType === Node.TEXT_NODE) return isReadable(root) ? [root as Text] : [];
  const nodes: Text[] = [];
  // Pages with neither are the common case, including the long-page benchmark.
  // TreeWalker does not enter a shadow root or a frame, so those take a slower walk.
  if (embedsContent(root)) collectDeep(root, nodes, new Set());
  else collectLight(root, nodes);
  return nodes;
}

/**
 * Swaps readable text under `root`. `budget` carries the page cap across calls,
 * including later edits and text inside frames, so several frames still share one page.
 * `options.furigana` draws a reading above a word that has one.
 */
export function swapReadable(
  root: Node,
  plan: (text: string) => Swap[],
  budget: { swapped: number; cap: number },
  options?: { furigana?: boolean },
): number {
  let count = 0;
  for (const node of readableTextNodes(root)) {
    if (budget.swapped + count >= budget.cap) break;
    const swaps = plan(node.data);
    applySwaps(node, swaps, options);
    count += swaps.length;
  }
  budget.swapped += count;
  return count;
}

/** The swapped word a click landed on, including one inside an open shadow root. */
export function swapTarget(event: Event): HTMLElement | null {
  for (const node of event.composedPath()) {
    if (typeof node === 'object' && node !== null && 'classList' in node && (node as Element).classList.contains(SWAP_CLASS)) {
      return node as HTMLElement;
    }
  }
  return null;
}

/**
 * Calls `visit` for every open shadow root and same-origin frame document under `root`.
 * Closed shadow roots and cross-origin frames are skipped.
 */
export function visitEmbedded(root: Node, visit: (node: Document | ShadowRoot) => void): void {
  const seenDocs = new Set<Document>();
  const seenShadows = new Set<ShadowRoot>();
  const enterShadow = (shadow: ShadowRoot) => {
    if (seenShadows.has(shadow)) return;
    seenShadows.add(shadow);
    visit(shadow);
    walk(shadow);
  };
  const enterFrame = (frame: HTMLIFrameElement) => {
    const doc = frameDocument(frame);
    if (!doc || seenDocs.has(doc)) return;
    seenDocs.add(doc);
    visit(doc);
    if (doc.documentElement) walk(doc.documentElement);
  };
  const walk = (node: Node) => {
    if (isIframeElement(node)) enterFrame(node);
    if (isElementNode(node) && node.tagName !== CARD_TAG && node.shadowRoot) enterShadow(node.shadowRoot);
    if (!isQueryRoot(node)) return;
    for (const el of node.querySelectorAll('*')) {
      if (el.tagName === CARD_TAG) continue;
      if (el.shadowRoot) enterShadow(el.shadowRoot);
      if (isIframeElement(el)) enterFrame(el);
    }
  };
  walk(root);
}

function escapeAttribute(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Every root whose own elements can hold a swapped word: `root`, plus shadow trees and frame documents. */
function eachScope(root: ParentNode, visit: (scope: ParentNode) => void): void {
  const seen = new Set<ParentNode>();
  const once = (scope: ParentNode) => {
    if (seen.has(scope)) return;
    seen.add(scope);
    visit(scope);
  };
  once(root);
  visitEmbedded(root, (node) => {
    if (node.nodeType === Node.DOCUMENT_NODE) {
      const doc = node as Document;
      if (doc.documentElement) once(doc.documentElement);
      return;
    }
    once(node);
  });
}

/** Swapped words under `root`, including open shadow roots and same-origin frames. */
export function swapElements(root: ParentNode, source?: string): HTMLElement[] {
  const selector = source === undefined ? `.${SWAP_CLASS}` : `.${SWAP_CLASS}[data-source="${escapeAttribute(source)}"]`;
  const found: HTMLElement[] = [];
  eachScope(root, (scope) => found.push(...scope.querySelectorAll<HTMLElement>(selector)));
  return found;
}

/** Replaces each swap's range in `node` with a swapped-word element. Swaps must be in order. With `furigana`, a word that has a reading is shown as ruby text. */
export function applySwaps(node: Text, swaps: Swap[], options?: { furigana?: boolean }): void {
  if (swaps.length === 0) return;
  const furigana = options?.furigana === true;
  const doc = node.ownerDocument;
  const text = node.data;
  const parts = doc.createDocumentFragment();
  let cursor = 0;
  for (const swap of swaps) {
    parts.append(text.slice(cursor, swap.start));
    const el = doc.createElement('span');
    el.className = SWAP_CLASS;
    el.dataset.source = swap.entry.source;
    el.dataset.original = swap.original;
    el.dataset.target = swap.shown;
    el.title = swap.original;
    el.lang = swap.lang;
    const reading = swap.entry.reading;
    if (reading) el.dataset.reading = reading;
    if (furigana && reading) {
      const ruby = doc.createElement('ruby');
      ruby.append(swap.shown);
      const rt = doc.createElement('rt');
      rt.textContent = reading;
      ruby.append(rt);
      el.append(ruby);
    } else el.textContent = swap.shown;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-haspopup', 'dialog');
    if (swap.learning) el.dataset.state = 'learning';
    parts.append(el);
    cursor = swap.end;
  }
  parts.append(text.slice(cursor));
  node.replaceWith(parts);
}

/** Puts the page's own words back, for every swapped word or only those with `source`. */
export function restore(root: ParentNode, source?: string): void {
  eachScope(root, (scope) => {
    for (const el of scope.querySelectorAll<HTMLElement>(`.${SWAP_CLASS}`)) {
      if (source !== undefined && el.dataset.source !== source) continue;
      const parent = el.parentNode;
      el.replaceWith(el.dataset.original ?? '');
      parent?.normalize();
    }
  });
}
