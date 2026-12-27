import { getSnapshot, syncNow, upsertRow } from './cfo-data-client.js';
import { state } from './state.js';

export const progressKey = 'pool_hangout_progress_json';
export const baseline = 3.5;
export const pad = { length: 64, width: 32 };
export const phases = [
  {
    code: '27.PH-EARTH', title: 'Heavy lumber wall, stairs & drainage',
    items: {
      locate: 'Confirm 811 locate and private utilities before excavation',
      laser: 'Record laser readings and confirm finished elevations',
      review: 'Have a site engineer review soil, pool loads, anchorage, stair framing, drainage and compaction before ordering',
      fill: 'Confirm select clay/chert fill and ¾″ crusher-run limestone cap quantities',
      timbers: '96 × 6×6 × 12′ UC4B ground-contact pressure-treated timbers · 122 LF net · 7 exposed courses + 1 buried toe-key course · stagger joints',
      stiffeners: '26 × 6×6 × 8′ ground-contact PT stiffener and stair-cheek posts · 36″–42″ embedment · 5–6 ft spacing',
      deadmen: '18 × 6×6 × 8′ ground-contact PT T-deadman tie-backs · 4 ft into compacted fill at mid-wall height · 8 ft spacing',
      screws: '650 × 10″–12″ × ⅜″ structural timber screws · GRK RSS / TimberLOK · 24″ O.C. per course plus deadman joints',
      opening: 'Centered 6 ft wide built-in lumber staircase · 6 steps · approximately 7″ rise × 11″ tread',
      stringers: '5 × 2×12 × 10′ PT stair stringers · 18″ O.C.',
      treads: '12 × 2×6 × 12′ PT or cedar tread boards · 2 boards per step',
      rails: '4 × 4×4 × 8′ PT rail posts',
      handrails: '4 × 2×6 × 10′ caps / handrails',
      angles: 'Exterior structural stair-angle brackets · confirm count and fastener compatibility',
      stone: '768 ft³ (40 tons) #57 washed drainage stone · 12″–18″ chimney directly behind timbers',
      grid: '2 rolls biaxial geogrid',
      textile: '2 rolls 6 oz non-woven geotextile filter fabric',
      drain: '150 LF of 4″ perforated PVC French drain · daylight south',
      torches: '10 matte-black tiki torches',
      board: 'Refresh deep-end diving board pad · verify pool and board compatibility before use',
      grade: 'Verify drainage, compacted lift and coping sightline'
    }
  },
  {
    code: '27.PH-FIRE', title: 'Fire pit, cornhole & waterfall',
    items: {
      ring: '36″–42″ heavy steel fire ring · confirm placement and clearances',
      coping: '1.5 tons sandstone coping',
      court: '40′ level crushed-limestone / turf court · 27′ foul line to foul line',
      liner: '10′ × 15′ EPDM liner · 45 mil',
      vault: 'Pondless waterfall vault',
      pump: '3,000 GPH submersible pump and 1½″ flex PVC',
      falls: '4–5 tons mossy waterfall boulders',
      water: 'Verify circulation, drainage and electrical inspection',
      beds: '27.LS-POOL · 40 plants around the terrace and waterfall rim'
    }
  },
  {
    code: '27.PH-PAV', title: '42′ × 16′ pavilion & Boston’s 10′ × 16′ office',
    items: {
      approvals: 'Confirm permits, footings, structural sizing and connections',
      posts: '10 pressure-treated 6×6×12′ posts',
      headers: '18 doubled-header boards · 2×12×16′',
      rafters: '24 rafters · 2×8×20′',
      ties: '48 H2.5A hurricane ties',
      purlins: '30 purlins · 2×4×16′',
      roof: '15 matte-black 26-ga metal roof panels · 20′ each',
      barrier: 'Radiant barrier',
      sills: '16 pressure-treated sill plates · 2×4×16′',
      studs: '75 studs · 2×4×10′',
      plates: '24 top plates · 2×4×16′',
      siding: '24 sheets crisp white LP SmartSide board-and-batten',
      floor: 'Raised office floor · 2×6 pressure-treated frame and ¾″ AdvanTech subfloor',
      door: '36″ × 80″ insulated door',
      windows: '2 Low-E windows · 36″ × 48″',
      insulation: 'R-13 / R-19 insulation',
      finish: '18 sheets drywall / shiplap',
      hvac: '9,000 BTU mini-split',
      power: 'GFCI subpanel · confirm electrical design and inspection',
      stairs: '4 pressure-treated 2×12×8′ five-step deck stringers · verify final rise and run'
    }
  },
  {
    code: '27.PH-HSE', title: '472620 farmhouse & four Nest cameras',
    items: {
      brick: 'Crisp white siding and painted brick',
      houseRoof: 'Matte-black 26-ga metal roof',
      fence: 'Matte-black fence and dual solar gate',
      slider: 'Measure carport-to-sunroom opening · 60″ × 80″ or 72″ × 80″ vinyl sliding glass door',
      propane: 'Propane gravel pad and louvered screen · verify service access and clearances',
      entryCam: 'Google Nest · driveway entry · solar',
      floodCam: 'Google Nest · carport · wired floodlight',
      shopCam: 'Google Nest · wood shop west eave · solar · pool and fire pit coverage',
      wellCam: 'Google Nest · greenhouse / well peak · solar',
      coverage: 'Check all four camera views and night coverage'
    }
  }
];

