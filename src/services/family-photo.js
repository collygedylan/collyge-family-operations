function webp(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.type === 'image/webp') resolve(blob);
      else reject(Error('This browser cannot encode WebP photos.'));
    }, 'image/webp', quality);
  });
}

async function compress(source) {
  const canvas = document.createElement('canvas');
  for (const edge of [1280, 1024, 800, 640, 480]) {
    const scale = Math.min(1, edge / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await webp(canvas, edge === 1280 ? .82 : .72);
    if (blob.size <= 300000) return new Uint8Array(await blob.arrayBuffer()).toBase64();
  }
  throw Error('Choose a smaller photo.');
}

export async function preparePhoto(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) throw Error('Choose an image.');
  const bitmap = await createImageBitmap(file);
  try {
    return await compress(bitmap);
  } finally {
    bitmap.close();
  }
}
