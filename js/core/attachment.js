import { openNativeAttachment } from './native-store.js?v=0.10.0';

const types = new Map(Object.entries({
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heic: 'image/heic',
  heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp',
}));

export const canOpen = ext => types.has(ext);

export function openAttachment(file, bytes, bridge, download, browser = globalThis) {
  const type = types.get(file.ext);
  if (!type) return download(bytes, file.name || 'Beleg', 'application/octet-stream');
  if (bridge) return openNativeAttachment(bridge, bytes, file);
  // Keep the click synchronous so Safari recognises the user gesture.
  const url = browser.URL.createObjectURL(new Blob([bytes], { type }));
  try {
    browser.open(url, '_blank', 'noopener,noreferrer');
  } finally {
    browser.setTimeout(() => browser.URL.revokeObjectURL(url), 60_000);
  }
}
