import { batchUpsert, getSnapshot, uploadPhotoToDrive, upsertRow } from '../core/cfo-data-client.js';

// Draft kit specifications. Stock counts use eight-foot boards and one kitted fastener box per unit.
export const designs = {
  'CEDAR-PLANTER-FP24': {
    name: '24-inch cedar planter', boards: 3, parcel: [26, 14, 8, 16],
    cuts: [
      '4 long slats · 24 × 5½ × ¾ in', '4 end slats · 10½ × 5½ × ¾ in',
      '2 floor slats · 22¼ × 5 × ¾ in', '4 corner strips · 11 × 1½ × ¾ in',
      '2 floor supports · 10½ × 1½ × ¾ in'
    ],
    jig: 'Use a 24 × 12 in square-up jig. Shop-fasten two corner strips inside each long wall, inset ¾ in from each end. Notch floor corners to clear strips. Mark two cross supports 4 in from the ends.',
    hardware: ['16 stainless 1¼ in end screws', '8 stainless 1½ in support screws'],
    tools: ['#2 square driver', 'Tape measure'],
    steps: [
      'Stand the two long walls with corner strips facing inward and support marks near the bottom.',
      'Fit two slats between the walls at each end. Drive two short screws at each end of each slat into the corner strips.',
      'Check that the two diagonal measurements match. Fit each cross support between the marked holes and use two long screws per end.',
      'Lower both notched floor slats onto the supports. Center the drainage gap and check that the box sits flat.'
    ]
  },
  'CORNHOLE-REG-PRO': {
    name: 'Regulation-size cornhole pair', boards: 6, plywood: 1, parcel: [50, 26, 10, 58],
    cuts: [
      '2 decks · 48 × 24 × ¾ in plywood', '4 side rails · 48 × 2½ × 1½ in',
      '6 cross rails · 21 × 2½ × 1½ in', '4 pivot leg blanks · 13 × 2½ × 1½ in'
    ],
    jig: 'Nest two decks on one 4 × 8 ft sheet. Bore each 6 in hole 9 in from the high end, centered 12 in from either side. Shop-assemble frames with center rails and decks. Round leg pivots, match-drill ⅜ in holes and trim feet in the 12 in rear-height fixture.',
    hardware: ['4 carriage bolts · ⅜ × 4 in', '8 flat washers · ⅜ in', '4 nylon locknuts · ⅜ in'],
    tools: ['9/16 in wrench', 'Tape measure'],
    steps: [
      'Lay both decks face down on a soft surface. Match each leg to the letter inside its frame near the scoring hole.',
      'Feed one bolt from outside each side rail. Add a washer, the rounded leg end, a second washer and a locknut.',
      'Tighten each nut until the leg swings without side play. Open all legs against their stops.',
      'Stand both boards on level ground. Confirm both rear deck edges sit 12 in high and all feet bear evenly.'
    ]
  },
  'CEDAR-HERB-TIER3': {
    name: 'Three-tier cedar herb rack', boards: 4, parcel: [32, 20, 8, 24],
    cuts: [
      '3 shelf planks · 24 × 5½ × ¾ in', '2 side blanks · 30 × 5½ × ¾ in',
      '2 front posts · 12 × 2½ × ¾ in', '2 rear posts · 24 × 2½ × ¾ in',
      '2 feet · 19 × 2½ × ¾ in', '1 rear brace · 24 × 3 × ¾ in'
    ],
    jig: 'Shop-build mirrored side frames on 19 in feet. Set the diagonal blanks across the posts and flush-trim. Locate shelf centers 3, 9 and 15 in back, at 9, 15 and 21 in high. Drill paired level pilots and label each shelf.',
    hardware: ['12 stainless 1½ in shelf screws', '4 stainless 1¼ in brace screws'],
    tools: ['#2 square driver', 'Small square'],
    steps: [
      'Set the matching side frames upright with the short posts at the front and shelf labels facing inward.',
      'Place the lowest shelf between the frames. Use two long screws through each frame into the shelf ends. Leave them slightly loose.',
      'Fit the middle and top shelves the same way. Square the rack and tighten all twelve screws.',
      'Attach the brace across the back using two short screws at each post. Confirm both feet sit flat before adding pots.'
    ]
  },
  'CEDAR-BIRD-OZARK': {
    name: 'Ozark cedar birdhouse', boards: 1, parcel: [14, 10, 5, 5],
    cuts: [
      '1 back · 12 × 5½ × ¾ in', '1 front · 8 × 5½ × ¾ in',
      '2 sides · 4 × ¾ in, sloped from 9 to 8 in high',
      '1 floor · 3⅞ × 3⅞ × ¾ in', '1 roof · 8 × 5½ × ¾ in'
    ],
    jig: 'Center a 1½ in entry 2½ in below the front top. Clip floor corners for drainage. Bevel the front edge to the roof slope. Drill paired side vents and label a removable front panel. Fit roof between front overhang and back.',
    hardware: ['16 stainless 1½ in screws', '2 stainless 1¼ in front screws'],
    tools: ['#2 square driver'],
    steps: [
      'Place the tall ends of the sides against the back. Align the bottom marks and drive three long screws through the back into each side.',
      'Slip the floor between the sides at the lower marks. Use two long screws on each side and keep the drain corners open.',
      'Fit the front with its entry near the roof. Secure with one short screw into each side so the panel can be removed for cleaning.',
      'Set the roof against the back with the overhang forward. Use three long screws per side and check the vent holes are clear.'
    ]
  },
  'XMAS-WREATH-STAND': {
    name: 'Christmas wreath stand', boards: 2, parcel: [44, 9, 6, 11],
    cuts: [
      '2 upright laminations · 42 × 2½ × ¾ in', '2 cross feet · 20 × 3½ × ¾ in',
      '2 diagonal braces · 10 × 2 × ¾ in'
    ],
    jig: 'Laminate upright to 1½ in thickness. Center a 3½ in wide, ⅜ in deep half-lap on opposing foot faces. Dry-fit the cross, drill two base pilots and fit brace ends at 45°. Predrill hook 3 in below top.',
    hardware: ['2 base screws · 2½ in', '4 brace screws · 1½ in', '1 threaded wreath hook'],
    tools: ['#2 square driver', 'Small square'],
    steps: [
      'Interlock the notches in the two feet. Confirm all four ends rest on the same plane.',
      'Align the upright with the base marks. Insert the two long screws from underneath into the upright.',
      'Square the upright. Fit the two braces at their labels with one short screw at each end.',
      'Thread the hook into the upper pilot hole until it faces up. Place the stand on a level surface and check for rocking.'
    ]
  }
};

