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
    // A swapped word acts as a button and would intercept the link's click.
    if (node.tagName === 'A' && node.hasAttribute('href')) return true;
    if (node.namespaceURI === SVG_NS || node.namespaceURI === MATHML_NS) return true;
    if (node.classList.contains(SWAP_CLASS)) return true;
    if ('isContentEditable' in node && node.isContentEditable) return true;
    const editable = node.getAttribute('contenteditable');
    if (editable !== null && editable !== 'false') return true;
    if (
      node.getAttribute('translate') === 'no' ||
      node.getAttribute('aria-hidden') === 'true' ||
      node.hasAttribute('hidden') ||
      node.hasAttribute('inert') ||
      ('inert' in node && node.inert === true)
    ) return true;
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

function isBlockedElement(el: Element): boolean {
  if (el.tagName === CARD_TAG) return true;
  if (el.tagName !== 'IFRAME' && SKIP_TAGS.has(el.tagName)) return true;
  if (el.classList.contains(SWAP_CLASS)) return true;
  if ('isContentEditable' in el && el.isContentEditable) return true;
  const editable = el.getAttribute('contenteditable');
  if (editable !== null && editable !== 'false') return true;
  return (
    el.getAttribute('translate') === 'no' ||
    el.getAttribute('aria-hidden') === 'true' ||
    el.hasAttribute('hidden') ||
    el.hasAttribute('inert') ||
    ('inert' in el && el.inert === true)
  );
}

function acceptEmbedHost(node: Node): number {
  const el = node as Element;
  if (el.tagName === CARD_TAG) return NodeFilter.FILTER_REJECT;
  if (SKIP_TAGS.has(el.tagName) && el.tagName !== 'IFRAME') return NodeFilter.FILTER_REJECT;
  if (el.shadowRoot || el.tagName === 'IFRAME') return NodeFilter.FILTER_ACCEPT;
  return NodeFilter.FILTER_SKIP;
}

function acceptReadable(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return isReadable(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
  const el = node as Element;
  if (isBlockedElement(el)) return NodeFilter.FILTER_REJECT;
  if (el.shadowRoot || el.tagName === 'IFRAME') return NodeFilter.FILTER_ACCEPT;
  return NodeFilter.FILTER_SKIP;
}

/** Open shadow hosts and iframe elements at or under `root`, in tree order. Return `false` to stop. */
export function visitEmbedHosts(root: Node, visit: (el: Element) => boolean | void): boolean {
  if (isElementNode(root) && (root.shadowRoot || root.tagName === 'IFRAME') && root.tagName !== CARD_TAG) {
    if (visit(root) === false) return false;
  }
  if (!isQueryRoot(root)) return true;
  if (isElementNode(root) && !root.firstElementChild) return true;
  const walker = ownerDoc(root).createTreeWalker(root, NodeFilter.SHOW_ELEMENT, { acceptNode: acceptEmbedHost });
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    if (visit(current as Element) === false) return false;
  }
  return true;
}

/**
 * Calls `visit` for every readable text node at or under `root`, in document order,
 * including open shadow roots and same-origin frames. Return `false` to stop.
 * Stops without walking the rest of the tree, so a long page with a small cap stays cheap.
 */
