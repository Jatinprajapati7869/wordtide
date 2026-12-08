/**
 * Highlight for a swapped word. The same text lives in `style.css`, which the
 * browser injects into each frame. Open shadow roots do not receive that sheet.
 */
export const WORD_CSS = `.wordtide-word {
  color: inherit;
  background: rgba(15, 118, 110, 0.12);
  border-bottom: 1.5px dotted #0f766e;
  border-radius: 3px;
  padding: 0 2px;
  cursor: pointer;
}
.wordtide-word[data-state='learning'] {
  background: rgba(217, 119, 6, 0.14);
  border-bottom-color: #d97706;
}
.wordtide-word:focus-visible {
  outline: 2px solid #0f766e;
  outline-offset: 2px;
}
`;

const styled = new WeakSet<ShadowRoot>();

/** Puts the highlight rules into an open shadow root. Safe to call again. */
export function styleShadowRoot(root: ShadowRoot): void {
  if (styled.has(root)) return;
  styled.add(root);
  const view = root.ownerDocument.defaultView;
  const Sheet = view?.CSSStyleSheet;
  if (Sheet && 'adoptedStyleSheets' in root) {
    try {
      const sheet = new Sheet();
      sheet.replaceSync(WORD_CSS);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      return;
    } catch {
      // The style element below still reaches the shadow tree.
    }
  }
  const style = root.ownerDocument.createElement('style');
  style.textContent = WORD_CSS;
  root.insertBefore(style, root.firstChild);
}
