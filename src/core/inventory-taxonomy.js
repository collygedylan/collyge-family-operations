// @ts-check
/** @import { InventoryCategory, TopTab, UUID } from './inventory-contracts.ts' */

/** @param {TopTab} tab @param {number} order @param {string} name @param {string} icon
 * @param {string[]} aisles @returns {InventoryCategory[]} */
function department(tab, order, name, icon, aisles) {
  return aisles.map((subcategory, index) => {
    const sort_order = order * 100 + index;
    /** @type {UUID} */
    const id = `c01179e0-0002-4000-8000-${String(sort_order).padStart(12, '0')}`;
    return { id, top_tab: tab, department: name, department_icon: icon, subcategory, sort_order };
  });
}

// Seed codes are permanent. New aisles can also be created directly with independent UUIDs.
export const lowesTaxonomy = [
  ...department('TOOLS', 1, 'Power Tools', 'Drill', [
    'Drills & Impact Drivers', 'Impact Wrenches', 'Saws', 'Nailers & Staplers', 'Sanders & Grinders', 'Multi-Tools'
  ]),
  ...department('TOOLS', 2, 'Outdoor Power & Lawn', 'Trees', [
    'Chainsaws & Pole Saws', 'Blowers', 'Hedge Trimmers & Shears', 'Digging & Shovels', 'Rakes', 'Wheelbarrows & Yard Carts',
    'Zero-Turn Mowers'
  ]),
  ...department('TOOLS', 3, 'Hand Tools', 'Hammer', [
    'Screwdrivers & Ratcheting', 'Pliers & Pipe Wrenches', 'Hammers & Pry Bars', 'Wrenches & Sockets', 'Measuring & Levels'
  ]),
  ...department('TOOLS', 4, 'Paint Sprayers & Equipment', 'SprayCan', [
    'Airless Paint Sprayers', 'HVLP Paint Guns', 'Sprayer Tips & Hoses'
  ]),
  ...department('TOOLS', 5, 'Shop Vacs, Lighting & Power', 'Plug', [
    'Work Lights & Flashlights', 'Wet/Dry Shop Vacs', 'Jobsite Extension Cords', 'Batteries & Chargers'
  ]),
  ...department('TOOLS', 6, 'Ladders & Platforms', 'Construction', [
    'Work Platforms & Benches', 'Step Ladders', 'Extension Ladders'
  ]),
  ...department('TOOLS', 7, 'Electrical Testers', 'Zap', [
    'Circuit Breaker Finders & Outlet Testers', 'Multimeters & Voltage Pens'
  ]),
  ...department('TOOLS', 8, 'Tool Accessories', 'Wrench', [
    'Drill & Driver Bits', 'Saw Blades', 'Sanding Discs'
  ]),
  ...department('SUPPLIES', 9, 'Lumber & Building', 'Layers', [
    'Dimensional Lumber', 'Treated Lumber & Posts', 'Plywood & Sheathing', 'Trim & Moulding', 'Concrete & Masonry', 'Drywall'
  ]),
  ...department('SUPPLIES', 10, 'Hardware & Fasteners', 'Nut', [
    'Wood & Deck Screws', 'Brad & Finish Nails', 'Bolts/Nuts & Washers', 'Brackets & Ties', 'Anchors', 'Hinges & Latches',
    'Door & Cabinet Hardware'
  ]),
  ...department('SUPPLIES', 11, 'Electrical', 'Zap', [
    'Wire & UF-B Cable', 'Conduit & Fittings', 'Outlets/GFCI & Switches', 'Weatherproof Boxes', 'Breakers', 'Wire Nuts & Staples',
    'Electrical & Wallplates', 'Switches, Dimmers & Outlets', 'Electrical Boxes & Enclosures'
  ]),
  ...department('SUPPLIES', 12, 'Paint, Caulk & Sundries', 'PaintBucket', [
    'Caulk & Sealants', 'Caulk Guns', 'Brushes', 'Rollers & Trays', 'Paint Guns & Sprayers',
    'Adhesives & Tape', 'Interior & Exterior Paint', 'Stains & Primers', 'Drop Cloths & Patching'
  ]),
  ...department('SUPPLIES', 13, 'Plumbing', 'Pipette', [
    'PVC Pipe & Fittings', 'PEX Pipe & Fittings', 'Valves & Bibbs', 'Thread Tape & Cement'
  ]),
  ...department('HOLIDAY_DECOR', 14, 'Christmas Lights', 'TreePine', [
    'C9 Roof & Ground Lights', 'Mini String Lights'
  ]),
  ...department('HOLIDAY_DECOR', 15, 'Power & Mounting', 'Cable', [
    'Outdoor Extension Cords', 'Ground Stakes', 'Roof Clips & Timers'
  ]),
  ...department('HOLIDAY_DECOR', 16, 'Inflatables & Yard', 'Snowman', ['Airblown LED Inflatables']),
  ...department('HOLIDAY_DECOR', 17, 'Ornaments & Indoor', 'Gift', ['Shatterproof Ornaments']),
  ...department('TOOLS', 18, 'Air Tools & Compressors', 'Wrench', ['Air Compressors']),
  ...department('TOOLS', 19, 'Automotive & Garage', 'Wrench', ['Floor Jacks', 'Jump Starters']),
  ...department('TOOLS', 20, 'Shop Cooling & Ventilation', 'Plug', ['Floor Fans']),
  ...department('TOOLS', 21, 'Paint & Finishing', 'PaintBucket', ['Ratchet Caulk Guns']),
  ...department('TOOLS', 22, 'Woodworking & Clamps', 'Hammer', ['Bar Clamps']),
  ...department('TOOLS', 23, 'Layout & Measuring', 'Construction', ['Measuring Wheels', 'Open-Reel Tapes'])
];
