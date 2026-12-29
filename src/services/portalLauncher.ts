import { openAppPortal as launch } from './hub-portals.js';

// Pages loads the same implementation as native builds without a TypeScript loader.
export const openAppPortal: (url: string, title: string) => Promise<void> = launch;
