import { afterEach, describe, expect, it } from 'vitest';
import { getLanguage, localizeMessage, setLanguage, t } from '../shared/i18n';
import { formatBytes, formatTimestamp } from '../shared/format';

afterEach(() => setLanguage('id'));

describe('application language', () => {
  it('switches labels and interpolates values without changing filenames', () => {
    expect(getLanguage()).toBe('id');
    expect(t('Nama')).toBe('Nama');
    setLanguage('en');
    expect(t('Nama')).toBe('Name');
    expect(t`Pilih ${'Laporan Indonesia.pdf'}`).toBe('Select Laporan Indonesia.pdf');
    expect(t`Menampilkan ${1}–${1} dari ${1} item`).toBe('Showing 1–1 of 1 item');
    expect(t`Menampilkan ${1}–${5} dari ${5} item`).toBe('Showing 1–5 of 5 items');
    expect(t`${1} item terpilih akan dipindahkan ke Recycle Bin Windows dan masih dapat dipulihkan dari sana.`).toBe('The 1 selected item will be moved to the Windows Recycle Bin and can be restored from there.');
    setLanguage('id');
    expect(t('Nama')).toBe('Nama');
  });

  it('translates retained messages in either direction', () => {
    const original = 'Pilih Laporan.pdf';
    setLanguage('en');
    expect(localizeMessage(original)).toBe('Select Laporan.pdf');
    setLanguage('id');
    expect(localizeMessage('Select Laporan.pdf')).toBe(original);
    expect(localizeMessage('An external error')).toBe('An external error');
  });

  it('formats sizes and relative dates for the selected language', () => {
    const now = new Date(2027, 0, 2, 12);
    const yesterday = new Date(2027, 0, 1, 12).toISOString();
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatTimestamp(yesterday, now)).toBe('Kemarin');
    setLanguage('en');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatTimestamp(yesterday, now)).toBe('Yesterday');
  });
});
