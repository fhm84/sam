import { describe, it, expect } from 'vitest';
import { instrumentLabel, formatSize, partLabel, withPartLabel, durationMinutes, durationSeconds } from './format.utils';

describe('instrumentLabel', () => {
  it('returns name when no displayName or transposition', () => {
    expect(instrumentLabel({ name: 'Flute' })).toBe('Flute');
  });

  it('prefers displayName over name', () => {
    expect(instrumentLabel({ name: 'Flute', displayName: 'Concert Flute' })).toBe('Concert Flute');
  });

  it('appends transposition in parens', () => {
    expect(instrumentLabel({ name: 'Trumpet', transposition: 'Bb' })).toBe('Trumpet (Bb)');
  });

  it('uses displayName with transposition', () => {
    expect(instrumentLabel({ name: 'Trumpet', displayName: 'Piccolo Trumpet', transposition: 'A' })).toBe(
      'Piccolo Trumpet (A)',
    );
  });

  it('returns name without parens when transposition is empty string', () => {
    expect(instrumentLabel({ name: 'Violin', transposition: '' })).toBe('Violin');
  });
});

describe('partLabel', () => {
  const horn = { name: 'Horn', transposition: 'F' };

  it('puts the part label after the instrument', () => {
    expect(partLabel({ instrument: horn, partLabel: '2.' })).toBe('Horn (F) · 2.');
    expect(withPartLabel('Tuba', '1.')).toBe('Tuba · 1.');
  });

  it('leaves out what is missing, with its dot', () => {
    expect(partLabel({ instrument: horn })).toBe('Horn (F)');
    expect(partLabel({ instrument: horn, partLabel: '' })).toBe('Horn (F)');
    expect(partLabel({ partLabel: '2.' })).toBe('2.');
  });
});

describe('formatSize', () => {
  it('uses the decimal separator of the language', () => {
    expect(formatSize(1536, 'de-DE')).toBe('1,5 KB');
  });

  it('returns "0 B" for undefined', () => {
    expect(formatSize(undefined, 'en-GB')).toBe('0 B');
  });

  it('returns "0 B" for 0', () => {
    expect(formatSize(0, 'en-GB')).toBe('0 B');
  });

  it('formats bytes without decimal', () => {
    expect(formatSize(512, 'en-GB')).toBe('512 B');
  });

  it('formats kilobytes with one decimal', () => {
    expect(formatSize(1024, 'en-GB')).toBe('1.0 KB');
    expect(formatSize(1536, 'en-GB')).toBe('1.5 KB');
  });

  it('formats megabytes with one decimal', () => {
    expect(formatSize(1024 * 1024, 'en-GB')).toBe('1.0 MB');
    expect(formatSize(1024 * 1024 * 2.5, 'en-GB')).toBe('2.5 MB');
  });

  it('formats gigabytes with one decimal', () => {
    expect(formatSize(1024 * 1024 * 1024, 'en-GB')).toBe('1.0 GB');
  });
});

describe('durationMinutes', () => {
  it('counts whole minutes, hours included', () => {
    expect(durationMinutes('PT20M')).toBe(20);
    expect(durationMinutes('PT1H20M')).toBe(80);
    expect(durationMinutes('PT2H')).toBe(120);
  });

  it('is null for none', () => {
    expect(durationMinutes(undefined)).toBeNull();
    expect(durationMinutes('')).toBeNull();
  });
});

describe('durationSeconds', () => {
  it('counts seconds, minutes and hours included', () => {
    expect(durationSeconds('PT45S')).toBe(45);
    expect(durationSeconds('PT1M30S')).toBe(90);
    expect(durationSeconds('PT1H')).toBe(3600);
    expect(durationSeconds(undefined)).toBeNull();
  });
});
