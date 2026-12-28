import { newId } from '../core/uuid.js';
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('collyge-inventory-photos', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('photos');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function localPhoto(key, value) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('photos', value ? 'readwrite' : 'readonly');
      const store = tx.objectStore('photos');
      const request = value ? store.put(value, key) : store.get(key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error('Photo storage failed.'));
    });
  } finally {
    db.close();
  }
}

export async function storePhoto(image) {
  const key = 'local-photo:' + newId();
  await localPhoto(key, image);
  return key;
}

export async function photoSource(url) {
  if (!url?.startsWith('local-photo:')) return url;
  const image = await localPhoto(url);
  if (!image) throw Error('Original photo is on another device.');
  return image;
}

export function showStoredPhotos(root) {
  for (const img of root.querySelectorAll('img[data-device-photo]')) {
    const key = img.dataset.devicePhoto;
    delete img.dataset.devicePhoto;
    photoSource(key).then(src => {
      if (img.isConnected) img.src = src;
    }).catch(error => {
      img.title = error.message;
      img.dispatchEvent(new Event('error'));
    });
  }
}

export function frame(source, limit = 1800) {
  const canvas = document.createElement('canvas');
  const width = source.videoWidth || source.width;
  const height = source.videoHeight || source.height;
  if (!width || !height) throw Error('Wait for the camera image.');
  const ratio = Math.min(1, limit / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#F4F6F8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.9);
}

export async function filePhoto(file) {
  if (!file?.type.startsWith('image/') || file.size > 25000000) throw Error('Choose a photo up to 25 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    return frame(bitmap);
  } finally {
    bitmap.close();
  }
}

export function previewCard(item) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 480;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#241e20';
  ctx.fillRect(0, 0, 480, 480);
  ctx.fillStyle = '#40171f';
  ctx.beginPath();
  ctx.arc(240, 178, 99, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = '#ff9099';
  ctx.textAlign = 'center';
  ctx.font = 'bold 74px system-ui';
  ctx.fillText(item.name.trim().slice(0, 2).toUpperCase(), 240, 205, 155);
  ctx.font = 'bold 30px system-ui';
  ctx.fillText(item.name.slice(0, 28), 240, 351, 442);
  ctx.font = '24px system-ui';
  ctx.fillText('Receipt preview', 240, 401);
  return canvas.toDataURL('image/webp');
}
