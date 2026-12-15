import { describe, expect, it } from 'vitest';
import { BackupError, createBackup, exportFileName, mergeProgress, parseBackup } from '../src/lib/backup';
import { ankiFileName } from '../src/lib/anki';
import { localDayKey } from '../src/lib/activity';

const settings = { enabled: false, disabledSites: ['example.com'], density: 'high' as const, pack: 'en-ja' as const, levels: { 'en-es': 4 as const, 'en-ja': 2 as const }, furigana: true };
const progress = { 'en-es': { house: 'known' as const, dog: 'learning' as const }, 'en-ja': { book: 'known' as const } };

describe('backup file', () => {
  it('reads back exactly what was exported', () => {
    const backup = createBackup(settings, progress, new Date('2026-11-30T10:00:00Z'));
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it('names downloaded files by local date while keeping exportedAt as UTC', () => {
    const localTime = new Date(2026, 11, 16, 2, 0);
    const backup = createBackup(settings, progress, localTime);
    expect(backup.exportedAt).toBe(localTime.toISOString());
    expect(exportFileName('backup', backup)).toBe(`wordtide-backup-${localDayKey(localTime)}.json`);
    expect(exportFileName('backup', localTime)).toBe(`wordtide-backup-${localDayKey(localTime)}.json`);
    expect(exportFileName('anki', 'en-ja', localTime)).toBe(`wordtide-anki-en-ja-${localDayKey(localTime)}.txt`);
    expect(ankiFileName('en-ja', localTime)).toBe(`wordtide-anki-en-ja-${localDayKey(localTime)}.txt`);
  });

  it.each([
    ['not json at all', 'valid JSON'],
    ['[]', 'not a wordtide backup'],
    ['{"app":"other","version":1}', 'not a wordtide backup'],
    [JSON.stringify({ app: 'wordtide', version: 2, settings }), 'different version'],
    [JSON.stringify({ app: 'wordtide', version: 1 }), 'no settings'],
    [JSON.stringify({ app: 'wordtide', version: 1, settings: { ...settings, pack: 'en-xx' } }), 'language this version does not have'],
  ])('refuses %j with a readable reason', (text, reason) => {
    expect(() => parseBackup(text)).toThrow(BackupError);
    expect(() => parseBackup(text)).toThrow(reason);
  });

  it('keeps a Spanish variety and drops one it does not know', () => {
    const withVariety = { ...settings, pack: 'en-es' as const, variant: 'latam' as const };
    const backup = createBackup(withVariety, progress, new Date('2026-11-30T10:00:00Z'));
    expect(parseBackup(JSON.stringify(backup)).settings.variant).toBe('latam');
    expect(parseBackup(JSON.stringify(backup)).settings.furigana).toBe(true);
    const unknown = { app: 'wordtide', version: 1, settings: { ...settings, variant: 'mx' } };
    expect(parseBackup(JSON.stringify(unknown)).settings.variant).toBeUndefined();
  });

  it('drops what it does not recognise and keeps the rest', () => {
    const messy = {
      app: 'wordtide',
      version: 1,
      settings: { enabled: 'yes', disabledSites: ['https://Example.com/x', 'bad site', 7, 'example.com'], density: 'extreme', pack: 'en-es', levels: { 'en-es': 9, 'en-ja': 3, 'en-xx': 1 }, furigana: 'yes' },
      progress: { 'en-es': { house: 'known', car: 'maybe', '<script>': 'known', notinthelist: 'known', dog: 'learning' }, 'en-xx': { a: 'known' } },
    };
    const parsed = parseBackup(JSON.stringify(messy));
    expect(parsed.settings).toEqual({ enabled: true, disabledSites: ['example.com'], density: 'medium', pack: 'en-es', levels: { 'en-ja': 3 }, furigana: false });
    expect(parsed.progress).toEqual({ 'en-es': { house: 'known', dog: 'learning' } });
  });

  it('merges incoming marks over the ones already here and leaves other languages alone', () => {
    const current = { 'en-es': { house: 'known' as const, dog: 'learning' as const }, 'en-ja': { book: 'known' as const } };
    const incoming = { 'en-es': { dog: 'known' as const, time: 'learning' as const }, 'en-de': { house: 'known' as const } };
    expect(mergeProgress(current, incoming)).toEqual({
      'en-es': { house: 'known', dog: 'known', time: 'learning' },
      'en-ja': { book: 'known' },
      'en-de': { house: 'known' },
    });
  });
});

describe('review schedules in a backup file', () => {
  const review = { 'en-es': { dog: { box: 2, due: 1_800_000_000_000 } } };

  it('reads back what was exported', () => {
    const backup = createBackup(settings, progress, new Date('2026-11-30T10:00:00Z'), review);
    expect(backup.review).toEqual(review);
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it('has no review field when nothing is scheduled, as in a file from before the review list', () => {
    expect('review' in createBackup(settings, progress, new Date(), { 'en-es': {} })).toBe(false);
    expect('review' in parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings, progress }))).toBe(false);
  });

  it('keeps only schedules that are well formed and belong to a word the file marks as learning', () => {
    const messy = {
      app: 'wordtide',
      version: 1,
      settings,
      progress,
      review: { 'en-es': { dog: { box: 2, due: 5 }, house: { box: 1, due: 5 }, car: { box: 1, due: 5 }, time: { box: 9, due: 5 } }, 'en-xx': { dog: { box: 1, due: 1 } }, 'en-ja': 'no' },
    };
    expect(parseBackup(JSON.stringify(messy)).review).toEqual({ 'en-es': { dog: { box: 2, due: 5 } } });
  });
});