function number(value, label, allowZero = true) {
  const n = Number(value);
  if (value == null || String(value).trim() === '' || !Number.isFinite(n) || n < 0 || (!allowZero && !n)) {
    throw Error('Check ' + label + '.');
  }
  return n;
}

function count(value) {
  const n = number(value, 'quantity');
  if (!Number.isSafeInteger(n)) throw Error('Enter a whole quantity.');
  return n;
}

function cents(value) {
  const amount = number(value, 'unit dollars');
  return count(Math.round(amount * 100));
}

export function unitMargin({ price, lumber, hardware, carton, minutes }) {
  const sale = cents(price);
  const cogs = cents(lumber) + cents(hardware) + cents(carton);
  const fee = Math.round(sale * 29 / 1000) + 30;
  const net = sale - cogs - fee;
  const perHour = Math.round(net * 60 / number(minutes, 'minutes per kit', false));
  return { cogs, fee, net, perHour, percent: sale ? 100 * net / sale : null };
}

export function parcelCheck(parcel) {
  const [length, width, height] = parcel.slice(0, 3).map(n => Math.ceil(number(n, 'dimensions', false))).sort((a, b) => b - a);
  const weight = Math.ceil(number(parcel[3], 'weight', false));
  const combined = length + 2 * (width + height);
  const large = combined > 130 || length > 96 || length * width * height > 17280 || weight > 110;
  const overLimit = combined > 165 || length > 108 || weight > 150;
  return { combined, large, overLimit };
}

const tag = '[Shop v1] ';
const drive = /^https:\/\/drive\.google\.com\/(?:file\/d\/[\w-]+(?:\/view)?|open\?id=[\w-]+)(?:[?&][\w%=&.-]+)?$/;

export function pdfLink(text) {
  const url = String(text ?? '').split('Assembly PDF: ').at(-1).split('\n')[0].trim();
  return drive.test(url) ? url : '';
}

function item(sku, snapshot = getSnapshot()) {
  const row = snapshot?.Woodshop_SKUs.find(entry => entry.id === sku);
  if (!row || !Object.hasOwn(designs, sku)) throw Error('Unknown shop SKU.');
  return row;
}

