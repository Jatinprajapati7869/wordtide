// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { execFileSync } from 'node:child_process';
// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

type Manifest = {
  permissions?: string[];
  host_permissions?: string[];
  optional_permissions?: string[];
  optional_host_permissions?: string[];
  content_security_policy?: { extension_pages?: string };
  commands?: Record<string, { suggested_key?: { default?: string }; description?: string }>;
  browser_specific_settings?: {
    gecko?: {
      id?: string;
      strict_min_version?: string;
      data_collection_permissions?: { required?: string[] };
    };
  };
};

const PERMISSIONS = ['storage', 'activeTab'] as const;
const EXTENSION_PAGES_CSP = "script-src 'self'; object-src 'none'; connect-src 'self'";
const GECKO_ID = 'wordtide@jatinprajapati';
const GECKO_MIN = '140.0';

function build(browser: 'chrome' | 'firefox'): Manifest {
  execFileSync('npx', ['wxt', 'build', '-b', browser], { encoding: 'utf-8', shell: true });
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

  it('asks Firefox only for storage and activeTab, with a Gecko id and min version 140', () => {
    expectPermissionSet(firefox, 'firefox');
    expect(firefox.browser_specific_settings?.gecko).toEqual({
      id: GECKO_ID,
      strict_min_version: GECKO_MIN,
      data_collection_permissions: { required: ['none'] },
    });
  });

  it('registers toggle, next-word, and prev-word commands on both browsers', () => {
    for (const manifest of [chrome, firefox]) {
      expect(manifest.commands).toEqual({
        toggle: { suggested_key: { default: 'Alt+Shift+W' }, description: expect.any(String) },
        'next-word': { suggested_key: { default: 'Alt+Shift+N' }, description: expect.any(String) },
        'prev-word': { suggested_key: { default: 'Alt+Shift+P' }, description: expect.any(String) },
      });
    }
  });
});
