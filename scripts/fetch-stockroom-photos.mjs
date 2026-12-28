// npm exec --yes --package=playwright-core@1.66.1 --package=sharp@0.34.5 -- node scripts/fetch-stockroom-photos.mjs
// Add --check for offline verification, --sheet for a temporary Chromium contact sheet, --missing to fetch only absent files.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter } from 'node:path';
import { createHash } from 'node:crypto';
import { inventorySnapshot } from '../src/core/inventory-store.js';

const require = createRequire(import.meta.url);
const paths = [import.meta.dirname, ...process.env.PATH.split(delimiter).filter(dir => dir.endsWith('.bin'))];
const sharp = require(require.resolve('sharp', { paths }));
const { chromium } = require(require.resolve('playwright-core', { paths }));
const root = new URL('../', import.meta.url);
const folder = new URL('assets/inventory-stock/', root);
const items = inventorySnapshot().items;

// Original retail photos keyed to permanent audit numbers. No runtime retailer requests.
const sources = {
  1: 'https://mobileimages.lowes.com/productimages/8a0acae3-82e4-4545-8ae5-a7947a24ed4b/10499773.jpg',
  2: 'https://mobileimages.lowes.com/productimages/ac3421e6-7222-4024-bdf0-db8b45421a8f/72832143.jpeg',
  3: 'https://wheelersdiscount.com/wp-content/uploads/2026/11/wd0028381b-4dab13cf-46de-4f99-b26b-e4b2f02b58e6.a8ca7803de71c985b56b6d8df5d3db46.jpg',
  4: 'https://i5.walmartimages.com/seo/Indoor-Outdoor-300-Count-Incandescent-Mini-Christmas-String-Lights-Multicolor-Green-Wire-59-by-Holiday-Time_10184ada-fa6c-420d-9661-63a754170a96.7a1dc60800ffc2ba65e45515005bcbe6.jpeg',
  5: 'https://i5.walmartimages.com/seo/Hyper-Tough-25FT-16AWG-3-Prong-Green-Triple-Outlet-Outdoor-Extension-Cord-13-amps_f9dfc17b-4a85-45fd-aa81-af00b043dbfd.c295fc8d05f1503186e48e86fa74c5ab.jpeg',
  6: 'https://mobileimages.lowes.com/productimages/f8781e3f-974f-4168-8c62-b12c96fb4815/16114498.png',
  7: 'https://mobileimages.lowes.com/productimages/f120aebb-2bf1-4d8d-9fd3-a5576af02a3e/15158157.jpg',
  8: 'https://i5.walmartimages.com/seo/4-Count-Red-and-Green-Glitter-Christmas-Ornaments-5-by-Holiday-Time_3d445aaa-f530-449d-8bbc-56968e21bb09.b6ab9eb7addb00a0a5aed0896e650994.jpeg',
  9: 'https://i5.walmartimages.com/seo/4-Count-Matte-Red-Ball-Shatterproof-Christmas-Ornaments-6-5-by-Holiday-Time_d7776325-6533-4574-954d-6430efa06ede.d9b5c27343af71bbce15bc22dd26d1ef.jpeg',
  10: 'https://i5.walmartimages.com/seo/24-Count-Red-and-White-Ball-Shatterproof-Christmas-Ornaments-2-8-by-Holiday-Time_48458759-0703-4a0b-8313-991a3c253ac8.c1f43979d23c20cf51bc12b82bb29836.jpeg',
  11: 'https://i5.walmartimages.com/seo/8-Count-Red-and-Green-Ball-Shatterproof-Christmas-Ornaments-4-5-by-Holiday-Time_d0a0a88b-d2ba-4071-b63a-ed937a82350c.f06a785b483826279696b4a5c82a2ebf.jpeg',
  12: 'https://i.ebayimg.com/images/g/RoYAAeSwkAlqj2ht/s-l1600.jpg',
  13: 'https://i5.walmartimages.com/seo/Blue-Puffer-Jacket-Snowman-Christmas-Airblown-Yard-Inflatable-48-inch_af2c1e51-b37f-4ff1-b138-16990a35d62d.38cc8db3c37b952f734d9e10891ba618.jpeg',
  14: 'https://i5.walmartimages.com/asr/d301dbb2-d9b0-40ab-8af9-d33c5b44717f.eb581e119fb41d0e31d35d9503b13ba3.jpeg',
  15: 'https://i5.walmartimages.com/seo/Multicolor-Gingerbread-Boy-Girl-Christmas-Yard-Inflatable-48-inch_70ed2a20-783f-4089-8f80-5ad30fb0420e.7641a63e2b1723ea0ae2f0cf1d4d00bf.jpeg',
  16: 'https://i5.walmartimages.com/asr/c941b4c1-0fe4-4a96-989f-11f6913e49eb.0fa5110e71e2534968c23712c7e05b75.jpeg',
  101: 'https://mobileimages.lowes.com/productimages/d7630fe3-eae2-4c51-887c-6fdd1f28ef26/66728613.jpeg',
  102: 'https://mobileimages.lowes.com/productimages/421a5c91-9d61-4ad8-bff4-5ab5fca6630e/10277680.jpg',
  103: 'https://mobileimages.lowes.com/productimages/23598729-2d6e-4cfb-93be-cdf119f84e5a/68242937.jpeg',
  104: 'https://mobileimages.lowes.com/productimages/46aa9f7c-5242-4da5-b3d8-638d1948bfc7/103559034.jpeg',
  105: 'https://mobileimages.lowes.com/productimages/10ec9624-f447-48e2-a50e-66132ddf9045/81735822.jpeg',
  106: 'https://mobileimages.lowes.com/productimages/ab4ee8c6-4e72-4fe1-a247-63a3f8f0c02f/69956921.jpeg',
  107: 'https://mobileimages.lowes.com/productimages/cd6c5ef1-9b4f-4e99-af20-a298b915af3c/48889734.jpg',
  108: 'https://mobileimages.lowes.com/productimages/480897d8-52c6-46bc-86f0-ef57dd56be9d/66482308.jpeg',
  109: 'https://mobileimages.lowes.com/productimages/03a59936-f720-4f89-91fc-5365346be7af/66582271.jpeg',
  110: 'https://mobileimages.lowes.com/productimages/fa34fffa-147b-4122-8cec-8436e44cb410/66395943.jpeg',
  111: 'https://mobileimages.lowes.com/productimages/3da3ac6a-0b1b-4b01-832d-29e09391af00/78239823.jpeg',
  112: 'https://mobileimages.lowes.com/productimages/f38a94b5-f123-4005-86c2-a8977868c75c/66582266.jpeg',
  113: 'https://mobileimages.lowes.com/productimages/8c296d5a-518a-418b-b4b9-9f312cad8b50/11341517.jpg',
  114: 'https://mobileimages.lowes.com/productimages/beaf94ed-cd95-4fbb-8c5f-2b2c1d001dcb/45460821.jpg',
  115: 'https://mobileimages.lowes.com/productimages/0cc418d7-1eb0-454f-902d-ad4903e5aa36/64839292.jpg',
  116: 'https://mobileimages.lowes.com/productimages/2ef30e5a-b17b-4b5b-91c7-1182759ee555/68378387.jpeg',
  117: 'https://mobileimages.lowes.com/productimages/a01c67b9-a2ad-4b06-a584-c930f9138990/68034787.jpeg',
  118: 'https://mobileimages.lowes.com/productimages/3d54e7d3-ed41-4832-98f4-0fd509736d64/09242019.jpg',
  119: 'https://i.ebayimg.com/images/g/TLAAAeSw4ABp7C7J/s-l1600.jpg',
  120: 'https://mobileimages.lowes.com/productimages/7bc6017c-dc49-40a7-aa83-a7678fbcdf90/05325395.jpg',
  121: 'https://mobileimages.lowes.com/productimages/6168adc8-6808-4a8f-a273-7c63dc08c55e/00407132.jpg',
  122: 'https://mobileimages.lowes.com/productimages/9dd1f0a5-1157-4ef5-86c2-81823b95ea59/71647995.png',
  123: 'https://fcsurplus.com/tools/images/242039a.jpg',
  124: 'https://mobileimages.lowes.com/productimages/e55ad3a2-5759-471f-99a7-cf8eddb691cf/66327635.jpeg',
  125: 'https://mobileimages.lowes.com/productimages/b832eb01-0497-45d6-a6cf-aacd43fe49f1/69318043.jpeg',
  126: 'https://i5.walmartimages.com/seo/Hyper-Tough-1-5-Gallon-2-Peak-HP-Poly-Wet-Dry-Vacuum-VH105-3502-New_8a26104b-255a-41b0-8c02-1cc1a1accf26.a83ebacb649cdcb1763d6b7fa88c3828.jpeg',
  127: 'https://mobileimages.lowes.com/productimages/659f0daf-e9b6-4b8b-afe3-16f0def3f206/97265238.jpeg',
  201: 'https://mobileimages.lowes.com/productimages/7e5d1776-462b-4e63-915f-e6860e0c5c57/71023890.jpeg',
  202: 'https://mobileimages.lowes.com/productimages/06bd0bab-ed71-431a-9f76-0a2cb3e37f3b/78780600.jpeg',
  203: 'https://mobileimages.lowes.com/productimages/7cebade5-5079-4837-9ec4-a0674087f916/00477555.jpg',
  204: 'https://mobileimages.lowes.com/productimages/0820f6f1-be87-464b-b0cd-7510474f9787/77561415.jpeg',
  205: 'https://mobileimages.lowes.com/productimages/be0d5890-b219-488e-bc4b-3c753030e9a7/46768035_1.jpg',
  206: 'https://mobileimages.lowes.com/productimages/68a15c11-ad5f-4c24-8ed1-6266f224e36e/46752539_1.jpg',
  207: 'https://mobileimages.lowes.com/productimages/7dd9f18f-f826-4c64-8262-de3b68ed3ab4/15784257.jpg',
  208: 'https://mobileimages.lowes.com/productimages/46eee4fa-243b-4104-976b-f6cd004f4c3f/110025854.jpeg',
  209: 'https://cdn.prod.website-files.com/606325d11d5f5e878d2941b2/61d5c15a06b88d8b0d574002_diablo-mp-1.jpg',
  210: 'https://mobileimages.lowes.com/productimages/00006adb-bcd0-458e-9e88-7fe6ecbd2929/48677566.jpg',
  211: 'https://www.harborfreight.com/media/catalog/product/6/4/64543_W4.jpg',
  212: 'https://mobileimages.lowes.com/productimages/9dbe7799-219c-4296-8b6b-e32ae2b6f5bb/63180238.jpg',
  213: 'https://www.harborfreight.com/media/catalog/product/5/7/57084_W3.jpg',
  214: 'https://aspdotnetstorefront.coxhardware.com/images/product/large/298139.png',
  215: 'https://assets.dewalt.ca/NAG/PRODUCT/IMAGES/HIRES/WHITEBG/DWHT83140_1_1280.webp',
  216: 'https://mobileimages.lowes.com/productimages/aee1c54a-aa68-4432-94db-9df711d8cef6/01622298.jpg',
  217: 'https://www.crescenttool.com/sites/crescenttool/files/pim_images/799587.jpg',
  218: 'https://mobileimages.lowes.com/productimages/c009bfbf-b894-43f4-9283-bfa12dce5d89/66383171.jpeg?size=pdhism',
  219: 'https://storage.googleapis.com/ezimage-cache/noscale/aHR0cHM6Ly9zdG9yYWdlLmdvb2dsZWFwaXMuY29tL2NvbnRlbnQuZXphZHR2LmNvbS8yMDI0LzAzLzMxLzIwMjQwMzMxXzY2MGEyYzMzZGU3ODguanBn.webp',
  220: 'https://mobileimages.lowes.com/productimages/d83fa72a-b84d-4939-aec9-8c5b6851a745/98138131.jpeg',
  301: 'https://sprinklersupplystore.com/cdn/shop/products/PhotoRoom_20220310_135224_1512x1512.png?v=1646938405',
  302: 'https://cdn11.bigcommerce.com/s-tjrce8etun/images/stencil/original/products/1137/2692/PR1S12__77850.1778438584.jpg?c=1',
  303: 'https://mobileimages.lowes.com/productimages/5a26e761-0255-48c3-8aca-6429b5fae046/66459421.jpeg',
  304: 'https://mobileimages.lowes.com/productimages/92ebc3a4-62e0-4ffe-b9a6-1e1386b49147/66301945.jpeg',
  305: 'https://mobileimages.lowes.com/productimages/cdb59a20-047a-4d13-a3e9-8e07f1b246a5/00530096.jpg',
  306: 'https://store.rainbird.com/media/catalog/product/1/8/1802vans-main-1200.jpg',
  307: 'https://bkproducts.com/media/catalog/product/1/0/103-024_p_01.jpg',
  308: 'https://cdn.rona.ca/images/00685626_L.jpg',
  309: 'https://www.bigfrogsupply.com/cdn/shop/products/irrigation-1-2-m-npt-x-1-2-barb-adapter-1_1024x1024.jpg?v=1748367532',
  310: 'https://homehardware.sirv.com/products/3262/3262962/%21ipex-schedule-40-34-slip-x-slip-pvc-tee-home-hardware-a.jpg',
  311: 'https://www.hardwareworld.com/files/pi/lX/G/10KH.jpg',
  312: 'https://mobileimages.lowes.com/productimages/b791a66e-1729-4301-b33d-70154f2e8cf2/73733343.jpeg',
  313: 'https://storage.googleapis.com/products.ezadtv.com/ecom-image-v2/0005f0e5c52fd93966c02d69.jpeg',
  314: 'https://mobileimages.lowes.com/productimages/0947b7e4-dc35-4589-ad9d-c1327bd3467f/65808852.jpg',
  315: 'https://mobileimages.lowes.com/productimages/f0fcd6cc-3110-4af5-8814-5a91da2c60df/11983744.jpg',
  316: 'https://www.idealtruevalue.com/Shared/images/product/DIB/424749.jpg',
  317: 'https://www.idealtruevalue.com/Shared/images/product/DIB/424801.jpg',
  318: 'https://www.idealtruevalue.com/Shared/images/product/DIB/424687.jpg',
  319: 'https://cdn11.bigcommerce.com/s-8brse8hrm/images/stencil/1280x1280/products/2181/105586/90871004__68655.1673453698.jpg?c=1',
  320: 'https://mobileimages.lowes.com/productimages/906cbd23-490a-4293-afc5-14b6a925e48c/100362768.jpeg',
  321: 'https://mobileimages.lowes.com/productimages/3da3ac6a-0b1b-4b01-832d-29e09391af00/78239823.jpeg',
  322: 'https://mobileimages.lowes.com/productimages/46879cd0-56e3-43a8-8469-b601fef5d397/66880723.jpeg',
  323: 'https://i.ebayimg.com/images/g/iYEAAOSwoEFnXWHJ/s-l1600.jpg',
  324: 'https://cdn.workpromax.com/cdn/10837/2026/03/31/main-WORKPRO-Plant-Tying-Machine-Lightweight-Tape-Gun-for-Tying-Vines-and-Support-Plants-Includes-Gloves-20-Rolls-of-Tape-10000-Staples-Ideal-for-Tomatoes--6681623-178.jpg',
  325: 'https://mobileimages.lowes.com/productimages/98134a95-dd5b-4e0f-a0a1-17bba7f552df/79206796.jpeg',
  326: 'https://i5.walmartimages.com/asr/ef6986f2-7f4b-441d-a837-1a96c69c616c.35ded43d93a98dcdc1c932168d0bab27.jpeg?odnBg=FFFFFF&odnHeight=768&odnWidth=768',
  327: 'https://mobileimages.lowes.com/productimages/d819f603-a5c9-46c1-9171-5df85d3208a1/14636401.jpg'
};

