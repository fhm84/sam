import { canPreview } from './document.utils';

describe('canPreview', () => {
  it('is for PDFs and the images a browser shows', () => {
    for (const type of ['application/pdf', 'image/png', 'image/jpeg']) expect(canPreview(type), type).toBe(true);
    for (const type of ['image/tiff', 'image/heic', 'audio/midi', 'application/xml', undefined]) {
      expect(canPreview(type), String(type)).toBe(false);
    }
  });
});
