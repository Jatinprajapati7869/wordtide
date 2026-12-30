import { browser } from 'wxt/browser';
import { ankiTextFor } from '@/lib/anki';
import { BackupError, exportFileName, parseBackup } from '@/lib/backup';
import { applyDocumentI18n, packLabel, t } from '@/lib/i18n';
import { hasReadings, PACKS, type Level, type PackId } from '@/lib/pack';
import { PACK_IDS } from '@/lib/pack-ids';
import { isSiteDisabled, normalizeHost, siteToDisable, sitesWith } from '@/lib/sites';
import { clearWord, exportBackup, getProgress, getSettings, getSyncEnabled, getSyncMarksEnabled, importBackup, markWord, resetProgress, setSettings, setSyncEnabled, setSyncMarksEnabled, updateSettings, type BackupImportMode } from '@/lib/store';
import { DENSITY, type Density } from '@/lib/swap';
import { pickedVariant, showVariantPicker } from '@/lib/variant-picker';
import { actionButton, renderMarkedWords, replaceListKeepingFocus } from './words';

applyDocumentI18n();

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pack = $<HTMLSelectElement>('pack');
const variantRow = $<HTMLLabelElement>('variantRow');
const variant = $<HTMLSelectElement>('variant');
const reading = $<HTMLFormElement>('reading');
const level = reading.elements.namedItem('level') as RadioNodeList;
const density = reading.elements.namedItem('density') as RadioNodeList;

pack.replaceChildren(...PACK_IDS.map((id) => new Option(packLabel(id), id)));
for (const el of document.querySelectorAll('.version')) el.textContent = `v${browser.runtime.getManifest().version}`;
for (const key of Object.keys(DENSITY) as Density[]) $(`density-${key}-n`).textContent = String(DENSITY[key].max);

function densityDetail(value: Density) {
  const { gap, max } = DENSITY[value];
  return t('optionsDensityDetail', [String(max), String(gap)]);
}

function setStatus(id: string, text: string, error = false) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('error', error);
}

function importPrompt(mode: BackupImportMode, words: number): { confirm: string; done: string } {
  const count = String(words);
  switch (mode) {
    case 'merge':
      return {
        confirm: t('importMergeConfirm', count),
        done: t('importMergeDone', count),
      };
    case 'replace':
      return {
        confirm: t('importConfirm', count),
        done: t('imported', count),
      };
    default: {
      const unreachable: never = mode;
      return unreachable;
    }
  }
}

/** A turned-off site's row: its name, and a button that turns wordtide back on there. */
function siteRow(site: string, onClick: () => void) {
  const li = document.createElement('li');
  const button = actionButton(t('optionsTurnBackOn'), t('siteTurnBackOn', site));
  button.onclick = onClick;
  li.append(Object.assign(document.createElement('span'), { textContent: site }), button);
  return li;
}

/** Marks the side link of the section in view. */
function markSection(hash: string) {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.side a')];
  const current = links.find((a) => a.hash === hash) ?? links[0];
  for (const a of links) a.toggleAttribute('aria-current', a === current);
  current?.setAttribute('aria-current', 'true');
}
markSection(location.hash);
window.addEventListener('hashchange', () => markSection(location.hash));

// The assigned shortcut can differ from the manifest default or be unassigned.
let latestShortcut = 0;
async function showToggleShortcut() {
  const mine = ++latestShortcut;
  let shortcut: string | undefined;
  try {
    shortcut = (await browser.commands.getAll()).find((command) => command.name === 'toggle')?.shortcut;
  } catch {
    // An unavailable commands API should not prevent using the rest of settings.
  }
  if (mine !== latestShortcut) return;
  const hint = $('toggle-shortcut');
  hint.textContent = shortcut ? t('optionsToggleShortcut', shortcut) : '';
  hint.hidden = !shortcut;
}
// The shortcut might have changed while the browser's shortcut settings were open.
window.onfocus = () => void showToggleShortcut();

let latest = 0; // the newest refresh, so a slower older one does not paint over it
async function show() {
  const mine = ++latest;
  const settings = await getSettings();
  const [progress, syncing, syncingMarks] = await Promise.all([getProgress(settings.pack), getSyncEnabled(), getSyncMarksEnabled()]);
  if (mine !== latest) return;
  pack.value = settings.pack;
  showVariantPicker(variantRow, variant, settings.pack, settings.variant);
  $<HTMLInputElement>('enabled').checked = settings.enabled;
  $<HTMLInputElement>('sync').checked = syncing;
  const marksBox = $<HTMLInputElement>('sync-marks');
  marksBox.checked = syncingMarks;
  marksBox.disabled = !syncing;
  $('sync-marks-hint').textContent = syncing ? t('optionsSyncMarksHintOn') : t('optionsSyncMarksHintOff');
  level.value = String(settings.level);
  density.value = settings.density;
  $('density-hint').textContent = densityDetail(settings.density);
  $<HTMLInputElement>('furigana').checked = settings.furigana;
  $('furigana-row').hidden = !hasReadings(PACKS[settings.pack]);
  $<HTMLInputElement>('skip-same-as-english').checked = settings.skipSameAsEnglish;

  $('sites').dataset.empty = t('chipsEmpty');
  replaceListKeepingFocus(
    $('sites'),
    settings.disabledSites.map((site) =>
      siteRow(site, async () => {
        await updateSettings((now) => ({ disabledSites: now.disabledSites.filter((s) => s !== site) }));
        setStatus('site-status', t('siteBackOn', site));
      }),
    ),
    $('site-input'),
  );

  $('words-pack').textContent = packLabel(settings.pack);
  $('reset-hint').textContent = t('optionsResetHint', packLabel(settings.pack));
  $('nav-sites').textContent = settings.disabledSites.length ? String(settings.disabledSites.length) : '';
  $('nav-words').textContent = Object.keys(progress).length ? String(Object.keys(progress).length) : '';
  renderMarkedWords(document, progress, $<HTMLInputElement>('word-query').value, {
    onTakeBack: (word) => clearWord(settings.pack, word),
    onMarkKnown: (word) => markWord(word, 'known'),
    pack: PACKS[settings.pack],
    variant: settings.variant,
  });
}

