/**
 * Highlight for a swapped word. The same text lives in `style.css`, which the
 * browser injects into each frame. Open shadow roots do not receive that sheet.
 * Keep this string identical to that file, including the dark-mode rules.
 */
export const WORD_CSS = `.wordtide-word {
  color: inherit;
  border-bottom: 1.5px solid #0f766e;
  border-radius: 2px 2px 0 0;
  padding: 0 1px;
  cursor: pointer;
}
.wordtide-word:hover {
  background: rgba(15, 118, 110, 0.12);
}
.wordtide-word[data-state='learning'] {
  background: rgba(217, 119, 6, 0.14);
  border-bottom-color: #d97706;
}
.wordtide-word:focus-visible {
  outline: 2px solid #0f766e;
  outline-offset: 2px;
}
.wordtide-word ruby {
  ruby-position: over;
}
.wordtide-word rt {
  font-size: 0.55em;
  line-height: 1;
  color: #0f766e;
}
@media (prefers-color-scheme: dark) {
  .wordtide-word {
    border-bottom-color: #2dd4bf;
  }
  .wordtide-word:hover {
    background: rgba(45, 212, 191, 0.16);
  }
  .wordtide-word[data-state='learning'] {
    background: rgba(251, 191, 36, 0.18);
    border-bottom-color: #fbbf24;
  }
  .wordtide-word:focus-visible {
    outline-color: #2dd4bf;
  }
  .wordtide-word rt {
    color: #2dd4bf;
  }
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
