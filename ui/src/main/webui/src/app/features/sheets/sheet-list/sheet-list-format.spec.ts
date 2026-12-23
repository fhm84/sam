import { TranslationParams } from '../../../core/translation.service';
import { SheetMusic } from '../../../model/datamodels';
import {
  attachmentTooltip,
  coverageIcon,
  coverageTooltip,
  formatScore,
  pct,
  scoreSeverity,
  totalAttachments,
} from './sheet-list-format';

describe('sheet list format', () => {
  // ── formatScore ────────────────────────────────────────

  it('formatScore rounds rank to nearest percent', () => {
    expect(formatScore(0.456)).toBe('46%');
  });

  it('formatScore caps at 100%', () => {
    expect(formatScore(1.5)).toBe('100%');
  });

  it('formatScore returns 0% for zero rank', () => {
    expect(formatScore(0)).toBe('0%');
  });

  // ── scoreSeverity ──────────────────────────────────────

  it('scoreSeverity returns good for rank >= 0.4', () => {
    expect(scoreSeverity(0.4)).toBe('good');
    expect(scoreSeverity(0.99)).toBe('good');
  });

  it('scoreSeverity returns fair for rank between 0.15 and 0.4', () => {
    expect(scoreSeverity(0.15)).toBe('fair');
    expect(scoreSeverity(0.39)).toBe('fair');
  });

  it('scoreSeverity returns low for rank below 0.15', () => {
    expect(scoreSeverity(0)).toBe('low');
    expect(scoreSeverity(0.14)).toBe('low');
  });

  // ── pct ───────────────────────────────────────────────

  it('pct formats decimal as percentage string', () => {
    expect(pct(0.75)).toBe('75%');
    expect(pct(1)).toBe('100%');
    expect(pct(0)).toBe('0%');
  });

  it('pct handles undefined as 0%', () => {
    expect(pct(undefined)).toBe('0%');
  });

  // ── totalAttachments ───────────────────────────────────

  it('totalAttachments returns 0 for a sheet with no attachments', () => {
    const sheet = { attachments: [], instrumentations: [] } as unknown as SheetMusic;
    expect(totalAttachments(sheet)).toBe(0);
  });

  it('totalAttachments counts sheet-level attachments', () => {
    const sheet = {
      attachments: [{}, {}],
      instrumentations: [],
    } as unknown as SheetMusic;
    expect(totalAttachments(sheet)).toBe(2);
  });

  it('totalAttachments sums instrumentation-level attachments', () => {
    const sheet = {
      attachments: [],
      instrumentations: [{ attachments: [{}] }, { attachments: [{}, {}] }],
    } as unknown as SheetMusic;
    expect(totalAttachments(sheet)).toBe(3);
  });

  it('totalAttachments combines both levels', () => {
    const sheet = {
      attachments: [{}],
      instrumentations: [{ attachments: [{}, {}] }],
    } as unknown as SheetMusic;
    expect(totalAttachments(sheet)).toBe(3);
  });

  it('totalAttachments handles undefined attachments gracefully', () => {
    const sheet = { instrumentations: [{ attachments: undefined }] } as unknown as SheetMusic;
    expect(totalAttachments(sheet)).toBe(0);
  });

  // ── attachmentTooltip ──────────────────────────────────

  it('attachmentTooltip names the levels that have attachments', () => {
    const t = (k: string, params?: TranslationParams) => `${k} ${params?.['count']}`;
    const both = { attachments: [{}], instrumentations: [{ attachments: [{}, {}] }] } as unknown as SheetMusic;
    const partsOnly = { attachments: [], instrumentations: [{ attachments: [{}] }] } as unknown as SheetMusic;
    expect(attachmentTooltip(both, t)).toBe(
      'sheets.columns.attachmentsTooltip.sheetLevel 1, sheets.columns.attachmentsTooltip.instrLevel 2',
    );
    expect(attachmentTooltip(partsOnly, t)).toBe('sheets.columns.attachmentsTooltip.instrLevel 1');
    expect(attachmentTooltip({} as SheetMusic, t)).toBe('');
  });

  // ── coverageTooltip ────────────────────────────────────

  it('coverageTooltip shows voice labels as text, never as markup', () => {
    const html = coverageTooltip({
      details: [{ voiceLabel: '<img src=x onerror=alert(1)> & "Horn"', score: 0.5, missingRequired: false }],
    });
    const box = document.createElement('div');
    box.innerHTML = html;
    expect(box.querySelector('img')).toBeNull();
    expect(box.textContent).toContain('<img src=x onerror=alert(1)> & "Horn"');
    expect(box.textContent).toContain('50%');
  });

  // ── coverageIcon ───────────────────────────────────────

  it('coverageIcon shows the coverage status', () => {
    expect(coverageIcon({ status: 'COMPLETE' })).toBe('pi pi-check-circle');
    expect(coverageIcon({ status: 'PLAYABLE' })).toBe('pi pi-minus-circle');
    expect(coverageIcon({ status: 'INCOMPLETE' })).toBe('pi pi-times-circle');
  });
});
