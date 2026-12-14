import { describe, expect, it } from 'vitest';
// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { tmpdir } from 'node:os';
// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { join } from 'node:path';
// @ts-expect-error the script is plain JS; vitest runs this file in Node
import { writeChecksums } from '../scripts/package.mjs';

describe('writeChecksums', () => {
  it('writes GNU sha256sum lines for each file, using basenames', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wordtide-checksums-'));
    try {
      mkdirSync(join(dir, 'nested'));
      const a = join(dir, 'alpha.zip');
      const b = join(dir, 'nested', 'beta.zip');
      writeFileSync(a, 'hello');
      writeFileSync(b, 'world');
      const sums = join(dir, 'SHA256SUMS');
      writeChecksums([a, b], sums);

      expect(readFileSync(sums, 'utf8')).toBe(
        '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824  alpha.zip\n' +
          '486ea46224d1bb4fb680f34f7c9ad96a8f24ec88be73ea8e5a6c65260e9cb8a7  beta.zip\n',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
