// Read-only checks on every bundled word list in src/packs/.
// Reports duplicate sources, empty fields, surrounding spaces, sources that are not
// lowercase, levels outside 1–6, and unknown parts of speech as errors; duplicate
// targets and rows whose target matches the source as warnings.
// Run with `npm run lint:words`, or `node scripts/lint-wordlists.mjs [--verbose]`.
// Errors exit non-zero; warnings print in the summary and still exit zero.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PARTS_OF_SPEECH = ['noun', 'verb', 'adjective', 'other'];
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 6;
/** Regional keys on `variants`: Spain, Latin America, Brazil, Portugal. */
export const VARIANTS = ['es', 'latam', 'br', 'pt'];

const POS = new Set(PARTS_OF_SPEECH);
const VARIANT_NAMES = new Set(VARIANTS);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function push(findings, finding) {
  findings.push(finding);
}

/**
 * Check one pack's rows. Does not read files.
 * @param {unknown} rows
 * @returns {Array<{
 *   severity: 'error' | 'warning',
 *   code: 'empty' | 'whitespace' | 'not-lowercase' | 'same-as-source' | 'level' | 'part-of-speech' | 'variant' | 'duplicate-source' | 'duplicate-target',
 *   index?: number,
 *   field?: string,
 *   source?: string,
 *   target?: string,
 *   sources?: string[],
 *   indexes?: number[],
 *   value?: unknown,
 * }>}
 */
export function lintRows(rows) {
  const findings = [];
  if (!Array.isArray(rows)) {
    push(findings, { severity: 'error', code: 'empty', field: 'rows' });
    return findings;
  }

  /** @type {Map<string, number[]>} */
  const sourceRows = new Map();
  /** @type {Map<string, { source: string, index: number }[]>} */
  const targetRows = new Map();

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (!isRecord(row)) {
      push(findings, { severity: 'error', code: 'empty', index, field: 'row' });
      continue;
    }

    checkTextField(findings, index, 'source', row.source, { required: true });
    checkTextField(findings, index, 'target', row.target, { required: true });
    if ('reading' in row) checkTextField(findings, index, 'reading', row.reading, { required: true });
    if ('variants' in row) checkVariants(findings, index, row.variants);

    const source = typeof row.source === 'string' ? row.source : '';
    const target = typeof row.target === 'string' ? row.target : '';
    const sourceOk = source.length > 0 && source === source.trim();
    const targetOk = target.length > 0 && target === target.trim();

    if (sourceOk && source !== source.toLowerCase()) {
      push(findings, { severity: 'error', code: 'not-lowercase', index, field: 'source', source });
    }
    if (sourceOk && targetOk && source === target) {
      push(findings, { severity: 'warning', code: 'same-as-source', index, source, target });
    }

    if (!Number.isInteger(row.level) || row.level < MIN_LEVEL || row.level > MAX_LEVEL) {
      push(findings, { severity: 'error', code: 'level', index, value: row.level });
    }
    if (typeof row.partOfSpeech !== 'string' || !POS.has(row.partOfSpeech)) {
      push(findings, { severity: 'error', code: 'part-of-speech', index, value: row.partOfSpeech });
    }

    if (sourceOk) {
      const seen = sourceRows.get(source);
      if (seen) seen.push(index);
      else sourceRows.set(source, [index]);
    }
    if (targetOk) {
      const seen = targetRows.get(target);
      const hit = { source: sourceOk ? source : '', index };
      if (seen) seen.push(hit);
      else targetRows.set(target, [hit]);
    }
  }

  for (const [source, indexes] of sourceRows) {
    if (indexes.length < 2) continue;
    for (const index of indexes.slice(1)) {
      push(findings, { severity: 'error', code: 'duplicate-source', index, source, indexes });
    }
  }

  for (const [target, hits] of targetRows) {
    const sources = [...new Set(hits.map((hit) => hit.source).filter(Boolean))];
    if (sources.length < 2) continue;
    push(findings, {
      severity: 'warning',
      code: 'duplicate-target',
      target,
      sources,
      indexes: hits.map((hit) => hit.index),
    });
  }

  return findings;
}

function checkTextField(findings, index, field, value, { required }) {
  if (value === undefined || value === null) {
    if (required) push(findings, { severity: 'error', code: 'empty', index, field });
    return false;
  }
  if (typeof value !== 'string') {
    push(findings, { severity: 'error', code: 'empty', index, field, value });
    return false;
  }
  if (value.trim() === '') {
    push(findings, { severity: 'error', code: 'empty', index, field });
    return false;
  }
  if (value !== value.trim()) {
    push(findings, { severity: 'error', code: 'whitespace', index, field, value });
    return false;
  }
  return true;
}

function checkVariants(findings, index, variants) {
  if (!isRecord(variants) || Object.keys(variants).length === 0) {
    push(findings, { severity: 'error', code: 'empty', index, field: 'variants' });
    return;
  }
  for (const [name, text] of Object.entries(variants)) {
    if (!VARIANT_NAMES.has(name)) {
      push(findings, { severity: 'error', code: 'variant', index, field: `variants.${name}`, value: name });
    }
    checkTextField(findings, index, `variants.${name}`, text, { required: true });
  }
}

