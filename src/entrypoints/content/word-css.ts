/**
 * Highlight for a swapped word. The same text lives in `style.css`, which the
 * browser injects into each frame. Open shadow roots do not receive that sheet.
 * Keep this string identical to that file. The colours are fixed mid-tones, not
 * tied to the browser's scheme, because the page underneath can be light or dark
 * whatever the browser uses.
 */
export const WORD_CSS = `.wordtide-word {
  color: inherit;
  background: rgba(20, 184, 166, 0.16);
  box-shadow: inset 0 -2px 0 #14a394;
  border-radius: 3px 3px 0 0;
  padding: 0 2px;
  cursor: pointer;
}
.wordtide-word:hover {
  background: rgba(20, 184, 166, 0.3);
}
.wordtide-word[data-state='learning'] {
  background: rgba(245, 180, 40, 0.24);
  box-shadow: inset 0 -2px 0 #d48a06;
}
.wordtide-word[data-state='learning']:hover {
  background: rgba(245, 180, 40, 0.38);
}
.wordtide-word[aria-expanded='true'] {
  background: rgba(20, 184, 166, 0.3);
  box-shadow: none;
  outline: 2px solid #14a394;
  outline-offset: 1px;
}
.wordtide-word:focus-visible {
  outline: 2px solid #14a394;
  outline-offset: 2px;
}
.wordtide-word ruby {
  ruby-position: over;
}
.wordtide-word rt {
  font-size: 0.55em;
  line-height: 1;
  color: inherit;
}

@media (forced-colors: active) {
  .wordtide-word {
    background: transparent;
    box-shadow: none;
    text-decoration: underline;
    text-decoration-color: LinkText;
  }
  .wordtide-word[data-state='learning'] {
    text-decoration-style: dashed;
  }
  .wordtide-word[aria-expanded='true'] {
    background: Highlight;
    color: HighlightText;
    text-decoration: none;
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
