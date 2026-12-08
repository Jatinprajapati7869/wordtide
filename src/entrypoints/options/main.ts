import { browser } from 'wxt/browser';
import { isSpanishVariant, LEVELS, PACKS, type Level, type PackId } from '@/lib/pack';
import { BackupError, parseBackup } from '@/lib/backup';
import { isSiteDisabled, normalizeHost, siteToDisable, sitesWith } from '@/lib/sites';
import { clearWord, exportBackup, getProgress, getSettings, getSyncEnabled, getSyncMarksEnabled, importBackup, resetProgress, setSettings, setSyncEnabled, setSyncMarksEnabled, updateSettings, type BackupImportMode } from '@/lib/store';
import type { Density } from '@/lib/swap';
import { actionButton, renderMarkedWords } from './words';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pack = $<HTMLSelectElement>('pack');
const variantRow = $<HTMLLabelElement>('variantRow');
const variant = $<HTMLSelectElement>('variant');
const level = $<HTMLSelectElement>('level');

pack.replaceChildren(...Object.values(PACKS).map((p) => new Option(p.label, p.id)));
level.replaceChildren(...LEVELS.map((l) => new Option(l === 1 ? '1 · Most common words' : l === 6 ? '6 · Rarest words' : String(l), String(l))));
$('version').textContent = `v${browser.runtime.getManifest().version}`;

function setStatus(id: string, text: string, error = false) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('error', error);
}

function importPrompt(mode: BackupImportMode, words: number): { confirm: string; done: string } {
  switch (mode) {
    case 'merge':
      return {
        confirm: `Add ${words} marked words from this backup to the ones already here? Your settings stay as they are.`,
        done: `Added ${words} marked words from the file.`,
      };
    case 'replace':
      return {
        confirm: `Replace your settings and word marks with this backup (${words} marked words)?`,
        done: `Imported ${words} marked words and your settings.`,
      };
    default: {
      const unreachable: never = mode;
      return unreachable;
    }
  }
}

function chip(label: string, onClick: () => void, title: string) {
  const li = document.createElement('li');
  const button = actionButton(label, title);
  button.onclick = onClick;
  li.append(button);
  return li;
}

let latest = 0; // the newest refresh, so a slower older one does not paint over it
async function show() {
  const mine = ++latest;
  const settings = await getSettings();
  const [progress, syncing, syncingMarks] = await Promise.all([getProgress(settings.pack), getSyncEnabled(), getSyncMarksEnabled()]);
  if (mine !== latest) return;
  pack.value = settings.pack;
  variantRow.hidden = settings.pack !== 'en-es';
  variant.value = settings.variant ?? '';
  $<HTMLInputElement>('enabled').checked = settings.enabled;
  $<HTMLInputElement>('sync').checked = syncing;
  const marksBox = $<HTMLInputElement>('sync-marks');
  marksBox.checked = syncingMarks;
  marksBox.disabled = !syncing;
  $('sync-marks-hint').textContent = syncing
    ? 'Copies the words you marked known or still learning. If they do not fit, they stay on this browser.'
    : 'Turn on Sync settings first.';
  level.value = String(settings.level);
  $<HTMLSelectElement>('density').value = settings.density;

  $('sites').replaceChildren(
    ...settings.disabledSites.map((site) =>
      chip(site, async () => {
        await updateSettings((now) => ({ disabledSites: now.disabledSites.filter((s) => s !== site) }));
        setStatus('site-status', `wordtide is back on at ${site}.`);
      }, `Turn wordtide back on at ${site}`),
    ),
  );

  $('words-pack').textContent = PACKS[settings.pack].label;
  renderMarkedWords(document, progress, $<HTMLInputElement>('word-query').value, (word) => clearWord(settings.pack, word));
}

