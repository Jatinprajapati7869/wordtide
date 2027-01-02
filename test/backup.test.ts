import { describe, expect, it } from 'vitest';
import { localDayKey } from '../src/lib/activity';
import { BackupError, createBackup, exportFileName, mergeActivity, mergeProgress, parseBackup } from '../src/lib/backup';

const settings = { enabled: false, disabledSites: ['example.com'], density: 'high' as const, pack: 'en-ja' as const, levels: { 'en-es': 4 as const, 'en-ja': 2 as const }, furigana: true };
const progress = { 'en-es': { house: 'known' as const, dog: 'learning' as const }, 'en-ja': { book: 'known' as const } };

describe('backup file', () => {
  it('reads back exactly what was exported', () => {
    const backup = createBackup(settings, progress, new Date('2026-11-30T10:00:00Z'));
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it('preserves bracketed IPv6 sites when exporting and importing a backup', () => {
    const withIpv6 = { ...settings, disabledSites: ['example.com', '[::1]', '[2001:db8::1]'] };
    const backup = createBackup(withIpv6, progress, new Date('2026-11-30T10:00:00Z'));
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
    const messy = { ...backup, settings: { ...withIpv6, disabledSites: ['example.com', 'http://[0:0:0:0:0:0:0:1]:8080/', '[::1]', '[abcd]', '[2001:DB8::1]'] } };
    expect(parseBackup(JSON.stringify(messy)).settings.disabledSites).toEqual(withIpv6.disabledSites);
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

  it('keeps valid disabled sites after duplicate and invalid entries', () => {
    const disabledSites = [
      'https://First.Example/path',
      ...Array.from({ length: 2_000 }, (_, index) => index % 2 ? 'first.example.' : null),
      'Second.Example',
      'FIRST.EXAMPLE',
      'bad site',
      'https://third.example/path',
    ];
    const backup = { app: 'wordtide', version: 1, settings: { ...settings, disabledSites } };
    expect(parseBackup(JSON.stringify(backup)).settings.disabledSites).toEqual([
      'first.example', 'second.example', 'third.example',
    ]);
  });

  it('keeps only the first 2,000 distinct valid disabled sites in input order', () => {
    const hosts = Array.from({ length: 2_001 }, (_, index) => `site-${index}.example`);
    const disabledSites = ['bad site', 7, ...hosts.flatMap((host) => [`https://${host}/path`, host.toUpperCase()])];
    const backup = { app: 'wordtide', version: 1, settings: { ...settings, disabledSites } };
    expect(parseBackup(JSON.stringify(backup)).settings.disabledSites).toEqual(hosts.slice(0, 2_000));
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

describe('activity in a backup file', () => {
  const activity = {
    'en-es': { days: { '2026-12-24': { seen: ['dog', 'house'], known: ['house'] }, '2026-12-25': { seen: ['time'], known: [] } }, streak: { current: 2, best: 5, lastDay: '2026-12-25' } },
    'en-ja': { days: {}, streak: { current: 0, best: 3, lastDay: '2026-12-20' } },
  };

  it('reads back what was exported, and leaves activity out when there is none', () => {
    const backup = createBackup(settings, progress, new Date('2026-11-30T10:00:00Z'), {}, activity);
    expect(backup.activity).toEqual(activity);
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
    expect('activity' in createBackup(settings, progress, new Date(), {}, { 'en-es': { days: {} } })).toBe(false);
    expect('activity' in parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings, progress }))).toBe(false);
  });

  it('cleans activity through parseActivity and drops languages it does not know', () => {
    const messy = { app: 'wordtide', version: 1, settings, progress, activity: { 'en-es': { days: { '2026-12-25': { seen: ['time', 'time', 7], known: 'house' }, nope: { seen: ['dog'] } }, streak: { current: 1, best: 0, lastDay: '2026-12-25' } }, 'en-xx': activity['en-es'], 'en-ja': 'no' } };
    expect(parseBackup(JSON.stringify(messy)).activity).toEqual({ 'en-es': { days: { '2026-12-25': { seen: ['time'], known: [] } }, streak: { current: 1, best: 1, lastDay: '2026-12-25' } } });
  });

  it('merges days by union and keeps the higher best streak', () => {
    const current = { days: { '2026-12-25': { seen: ['dog'], known: ['house'] } }, streak: { current: 4, best: 9, lastDay: '2026-12-25' } };
    expect(mergeActivity(current, activity['en-es'])).toEqual({
      days: { '2026-12-24': { seen: ['dog', 'house'], known: ['house'] }, '2026-12-25': { seen: ['dog', 'time'], known: ['house'] } },
      streak: { current: 4, best: 9, lastDay: '2026-12-25' },
    });
    expect(mergeActivity({ days: {} }, activity['en-ja'])).toEqual(activity['en-ja']);
    expect(mergeActivity(current, { days: {} })).toEqual(current);
  });
});

describe('exportFileName', () => {
  it('uses the local calendar day rather than the UTC date', () => {
    const lateLocal = new Date(2026, 11, 15, 23, 30);
    const earlyLocal = new Date(2026, 11, 16, 0, 30);

    expect(exportFileName('backup', lateLocal)).toBe('wordtide-backup-2026-12-15.json');
    expect(exportFileName('anki', earlyLocal, 'en-ja')).toBe('wordtide-anki-en-ja-2026-12-16.txt');

    const backup = createBackup(settings, progress, earlyLocal);
    expect(backup.exportedAt).toBe(earlyLocal.toISOString());
    expect(exportFileName('backup', new Date(backup.exportedAt))).toBe(`wordtide-backup-${localDayKey(earlyLocal)}.json`);
  });
});

