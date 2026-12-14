// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

type Manifest = {
  permissions?: string[];
  host_permissions?: string[];
  optional_permissions?: string[];
  optional_host_permissions?: string[];
  content_security_policy?: { extension_pages?: string };
  browser_specific_settings?: {
    gecko?: {
      id?: string;
      strict_min_version?: string;
      data_collection_permissions?: { required?: string[] };
    };
  };
};

const PERMISSIONS = ['storage', 'activeTab'] as const;
const EXTENSION_PAGES_CSP = "script-src 'self'; object-src 'none'; connect-src 'none'";
const GECKO_ID = 'wordtide@jatinprajapati';
const GECKO_MIN = '109.0';

function execFileSync(file: string, args: readonly string[]): void {
  const node = globalThis as {
    process?: {
      getBuiltinModule?: (id: string) => {
        execFileSync: (file: string, args: readonly string[], options: { encoding: 'utf-8' }) => string;
      };
      execPath?: string;
    };
  };
  const run = node.process?.getBuiltinModule?.('child_process')?.execFileSync;
  if (!run) throw new Error('The manifest check runs under Node.');
  run(file, args, { encoding: 'utf-8' });
}

function execPath(): string {
  const path = (globalThis as { process?: { execPath?: string } }).process?.execPath;
  if (!path) throw new Error('The manifest check runs under Node.');
  return path;
}

function build(browser: 'chrome' | 'firefox'): Manifest {
  execFileSync(execPath(), ['node_modules/wxt/bin/wxt.mjs', 'build', '-b', browser]);
  const file = browser === 'firefox' ? 'output/firefox-mv3/manifest.json' : 'output/chrome-mv3/manifest.json';
  return JSON.parse(readFileSync(file, 'utf8')) as Manifest;
}

function expectPermissionSet(manifest: Manifest, browser: string) {
  expect(manifest.permissions, `${browser} permissions`).toEqual([...PERMISSIONS]);
  expect(manifest.host_permissions, `${browser} host_permissions`).toBeUndefined();
  expect(manifest.optional_permissions, `${browser} optional_permissions`).toBeUndefined();
  expect(manifest.optional_host_permissions, `${browser} optional_host_permissions`).toBeUndefined();
  expect(manifest.content_security_policy?.extension_pages, `${browser} extension_pages CSP`).toBe(EXTENSION_PAGES_CSP);
}

describe('built manifest', () => {
  let chrome: Manifest;
  let firefox: Manifest;

  beforeAll(() => {
    chrome = build('chrome');
    firefox = build('firefox');
  }, 60_000);

  it('asks Chrome only for storage and activeTab', () => {
    expectPermissionSet(chrome, 'chrome');
    expect(chrome.browser_specific_settings).toBeUndefined();
  });

  it('asks Firefox only for storage and activeTab, with a Gecko id and MV3 min version', () => {
    expectPermissionSet(firefox, 'firefox');
    expect(firefox.browser_specific_settings?.gecko).toEqual({
      id: GECKO_ID,
      strict_min_version: GECKO_MIN,
      data_collection_permissions: { required: ['none'] },
    });
  });
});
