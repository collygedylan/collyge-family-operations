// @ts-check
/** @import { InventoryItem, InventorySpecs, UUID } from './inventory-contracts.ts' */

/** @typedef {Pick<InventoryItem, 'id' | 'name' | 'brand' | 'item_number' | 'model_number' | 'upc' |
 * 'qty_on_hand' | 'unit_label' | 'length_ft_each' | 'specs_json' | 'storage_location'> &
 * {aisle: string, crossList?: string}} AuditedItem */

// Permanent audit keys stay fixed when names, quantities or list order change.
/** @param {number} key @returns {UUID} */
function auditId(key) {
  return `c01179e0-0001-4000-8000-${String(key).padStart(12, '0')}`;
}

/** @param {number} key @param {string} aisle @param {string} name
 * @param {Partial<Omit<AuditedItem, 'id' | 'aisle' | 'name'>>} fields @returns {AuditedItem} */
function item(key, aisle, name, fields) {
  return {
    id: auditId(key), aisle, name, brand: null, item_number: null, model_number: null, upc: null,
    qty_on_hand: 1, unit_label: 'units', length_ft_each: null, specs_json: {}, storage_location: 'Wood Shop',
    ...fields
  };
}

/** @param {number} key @param {'Orange'|'Green'} color @param {'Single'|'3'} outlets */
function cord(key, color, outlets) {
  const aisle = color === 'Orange' ? 'Jobsite Extension Cords' : 'Outdoor Extension Cords';
  return item(key, aisle, `${color} ${outlets}-Outlet Outdoor Extension Cord`, {
    unit_label: 'cords', length_ft_each: 25, specs_json: { color_or_finish: color, notes: 'Grounded 3-prong' }
  });
}

/** @param {number} key @param {number} pieces @param {string} finish @param {number} qty */
function ornaments(key, pieces, finish, qty) {
  return item(key, 'Shatterproof Ornaments', `Holiday Time Shatterproof Ornaments ${pieces}-Pack (${finish})`, {
    brand: 'Holiday Time', qty_on_hand: qty, unit_label: 'boxes', storage_location: 'Storage Bin 2',
    specs_json: { pieces_per_box: pieces, color_or_finish: finish }
  });
}

/** @param {number} key @param {string} character */
function inflatable(key, character, height = 4) {
  return item(key, 'Airblown LED Inflatables', `Airblown LED Inflatable ${character}`, {
    storage_location: 'Wood Shop Storage', specs_json: { size_or_volume: `${height} ft` }
  });
}

const c9 = 'C9 Roof & Ground Lights';
const mini = 'Mini String Lights';
export const holidayAudit = [
  item(1, c9, 'GE String-A-Long 25-ct C-9 Clear/Cool White Glass Lights', {
    brand: 'GE', item_number: '1295939', qty_on_hand: 14, unit_label: 'boxes', length_ft_each: 16,
    specs_json: { bulb_count: 25, wire_color: 'Green', color_or_finish: 'Clear/Cool White', max_connect_sets: 2 }
  }),
  item(2, c9, 'Holiday Living 100-ct LED Multicolor Faceted C9 Lights', {
    brand: 'Holiday Living', item_number: '6029712', qty_on_hand: 2, unit_label: 'rolls', length_ft_each: 67,
    specs_json: { bulb_count: 100, color_or_finish: 'Multicolor', max_connect_sets: 45 }
  }),
  item(3, mini, 'Holiday Time 300-ct Warm White Mini LED Lights', {
    brand: 'Holiday Time', unit_label: 'boxes', length_ft_each: 61.3,
    specs_json: { bulb_count: 300, sets_per_box: 2, lighted_length_ft_each: 59, color_or_finish: 'Warm White',
      wattage: 7.2, amperage: 0.06, max_connect_sets: 30, notes: '2 x 150 bulbs. Electrical ratings per set.' }
  }),
  item(4, mini, 'Holiday Time 300-ct Multicolor Mini Incandescent Lights', {
    brand: 'Holiday Time', qty_on_hand: 3, unit_label: 'boxes', length_ft_each: 62.5,
    specs_json: { bulb_count: 300, sets_per_box: 2, lighted_length_ft_each: 59, color_or_finish: 'Multicolor',
      wattage: 61.2, amperage: 0.51, max_connect_sets: 3, notes: '2 x 150 bulbs. Electrical ratings per set.' }
  }),
  cord(5, 'Green', '3'),
  cord(6, 'Green', 'Single'),
  item(7, 'Ground Stakes', 'Green Plastic Christmas Light Ground Stakes', {
    qty_on_hand: 90, unit_label: 'stakes', specs_json: { color_or_finish: 'Green', notes: 'Hinged clip' }
  }),
  ornaments(8, 4, 'Red Shiny & Green Glitter', 4),
  ornaments(9, 4, 'Solid Red Matte', 1),
  ornaments(10, 24, 'Red & White Assorted', 2),
  ornaments(11, 8, 'Red & Green Assorted', 2),
  inflatable(12, 'Playful Dog', 3.5),
  inflatable(13, 'Puffer Jacket Snowman'),
  inflatable(14, 'Santa'),
  inflatable(15, 'Gingerbread Man'),
  inflatable(16, 'Gingerbread Girl')
];