// Frame individual products from the retailer's group photos and omit unrelated accessories.
const crops = {
  12: [0.035, 0.023, 0.925, 0.958],
  15: [0, 0, 0.467, 1],
  115: [0, 0, 1, 0.79],
  124: [0, 0, 1, 0.79],
  125: [0, 0, 1, 0.57],
  127: [0, 0.43, 0.338, 0.5],
  202: [0, 0.21, 1, 0.79],
  204: [0.02, 0.05, 0.96, 0.91],
  208: [0.02, 0.21, 0.96, 0.78]
};

const accessories = {
  210: 'https://mobileimages.lowes.com/productimages/0e1993fc-b5e9-474d-bcf4-22e46b1e0ac6/65755103.jpg',
  114: 'https://mobileimages.lowes.com/productimages/2dd2a678-31e9-4b4c-bf87-fda148a7914d/62909757.jpg',
  124: 'https://mobileimages.lowes.com/productimages/ff7444f6-cf63-43ae-898a-8c65f97f8838/85206446.jpeg'
};

async function browserImage(context, url, deadline) {
  const page = await context.newPage();
  try {
    const response = await page.goto(url, { waitUntil: 'commit', timeout: Math.max(1, deadline - performance.now()) });
    assert.equal(response.status(), 200, url);
    return await response.body();
  } finally {
    await page.close();
  }
}

