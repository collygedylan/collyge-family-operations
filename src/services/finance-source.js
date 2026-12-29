import { DEFAULT_SHEETS_WEBAPP_URL } from '../core/env-config.js';
import { financeReport } from '../core/finance-report.js';

export function privateEndpoint(input) {
  const url = URL.parse(input);
  if (!url || url.origin !== 'https://script.google.com' || url.username || url.password || url.hash ||
      !/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname) ||
      url.pathname === new URL(DEFAULT_SHEETS_WEBAPP_URL).pathname) {
    throw Error('Use a separate private Google Apps Script /exec URL.');
  }
  return url.href;
}

export async function loadFinance(input, signal) {
  const url = privateEndpoint(input);
  const response = await fetch(url, {
    method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)])
  });
  if (!response.ok) throw Error('Private source unavailable.');
  if (response.url && !['https://script.google.com', 'https://script.googleusercontent.com'].includes(new URL(response.url).origin)) {
    throw Error('A private JSON response is required.');
  }
  const data = await response.json();
  if (data?.ok === false || data?.tables?.App_Settings || data?.App_Settings) throw Error('Invalid finance source.');
  return financeReport(data?.tables ?? data);
}