function forEachReadableText(
  root: Node,
  visit: (node: Text) => boolean | void,
  options?: { onShadow?: (root: ShadowRoot) => void; onFrame?: (doc: Document) => void },
  seenDocs = new Set<Document>(),
): boolean {
  const enterShadow = (shadow: ShadowRoot): boolean => {
    options?.onShadow?.(shadow);
    return forEachReadableText(shadow, visit, options, seenDocs);
  };
  const enterFrame = (frame: HTMLIFrameElement): boolean => {
    const doc = frameDocument(frame);
    if (!doc || seenDocs.has(doc)) return true;
    seenDocs.add(doc);
    options?.onFrame?.(doc);
    const start = doc.body ?? doc.documentElement;
    return start ? forEachReadableText(start, visit, options, seenDocs) : true;
  };

  if (root.nodeType === Node.TEXT_NODE) {
    if (isReadable(root) && visit(root as Text) === false) return false;
    return true;
  }
  if (isElementNode(root) && root.tagName === CARD_TAG) return true;
  if (isIframeElement(root)) return isBlockedElement(root) ? true : enterFrame(root);
  if (isElementNode(root) && root.shadowRoot && !enterShadow(root.shadowRoot)) return false;
  if (!isQueryRoot(root)) return true;

  const walker = ownerDoc(root).createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: acceptReadable,
  });
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    if (current.nodeType === Node.TEXT_NODE) {
      if (visit(current as Text) === false) return false;
      continue;
    }
    const el = current as Element;
    if (el.shadowRoot && !enterShadow(el.shadowRoot)) return false;
    if (el.tagName === 'IFRAME' && !enterFrame(el as HTMLIFrameElement)) return false;
  }
  return true;
}

/** Tags that open a new block, so a readable text node that starts one can begin a sentence. */
const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'CAPTION', 'DD', 'DETAILS', 'DIALOG', 'DIV', 'DL', 'DT',
  'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HGROUP',
  'HR', 'HTML', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH',
  'THEAD', 'TR', 'UL',
]);

/** A display that puts the element on its own line, for pages that style a span or a custom element as a block. */
const BLOCK_DISPLAY = /^(block|list-item|table|table-(row|cell|caption|footer|header)|flex|grid|flow-root)$/;

function isBlockElement(el: Element): boolean {
  if (BLOCK_TAGS.has(el.tagName)) return true;
  try {
    const display = el.ownerDocument.defaultView?.getComputedStyle(el).display ?? '';
    return BLOCK_DISPLAY.test(display);
  } catch {
    return false;
  }
}

/** True when this subtree holds text a reader would see, used to look for content before a text node. */
function hasReadableText(node: Node): boolean {
  if (node.nodeType === Node.TEXT_NODE) return !!node.nodeValue?.trim();
  if (!isElementNode(node)) return false;
  if (isBlockedElement(node) && node.tagName !== 'IFRAME') return false;
  return (node.textContent ?? '').trim() !== '';
}

/**
 * True when nothing readable comes before this text node in its block, so its first word can
 * start a sentence. A word alone in an inline element mid-sentence is not a sentence start,
 * while the first word of a paragraph, heading or list item is.
 */
export function startsBlock(node: Text): boolean {
  let current: Node = node;
  for (;;) {
    for (let sibling = current.previousSibling; sibling; sibling = sibling.previousSibling) {
      if (hasReadableText(sibling)) return false;
    }
    const parent = elementParent(current);
    if (!parent) return true;
    if (isBlockElement(parent)) return true;
    current = parent;
  }
}

/** Text nodes at or under `root` a reader would see as prose, in document order. */
export function readableTextNodes(root: Node): Text[] {
  const nodes: Text[] = [];
  forEachReadableText(root, (node) => {
    nodes.push(node);
  });
  return nodes;
}

/**
 * Swaps readable text under `root`. `budget` carries the page cap across calls,
 * including later edits and text inside frames, so several frames still share one page.
 * `options.furigana` draws a reading above a word that has one.
 * Stops walking once the cap is filled, so a long article does not pay for the unread rest.
 */