const yard = 'Wheelbarrows & Yard Carts';
const digging = 'Digging & Shovels';
const lights = 'Work Lights & Flashlights';
const drivers = 'Drills & Impact Drivers';
const saws = 'Chainsaws & Pole Saws';
const bare = { voltage: 24, battery_included: false };

/** @param {number} key @param {string} aisle @param {string} name
 * @param {InventorySpecs} specs @param {string} number @param {string} model */
function kobalt(key, aisle, name, specs, number, model) {
  return item(key, aisle, 'Kobalt ' + name, {
    brand: 'Kobalt', item_number: number, model_number: model, specs_json: specs
  });
}

export const toolAudit = [
  cord(101, 'Orange', 'Single'),
  kobalt(102, 'Blowers', 'Compact 24V Jobsite Blower', { voltage: 24 }, '961862', 'KJB 124B-03'),
  kobalt(103, 'Sanders & Grinders', '24V Brushless Random Orbital Cordless Sander', bare, '5706498', 'KOS 224B-03'),
  kobalt(104, 'Saws', '24V Max Brushless Orbital Reciprocating Saw', bare, '8639016', 'KORS 424B'),
  kobalt(105, saws, '24V 6-in Battery Chainsaw', bare, '6037888', 'KMCS 624-06'),
  kobalt(106, yard, '6-cu ft 1-Wheel Steel Push Wheelbarrow, Flat-Free Tire', { size_or_volume: '6 cu ft' }, '484309', 'P6-SF-K 34402'),
  kobalt(107, yard, '4.0-cu ft Poly Yard Cart', { size_or_volume: '4.0 cu ft' }, '5115543', '52302'),
  kobalt(108, 'Rakes', '60-in Fiberglass-Handle Forged Steel Garden Rake', { size_or_volume: '60 in' }, '863590', 'R16AMFX-K34715'),
  kobalt(109, 'Rakes', '24-in Steel Lawn & Leaf Rake, Fiberglass Handle', { size_or_volume: '24 in' }, '5473527', 'EMX-24F-K 35337'),
  kobalt(110, digging, '48-in Steel Post Hole Digger', { size_or_volume: '48 in' }, '863601', 'CA-38S-K34708'),
  kobalt(111, digging, '40-in Fiberglass Handle Trenching Spade', { size_or_volume: '40 in' }, '4141434', 'TRS-5CF-K 35251'),
  kobalt(112, digging, '40-in Fiberglass Handle Transfer Shovel', { size_or_volume: '40 in' }, '863597', 'PCL-F-K 34711'),
  item(113, lights, 'Kobalt 24V Max Cordless LED Work Light', {
    brand: 'Kobalt', qty_on_hand: 2, specs_json: { ...bare, notes: 'Pivot frame and tripod mount' }
  }),
  item(114, 'Nailers & Staplers', 'Kobalt 24V Max Brushless 18-GA Cordless Brad Nailer', {
    brand: 'Kobalt', specs_json: { voltage: 24, battery_included: true, notes: '24V Max 4.0 Ah Extended Run Battery' }
  }),
  item(115, lights, 'Kobalt 24V Max Handheld Cordless LED Flashlight', {
    brand: 'Kobalt', specs_json: { ...bare, notes: 'Pivoting head and hook' }
  }),
  item(116, 'Impact Wrenches', 'Kobalt 24V Max Brushless 1/2-in Cordless Impact Wrench', {
    brand: 'Kobalt', specs_json: bare
  }),
  item(117, 'Circuit Breaker Finders & Outlet Testers', 'Kobalt Circuit Breaker Finder & GFCI Outlet Tester Kit', {
    brand: 'Kobalt', model_number: 'CT-260', unit_label: 'kits', specs_json: { notes: 'Transmitter and NCV wand' }
  }),
  item(118, lights, 'Craftsman Cordless LED Work Light', {
    brand: 'Craftsman', specs_json: { notes: 'Pivoting frame and handle' }
  }),
  item(119, 'Airless Paint Sprayers', 'Avanti Airless Paint Sprayer', {
    brand: 'Avanti', crossList: 'Paint Guns & Sprayers', specs_json: { notes: 'Wheeled cart frame and hose' }
  }),
  item(120, drivers, 'Kobalt 24V Max Brushless Cordless Drill/Driver', {
    brand: 'Kobalt', specs_json: { ...bare, notes: 'Belt clip' }
  }),
  item(121, 'Screwdrivers & Ratcheting', 'Kobalt Multi-Bit Ratcheting Screwdriver', {
    brand: 'Kobalt', qty_on_hand: 2, specs_json: { notes: 'Onboard bit storage' }
  }),
  item(122, 'Pliers & Pipe Wrenches', 'Heavy-Duty Forged Pipe Wrench', { specs_json: { color_or_finish: 'Blue' } }),
  item(123, 'Work Platforms & Benches', 'HART Aluminum Folding Work Platform', {
    brand: 'HART', qty_on_hand: 2, specs_json: { notes: 'Ribbed deck, blue locks and feet' }
  }),
  item(124, 'Hedge Trimmers & Shears', 'Kobalt 24V Max Grass Shear & Shrub/Hedge Trimmer', {
    brand: 'Kobalt', specs_json: { voltage: 24, battery_included: true, notes: 'Interchangeable blades and 24V Max 3.0 Ah battery' }
  }),
  item(125, saws, 'Kobalt 24V Max Brushless Pole Saw', {
    brand: 'Kobalt', specs_json: { ...bare, notes: 'Extension pole' }
  }),
  item(126, 'Wet/Dry Shop Vacs', 'Hyper Tough 1.5-Gallon 2 Peak HP Wet/Dry Shop Vacuum', {
    brand: 'Hyper Tough', specs_json: { size_or_volume: '1.5 gallons', notes: 'With hose' }
  }),
  item(127, drivers, 'Kobalt 24V Max Brushless 1/4-in Cordless Impact Driver', {
    brand: 'Kobalt', specs_json: { ...bare, notes: 'Belt clip' }
  })
];

