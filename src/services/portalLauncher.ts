import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

// Both builds use the same URL validation, store helpers and portal catalog.
export { openAppPortal } from './hub-portals.js';

export async function openValidatedPortal(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url, toolbarColor: '#064e3b', presentationStyle: 'popover' });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
