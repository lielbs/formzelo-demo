/**
 * Saving, sharing and printing, the same call on the web and in the iOS app.
 *
 * A WKWebView ignores <a download> and blob links, and does not implement window.print(), so a
 * button built on them does nothing inside the app (an App Review rejection under 2.1). Here the
 * web keeps exactly what it did, and the app uses the iOS share sheet (save to Files, send, AirDrop,
 * print) and the system print sheet.
 */
import { haptic, isNative, nativeBridge } from './native';

/** The browser download the web has always used. */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads the file on the web; opens the share sheet with it in the app. */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  if (isNative()) {
    if (await (await nativeBridge()).shareFile(blob, name)) haptic('success');
    return;
  }
  downloadBlob(blob, name);
}

export const saveText = (text: string, name: string, type: string) => saveFile(new Blob([text], { type }), name);

/** Whether a system share sheet for links exists: always in the app, on touch devices that have one on the web. */
export function canShareLink(): boolean {
  if (isNative()) return true;
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && !!window.matchMedia?.('(pointer: coarse)').matches;
}

/** Opens the share sheet for a link. False when closed without sharing. */
export async function shareLink(o: { title: string; text?: string; url: string }): Promise<boolean> {
  if (isNative()) return (await nativeBridge()).shareLink(o);
  try {
    await navigator.share(o);
    return true;
  } catch {
    return false;
  }
}

/**
 * Prints the current screen with its print stylesheet. The app's print sheet does not fire the
 * browser's beforeprint/afterprint, so they are sent here for the screens that prepare a layout.
 */
export async function printScreen(jobName: string): Promise<void> {
  if (!isNative()) {
    window.print();
    return;
  }
  window.dispatchEvent(new Event('beforeprint'));
  try {
    await (await nativeBridge()).printPage(jobName);
  } finally {
    window.dispatchEvent(new Event('afterprint'));
  }
}

/** Prints a standalone HTML document: a new window on the web, the print sheet in the app. */
export async function printDocument(html: string, jobName: string): Promise<void> {
  if (isNative()) {
    await (await nativeBridge()).printHtml(html, jobName);
    return;
  }
  const w = window.open('', '_blank', 'noopener=no,width=820,height=1000');
  if (!w) return;
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}
