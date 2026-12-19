// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FORBIDDEN_MANIFEST_KEYS = ['host_permissions', 'optional_permissions'] as const;

const isCommentLine = (line: string): boolean => {
  const trimmed = line.trim();
  return trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*');
};

const NETWORK_CALL_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'fetch(', regex: /\bfetch\s*\(/ },
  { label: 'XMLHttpRequest', regex: /\bXMLHttpRequest\b/ },
  { label: 'WebSocket', regex: /\bWebSocket\b/ },
  { label: 'EventSource', regex: /\bEventSource\b/ },
  { label: 'sendBeacon', regex: /\bsendBeacon\b/ },
  { label: 'importScripts', regex: /\bimportScripts\b/ },
];

function collectTsFiles(dir: string): string[] {
  const files: string[] = [];
  const visit = (current: string) => {
    const entries = readdirSync(current, { withFileTypes: true }).sort((a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const next = `${current}/${entry.name}`;
      if (entry.isDirectory()) {
        visit(next);
      } else if (entry.name.endsWith('.ts')) {
        files.push(next);
      }
    }
  };
  visit(dir);
  return files;
}

describe('privacy guards', () => {
  it('requests only storage and activeTab permissions with no host overrides and connect-src self CSP', () => {
    const config = readFileSync('wxt.config.ts', 'utf8');
    const permissionBlocks = [...config.matchAll(/\bpermissions\s*:\s*\[([^\]]*)\]/g)];

    expect(permissionBlocks.length, 'wxt.config.ts must declare exactly one permissions array').toBe(1);

    const declared = [...permissionBlocks[0]![1]!.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    expect(
      [...declared].sort(),
      `wxt.config.ts permissions must be exactly storage and activeTab (found: ${declared.join(', ') || 'none'})`,
    ).toEqual(['activeTab', 'storage']);

    expect(
      config,
      "wxt.config.ts must restrict extension_pages CSP with connect-src 'self'",
    ).toMatch(/extension_pages:\s*["'][^\n]*connect-src 'self'/);

    const lines = config.split(/\r?\n/);
    for (const key of FORBIDDEN_MANIFEST_KEYS) {
      const lineIndex = lines.findIndex(
        (line: string) => !isCommentLine(line) && new RegExp(`\\b${key}\\b`).test(line),
      );
      expect(
        lineIndex,
        lineIndex >= 0
          ? `wxt.config.ts:${lineIndex + 1} must not declare ${key}`
          : undefined,
      ).toBe(-1);
    }
  });

  it('makes no network calls in src/', () => {
    const violations: string[] = [];

    for (const file of collectTsFiles('src')) {
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        if (isCommentLine(line)) continue;
        for (const { label, regex } of NETWORK_CALL_PATTERNS) {
          if (regex.test(line)) {
            violations.push(`${file}:${i + 1} [${label}]: ${line.trim()}`);
          }
        }
      }
    }

    expect(
      violations,
      violations.length > 0 ? `Forbidden network call(s) found:\n${violations.join('\n')}` : undefined,
    ).toEqual([]);
  });
});
