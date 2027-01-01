import type { TranslationService } from '../../../core/translation.service';
import { CoverageSnapshotSummary, SearchResultMetrics, SheetMusic } from '../../../model/datamodels';

/** What the sheet list's table and cards show for a search match, coverage and attachments. */

export function pct(val: number | undefined): string {
  return Math.round((val ?? 0) * 100) + '%';
}

export function formatScore(rank: number): string {
  return Math.min(Math.round(rank * 100), 100) + '%';
}

export function scoreSeverity(rank: number): 'good' | 'fair' | 'low' {
  if (rank >= 0.4) return 'good';
  if (rank >= 0.15) return 'fair';
  return 'low';
}

export function coverageIcon(c: Pick<CoverageSnapshotSummary, 'status'>): string {
  if (c.status === 'COMPLETE') return 'pi pi-check-circle';
  return c.status === 'PLAYABLE' ? 'pi pi-minus-circle' : 'pi pi-times-circle';
}

/** The match details shown in debug mode, as tooltip HTML. */
export function metricsTooltip(m: SearchResultMetrics): string {
  const rows: [string, string][] = [
    ['FTS rank', m.ftsRank?.toFixed(3) ?? '–'],
    ['Title', pct(m.titleSimilarity)],
    ['Composer', pct(m.composerSimilarity)],
    ['Phonetic', m.phoneticMatch ? '✓' : '–'],
  ];
  const rowsHtml = rows
    .map(
      ([k, v]) =>
        `<div style="display:flex;justify-content:space-between;gap:1.5rem">` +
        `<span style="opacity:.65">${k}</span><strong>${v}</strong></div>`,
    )
    .join('');
  return `<div style="font-family:monospace;font-size:.75rem;line-height:1.7">${rowsHtml}</div>`;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text for tooltip HTML: the tooltip writes it to innerHTML unsanitised, so nothing in it may be markup. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** The coverage per voice, as tooltip HTML. Voice labels are user input: escaped. */
export function coverageTooltip(c: CoverageSnapshotSummary): string {
  if (!c.details?.length) return '';
  const cells = c.details
    .map((d) => {
      const scoreColor = d.missingRequired
        ? '#e53e3e'
        : (d.score ?? 0) >= 0.85
          ? '#38a169'
          : (d.score ?? 0) > 0
            ? '#d97706'
            : '#718096';
      return (
        `<span style="opacity:.75;padding-right:1.5rem">${escapeHtml(d.voiceLabel ?? '?')}</span>` +
        `<strong style="color:${scoreColor}">${d.missingRequired ? '✗' : pct(d.score)}</strong>`
      );
    })
    .join('');
  return (
    `<div style="display:grid;grid-template-columns:1fr auto;align-items:center;` +
    `font-family:monospace;font-size:.73rem;line-height:1.9">${cells}</div>`
  );
}

function attachmentCounts(sheet: SheetMusic): { sheetLevel: number; partLevel: number } {
  return {
    sheetLevel: sheet.attachments?.length ?? 0,
    partLevel: (sheet.instrumentations ?? []).reduce((sum, i) => sum + (i.attachments?.length ?? 0), 0),
  };
}

export function totalAttachments(sheet: SheetMusic): number {
  const { sheetLevel, partLevel } = attachmentCounts(sheet);
  return sheetLevel + partLevel;
}

export function attachmentTooltip(sheet: SheetMusic, t: TranslationService['t']): string {
  const { sheetLevel, partLevel } = attachmentCounts(sheet);
  const parts: string[] = [];
  if (sheetLevel > 0) parts.push(t('sheets.columns.attachmentsTooltip.sheetLevel', { count: sheetLevel }));
  if (partLevel > 0) parts.push(t('sheets.columns.attachmentsTooltip.instrLevel', { count: partLevel }));
  return parts.join(', ');
}