const hardware = 'Door & Cabinet Hardware';
const plates = 'Electrical & Wallplates';
const controls = 'Switches, Dimmers & Outlets';
const boxes = 'Electrical Boxes & Enclosures';

export const woodShopAudit = [
  item(201, 'Caulk & Sealants', 'DAP ALEX PLUS Siliconized Acrylic Latex Caulk, White', {
    brand: 'DAP', qty_on_hand: 7, unit_label: 'tubes',
    specs_json: { size_or_volume: '10.1 fl oz', color_or_finish: 'White', notes: 'Molding & Trim' }
  }),
  item(202, hardware, 'RELIABILT 3-1/2-in Matte Black Door Hinge', {
    brand: 'RELIABILT', qty_on_hand: 9, item_number: '5730368', model_number: '16-8942',
    specs_json: { size_or_volume: '3-1/2 in', color_or_finish: 'Matte black', notes: 'Individual hinges, 5/8-in radius' }
  }),
  item(203, hardware, 'Gatehouse 3-in Oil-Rubbed Bronze Spring Door Stop', {
    brand: 'Gatehouse', qty_on_hand: 12, item_number: '0308846', model_number: '32026ORXLG',
    specs_json: { size_or_volume: '76 mm', color_or_finish: 'Oil-rubbed bronze', notes: 'Spring stops with white tips' }
  }),
  item(204, plates, 'Eaton 1-Gang Mid-Size Black Decorator Wallplate', {
    brand: 'Eaton', qty_on_hand: 22, model_number: 'PJ26BK-10-LW',
    specs_json: { color_or_finish: 'Black', notes: 'Individual polycarbonate wallplates, cULus 358B' }
  }),
  item(205, plates, 'Eaton 2-Gang Mid-Size Black Decorator Wallplate', {
    brand: 'Eaton', qty_on_hand: 3, model_number: 'PJ262BK-F-LW', item_number: '777901',
    specs_json: { size_or_volume: '5 in x 5 in', color_or_finish: 'Black', notes: 'Polycarbonate wallplates' }
  }),
  item(206, controls, 'Eaton 3-Way Black Decorator Rocker Light Switch', {
    brand: 'Eaton', model_number: '7503BK-BX-LW', item_number: '64321',
    specs_json: { amperage: 15, color_or_finish: 'Black', notes: 'Boxed 3-way rocker switch' }
  }),
  item(207, controls, 'Eaton 15-Amp Black 3-Way Toggle Light Switch', {
    brand: 'Eaton', qty_on_hand: 3, model_number: '1303-7BK-LW', item_number: '777688',
    specs_json: { amperage: 15, voltage: 120, color_or_finish: 'Black', notes: 'AC 3-way toggle switches' }
  }),
  item(208, controls, 'Eaton 15A 125V Black TR Decorator Duplex Receptacle', {
    brand: 'Eaton', qty_on_hand: 20,
    specs_json: { amperage: 15, voltage: 125, color_or_finish: 'Black', pieces_per_box: 10,
      notes: 'Individual tamper-resistant receptacles, side/push-in wire' }
  }),
  item(209, 'Zero-Turn Mowers', 'BigDog Diablo MP 72" Zero-Turn Mower', {
    brand: 'BigDog', specs_json: { size_or_volume: '72-in deck', notes: 'Folded ROPS, dual lap-bar controls' }
  }),
  item(210, 'Air Compressors', 'Kobalt 6-Gal 150-PSI Pancake Air Compressor', {
    brand: 'Kobalt', specs_json: { size_or_volume: '6 gal', notes: '2.6 SCFM @ 90 PSI, 1.0 HP, blue hose & gauges' }
  }),
  item(211, 'Floor Jacks', 'Pittsburgh Racing 2.5-Ton Rapid Pump Floor Jack', {
    brand: 'Pittsburgh', item_number: '64553',
    specs_json: { size_or_volume: '2.5 ton', color_or_finish: 'Blue', notes: 'Aluminum chassis, long handle' }
  }),
  item(212, 'Floor Fans', 'Utilitech High-Velocity Metal Drum / Floor Fan', {
    brand: 'Utilitech', qty_on_hand: 5, specs_json: { notes: '3-blade metal fan, tilt bracket' }
  }),
  item(213, 'Jump Starters', 'Viking 3400 Peak Amps 12V/24V Jump Starter', {
    brand: 'Viking', model_number: '57084', specs_json: { amperage: 3400, notes: 'Two 12V 22Ah batteries, USB/LED' }
  }),
  item(214, 'Ratchet Caulk Guns', 'Blue & Black 10-oz Ratchet Caulk Gun', {
    qty_on_hand: 2, specs_json: { size_or_volume: '10 oz', color_or_finish: 'Blue & black',
      notes: 'Toothed steel rod, hook end, cradle frame' }
  }),
  item(215, 'Bar Clamps', 'DEWALT Medium-Duty Trigger Bar Clamp', {
    brand: 'DEWALT', qty_on_hand: 2, specs_json: { notes: 'Quick-release trigger, non-marring pads, long bar' }
  }),
  item(216, 'Measuring Wheels', 'Crescent Lufkin SAE Measuring Wheel', {
    brand: 'Crescent Lufkin', specs_json: { notes: 'Red spoked wheel, folding stand, SAE counter' }
  }),
  item(217, 'Open-Reel Tapes', 'Lufkin 200-ft Open-Reel Measuring Tape', {
    brand: 'Lufkin', model_number: 'FE-200', length_ft_each: 200, specs_json: { notes: 'Folding crank' }
  }),
  item(218, hardware, 'RELIABILT 18-in Bottom Mount Drawer Slide Set', {
    brand: 'RELIABILT', qty_on_hand: 4, item_number: '5329102',
    specs_json: { size_or_volume: '18 in', color_or_finish: 'White epoxy', notes: 'Sets of wrapped pairs' }
  }),
  item(219, boxes, '2-Gang Old Work PVC Electrical Box (34 cu in)', {
    qty_on_hand: 2, unit_label: 'boxes', model_number: 'EZ34DO-HW', upc: '088700972148',
    specs_json: { size_or_volume: '34 cu in' }
  }),
  item(220, boxes, 'Cantex 1-Gang Old Work PVC Electrical Box (14 cu in)', {
    brand: 'Cantex', qty_on_hand: 3, unit_label: 'boxes', model_number: 'EZ14SO', upc: '088700019843',
    specs_json: { size_or_volume: '14 cu in' }
  })
];
