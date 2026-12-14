import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWAP_CLASS, applySwaps, readableTextNodes, restore, swapReadable } from '../src/lib/dom';
import { createLive, HREF_POLL, type Live } from '../src/lib/live';
import { PACKS } from '../src/lib/pack';
import { isBuiltInSkip } from '../src/lib/sites';
import { DENSITY, createPlanner } from '../src/lib/swap';

/** A page wired the way the content script wires it, with the real planner and DOM code. */
function wire(options: { cap?: number; href?: () => string; scan?: (node: Node) => number } = {}) {
  const state = { plan: createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' }), swapped: 0, navigations: 0 };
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
    delay: 50,
  });
  return { state, live };
}

const shown = () => [...document.querySelectorAll(`.${SWAP_CLASS}`)].map((el) => el.textContent);
const later = async () => {
  await Promise.resolve(); // let the observer deliver
  await vi.advanceTimersByTimeAsync(60);
};
const afterHref = async () => {
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(HREF_POLL);
  await vi.advanceTimersByTimeAsync(1);
};
let live: Live | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
});
afterEach(() => {
  live?.stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a page that changes', () => {
  it('swaps text a page sets in place', async () => {
    document.body.innerHTML = '<h1 id="t">Loading</h1>';
    ({ live } = wire());
    live.start();
    document.getElementById('t')!.textContent = 'The house was quiet';
    await later();
    expect(shown()).toEqual(['casa']);
  });

  it('swaps text added as a bare text node, and text rewritten inside an existing node', async () => {
    document.body.innerHTML = '<p id="p">Hello</p>';
    ({ live } = wire());
    live.start();
    document.getElementById('p')!.append(' and the dog');
    await later();
    expect(shown()).toEqual(['perro']);

    (document.getElementById('p')!.firstChild as Text).data = 'We talk about one thing and then another thing for quite a while before the father came home';
    await later();
    expect(shown()).toContain('padre');
  });

  it('swaps text inside new elements', async () => {
    ({ live } = wire());
    live.start();
    document.body.insertAdjacentHTML('beforeend', '<article><p>The <b>house</b> and the car.</p></article>');
    await later();
    expect(shown()).toEqual(['casa']); // "car" is one word later and inside the spacing gap
  });

  it('does not swap text typed into an editor or a textarea', async () => {
    document.body.innerHTML = '<div id="e" contenteditable="true"></div><textarea id="t"></textarea><p id="p">hello</p>';
    ({ live } = wire());
    live.start();
    document.getElementById('e')!.textContent = 'The house was quiet';
    document.getElementById('t')!.textContent = 'The house was quiet';
    await later();
    expect(document.getElementById('e')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(document.getElementById('e')!.textContent).toBe('The house was quiet');
    expect(document.querySelector('textarea')!.value).toBe('The house was quiet');
    expect(document.querySelector('textarea')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(shown()).toEqual([]);

    document.getElementById('p')!.textContent = 'The dog was quiet';
    await later();
    expect(shown()).toEqual(['perro']);
  });

  it('handles a burst of additions without scanning a node twice', async () => {
    const scan = vi.fn((_node: Node) => 0);
    ({ live } = wire({ scan }));
    live.start();
    for (let i = 0; i < 200; i++) document.body.append(Object.assign(document.createElement('p'), { textContent: 'the house' }));
    await later();
    expect(scan.mock.calls.length).toBeLessThanOrEqual(200); // one call per added node at most
    const nodes = new Set(scan.mock.calls.map(([node]) => node));
    expect(nodes.size).toBe(scan.mock.calls.length);
  });

  it('scans a large burst across more than one turn', async () => {
    const scan = vi.fn((_node: Node) => 0);
    live = createLive({
      root: document.body,
      scan,
      href: () => 'https://example.com/',
      onNavigate: () => {},
      left: () => 1000,
      delay: 50,
      slice: 3,
    });
    live.start();
    for (let i = 0; i < 8; i++) document.body.append(Object.assign(document.createElement('p'), { textContent: `n${i}` }));
    await Promise.resolve();
    await vi.advanceTimersToNextTimerAsync();
    expect(scan).toHaveBeenCalledTimes(3);
    await vi.advanceTimersToNextTimerAsync();
    expect(scan).toHaveBeenCalledTimes(6);
    await vi.advanceTimersToNextTimerAsync();
    expect(scan).toHaveBeenCalledTimes(8);
  });

  it('scans a changed node once when its parent changed too', async () => {
    const scan = vi.fn((_node: Node) => 0);
    document.body.innerHTML = '<div id="d"></div>';
    ({ live } = wire({ scan }));
    live.start();
    const div = document.getElementById('d')!;
    const p = document.createElement('p');
    div.append(p);
    p.textContent = 'text';
    await later();
    expect(scan).toHaveBeenCalledTimes(1);
    expect(scan.mock.calls[0]![0]).toBe(p);
  });

  it('ignores its own swaps instead of looping on them', async () => {
    const scan = vi.fn((root: Node) => {
      let count = 0;
      for (const node of readableTextNodes(root)) {
        const swaps = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })(node.data);
        applySwaps(node, swaps);
        count += swaps.length;
      }
      return count;
    });
    ({ live } = wire({ scan }));
    live.start();
    document.body.innerHTML = '<p>The house</p>';
    await later();
    await later();
    await later();
    expect(shown()).toEqual(['casa']);
    expect(scan).toHaveBeenCalledTimes(1); // the swap itself did not wake the watcher again
  });

  it('skips nodes the page already removed', async () => {
    const scan = vi.fn((_node: Node) => 0);
    ({ live } = wire({ scan }));
    live.start();
    const p = document.createElement('p');
    document.body.append(p);
    await Promise.resolve();
    p.remove();
    await vi.advanceTimersByTimeAsync(60);
    expect(scan).not.toHaveBeenCalled();
  });
});

