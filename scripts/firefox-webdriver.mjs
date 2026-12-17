// Tiny WebDriver client for a real Firefox plus geckodriver.
// Used by the Firefox browser check; Playwright cannot open moz-extension pages.
import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function executable(path) {
  try {
    accessSync(path, constants.X_OK);
    return path;
  } catch {
    return null;
  }
}

function which(name) {
  for (const dir of (process.env.PATH ?? '').split(':')) {
    const found = executable(join(dir, name));
    if (found) return found;
  }
  return null;
}

export function findFirefox() {
  const fromEnv = process.env.FIREFOX_PATH && executable(process.env.FIREFOX_PATH);
  if (fromEnv) return fromEnv;
  const home = executable(join(homedir(), 'opt/firefox/firefox'));
  if (home) return home;
  const onPath = which('firefox');
  if (onPath && !onPath.includes('/snap/')) return onPath;
  return null;
}

export function findGeckodriver() {
  return (process.env.GECKODRIVER && executable(process.env.GECKODRIVER))
    || which('geckodriver')
    || executable(join(homedir(), 'opt/geckodriver'));
}

function freePort() {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export class FirefoxSession {
  constructor(base, sessionId, geckoId, uuid) {
    this.base = base;
    this.sessionId = sessionId;
    this.geckoId = geckoId;
    this.uuid = uuid;
    this.origin = `moz-extension://${uuid}`;
  }

  async request(method, path, body) {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json();
    if (json.value && typeof json.value === 'object' && json.value.error) {
      throw new Error(`${json.value.error}: ${json.value.message}`);
    }
    return json.value;
  }

  session(method, path, body) {
    return this.request(method, `/session/${this.sessionId}${path}`, body);
  }

  eval(script, ...args) {
    return this.session('POST', '/execute/sync', { script, args });
  }

  /** Last argument to `script` is the WebDriver callback. Must call it. */
  evalAsync(script, ...args) {
    return this.session('POST', '/execute/async', { script, args });
  }

  /**
   * Read `storage.local`. Must run on an extension page (`popup.html`, `options.html`, …).
   * `keys` is passed to `storage.local.get`; omit it (or pass null) for every item.
   */
  storageLocal(keys = null) {
    return this.evalAsync(`
      const keys = arguments[0];
      const done = arguments[arguments.length - 1];
      const api = globalThis.browser ?? globalThis.chrome;
      if (!api?.storage?.local) {
        done(null);
        return;
      }
      api.storage.local.get(keys).then(
        (value) => done(value),
        () => done(null),
      );
    `, keys);
  }

  async wait(script, timeout = 20_000, ...args) {
    const start = Date.now();
    let last;
    while (Date.now() - start < timeout) {
      try {
        last = await this.eval(script, ...args);
        if (last) return last;
      } catch {
        // The page may still be loading.
      }
      await sleep(150);
    }
    throw new Error(`timed out waiting for: ${script}\nlast=${JSON.stringify(last)}`);
  }

  /** Poll `storage.local` until `check(stored)` is truthy. Must run on an extension page. */
  async waitStorage(check, timeout = 20_000) {
    const start = Date.now();
    let last;
    while (Date.now() - start < timeout) {
      try {
        last = await this.storageLocal();
        if (last && check(last)) return last;
      } catch {
        // The extension page may still be loading.
      }
      await sleep(150);
    }
    throw new Error(`timed out waiting for extension storage\nlast=${JSON.stringify(last)}`);
  }

  goto(url) {
    return this.session('POST', '/url', { url });
  }

  url() {
    return this.session('GET', '/url');
  }

  handles() {
    return this.session('GET', '/window/handles');
  }

  switchTo(handle) {
    return this.session('POST', '/window', { handle });
  }

  async switchToUrl(match, timeout = 10_000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      for (const handle of await this.handles()) {
        await this.switchTo(handle);
        const current = await this.url();
        const ok = typeof match === 'function' ? match(current)
          : typeof match === 'string' ? current.includes(match)
          : match.test(current);
        if (ok) return current;
      }
      await sleep(150);
    }
    throw new Error(`no window matching ${match}`);
  }

  async openExtension(path) {
    const url = `${this.origin}${path}`;
    await this.session('POST', '/moz/context', { context: 'chrome' });
    await this.eval(`
      const url = arguments[0];
      const win = Services.wm.getMostRecentWindow("navigator:browser");
      win.gBrowser.selectedTab = win.gBrowser.addTab(url, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      });
    `, url);
    await this.session('POST', '/moz/context', { context: 'content' });
    await this.switchToUrl(url);
    await this.wait('return document.readyState === "complete"');
  }

  async screenshot() {
    const png = await this.session('GET', '/screenshot');
    return Buffer.from(png, 'base64');
  }

  delete() {
    return this.request('DELETE', `/session/${this.sessionId}`);
  }
}

export async function startFirefoxSession({ extension, geckoId, uuid }) {
  const binary = findFirefox();
  const geckodriver = findGeckodriver();
  if (!binary) throw new Error('Firefox not found. Set FIREFOX_PATH to the firefox binary.');
  if (!geckodriver) throw new Error('geckodriver not found. Set GECKODRIVER or put it on PATH.');

  const port = await freePort();
  const child = spawn(geckodriver, ['--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const started = Date.now();
  while (Date.now() - started < 8_000) {
    try {
      await fetch(`http://127.0.0.1:${port}/status`);
      break;
    } catch {
      if (child.exitCode !== null) throw new Error(`geckodriver exited: ${stderr || child.exitCode}`);
      await sleep(100);
    }
  }

  const base = `http://127.0.0.1:${port}`;
  const created = await fetch(`${base}/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      capabilities: {
        alwaysMatch: {
          browserName: 'firefox',
          'moz:firefoxOptions': {
            binary,
            args: ['-headless'],
            prefs: {
              'extensions.webextensions.uuids': JSON.stringify({ [geckoId]: uuid }),
              'xpinstall.signatures.required': false,
            },
          },
        },
      },
    }),
  }).then((res) => res.json());
  if (created.value?.error) throw new Error(`${created.value.error}: ${created.value.message}`);
  const session = new FirefoxSession(base, created.value.sessionId, geckoId, uuid);
  const installed = await session.session('POST', '/moz/addon/install', { path: extension, temporary: true });
  console.log('addon', installed);
  // The content script is a large bundle. Give Firefox a moment to register it
  // before the first page load, or the first navigation can miss the inject.
  await sleep(1_500);
  return {
    session,
    firefox: binary,
    async close() {
      await session.delete().catch(() => {});
      child.kill();
    },
  };
}
