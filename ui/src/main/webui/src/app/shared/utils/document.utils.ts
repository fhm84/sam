import { Attachment, DocumentDownload } from '../../model/datamodels';

/** What browsers show in an `<img>`: a scanner's TIFF or a phone's HEIC isn't among them. */
const IMAGES: ReadonlySet<string> = new Set(['png', 'jpeg', 'gif', 'webp', 'bmp', 'svg+xml'].map((type) => `image/${type}`));

export const isPdf = (mimeType: string | undefined): boolean => mimeType === 'application/pdf';

/** Whether the app can show such a file; any other can only be downloaded. */
export const canPreview = (mimeType: string | undefined): boolean => isPdf(mimeType) || IMAGES.has(mimeType ?? '');

/** An attachment for what works on documents: the server takes the ID of either. */
export const asDocument = (attachment: Attachment): DocumentDownload => ({
  id: attachment.id,
  filename: attachment.displayName,
  mimeType: attachment.mimeType,
  size: attachment.fileSize,
});