export function swapReadable(
  root: Node,
  plan: (text: string, context: { atBlockStart: boolean }) => Swap[],
  budget: { swapped: number; cap: number },
  options?: { furigana?: boolean; onShadow?: (root: ShadowRoot) => void; onFrame?: (doc: Document) => void },
): number {
  let count = 0;
  const jobs: { node: Text; swaps: Swap[] }[] = [];
  // Plan first, then replace. Applying while the walker is live skips the rest of the tree.
  forEachReadableText(
    root,
    (node) => {
      if (budget.swapped + count >= budget.cap) return false;
      const swaps = plan(node.data, { atBlockStart: startsBlock(node) });
      if (swaps.length > 0) jobs.push({ node, swaps });
      count += swaps.length;
      return budget.swapped + count < budget.cap;
    },
    options,
  );
  for (const { node, swaps } of jobs) applySwaps(node, swaps, options);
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
 * Closed shadow roots and cross-origin frames are skipped. Return `false` to stop.
 */
export function visitEmbedded(root: Node, visit: (node: Document | ShadowRoot) => boolean | void): void {
  const seenDocs = new Set<Document>();
  const seenShadows = new Set<ShadowRoot>();
  const enterShadow = (shadow: ShadowRoot): boolean => {
    if (seenShadows.has(shadow)) return true;
    seenShadows.add(shadow);
    if (visit(shadow) === false) return false;
    return walk(shadow);
  };
  const enterFrame = (frame: HTMLIFrameElement): boolean => {
    const doc = frameDocument(frame);
    if (!doc || seenDocs.has(doc)) return true;
    seenDocs.add(doc);
    if (visit(doc) === false) return false;
    return doc.documentElement ? walk(doc.documentElement) : true;
  };
  const walk = (node: Node): boolean =>
    visitEmbedHosts(node, (el) => {
      if (el.shadowRoot && !enterShadow(el.shadowRoot)) return false;
      if (isIframeElement(el) && !enterFrame(el)) return false;
    });
  walk(root);
}

function escapeAttribute(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Every root whose own elements can hold a swapped word: `root`, plus shadow trees and frame documents. Return `false` to stop. */
function eachScope(root: ParentNode, visit: (scope: ParentNode) => boolean | void): void {
  const seen = new Set<ParentNode>();
  const once = (scope: ParentNode): boolean => {
    if (seen.has(scope)) return true;
    seen.add(scope);
    return visit(scope) !== false;
  };
  if (!once(root)) return;
  visitEmbedded(root, (node) => {
    if (node.nodeType === Node.DOCUMENT_NODE) {
      const doc = node as Document;
      if (doc.documentElement && !once(doc.documentElement)) return false;
      return;
    }
    if (!once(node)) return false;
  });
}

/** Swapped words under `root`, including open shadow roots and same-origin frames. */
export function swapElements(root: ParentNode, source?: string): HTMLElement[] {
  const selector = source === undefined ? `.${SWAP_CLASS}` : `.${SWAP_CLASS}[data-source="${escapeAttribute(source)}"]`;
  const found: HTMLElement[] = [];
  eachScope(root, (scope) => {
    found.push(...scope.querySelectorAll<HTMLElement>(selector));
  });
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
    el.tabIndex = -1;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-haspopup', 'dialog');
    if (swap.learning) el.dataset.state = 'learning';
    parts.append(el);
    cursor = swap.end;
  }
  parts.append(text.slice(cursor));
  node.replaceWith(parts);
}

/** True when this tree already holds swapped words, including leftovers from a previous content script. */
export function hasSwappedWords(root: ParentNode): boolean {
  let found = false;
  eachScope(root, (scope) => {
    if (scope.querySelector(`.${SWAP_CLASS}`) === null) return;
    found = true;
    return false;
  });
  return found;
}

/** A first visit skips restore unless a previous script left swapped words on the page. */
export function restoreIfNeeded(painted: boolean, root: ParentNode): void {
  if (painted || hasSwappedWords(root)) restore(root);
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

function isEditableElement(el: Element): boolean {
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if ('isContentEditable' in el && (el as HTMLElement).isContentEditable) return true;
  const editable = el.getAttribute('contenteditable');
  return editable !== null && editable !== 'false';
}

function isInsideCard(node: Node): boolean {
  for (let current: Element | null = isElementNode(node) ? node : elementParent(node); current; current = elementParent(current)) {
    if (current.tagName === CARD_TAG) return true;
  }
  return false;
}

function deepActiveElement(doc: Document): Element | null {
  let active = doc.activeElement;
  const seen = new Set<Element>();
  while (active && !seen.has(active)) {
    seen.add(active);
    if (active.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
      continue;
    }
    if (isIframeElement(active)) {
      const inner = frameDocument(active)?.activeElement ?? null;
      if (inner) {
        active = inner;
        continue;
      }
    }
    break;
  }
  return active;
}

function isVisibleSwap(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  for (let current: Element | null = el; current; current = elementParent(current)) {
    if (current.hasAttribute('hidden') || current.getAttribute('aria-hidden') === 'true') return false;
    try {
      const style = current.ownerDocument.defaultView?.getComputedStyle(current);
      if (style?.display === 'none') return false;
      if (current === el && (style?.visibility === 'hidden' || style?.visibility === 'collapse')) return false;
    } catch {
      // Keep going if computed style is unavailable.
    }
  }
  return true;
}

function acceptFocusableSwap(node: Node): number {
  const el = node as Element;
  if (el.tagName === CARD_TAG) return NodeFilter.FILTER_REJECT;
  if (el.tagName !== 'IFRAME' && SKIP_TAGS.has(el.tagName)) return NodeFilter.FILTER_REJECT;
  if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return NodeFilter.FILTER_REJECT;
  try {
    if (el.ownerDocument.defaultView?.getComputedStyle(el).display === 'none') return NodeFilter.FILTER_REJECT;
  } catch {
    // Keep going if computed style is unavailable.
  }
  if (el.classList.contains(SWAP_CLASS) || el.shadowRoot || el.tagName === 'IFRAME') return NodeFilter.FILTER_ACCEPT;
  return NodeFilter.FILTER_SKIP;
}

function collectFocusableSwaps(root: Node, out: HTMLElement[], seenDocs = new Set<Document>(), seenShadows = new Set<ShadowRoot>()): void {
  const enterShadow = (shadow: ShadowRoot) => {
    if (seenShadows.has(shadow)) return;
    seenShadows.add(shadow);
    collectFocusableSwaps(shadow, out, seenDocs, seenShadows);
  };
  const enterFrame = (frame: HTMLIFrameElement) => {
    const doc = frameDocument(frame);
    if (!doc || seenDocs.has(doc)) return;
    seenDocs.add(doc);
    const start = doc.body ?? doc.documentElement;
    if (start) collectFocusableSwaps(start, out, seenDocs, seenShadows);
  };

  if (isElementNode(root)) {
    if (root.tagName === CARD_TAG) return;
    if (root.hasAttribute('hidden') || root.getAttribute('aria-hidden') === 'true') return;
    if (isIframeElement(root)) {
      enterFrame(root);
      return;
    }
    if (root.classList.contains(SWAP_CLASS) && isVisibleSwap(root as HTMLElement)) out.push(root as HTMLElement);
    if (root.shadowRoot) enterShadow(root.shadowRoot);
  }
  if (!isQueryRoot(root)) return;

  const walker = ownerDoc(root).createTreeWalker(root, NodeFilter.SHOW_ELEMENT, { acceptNode: acceptFocusableSwap });
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    const el = current as Element;
    if (el.classList.contains(SWAP_CLASS) && isVisibleSwap(el as HTMLElement)) out.push(el as HTMLElement);
    if (el.shadowRoot) enterShadow(el.shadowRoot);
    if (isIframeElement(el)) enterFrame(el);
  }
}

/**
 * Moves focus to the next or previous visible swapped word under `root`, including open shadow
 * roots and same-origin frames. Returns the focused word, or `null` if skipped or none exist.
 */
export function focusAdjacentSwap(root: ParentNode, direction: 'next' | 'prev'): HTMLElement | null {
  const doc = ownerDoc(root);
  const active = deepActiveElement(doc);
  if (active && (isEditableElement(active) || isInsideCard(active))) return null;

  const words: HTMLElement[] = [];
  collectFocusableSwaps(root, words);
  if (words.length === 0) return null;

  const index = active ? words.indexOf(active as HTMLElement) : -1;
  const targetIndex = index >= 0
    ? (direction === 'next' ? (index + 1) % words.length : (index - 1 + words.length) % words.length)
    : (direction === 'next' ? 0 : words.length - 1);

  const target = words[targetIndex]!;
  if (target.ownerDocument !== doc) target.ownerDocument.defaultView?.focus?.();
  target.focus();
  target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  return target;
}