function countBy(findings, severity) {
  return findings.filter((finding) => finding.severity === severity).length;
}

/** Compact per-pack table plus a totals line. */
export function formatSummary(reports) {
  const rows = reports.map((report) => ({
    pack: report.pack,
    rows: String(report.rows),
    errors: String(countBy(report.findings, 'error')),
    warnings: String(countBy(report.findings, 'warning')),
  }));
  const totalRows = reports.reduce((sum, report) => sum + report.rows, 0);
  const totalErrors = reports.reduce((sum, report) => sum + countBy(report.findings, 'error'), 0);
  const totalWarnings = reports.reduce((sum, report) => sum + countBy(report.findings, 'warning'), 0);
  rows.push({ pack: 'total', rows: String(totalRows), errors: String(totalErrors), warnings: String(totalWarnings) });

  const width = {
    pack: Math.max(4, ...rows.map((row) => row.pack.length)),
    rows: Math.max(4, ...rows.map((row) => row.rows.length)),
    errors: Math.max(6, ...rows.map((row) => row.errors.length)),
    warnings: Math.max(8, ...rows.map((row) => row.warnings.length)),
  };
  const line = (pack, n, errors, warnings) =>
    `${pack.padEnd(width.pack)}  ${n.padStart(width.rows)}  ${errors.padStart(width.errors)}  ${warnings.padStart(width.warnings)}`;
  return [line('pack', 'rows', 'errors', 'warnings'), ...rows.map((row) => line(row.pack, row.rows, row.errors, row.warnings))].join('\n');
}

export function formatFinding(finding) {
  const row = finding.index !== undefined ? ` row ${finding.index + 1}` : finding.indexes?.length ? ` rows ${finding.indexes.map((i) => i + 1).join(', ')}` : '';
  const field = finding.field ? ` ${finding.field}` : '';
  const word = finding.source !== undefined ? ` ${JSON.stringify(finding.source)}` : finding.target !== undefined ? ` ${JSON.stringify(finding.target)}` : '';
  const extra =
    finding.code === 'duplicate-target' && finding.sources
      ? ` ← ${finding.sources.join(', ')}`
      : finding.code === 'duplicate-source' && finding.indexes
        ? ` (also row ${finding.indexes[0] + 1})`
        : finding.value !== undefined
          ? ` ${JSON.stringify(finding.value)}`
          : '';
  return `${finding.severity}  ${finding.code}${field}${word}${row}${extra}`;
}

function isMain() {
  const entry = process.argv[1];
  return Boolean(entry) && resolve(entry) === fileURLToPath(import.meta.url);
}

function lintPacks(packsDir) {
  const files = readdirSync(packsDir)
    .filter((name) => name.endsWith('.json'))
    .sort();
  /** @type {{ pack: string, file: string, rows: number, findings: ReturnType<typeof lintRows>, parseError?: string }[]} */
  const reports = [];
  for (const file of files) {
    const pack = file.replace(/\.json$/, '');
    let data;
    try {
      data = JSON.parse(readFileSync(join(packsDir, file), 'utf8'));
    } catch (error) {
      reports.push({ pack, file, rows: 0, findings: [], parseError: error instanceof Error ? error.message : String(error) });
      continue;
    }
    if (!Array.isArray(data)) {
      reports.push({ pack, file, rows: 0, findings: [], parseError: 'not a JSON array' });
      continue;
    }
    reports.push({ pack, file, rows: data.length, findings: lintRows(data) });
  }
  return reports;
}

function main() {
  const verbose = process.argv.includes('--verbose');
  const packsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'packs');
  const reports = lintPacks(packsDir);
  if (reports.length === 0) {
    console.error('No word lists found in src/packs.');
    process.exitCode = 1;
    return;
  }

  console.log(formatSummary(reports));

  const warningCodes = new Map();
  let errors = 0;
  let warnings = 0;
  for (const report of reports) {
    if (report.parseError) {
      errors += 1;
      console.log(`\n${report.file}`);
      console.log(`  error  ${report.parseError}`);
      continue;
    }
    const errorFindings = report.findings.filter((finding) => finding.severity === 'error');
    const warningFindings = report.findings.filter((finding) => finding.severity === 'warning');
    errors += errorFindings.length;
    warnings += warningFindings.length;
    for (const finding of warningFindings) warningCodes.set(finding.code, (warningCodes.get(finding.code) ?? 0) + 1);

    const toPrint = verbose ? report.findings : errorFindings;
    if (toPrint.length === 0) continue;
    console.log(`\n${report.file}`);
    for (const finding of toPrint) console.log(`  ${formatFinding(finding)}`);
  }

  const warningSummary = [...warningCodes].map(([code, n]) => `${n} ${code}`).join(', ');
  if (errors) {
    console.log(`\n${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}`);
    process.exitCode = 1;
  } else if (warnings) {
    console.log(`\n0 errors, ${warnings} warnings (${warningSummary})`);
  } else {
    console.log('\n0 errors, 0 warnings');
  }
}

if (isMain()) main();