export const itemIds = phases.flatMap(phase => Object.keys(phase.items));

export function fillEstimate(lift = baseline) {
  if (!Number.isFinite(lift) || lift < 1 || lift > 5) throw Error('Choose a lift from 1 to 5 ft.');
  const area = pad.length * pad.width;
  const compacted = area * lift;
  const loose = compacted * 1.25;
  // Keep the cap fixed across the same footprint. The stated takeoff leaves 50 ft³ unallocated.
  const cap = 1230;
  const reserve = 50;
  const select = loose - cap - reserve;
  return { area, compacted, loose, yards: loose / 27, select, selectYards: select / 27,
    loads: Math.ceil(select / 27 / 15), cap, tons: 64, reserve };
}

export function slope({ start, end, run }) {
  if (![start, end, run].every(Number.isFinite) || start < 0 || end < 0 || run <= 0) {
    throw Error('Enter two nonnegative rod readings and a positive horizontal run in feet.');
  }
  const drop = end - start;
  return { drop, percent: 100 * drop / run };
}

export function readProgress(snapshot) {
  const raw = snapshot?.App_Settings.find(row => row.key === progressKey)?.value;
  if (!raw) return { done: [], lift: baseline, laser: null };
  const data = JSON.parse(raw);
  // Retire the old stone checklist item without marking any timber work complete.
  if (Array.isArray(data?.done)) data.done = data.done.filter(id => id !== 'wall');
  if (!Array.isArray(data?.done) || !data.done.every(id => itemIds.includes(id)) || !Number.isFinite(data.lift)) {
    throw Error('Check the saved pool plan before editing.');
  }
  fillEstimate(data.lift);
  if (data.laser) slope(data.laser);
  return { ...data, done: [...new Set(data.done)] };
}

function update(data, change) {
  if (change.laser) {
    slope(change.laser);
    return { ...data, laser: change.laser };
  }
  if (Number.isFinite(change.lift)) {
    fillEstimate(change.lift);
    return { ...data, lift: change.lift };
  }
  const phase = phases.find(item => item.code === change.id);
  const ids = phase ? Object.keys(phase.items) : [change.id];
  if (typeof change.checked !== 'boolean' || !ids.every(id => itemIds.includes(id))) throw Error('Invalid checklist change.');
  const done = new Set(data.done);
  for (const id of ids) {
    if (change.checked) done.add(id);
    else done.delete(id);
  }
  return { ...data, done: [...done] };
}

export async function saveProgress(change) {
  if (!getSnapshot()) throw Error('Open a family session to save progress.');
  const owner = state.username;
  const online = !state.preview && navigator.onLine;
  if (online) await syncNow();
  if (!getSnapshot() || owner !== state.username) throw Error('Session changed. Reopen the plan.');
  const next = update(readProgress(getSnapshot()), change);
  upsertRow('App_Settings', { key: progressKey, value: JSON.stringify(next) });
  if (state.preview) return 'Saved in this device’s preview.';
  if (!online) return 'Saved on device. Sync when online.';
  try {
    await syncNow();
    if (state.pending || state.syncError) throw Error('Sync pending.');
    return 'Saved to Sheets.';
  } catch (error) {
    return 'Saved locally. Retry Sheets sync. ' + error.message;
  }
}
