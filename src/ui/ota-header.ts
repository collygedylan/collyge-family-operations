import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { cameraActive, createVersionCheck, runningVersion } from '../core/version-check.js';
import { apkRelease, createUpdater, type UpdateState } from '../services/otaUpdater.ts';
import { openAppPortal } from '../services/hub-portals.js';

type Render = (status: UpdateState & { capturing: boolean; update: boolean }) => void;

export function editing(element: Element | null) {
  return Boolean(element?.matches('input, textarea, select, iframe, [role="textbox"]') ||
    (element as HTMLElement | null)?.isContentEditable);
}

export function createNativeRelease(capturing: () => boolean, render: Render) {
  if (!Capacitor.isNativePlatform()) return createVersionCheck(capturing, render);
  const button = document.querySelector<HTMLButtonElement>('#update-now')!;
  const reload = document.querySelector<HTMLButtonElement>('#reload-version')!;
  const banner = document.querySelector<HTMLElement>('#release-banner')!;
  let interacted = false;
  const markInteraction = () => { interacted = true; };
  window.addEventListener('pointerdown', markInteraction, { once: true, capture: true });
  window.addEventListener('keydown', markInteraction, { once: true, capture: true });
  const blocked = () => cameraActive(capturing()) || editing(document.activeElement);
  const updater = createUpdater({
    active: runningVersion,
    bridge: CapacitorUpdater,
    blocked,
    hidden: () => document.hidden,
    interacted: () => interacted,
    openApk: () => openAppPortal(apkRelease, 'Collyge Family Ops releases'),
    render(status) {
      const apk = status.offer?.kind === 'apk';
      const fallback = status.offer?.kind === 'fallback';
      render({ ...status, capturing: cameraActive(capturing()), update: Boolean(status.offer && !fallback) });
      banner.querySelector('strong')!.hidden = true;
      button.textContent = apk ? 'New Android APK Available' : 'Update ready — Tap to apply';
      reload.textContent = apk ? 'Open GitHub Releases' : 'Apply update';
      if (fallback) reload.textContent = 'Resume built-in app';
      reload.disabled ||= !status.offer;
    }
  });
  button.style.cssText = 'border-radius:999px;padding:6px 14px;max-width:100%;white-space:normal';
  button.addEventListener('pointerdown', event => event.preventDefault());
  document.addEventListener('visibilitychange', updater.background);
  return updater;
}