async function original(context, url, deadline) {
  const remaining = deadline - performance.now();
  assert(remaining > 0, 'Image lookup timed out');
  const reply = await context.request.get(url, { timeout: remaining });
  try {
    assert([200, 403].includes(reply.status()), url);
    const bytes = reply.status() === 403 ? await browserImage(context, url, deadline) : await reply.body();
    assert(performance.now() <= deadline, 'Image download timed out');
    const { width, height, format } = await sharp(bytes).metadata();
    assert(['jpeg', 'png', 'webp', 'avif'].includes(format), url);
    assert(Math.min(width, height) >= 320, url);
    return bytes;
  } finally {
    await reply.dispose();
  }
}

async function flattenProduct(bytes, crop) {
  const source = sharp(bytes);
  if (crop) {
    const { width: w, height: h } = await source.metadata();
    const [left, top, width, height] = crop.map((fraction, i) => Math.floor(fraction * (i % 2 ? h : w)));
    source.extract({ left, top, width, height });
  }
  return source.flatten({ background: '#fff' }).png().toBuffer();
}

async function subject(bytes, crop, size) {
  const flat = await flattenProduct(bytes, crop);
  return sharp(flat).trim({ background: '#fff', threshold: 14 })
    .resize(size, size, { fit: 'inside' }).png().toBuffer();
}

