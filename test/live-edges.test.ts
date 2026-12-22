import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWAP_CLASS, swapReadable } from '../src/lib/dom';
import { createLive, type Live } from '../src/lib/live';
import { PACKS } from '../src/lib/pack';
import { DENSITY, createPlanner } from '../src/lib/swap';

function wire(options: { cap?: number; href?: () => string; scan?: (node: Node) => number; onFrame?: (doc: Document) => void } = {}) {
  const state = { plan: createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' }), swapped: 0, navigations: 0, frames: 0 };
  const cap = options.cap ?? DENSITY.high.max;
  const scan =
    options.scan ??
    ((root: Node) => {
      const budget = { swapped: state.swapped, cap };
      const count = swapReadable(root, state.plan, budget);
      state.swapped = budget.swapped;
      return count;
    });
  const live = createLive({
    root: document.body,
    scan,
    href: options.href ?? (() => 'https://example.com/'),
    onNavigate: () => {
      state.navigations++;
      state.plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
      state.swapped = 0;
    },
    left: () => cap - state.swapped,
    onFrame: (doc) => {
      state.frames++;
      options.onFrame?.(doc);
    },
    delay: 50,
  });
  return { state, live };
}

const later = async () => {
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(60);
};

let live: Live | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
});
afterEach(() => {
  live?.stop();
  vi.useRealTimers();
});