$<HTMLInputElement>('sync').onchange = async (event) => {
  const box = event.target as HTMLInputElement;
  const want = box.checked;
  try {
    const result = await setSyncEnabled(want);
    if (want && !result.synced) {
      box.checked = false;
      setStatus('sync-status', t('syncTooBig'), true);
      return;
    }
    setStatus('sync-status', want ? t('syncOn') : t('syncOff'));
    await show();
  } catch {
    box.checked = !want;
    setStatus('sync-status', t('syncCouldNot'), true);
  }
};

$<HTMLInputElement>('sync-marks').onchange = async (event) => {
  const box = event.target as HTMLInputElement;
  const want = box.checked;
  try {
    const result = await setSyncMarksEnabled(want);
    if (want && !result.on) {
      box.checked = false;
      setStatus('sync-status', t('syncMarksNeedSettings'), true);
      return;
    }
    if (want && !result.synced) {
      setStatus('sync-status', t('syncMarksTooMany'), true);
      return;
    }
    setStatus('sync-status', want ? t('syncMarksOn') : t('syncMarksOff'));
  } catch {
    box.checked = !want;
    setStatus('sync-status', t('syncCouldNot'), true);
  }
};

pack.onchange = () => setSettings({ pack: pack.value as PackId });
variant.onchange = () => setSettings({ variant: pickedVariant(variant) });
$<HTMLInputElement>('enabled').onchange = (e) => setSettings({ enabled: (e.target as HTMLInputElement).checked });
reading.onsubmit = (event) => event.preventDefault();
for (const radio of level) (radio as HTMLInputElement).onchange = () => setSettings({ level: Number(level.value) as Level });
for (const radio of density) {
  (radio as HTMLInputElement).onchange = () => {
    const value = density.value as Density;
    $('density-hint').textContent = densityDetail(value);
    void setSettings({ density: value });
  };
}
$<HTMLInputElement>('furigana').onchange = (e) => setSettings({ furigana: (e.target as HTMLInputElement).checked });
$<HTMLInputElement>('skip-same-as-english').onchange = (e) => setSettings({ skipSameAsEnglish: (e.target as HTMLInputElement).checked });
$<HTMLInputElement>('word-query').oninput = () => void show();

$<HTMLFormElement>('add-site').onsubmit = async (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>('site-input');
  const host = normalizeHost(input.value);
  if (!host) return setStatus('site-status', t('siteNotName'), true);
  const added = siteToDisable(host);
  const { disabledSites } = await getSettings();
  if (isSiteDisabled(disabledSites, added)) return setStatus('site-status', t('siteAlreadyOff', added));
  await updateSettings((now) => ({ disabledSites: sitesWith(now.disabledSites, host) }));
  input.value = '';
  setStatus('site-status', t('siteNowOff', added));
};

function downloadFile(contents: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // Firefox starts the download after the click returns
}

$('export').onclick = async () => {
  const backup = await exportBackup();
  downloadFile(JSON.stringify(backup, null, 2), 'application/json', exportFileName('backup', new Date(backup.exportedAt)));
  setStatus('data-status', t('backupSaved'));
};

$('export-anki').onclick = async () => {
  const settings = await getSettings();
  const progress = await getProgress(settings.pack);
  const contents = ankiTextFor(PACKS[settings.pack], progress, settings.variant);
  if (!contents) return setStatus('data-status', t('ankiExportEmpty'));
  downloadFile(contents, 'text/plain;charset=utf-8', exportFileName('anki', new Date(), settings.pack));
  setStatus('data-status', t('ankiExportSaved'));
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
    if (chosen.size > 10_000_000) throw new BackupError(t('fileTooBig'));
    const backup = parseBackup(await chosen.text());
    const words = Object.values(backup.progress).reduce((n, marks) => n + Object.keys(marks ?? {}).length, 0);
    const prompt = importPrompt(mode, words);
    if (!confirm(prompt.confirm)) return;
    await importBackup(backup, mode);
    setStatus('data-status', prompt.done);
  } catch (error) {
    setStatus('data-status', error instanceof BackupError ? error.message : t('couldNotReadFile'), true);
  }
};

$('reset').onclick = async () => {
  const { pack: id } = await getSettings();
  if (!confirm(t('resetConfirm', packLabel(id)))) return;
  await resetProgress(id);
  setStatus('data-status', t('resetDone'));
};

browser.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') void show();
});
await Promise.all([show(), showToggleShortcut()]);