describe('page budget', () => {
  it('stops scanning once the page has had its swaps', async () => {
    const scan = vi.fn((_node: Node) => 0);
    const { live: l } = wire({ cap: 0, scan });
    live = l;
    live.start();
    document.body.append(Object.assign(document.createElement('p'), { textContent: 'the house' }));
    await later();
    expect(scan).not.toHaveBeenCalled();
  });

  it('stops reading a batch once its swaps are used up', async () => {
    const seen: string[] = [];
    let left = 1;
    live = createLive({
      root: document.body,
      scan: (node) => {
        seen.push(node.textContent ?? '');
        left--; // the first change uses the last swap
        return 1;
      },
      href: () => 'https://example.com/',
      onNavigate: () => {},
      left: () => left,
      delay: 50,
    });
    live.start();
    for (const text of ['one', 'two', 'three']) document.body.append(Object.assign(document.createElement('p'), { textContent: text }));
    await later();
    expect(seen).toEqual(['one']);
  });

  it('disconnects the observer once the page has had its swaps', async () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const { live: l } = wire({ cap: 1 });
    live = l;
    live.start();
    document.body.innerHTML = '<p>The house</p>';
    await later();
    expect(shown()).toEqual(['casa']);
    expect(disconnect).toHaveBeenCalled();
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const observed = observe.mock.calls.length;
    document.body.append(Object.assign(document.createElement('p'), { textContent: 'the father' }));
    await later();
    expect(shown()).toEqual(['casa']);
    expect(observe.mock.calls.length).toBe(observed);
  });

  it('scans a new view when the address changes with no further mutations', async () => {
    let href = 'https://example.com/a';
    let left = 0;
    const scan = vi.fn((_node: Node) => {
      left = 5;
      return 0;
    });
    live = createLive({
      root: document.body,
      scan,
      href: () => href,
      onNavigate: () => {
        left = 5;
      },
      left: () => left,
      delay: 50,
    });
    live.start();
    href = 'https://example.com/b';
    await afterHref();
    expect(scan).toHaveBeenCalled();
  });

  it('does not walk new nodes after the page has had its swaps', async () => {
    const scan = vi.fn((_node: Node) => 0);
    const { live: l } = wire({ cap: 0, scan });
    live = l;
    live.start();
    const spy = vi.spyOn(Element.prototype, 'querySelectorAll');
    for (let i = 0; i < 40; i++) {
      const p = document.createElement('p');
      p.append(Object.assign(document.createElement('span'), { textContent: 'the house' }));
      document.body.append(p);
    }
    await later();
    expect(scan).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('still scans a new view when the address changes after ignored mutations', async () => {
    let href = 'https://example.com/a';
    let left = 0;
    const scan = vi.fn((_node: Node) => {
      left = 5;
      return 0;
    });
    live = createLive({
      root: document.body,
      scan,
      href: () => href,
      onNavigate: () => {
        left = 5;
      },
      left: () => left,
      delay: 50,
    });
    live.start();
    document.body.append(Object.assign(document.createElement('p'), { textContent: 'ignored' }));
    href = 'https://example.com/b';
    await afterHref();
    expect(scan).toHaveBeenCalled();
  });

  it('swaps a shadow added during the pause when the address then changes', async () => {
    let href = 'https://example.com/a';
    const { live: l } = wire({ cap: 1, href: () => href });
    live = l;
    live.start();
    document.body.innerHTML = '<p>The house</p>';
    await later();
    expect(shown()).toEqual(['casa']);
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>The father was quiet</p>';
    document.body.append(host);
    await Promise.resolve();
    href = 'https://example.com/b';
    document.body.append(document.createElement('hr'));
    await afterHref();
    expect(shadow.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('padre');
  });

  it('swaps a frame added during the pause when the address then changes', async () => {
    let href = 'https://example.com/a';
    const { live: l } = wire({ cap: 1, href: () => href });
    live = l;
    live.start();
    document.body.innerHTML = '<p>The house</p>';
    await later();
    expect(shown()).toEqual(['casa']);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The father was quiet</p>';
    await later();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    href = 'https://example.com/b';
    document.body.append(document.createElement('hr'));
    await afterHref();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('padre');
  });

  it('gives a single-page app a new budget when its address changes', async () => {
    let href = 'https://example.com/a';
    const { state, live: l } = wire({ cap: 1, href: () => href });
    live = l;
    live.start();
    document.body.innerHTML = '<p>The house</p>';
    await later();
    expect(shown()).toEqual(['casa']);

    document.body.innerHTML = '<p>The father</p>'; // same address: the budget is spent
    await later();
    expect(shown()).toEqual([]);

    href = 'https://example.com/b';
    document.body.innerHTML = '<p>The father</p>';
    await afterHref();
    expect(state.navigations).toBe(1);
    expect(shown()).toEqual(['padre']);
  });

  it('does not re-observe a frame that loads while paused', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const inner = frame.contentDocument!;
    Object.defineProperty(frame, 'contentDocument', { configurable: true, get: () => null });
    const { live: l } = wire({ cap: 1 });
    live = l;
    live.start();
    document.body.insertAdjacentHTML('beforeend', '<p>The house</p>');
    await later();
    expect(shown()).toEqual(['casa']);
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    Object.defineProperty(frame, 'contentDocument', { configurable: true, get: () => inner });
    inner.body.innerHTML = '<p>The father was quiet</p>';
    frame.dispatchEvent(new Event('load'));
    await later();
    expect(observe).not.toHaveBeenCalled();
    expect(inner.querySelector(`.${SWAP_CLASS}`)).toBeNull();
  });

  it('stops swapping on a login path and resumes on an article path', async () => {
    let href = 'https://news.example/article';
    const cap = DENSITY.high.max;
    const state: { plan: ReturnType<typeof createPlanner> | null; swapped: number } = {
      plan: createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' }),
      swapped: 0,
    };
    const place = () => {
      const url = new URL(href);
      return { host: url.hostname, path: url.pathname };
    };
    live = createLive({
      root: document.body,
      scan: (root) => {
        if (!state.plan) return 0;
        const budget = { swapped: state.swapped, cap };
        const count = swapReadable(root, state.plan, budget);
        state.swapped = budget.swapped;
        return count;
      },
      href: () => href,
      onNavigate: () => {
        const { host, path } = place();
        if (isBuiltInSkip(host, path)) {
          restore(document.documentElement);
          state.plan = null;
          return;
        }
        state.plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
        state.swapped = 0;
      },
      left: () => (state.plan ? cap - state.swapped : 0),
      delay: 50,
    });
    live.start();
    document.body.innerHTML = '<p>The house was quiet</p>';
    await later();
    expect(shown()).toEqual(['casa']);

    href = 'https://news.example/login';
    document.body.innerHTML = '<p>The house was quiet</p>';
    await later();
    expect(shown()).toEqual([]);

    href = 'https://news.example/article';
    document.body.innerHTML = '<p>The house was quiet</p>';
    await afterHref();
    expect(shown()).toEqual(['casa']);
  });
});

describe('errors', () => {
  it('never lets a failing scan reach the page, and stops after repeated failures', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scan = vi.fn(() => {
      throw new Error('boom');
    });
    ({ live } = wire({ scan }));
    live.start();
    for (let i = 0; i < 5; i++) {
      document.body.append(Object.assign(document.createElement('p'), { textContent: `text ${i}` }));
      await later();
    }
    expect(scan).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('still scans the other changes in a batch when one of them fails', async () => {
    const seen: string[] = [];
    const { live: l } = wire({
      scan: (node) => {
        seen.push(node.textContent ?? '');
        if (node.textContent === 'bad') throw new Error('bad node');
        return 0;
      },
    });
    live = l;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    live.start();
    for (const text of ['first', 'bad', 'last']) document.body.append(Object.assign(document.createElement('p'), { textContent: text }));
    await later();
    expect(seen).toEqual(['first', 'bad', 'last']);
    warn.mockRestore();
  });

  it('keeps going after a single failure', async () => {
    let fail = true;
    const { live: l } = wire({
      scan: () => {
        if (fail) throw new Error('once');
        return 0;
      },
    });
    live = l;
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    live.start();
    document.body.append(document.createElement('p'));
    await later();
    fail = false;
    document.body.append(document.createElement('div'));
    await later();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('shadow roots and frames that change', () => {
  it('swaps text added inside an open shadow root, and text changed there later', async () => {
    ({ live } = wire());
    live.start();
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p id="t">Loading</p>';
    document.body.append(host);
    await later();
    expect(shown()).toEqual([]);

    shadow.getElementById('t')!.textContent = 'The house was quiet';
    await later();
    expect(shadow.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('swaps a same-origin frame added after the page loaded', async () => {
    ({ live } = wire());
    live.start();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    await later();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('swaps a same-origin frame that finished loading before the watcher started', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    ({ live } = wire());
    live.start();
    await later();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('scans a frame when its load event fires for a document already being watched', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The house was quiet</p>';
    Object.defineProperty(frame.contentDocument!, 'readyState', { configurable: true, get: () => 'loading' });
    ({ live } = wire());
    live.start();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    Object.defineProperty(frame.contentDocument!, 'readyState', { configurable: true, get: () => 'complete' });
    frame.dispatchEvent(new Event('load'));
    await later();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('does not throw for a closed shadow root or a cross-origin frame', async () => {
    ({ live } = wire());
    live.start();
    const host = document.createElement('div');
    const closed = host.attachShadow({ mode: 'closed' });
    closed.innerHTML = '<p>The house</p>';
    document.body.append(host);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const inner = frame.contentDocument!;
    inner.body.innerHTML = '<p>The father</p>';
    Object.defineProperty(frame, 'contentDocument', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    await later();
    expect(closed.textContent).toBe('The house');
    expect(closed.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(inner.body.textContent).toBe('The father');
  });
});