export function shopData(row) {
  const notes = row.notes ?? '';
  const start = notes.lastIndexOf(tag);
  const info = start < 0 ? {} : JSON.parse(notes.slice(start + tag.length));
  return {
    on_hand_finished_qty: 0, parcel: designs[row.id].parcel, ...info,
    price: row.price ?? '', pdf: pdfLink(row.description), published: String(row.published).toLowerCase() === 'true'
  };
}

function withNotes(row, changes) {
  const notes = (row.notes ?? '').split(tag)[0].trimEnd();
  const { on_hand_finished_qty, parcel, lumber, hardware, carton, minutes, lastBatch } = shopData(row);
  const values = { on_hand_finished_qty, parcel, lumber, hardware, carton, minutes, lastBatch, ...changes };
  return { ...row, notes: [notes, tag + JSON.stringify(values)].filter(Boolean).join('\n') };
}

export function saveManualLink(sku, pdf) {
  if (pdf && !drive.test(pdf)) throw Error('Use the public drive.google.com file link.');
  const row = item(sku);
  const original = (row.description ?? '').replace(/(?:^|\n)Assembly PDF: [^\n]*/g, '');
  const description = [original, pdf && 'Assembly PDF: ' + pdf].filter(Boolean).join('\n');
  upsertRow('Woodshop_SKUs', { ...row, description });
}

export function saveKit(sku, input) {
  const { price, lumber, hardware, carton, minutes, parcel } = input;
  const { cogs } = unitMargin(input);
  parcelCheck(parcel);
  const row = withNotes(item(sku), { lumber, hardware, carton, minutes, parcel });
  upsertRow('Woodshop_SKUs', { ...row, price: cents(price) / 100, cost: cogs / 100 });
}

export function setPublished(sku, published) {
  const row = item(sku);
  if (published && !(Number(row.price) > 0)) throw Error('Save a positive sale price before publishing.');
  upsertRow('Woodshop_SKUs', { ...row, published });
}

export function materials(sku) {
  const kit = designs[sku];
  const bom = { CEDAR: kit.boards, FASTENERS: 1, CARTON: 1 };
  if (kit.plywood) bom.PLYWOOD = kit.plywood;
  return bom;
}

function planStock(snapshot, sku, qty) {
  const original = [];
  const changes = [];
  const skipped = [];
  for (const [id, each] of Object.entries(materials(sku))) {
    const row = snapshot.Containers_Supplies.find(entry => entry.id === id);
    if (row?.quantity == null || String(row.quantity).trim() === '') {
      skipped.push(id);
      continue;
    }
    const quantity = count(row.quantity) - count(each * qty);
    if (quantity < 0) throw Error('Not enough ' + id + ' for this batch.');
    original.push(row);
    changes.push({ ...row, quantity });
  }
  return { original, changes, skipped };
}

export function recordCompletedBatch(sku, qtyBuilt, builtBy) {
  const snapshot = getSnapshot();
  const row = item(sku, snapshot);
  const qty = count(qtyBuilt);
  if (!qty) throw Error('Build at least one kit.');
  if (!snapshot.Family_Users.some(user => user.username === builtBy)) throw Error('Choose a family builder.');
  const { original, changes, skipped } = planStock(snapshot, sku, qty);
  const finished = count(shopData(row).on_hand_finished_qty) + qty;
  const lastBatch = { qtyBuilt: qty, builtBy, at: new Date().toISOString(), skipped };
  const updated = withNotes(row, { on_hand_finished_qty: count(finished), lastBatch });
  if (changes.length) batchUpsert('Containers_Supplies', changes);
  try {
    upsertRow('Woodshop_SKUs', updated);
  } catch (error) {
    if (original.length) batchUpsert('Containers_Supplies', original);
    throw error;
  }
  return lastBatch;
}

export async function uploadProductPhoto(sku, file) {
  item(sku);
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw Error('Choose a JPG, PNG or WebP photo.');
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onabort = () => reject(Error('Photo read cancelled.'));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const receipt = await uploadPhotoToDrive({ folderKey: 'Woodshop_SKUs', fileName: file.name, mimeType: file.type, base64 });
  if (!/^[\w-]+$/.test(receipt.fileId ?? '')) throw Error('Missing Drive file receipt.');
  const photo_url = 'https://drive.google.com/thumbnail?id=' + receipt.fileId + '&sz=w960';
  upsertRow('Woodshop_SKUs', { ...item(sku), photo_url });
}