async function shopPhoto(bytes, crop) {
  const flat = await flattenProduct(bytes, crop);
  const pixels = await sharp(flat).trim({ threshold: 13, background: '#fff' })
    .resize(448, 448, { fit: 'contain', background: '#fff' })
    .extend({ top: 16, bottom: 16, right: 16, left: 16, background: '#fff' }).png().toBuffer();
  for (const quality of [88, 83, 79, 74, 70]) {
    const image = await sharp(pixels).webp({ quality, effort: 5 }).toBuffer();
    if (image.length < 29500 || quality === 70) return image;
  }
}

async function studio(api, key) {
  const deadline = performance.now() + 7900;
  const source = await original(api, sources[key], deadline);
  if (key >= 301 || key === 218) return shopPhoto(source, crops[key]);
  const tool = await subject(source, crops[key], accessories[key] ? 350 : 452);
  const { width, height } = await sharp(tool).metadata();
  const layers = [{ input: tool, left: Math.floor((480 - width) / 2), top: Math.floor((480 - height) / 2) }];
  if (accessories[key]) {
    const hose = key === 210;
    const crop = hose ? [0, 0.66, 0.45, 0.17] : null;
    const extra = await subject(await original(api, accessories[key], deadline), crop, hose ? 220 : 155);
    layers[0].top = 22;
    layers.push({ input: extra, left: hose ? 130 : 286, top: hose ? 375 : 355 });
  }
  const white = { width: 480, height: 480, channels: 3, background: '#ffffff' };
  const pixels = await sharp({ create: white }).composite(layers).png().toBuffer();
  for (const quality of [94, 90, 86, 80, 74, 68]) {
    const image = await sharp(pixels).webp({ quality, effort: 6, smartSubsample: true }).toBuffer();
    if (image.length < 10000 && quality === 94) {
      const full = await sharp(pixels).webp({ lossless: true, effort: 6 }).toBuffer();
      if (full.length <= 45000) return full;
      const detailed = await sharp(pixels).webp({ quality: 98, effort: 6, smartSubsample: true }).toBuffer();
      if (detailed.length <= 45000) return detailed;
    }
    if (image.length <= 45000 || quality === 68) return image;
  }
}