describe('nested frames and a blocked parent frame', () => {
  it('swaps text in a nested same-origin frame', async () => {
    const outer = document.createElement('iframe');
    document.body.append(outer);
    const inner = document.createElement('iframe');
    outer.contentDocument!.body.append(inner);
    inner.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    ({ live } = wire());
    live.start();
    await later();
    expect(inner.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('shows Japanese furigana inside a nested frame', async () => {
    const outer = document.createElement('iframe');
    document.body.append(outer);
    const inner = document.createElement('iframe');
    outer.contentDocument!.body.append(inner);
    inner.contentDocument!.body.innerHTML = '<p>The family sat.</p>';
    const started = createLive({
      root: document.body,
      scan: (root) => {
        const budget = { swapped: 0, cap: DENSITY.high.max };
        return swapReadable(root, createPlanner(PACKS['en-ja'], { level: 1, progress: { family: 'learning' }, density: 'high' }), budget, { furigana: true });
      },
      href: () => 'https://example.com/',
      onNavigate: () => undefined,
      left: () => DENSITY.high.max,
      delay: 50,
    });
    live = started;
    started.start();
    await later();
    const word = inner.contentDocument!.querySelector<HTMLElement>(`.${SWAP_CLASS}`);
    expect(word?.dataset.target).toBe('家族');
    expect(word?.querySelector('rt')?.textContent).toBe('かぞく');
  });

  it('swaps a frame that is filled in the same burst it is added', async () => {
    ({ live } = wire());
    live.start();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    frame.contentDocument!.querySelector('p')!.append(' and the dog');
    await later();
    const words = [...frame.contentDocument!.querySelectorAll(`.${SWAP_CLASS}`)].map((el) => el.textContent);
    expect(words).toContain('casa');
  });

  it('still swaps inside a frame when reading its frameElement throws', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>Loading</p>';
    const view = frame.contentDocument!.defaultView;
    if (view) {
      Object.defineProperty(view, 'frameElement', {
        configurable: true,
        get() {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
    }
    ({ live } = wire());
    live.start();
    frame.contentDocument!.querySelector('p')!.textContent = 'The house was quiet';
    await later();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('tells the caller about a nested frame document', async () => {
    const outer = document.createElement('iframe');
    document.body.append(outer);
    const inner = document.createElement('iframe');
    outer.contentDocument!.body.append(inner);
    inner.contentDocument!.body.innerHTML = '<p>hello</p>';
    const { state, live: started } = wire();
    live = started;
    started.start();
    await later();
    expect(state.frames).toBeGreaterThanOrEqual(2);
  });

  it('still swaps a shadow tree inside a frame after the address changes', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const host = frame.contentDocument!.createElement('div');
    frame.contentDocument!.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>Loading</p>';
    let href = 'https://example.com/a';
    const started = createLive({
      root: shadow,
      scan: (root) => {
        const budget = { swapped: 0, cap: DENSITY.high.max };
        return swapReadable(root, createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' }), budget);
      },
      href: () => href,
      onNavigate: () => undefined,
      left: () => DENSITY.high.max,
      delay: 50,
    });
    live = started;
    started.start();
    href = 'https://example.com/b';
    shadow.querySelector('p')!.textContent = 'The house was quiet';
    await later();
    expect(shadow.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('still swaps that shadow tree when reading the frame element throws', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const host = frame.contentDocument!.createElement('div');
    frame.contentDocument!.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>Loading</p>';
    const view = frame.contentDocument!.defaultView;
    if (view) {
      Object.defineProperty(view, 'frameElement', {
        configurable: true,
        get() {
          throw new DOMException('Blocked', 'SecurityError');
        },
      });
    }
    let href = 'https://example.com/a';
    const started = createLive({
      root: shadow,
      scan: (root) => {
        const budget = { swapped: 0, cap: DENSITY.high.max };
        return swapReadable(root, createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' }), budget);
      },
      href: () => href,
      onNavigate: () => undefined,
      left: () => DENSITY.high.max,
      delay: 50,
    });
    live = started;
    started.start();
    href = 'https://example.com/b';
    shadow.querySelector('p')!.textContent = 'The house was quiet';
    await later();
    expect(shadow.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });
});

describe('empty and already-finished pages', () => {
  it('does nothing with an empty body that later stays empty', async () => {
    ({ live } = wire());
    live.start();
    await later();
    expect(document.body.innerHTML).toBe('');
    document.body.append('');
    await later();
    expect(document.querySelector(`.${SWAP_CLASS}`)).toBeNull();
  });

  it('does not swap whitespace-only text added later', async () => {
    document.body.innerHTML = '<p id="t">   </p>';
    ({ live } = wire());
    live.start();
    document.getElementById('t')!.textContent = ' \n\t ';
    await later();
    expect(shownFrom(document)).toEqual([]);
  });
});

describe('blocked iframes', () => {
  it.each([
    ['hidden', (el: HTMLElement) => el.setAttribute('hidden', '')],
    ['aria-hidden="true"', (el: HTMLElement) => el.setAttribute('aria-hidden', 'true')],
    ['translate="no"', (el: HTMLElement) => el.setAttribute('translate', 'no')],
    ['contenteditable', (el: HTMLElement) => el.setAttribute('contenteditable', 'true')],
  ])('skips already-loaded and dynamically loaded iframes blocked directly with %s', async (_label, block) => {
    const existing = document.createElement('iframe');
    block(existing);
    document.body.append(existing);
    existing.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    const addSpy = vi.spyOn(existing, 'addEventListener');

    const { state, live: started } = wire();
    live = started;
    started.start();
    existing.dispatchEvent(new Event('load'));
    await later();

    expect(addSpy).not.toHaveBeenCalledWith('load', expect.any(Function));
    expect(state.frames).toBe(0);
    expect(shownFrom(existing.contentDocument!)).toEqual([]);

    const added = document.createElement('iframe');
    block(added);
    document.body.append(added);
    added.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    added.dispatchEvent(new Event('load'));
    await later();

    expect(state.frames).toBe(0);
    expect(shownFrom(added.contentDocument!)).toEqual([]);
  });

  it.each([
    ['hidden', (el: HTMLElement) => el.setAttribute('hidden', '')],
    ['aria-hidden="true"', (el: HTMLElement) => el.setAttribute('aria-hidden', 'true')],
    ['translate="no"', (el: HTMLElement) => el.setAttribute('translate', 'no')],
    ['contenteditable', (el: HTMLElement) => el.setAttribute('contenteditable', 'true')],
  ])('skips iframes nested inside an ancestor blocked with %s', async (_label, block) => {
    const wrapper = document.createElement('div');
    block(wrapper);
    const frame = document.createElement('iframe');
    wrapper.append(frame);
    document.body.append(wrapper);
    frame.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';

    const { state, live: started } = wire();
    live = started;
    started.start();
    frame.dispatchEvent(new Event('load'));
    await later();

    expect(state.frames).toBe(0);
    expect(shownFrom(frame.contentDocument!)).toEqual([]);
  });

  it('does not scan a frame that becomes blocked before its load event fires', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    Object.defineProperty(frame.contentDocument!, 'readyState', { configurable: true, value: 'loading' });

    const { live: started } = wire();
    live = started;
    started.start();

    frame.setAttribute('hidden', '');
    frame.dispatchEvent(new Event('load'));
    await later();

    expect(shownFrom(frame.contentDocument!)).toEqual([]);
  });
});

function shownFrom(root: ParentNode) {
  return [...root.querySelectorAll(`.${SWAP_CLASS}`)].map((el) => el.textContent);
}
