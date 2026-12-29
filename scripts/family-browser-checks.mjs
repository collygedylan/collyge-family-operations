export async function checkFamilyView(area) {
  const root = document.querySelector('.family-board');
  const get = selector => root.querySelector(selector);
  if (get('nav a[aria-current=true]')?.hash !== '#' + area) throw Error('Family navigation');
  if (area === 'kitchen') {
    if (root.querySelectorAll('form[data-meal]').length !== 21) throw Error('Weekly slots');
    get('[data-controls] button:nth-child(2)').click();
    if (!get('form[data-recipe]') || !get('input[type=search]')) throw Error('Recipe book');
    get('[data-controls] button:last-child').click();
    if (!get('form[data-grocery]')) throw Error('Grocery list');
    return;
  }
  if (!get('input[capture]') || !get('select[name=circle_scope]')) throw Error('Missing composer');
  if (area !== 'flash') return;
  const { preparePhoto } = await import('./src/services/family-photo.js');
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 1200;
  const file = await new Promise(resolve => canvas.toBlob(resolve));
  const photo = await preparePhoto(file);
  const blob = await (await fetch('data:image/webp;base64,' + photo)).blob();
  const image = await createImageBitmap(blob);
  if (image.width !== 1280 || image.height !== 640 || blob.size > 300000) throw Error('Photo limits');
  image.close();
}
