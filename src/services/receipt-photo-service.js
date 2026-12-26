import { uploadPhotoToDrive } from '../core/cfo-data-client.js';
import { tracks } from '../engine/finance-tax-engine.js';

export function receiptName(bucket, date) {
  if (!Object.hasOwn(tracks, bucket) || !/^\d{4}-\d\d-\d\d$/.test(date)) throw Error('Invalid receipt track or date.');
  return bucket + '_' + date + '_receipt.jpg';
}

export function beginCapture(state) {
  if (state.cameraCaptureInFlight || state.saving) throw Error('A receipt is already in progress.');
  state.cameraCaptureInFlight = true;
}

export function clearPhoto(state) {
  if (state.preview) URL.revokeObjectURL(state.preview);
  state.preview = null;
  state.jpeg = null;
  state.receipt = null;
  state.cameraCaptureInFlight = false;
}

async function decode(file, url) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file);
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function encodeJpeg(canvas) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.80 });
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.80));
}

async function compress(file, url) {
  const image = await decode(file, url);
  try {
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return encodeJpeg(canvas);
  } finally {
    image.close?.();
  }
}

export async function capturePhoto(state, file, preview) {
  clearPhoto(state);
  if (!file?.type.startsWith('image/')) throw Error('Choose a receipt photo.');
  beginCapture(state);
  const start = performance.now();
  let url;
  try {
    url = URL.createObjectURL(file);
    state.preview = url;
    preview(url);
    const jpeg = await compress(file, url);
    if (state.preview !== url) return null;
    if (!jpeg?.size || jpeg.type !== 'image/jpeg') throw Error('The camera could not produce a JPEG.');
    state.jpeg = jpeg;
    return Math.round(performance.now() - start);
  } catch (error) {
    if (url && state.preview !== url) return null;
    clearPhoto(state);
    throw error;
  } finally {
    if (state.preview === url) state.cameraCaptureInFlight = false;
  }
}

async function base64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.toBase64) return bytes.toBase64();
  const parts = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  }
  return btoa(parts.join(''));
}

export async function uploadReceipt(state, bucket, date) {
  if (state.cameraCaptureInFlight) throw Error('Wait for receipt compression.');
  if (!state.jpeg) return null;
  if (state.receipt) return state.receipt;
  const fileName = receiptName(bucket, date);
  const payload = await base64(state.jpeg);
  if (state.disposed) throw Error('Receipt capture closed.');
  const result = await uploadPhotoToDrive({
    folderKey: 'Finance_Ledger', fileName, mimeType: 'image/jpeg', base64: payload
  });
  if (!/^[\w-]+$/.test(result.fileId ?? '')) throw Error('Drive did not confirm the receipt file.');
  state.receipt = {
    bucket, date, receipt_drive_file_id: result.fileId,
    receipt_drive_url: 'https://drive.google.com/file/d/' + result.fileId + '/view'
  };
  return state.receipt;
}
