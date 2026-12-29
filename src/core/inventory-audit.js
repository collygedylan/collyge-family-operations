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
export function item(key, aisle, name, fields) {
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

// Shop Batch #2. Keep the original count descriptions when the unit enum is broader.
export const shopBatchTwo = [
  item(301, 'Valves & Hose Bibbs', 'Netafim Electric Irrigation Valve (Dorot 24VAC)', {
    brand: 'Netafim / Dorot', model_number: 'S-80-2-NC', qty_on_hand: 18,
    specs_json: { notes: "S-80-2-NC • 24VAC • Normally Closed • Flow control • Prod A19" }
  }),
  item(302, 'Pressure Regulators', 'Senninger 12 PSI Inline Pressure Regulator', {
    brand: 'Senninger', model_number: '12 PSI Inline', qty_on_hand: 17,
    specs_json: { notes: "12 PSI • 2–20 GPM • Inline • Orlando, FL" }
  }),
  item(303, 'Sprinkler Heads & Risers', 'Orbit Center-Strip Pattern Shrub Sprinkler', {
    brand: 'Orbit', model_number: 'Center-Strip Shrub Head', qty_on_hand: 9,
    specs_json: { notes: "Center-Strip pattern • Black shrub head" }
  }),
  item(304, 'Drip Fittings & Adapters', 'Project Source 3/4-in Threaded PVC Drip Female Adapter', {
    brand: 'Project Source', model_number: '3/4-in FHT x FPT Drip Adapter', qty_on_hand: 6,
    specs_json: { notes: "3/4-in PVC • FHT swivel w/ washer x FPT" }
  }),
  item(305, 'Sprinkler Heads & Risers', 'Orbit 12-ft Adjustable Pattern Shrub Riser', {
    brand: 'Orbit', model_number: '12-ft Adjustable Shrub Riser', qty_on_hand: 8,
    specs_json: { notes: "12 ft (3.6 m) • 0–360° • Green riser shaft • MPT base" }
  }),
  item(306, 'Sprinkler Heads & Risers', 'Rain Bird 1800 Series 2" Pop-Up Sprinkler (1802VAN)', {
    brand: 'Rain Bird', model_number: '1802VAN', qty_on_hand: 4, upc: '077985015657',
    specs_json: { notes: "2\" pop-up (50 mm) • 0–360° adjustable arc • Up to 15' • 1/2\" female threaded inlet" }
  }),
  item(307, 'Valves & Hose Bibbs', 'ProLine 3/4-in Brass Quarter-Turn Hose Bibb', {
    brand: 'ProLine', model_number: '3/4-in Brass Hose Bibb', qty_on_hand: 4,
    specs_json: { notes: "3/4-in MPT x 3/4-in MHT angled outlet • Brass body • Red quarter-turn T-handle • cUPC" }
  }),
  item(308, 'PVC Fittings & Couplings', 'IPEX Schedule 40 PVC Slip Coupling', {
    brand: 'IPEX', model_number: 'SCH 40 Slip Coupling', qty_on_hand: 12, upc: '622454354404',
    specs_json: { notes: "SCH 40 • ASTM D2466 • PVC-I • NSF-pw • Slip x Slip" }
  }),
  item(309, 'Drip Fittings & Adapters', 'Rain Bird Male Threaded Barb Adapter (A50865)', {
    brand: 'Rain Bird', model_number: 'A50865', qty_on_hand: 6,
    specs_json: { notes: "Part #A50865 • Black plastic • MPT x barb insert" }
  }),
  item(310, 'PVC Fittings & Couplings', 'IPEX 3/4-in Schedule 40 PVC Slip Tee', {
    brand: 'IPEX', model_number: '3/4" SCH 40 Slip Tee', qty_on_hand: 29,
    specs_json: { notes: "3/4\" x 3/4\" x 3/4\" • SCH 40 • ASTM D2466 • PVC-I • NSF-pw • Slip x Slip x Slip" }
  }),
  item(311, 'PVC Fittings & Couplings', '1-1/2-in PVC-U Threaded Pipe Union', {
    brand: 'Generic / PVC-U', model_number: '1-1/2" FPT Union', qty_on_hand: 3,
    specs_json: { notes: "1-1/2\" • FPT x FPT • ASTM F1970 • NSF-61 • Lead-Free (LF)" }
  }),
  item(312, 'PVC Fittings & Couplings', 'Charlotte Pipe 1-1/2-in Sch 40 PVC Male Adapter (436-015)', {
    brand: 'Charlotte Pipe', model_number: '436-015', qty_on_hand: 12,
    specs_json: { notes: "1-1/2\" • Slip x MPT • SCH 40 • ASTM D2466 • PVC-I • NSF-pw" }
  }),
  item(313, 'PVC Fittings & Couplings', 'Charlotte Pipe 3/4-in x 1/2-in Sch 40 PVC Reducer Bushing (438-101)', {
    brand: 'Charlotte Pipe', model_number: '438-101', qty_on_hand: 12, upc: '611942038237',
    specs_json: { notes: "3/4\" Spigot x 1/2\" FPT • SCH 40 • ASTM D-2466 • PVC-I • NSF-pw" }
  }),
  item(314, 'PVC Fittings & Couplings', 'Charlotte Pipe 3/4-in Sch 40 PVC Slip Cap (447-007)', {
    brand: 'Charlotte Pipe', model_number: '447-007', qty_on_hand: 9,
    specs_json: { notes: "3/4\" Slip (socket) • SCH 40 • ASTM D2466 • PVC-I • NSF-pw" }
  }),
  item(315, 'Edging & Stakes', 'EasyFlex 8" Composite Anchoring Spikes (1984-10)', {
    brand: 'EasyFlex', model_number: '1984-10', qty_on_hand: 63, unit_label: 'stakes',
    specs_json: { notes: "8\" heavy-duty composite • For No-Dig edging • Rust- and corrosion-proof", size_or_volume: 'spikes' }
  }),
  item(316, 'Poly & Drip Fittings', '2" Poly Insert 90° Elbow (UPPE-20)', {
    brand: 'Generic / Poly', model_number: 'UPPE-20', qty_on_hand: 14, upc: '777808130986',
    specs_json: { notes: "2\" Barb x 2\" Barb • 90° elbow • Gray polypropylene • ASTM D2609 • UPC/PW" }
  }),
  item(317, 'Poly & Drip Fittings', '2" Poly Insert Tee (UPPT-20)', {
    brand: 'Generic / Poly', model_number: 'UPPT-20', qty_on_hand: 12, upc: '777808131877',
    specs_json: { notes: "2\" Barb x 2\" Barb x 2\" Barb • Gray polypropylene" }
  }),
  item(318, 'Poly & Drip Fittings', '2" Poly Insert Coupling (UPPC-20)', {
    brand: 'Generic / Poly', model_number: 'UPPC-20', qty_on_hand: 24, upc: '777808130894',
    specs_json: { notes: "2\" Barb x 2\" Barb • Gray polypropylene • UPC/PW" }
  }),
  item(319, 'Valves & Hose Bibbs', '1" Sch 40 PVC Threaded Ball Valve', {
    brand: 'B&K / Mueller', model_number: '1" SCH 40 FPT Ball Valve', qty_on_hand: 14,
    specs_json: { notes: "1\" FPT x FPT • White SCH 40 PVC • Red T-handle • 150 PSI @ 73°F • ASTM F1970 • NSF-pw" }
  }),
  item(320, 'Cordless Trimmers & Power Heads', 'Kobalt 48V Max Brushless Universal Connect Power Head', {
    brand: 'Kobalt', model_number: '48V Max (24V x 2) Universal Connect', qty_on_hand: 1,
    specs_json: { notes: "48V Max (24V x 2) brushless • 2-speed • Onboard charge indicator • Universal Connect attachment coupler" }
  }),
  item(321, 'Shovels & Spades', 'Kobalt 5-in Trenching Spade (TRS-5CF-K)', {
    brand: 'Kobalt', model_number: 'TRS-5CF-K', qty_on_hand: 1, upc: '755625046109',
    specs_json: { notes: "5-in heavy-gauge red steel blade • Blue fiberglass handle • Built-in foot step • Comfort grip" }
  }),
  item(322, 'Tampers & Compactors', 'Kobalt 10-in x 10-in Steel Handle Tamper', {
    brand: 'Kobalt', model_number: '10-in x 10-in Steel Tamper', qty_on_hand: 1,
    specs_json: { notes: "10-in x 10-in welded steel head • All-steel blue handle • Cushioned end grip" }
  }),
  item(323, 'Driver Bit Sets', 'Kobalt 45-Piece Impact Driver Bit Set', {
    brand: 'Kobalt', model_number: '45-Pc Impact Bit Set', qty_on_hand: 1, unit_label: 'kits',
    specs_json: { notes: "1/4-in impact-rated hex shank bits (Torx, Phillips, Square, Slotted) • Magnetic bit holder • Nut drivers • Hard case", size_or_volume: 'set' }
  }),
  item(324, 'Plant Tying & Pruning', 'WORKPRO Plant Tying Machine (Garden Tapener)', {
    brand: 'WORKPRO', model_number: 'Garden Tapener', qty_on_hand: 1,
    specs_json: { notes: "Green tape spool • Black squeeze handle/jaw • For tying vines, tomatoes, and nursery stock" }
  }),
  item(325, 'Hammers & Sledges', 'Kobalt 6-lb Sledgehammer', {
    brand: 'Kobalt', model_number: '6-lb Fiberglass Sledgehammer', qty_on_hand: 1,
    specs_json: { notes: "6 lb forged steel head • Blue/black fiberglass handle • Textured grip" }
  }),
  item(326, 'Extension Cord Reels', 'Hyper Tough 50-ft 14/3 Extension Cord Reel (ULH-009A)', {
    brand: 'Hyper Tough', model_number: 'ULH-009A', qty_on_hand: 1, length_ft_each: 50,
    specs_json: { notes: "50 ft SJTW 14AWG x 3C • 4 grounded outlets • 10A / 125V / 1250W • Power switch & safety overload reset" }
  }),
  item(327, 'Deck & Wood Screws', 'Simpson Strong-Tie Deck-Drive DSV Wood Screws (DSVT3R770)', {
    brand: 'Simpson Strong-Tie', model_number: 'DSVT3R770', qty_on_hand: 1, unit_label: 'packs',
    specs_json: { notes: "#10 x 3\" (4.8 x 76mm) • Exterior Grade • T-25 star drive (bit included) • Rimmed flat head with nibs", size_or_volume: 'tub (770-ct)', pieces_per_box: 770 }
  })
];