export async function verifyRaster(image, name) {
  assert(image.length > 1024, 'Empty or tiny photo ' + name);
  assert(image.length <= 70000, 'Oversize ' + name);
  const { width, height, format } = await sharp(image).metadata();
  assert.equal(format, 'webp');
  assert.equal(width, 480);
  assert.equal(height, 480);
  const raw = await sharp(image).removeAlpha().raw().toBuffer();
  // The centered raster leaves a white border even after lossy WebP compression.
  for (let n = 0; n < width; n++) {
    const edges = [n, (height - 1) * width + n, n * width, n * width + width - 1];
    for (const pixel of edges) {
      const at = pixel * 3;
      assert(Math.min(raw[at], raw[at + 1], raw[at + 2]) >= 245, 'Non-white border ' + name);
    }
  }
  const shades = new Set();
  let foreground = 0;
  let detail = 0;
  for (let i = 0; i < raw.length; i += 3) {
    const low = Math.min(raw[i], raw[i + 1], raw[i + 2]);
    if (low > 236) continue;
    shades.add(raw.readUIntBE(i, 3));
    foreground++;
    const step = Math.abs(raw[i] - raw[i + 3]);
    if (step > 2 && step < 50) detail++;
  }
  const { entropy } = await sharp(image).stats();
  // PVC and gray polypropylene have few distinct colors. Require
  // tonal range and texture as well as the exact reviewed image digest in the catalog test.
  const textured = shades.size > 1400 && detail > foreground * 0.15;
  const pvc = /PVC/i.test(name) && entropy > 3 && shades.size >= 100 && detail > 3000;
  const poly = /UPP[ECT]-20/.test(name) && entropy > 3 && shades.size > 300 && detail > 25000;
  assert(entropy > 0.25 && foreground > 4500 && (textured || pvc || poly),
    'Low photographic detail ' + name + ' ' + [entropy, foreground, shades.size, detail]);
  return { bytes: image.length, digest: createHash('sha256').update(image).digest('hex') };
}

