import { t } from './i18n';
import { isVariant, variantsFor, type PackId, type Variant } from './pack-ids';

const NAME: Record<Variant, string> = { es: 'variantSpain', latam: 'variantLatam', br: 'variantBrazil', pt: 'variantPortugal' };
const LABEL: Partial<Record<PackId, { label: string; hint: string }>> = {
  'en-es': { label: 'spanishFrom', hint: 'spanishFromHint' },
  'en-pt': { label: 'portugueseFrom', hint: 'portugueseFromHint' },
};

/**
 * Shows the regional choices of a language in the picker, or hides the row when it has none.
 * Spanish can also keep the word list's own words. Portuguese cannot: the list is Brazilian,
 * so a reader who never chose sees Brazil.
 */
export function showVariantPicker(row: HTMLElement, select: HTMLSelectElement, pack: PackId, saved: Variant | undefined): void {
  const choices = variantsFor(pack);
  row.hidden = choices.length === 0;
  if (row.hidden) return;
  const copy = LABEL[pack];
  if (copy) {
    const label = row.querySelector('#variantLabel');
    const hint = row.querySelector('#variantHint');
    if (label) label.textContent = t(copy.label);
    if (hint) hint.textContent = t(copy.hint);
  }
  if (select.dataset.pack !== pack) {
    const option = (value: string, text: string) => Object.assign(document.createElement('option'), { value, textContent: text });
    const own = pack === 'en-es' ? [option('', t('variantList'))] : [];
    select.replaceChildren(...own, ...choices.map((variant) => option(variant, t(NAME[variant]))));
    select.dataset.pack = pack;
  }
  select.value = saved !== undefined && choices.includes(saved) ? saved : pack === 'en-pt' ? 'br' : '';
}

/** The picked variety, or undefined for "the word list". */
export function pickedVariant(select: HTMLSelectElement): Variant | undefined {
  return isVariant(select.value) ? select.value : undefined;
}