$<HTMLInputElement>('sync').onchange = async (event) => {
  const box = event.target as HTMLInputElement;
  const want = box.checked;
  try {
    const result = await setSyncEnabled(want);
    if (want && !result.synced) {
      box.checked = false;
      setStatus('sync-status', 'These settings are too big to sync. They stay on this browser.', true);
      return;
    }
    setStatus('sync-status', want ? 'On. Browsers where you turn this on will follow these settings.' : 'Off. Nothing new is copied.');
    await show();
  } catch {
    box.checked = !want;
    setStatus('sync-status', 'Could not change sync. Try again.', true);
  }
};

$<HTMLInputElement>('sync-marks').onchange = async (event) => {
  const box = event.target as HTMLInputElement;
  const want = box.checked;
  try {
    const result = await setSyncMarksEnabled(want);
    if (want && !result.on) {
      box.checked = false;
      setStatus('sync-status', 'Turn on Sync settings first.', true);
      return;
    }
    if (want && !result.synced) {
      setStatus('sync-status', 'Word marks are too many to sync. They stay on this browser. Settings still copy.', true);
      return;
    }
    setStatus('sync-status', want ? 'On. Word marks will follow too, when they fit.' : 'Off. Word marks stay on this browser.');
  } catch {
    box.checked = !want;
    setStatus('sync-status', 'Could not change sync. Try again.', true);
  }
};

pack.onchange = () => setSettings({ pack: pack.value as PackId });
variant.onchange = () => setSettings({ variant: isSpanishVariant(variant.value) ? variant.value : undefined });
$<HTMLInputElement>('enabled').onchange = (e) => setSettings({ enabled: (e.target as HTMLInputElement).checked });
level.onchange = () => setSettings({ level: Number(level.value) as Level });
$<HTMLSelectElement>('density').onchange = (e) => setSettings({ density: (e.target as HTMLSelectElement).value as Density });
$<HTMLInputElement>('word-query').oninput = () => void show();

$<HTMLFormElement>('add-site').onsubmit = async (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>('site-input');
  const host = normalizeHost(input.value);
  if (!host) return setStatus('site-status', 'That is not a site name. Try something like example.com.', true);
  const added = siteToDisable(host);
  const { disabledSites } = await getSettings();
  if (isSiteDisabled(disabledSites, added)) return setStatus('site-status', `wordtide is already off at ${added}.`);
  await updateSettings((now) => ({ disabledSites: sitesWith(now.disabledSites, host) }));
  input.value = '';
  setStatus('site-status', `wordtide is off at ${added}.`);
};

$('export').onclick = async () => {
  const backup = await exportBackup();
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `wordtide-backup-${backup.exportedAt.slice(0, 10)}.json`, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // Firefox starts the download after the click returns
  setStatus('data-status', 'Backup saved to your downloads.');
};

const file = $<HTMLInputElement>('import-file');
let importMode: BackupImportMode = 'replace';
$('import').onclick = () => {
  importMode = 'replace';
  file.click();
};
$('import-merge').onclick = () => {
  importMode = 'merge';
  file.click();
};
file.onchange = async () => {
  const chosen = file.files?.[0];
  file.value = '';
  if (!chosen) return;
  const mode = importMode;
  try {
    if (chosen.size > 10_000_000) throw new BackupError('That file is too big to be a wordtide backup.');
    const backup = parseBackup(await chosen.text());
    const words = Object.values(backup.progress).reduce((n, marks) => n + Object.keys(marks ?? {}).length, 0);
    const prompt = importPrompt(mode, words);
    if (!confirm(prompt.confirm)) return;
    await importBackup(backup, mode);
    setStatus('data-status', prompt.done);
  } catch (error) {
    setStatus('data-status', error instanceof BackupError ? error.message : 'Could not read that file.', true);
  }
};

$('reset').onclick = async () => {
  const { pack: id } = await getSettings();
  if (!confirm(`Forget every word you marked in ${PACKS[id].label}? Your level and settings stay.`)) return;
  await resetProgress(id);
  setStatus('data-status', 'Done. Your words in this language are cleared.');
};

browser.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') void show();
});
await show();