async function prepare(api, item) {
  const key = Number(item.id.slice(-4));
  const file = new URL(item.stock_photo_url, root);
  const reuse = process.argv.includes('--check') || (process.argv.includes('--missing') && existsSync(file));
  let image = reuse ? await readFile(file) : await studio(api, key);
  if (!reuse && [1, 3, 113, 307, 315, 327].includes(key)) {
    image = await sharp(image).webp({ quality: 85, effort: 6, smartSubsample: true }).toBuffer();
  }
  const stats = await verifyRaster(image, item.name);
  return { ...stats, file, image, title: item.name };
}

async function inspect(page, rows) {
  const data = rows.map(row => ({ title: row.title, src: 'data:image/webp;base64,' + row.image.toString('base64') }));
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.setContent(`<style>body{display:grid;grid-template-columns:repeat(5,1fr);background:#dae1e8;gap:2px}
    figure{background:white;padding:8px;margin:0;text-align:center;font:14px/17px Arial}
    img{display:block;margin:auto}figcaption{min-height:34px}</style>`);
  const valid = await page.evaluate(async data => {
    const images = data.map(({ title, src }) => {
      const card = document.createElement('figure');
      const caption = document.createElement('figcaption');
      const image = new Image(172, 172);
      image.src = src;
      caption.textContent = title;
      card.append(image, caption);
      document.body.append(card);
      return image;
    });
    await Promise.all(images.map(image => image.decode()));
    return images.every(img => img.complete && img.naturalWidth === 480 && img.naturalHeight === 480);
  }, data);
  assert(valid, 'Browser raster decode failed');
  if (process.argv.includes('--sheet')) {
    await page.screenshot({ path: 'assets/inventory-stock/review.jpg', fullPage: true, quality: 94 });
  }
}

async function run(browser) {
  await mkdir(folder, { recursive: true });
  const context = await browser.newContext();
  const rows = [];
  const groups = new Map();
  for (const item of items) {
    const key = Number(item.id.slice(-4));
    const group = key >= 301 ? 100 + Math.floor((key - 301) / 9) : Math.floor(key / 4);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }
  for (const group of groups.values()) {
    rows.push(...await Promise.all(group.map(item => prepare(context, item))));
  }
  const total = rows.reduce((n, row) => n + row.bytes, 0);
  assert.equal(new Set(rows.map(row => row.digest)).size, 90);
  assert.equal(new Set(rows.map(row => row.file.href)).size, 90);
  assert(total < 1800000);
  await inspect(await context.newPage(), rows);
  if (!process.argv.includes('--check')) {
    for (const row of rows) {
      if (!process.argv.includes('--missing') || !existsSync(row.file)) await writeFile(row.file, row.image);
    }
  }
  assert.equal((await readdir(folder)).filter(file => file.endsWith('.webp')).length, 90);
  console.log(rows.length, 'unique decoded WebPs, bytes total', total, 'max', Math.max(...rows.map(row => row.bytes)));
}

if (import.meta.main) {
  const executablePath = process.env.CHROME_PATH || [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ].find(existsSync);
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
}
