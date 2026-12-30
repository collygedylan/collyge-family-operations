import { getSnapshot, upsertRow } from './cfo-data-client.js';
import { readFarmSetting } from './block-owner-resolver.js';
import { listCanonicalFarmRows } from '../engine/canonical-farm-row.js';
import { summarizeMulchByBlockAndPhase } from './mulch-calculator-engine.js';

const setting = 'cfo_monthly_roadmap_done_json';
const months = 'January February March April May June July August September October November December'.split(' ');
const categories = [
  ['build', '🏗️ Build & Cash'], ['plant', '🌱 Plant & Tag'], ['prop', '✂️ Cuttings & Prop'], ['care', '🪵 Mulch & Care']
];

// Month title, then actions in category order. Append new steps within a category to preserve saved IDs.
const launch = [
  ['Open the Wood Shop', [
    'Call 811 and confirm utility marks before laying out holes, trenches or posts.',
    'Open the Wood Shop. Cost the first kits, photograph samples and list only what can ship.',
    'Set a January cash limit. Reserve material and shipping costs before funding farm purchases.'
  ], [
    'Map 81 field rows, 190 citrus pots and three flowerbeds. Confirm availability and print row labels.',
    'Prioritize Block 1 and the three flowerbeds.'
  ], 'Set up the propagation register by cultivar. Flag purchase-only stock and order mist bench supplies.',
    ['Collect separate soil samples by block. Record soil pH and lab recommendations.', 'Stake 9, 9.5 and 10 ft centers by block. Mark trellis ends and water connections.']],
  ['Cover the greenhouse and set berries', [
    'Re-skin the Gothic greenhouse with 6-mil poly. Commission the mist bench and check drainage.',
    'Compare kit receipts with costs before releasing the first nursery order.'
  ], 'Plant and tag delivered blueberries, blackberries and raspberries. Record actual counts toward the field goals.',
    'Mark eligible mother plants. Separate purchase-only blackberries from cultivars approved for propagation.',
    ['Build the 30″ blueberry beds and lay twin drip lines over 5″ pine bark.', 'Set trellis end braces. String blackberry wires at 24″, 42″ and 60″ and fit removable raspberry T-bars.']],
  ['Finish trellises and tag vines', 'Reconcile the nursery invoice and price the next Wood Shop batch from actual labor.',
    ['Plant and tag delivered bunch grapes, muscadines, elderberries and Juliet cherries by row.',
      'Pot and tag delivered citrus under cover. Enter actual pickups and planting sessions separately.'],
    'Label grape mother vines. Keep purchased muscadines separate from the winter cutting list.',
    ['Install 42″ and 66″ grape wires and a single 66″ muscadine wire.', 'Flush laterals. Check both drippers at each vine and the citrus pot stakes.']],
  ['Complete the starter planting', 'Fund entrance beds from available cash. Book the blower truck by bed length.',
    ['Plant and tag the 58 figs by cultivar. Reconcile the 5,059 plant target against actual counts.',
      'Stage landscape separately. Tag the 679 ft north, 913 ft SE and 364 ft driveway beds by tier.'],
    'Count surviving mother plants. Recalculate cutting and liner targets before taking material.',
    'Check fig beds and test all flowerbed risers.'],
  ['Start the first mist batches', 'Cost liners, tags and bench space. Reserve money for the gate and fence.',
    'Finish the three landscape beds. Record actual quantities by tag.',
    ['Take eligible blueberry and citrus cuttings. Label trays by date and mother plant.',
      'Start eligible blackberry cuttings only. Record the number stuck and keep separate counts for rooted liners.'],
    'Check pressure at the last riser of each bed.'],
  ['Count roots and repeat cuttings', 'Compare spring sales, nursery bills and propagation costs. Confirm the summer build budget.',
    'Reconcile missing or unreadable berry tags. Count field losses before ordering replacements.',
    ['Repeat blueberry, citrus and eligible blackberry cuttings only for remaining gaps. Count rooted trays separately.',
      'Reserve eligible landscape divisions and cuttings for the three flowerbeds. Label by destination.'],
    'Check berm moisture and cane ties. Repair pinched drip lines and keep the grass lanes mowable.'],
  ['Tip-layer Jewel', 'Collect bids for the gate, 860 LF frontage run, solar opener and driveway lighting.',
    'Map gaps by row and tag the parent canes used for layering.',
    'Tip-layer Jewel Black Raspberry. Date each tip and leave it linked to its mother until rooted.',
    'Check heat stress, emitters and mulch gaps. Review the fertilizer cutoff on each crop card.'],
  ['Build the entrance', ['Complete 860 LF of fence and install the 24-ft solar gate.', 'Set driveway bollards, check dusk operation and reconcile hardware receipts.'],
    'Check gate clearance against tagged beds. Mark the September sprinkler zones.',
    'Pot up rooted cuttings by cultivar. Record viable counts for the 2028 fill plan.',
    'Protect drip crossings at gates and inspect fence-side beds for dry spots.'],
  ['Commission yard water', 'Install the 46-head yard sprinkler system. Record costs separately from field drip.',
    'Check the 14 ft turnarounds and the 18 ft east fence setback.',
    'Inspect Jewel roots and flag raspberry suckers for October. Count hardened liners.',
    'Run sprinkler zones sequentially and correct dry areas. Keep yard watering separate from nursery mist.'],
  ['Prepare fall supplies', 'Check nursery receipts and pickup costs.',
    'Replace damaged field tags by variety.',
    'Dig eligible raspberry suckers, pot them by mother row and log the viable starts.',
    'Flush lines and check risers before winter.'],
  ['Review staged plants', 'Match invoices to pickups. Open holiday kit orders within shop capacity.',
    'Record remaining purchases, planted quantities and losses.',
    'Move citrus under cover and inventory rooted trays before winter.',
    'Check root balls and protect exposed irrigation.'],
  ['Take dormant grape cuttings', 'Close the year by separating kit margin, farm expenses and cash available for replacements.',
    'Audit tags and missing plants before ordering replacements.',
    'Take dormant hardwood grape cuttings from eligible vines. Label bundles by cultivar and date.',
    'Inspect trellis tension and storm damage. Check winter drainage and the greenhouse cover.']
];

const expansion = [
  ['Fund the southeast fence', 'Close winter kit orders. Confirm the fence quote.',
    'Check the southeast bed against the fence boundary.',
    'Count rooted starts against vacancies by cultivar.',
    'Request utility marks before digging. Test soil pH and check risers.'],
  ['Finish the fence and audit beds', ['Complete the southeast 660 LF fence extension.', 'Reserve 60 gal of matte-black stain. Check surface readiness and schedule application.'],
    ['Confirm openings in Block 2 by row.',
      'Plant out hardened blueberry, blackberry and raspberry starts only in confirmed openings.',
      'Buy and tag patented fill-ins only for remaining purchase-only spaces.'],
    'Release hardened liners by tray and cultivar. Keep failed liners out of the planted count.',
    'Check framed beds, cane strips and trellis anchors.'],
  ['Check spring openings', 'Apply matte-black stain when the fence is ready. Reconcile actual gallons and labor.',
    ['Audit bush fruit tags and mark losses.',
      'Plant out rooted grape starts and pot propagated citrus where space allows. Check muscadine, elderberry and cherry gaps against purchase orders.'],
    'Reconcile planted starts separately from purchased fill-ins. Hold excess liners in the nursery until a matching space opens.',
    'Tie new vines and restore mulch and drip coverage.'],
  ['Inspect landscape borders', 'Confirm roof scopes and sequence the white and black roof work around farm traffic.',
    'Check roadside bed tags and fill recorded gaps by tier.',
    'Match planted quantities to the remaining goal.',
    'Check riser coverage on all three beds.'],
  ['Open berry sales', 'Start the first commercial berry sales as fruit ripens. Log pounds, receipts and picking time.',
    'Mark picking lanes and audit cultivar tags against the harvest list.',
    'Take replacement blueberry and citrus cuttings where permitted. Label May batches.',
    'Check both blueberry lines, keep mulch off crowns and clear access to the stand.'],
  ['Track the first berry margin', 'Reconcile berry cash flow after picking labor, packaging and spoilage. Release funded roof work.',
    'Tag harvest lots by cultivar and record yield from each picking pass.',
    'Count rooted May trays. Repeat eligible blackberry cuttings for confirmed losses.',
    'Train canes to the wires and inspect raspberry cross-arms.'],
  ['Close the exterior work', 'Inspect white and black roofs. Reconcile invoices by building.',
    'Mark heat losses in the bush fruits and review missing labels.',
    'Tip-layer Jewel only for replacement demand. Label the destination row.',
    'Review crop-specific feed cutoffs. Check pressure at the last riser.'],
  ['Check replacement needs', 'Price remaining gaps by variety.',
    'Inspect turning space at the field boundary.',
    'Count viable liners and harden summer batches. Reconcile cuttings still under mist.',
    'Check the fence, gate and bollards. Flag damaged irrigation crossings before mowing.'],
  ['Check row access', 'Price mulch for thin areas.',
    'Verify the 81 row labels against the Drive diagram.',
    'Inspect layered tips and mark eligible raspberry suckers.',
    'Check board-to-board lane widths.'],
  ['Stage two delivery lanes', 'Confirm the fall order against the cash ledger and tag stock.',
    'Bundle tags by block and cultivar. Mark the handoff point for each trailer load.',
    'Lift rooted suckers and separate established tip layers. Label winter trays.',
    'Inspect mainline connections and exposed PVC.'],
  ['Audit deliveries', 'Record freight and labor separately for the two blocks.',
    'Record any fall replacements against existing goals.',
    'Move citrus under cover and audit remaining liners.',
    'Apply the staged mulch. Test both blocks for uniform drip and review winterization.'],
  ['Close the field year', 'Review berry margin and the pool build budget before committing winter lumber orders.',
    'Compare survivors and losses with the field tags.',
    'Take labeled dormant grape cuttings only for open positions.',
    'Drain exposed lines, inspect braces and record remaining mulch stock by wood type.']
];

// The final three years share seasonal nursery and field-care windows.
const seasonal = [
  ['Reconcile liner stock with winter losses and purchase-only varieties.', 'Review pH reports, row access and winter damage.'],
  ['Check dormant cutting bundles. Label the mist bench by cultivar.', 'Inspect trellis braces and remove damaged ties before growth resumes.'],
  ['Count rooted grapes and surviving raspberry starts before planning replacements.', 'Flush filters and reconnect one drip zone at a time. Check risers.'],
  ['Compare nursery counts to open positions and reserve mother plants.', 'Check bark depth and mark thin areas. Keep trunk flares clear.'],
  ['Start eligible blueberry and citrus cuttings for documented gaps.', 'Check berm moisture and surface lines during early berry picking.'],
  ['Review May rooting and take eligible blackberry cuttings only as needed.', 'Inspect fruiting wood and flag leaning trellis posts.'],
  ['Tip-layer Jewel for open positions and label the mother cane.', 'Review nitrogen cutoffs, heat stress and end-of-line pressure.'],
  ['Count viable rooted material by cultivar and begin hardening batches.', 'Inspect row access, valve boxes and gate clearance before fall deliveries.'],
  ['Mark rooted layers and eligible suckers for the fall lift.', 'Check all row ends and keep delivery headlands open.'],
  ['Lift eligible raspberry suckers and pot viable starts for winter.', 'Test riser flow and stage mulch.'],
  ['Protect the mist bench and move citrus indoors.', 'Apply the staged volume using rings or strips. Water in and check the new tags.'],
  ['Take dormant hardwood grape cuttings for approved replacement rows.', 'Inspect anchors, isolate exposed irrigation and record winter repairs.']
];
const terrace = [
  ['Price the sunken hangout', 'Confirm 27.PH-POOL funding, site review and utility locations.', 'Map the pool perimeter outside equipment access.'],
  ['Reserve the lumber', 'Confirm the lumber-wall plan, drainage scope and delivery sequence.', 'Mark staging lanes clear of field tags.'],
  ['Start the terrace build', 'Schedule site work and drainage for the sunken pool hangout.', 'Check access to the house, greenhouse and berry rows during construction.'],
  ['Finish the timber perimeter', 'Finish the lumber walls and check drainage and access before planting.', 'Keep access clear of plantings.'],
  ['Inspect the pool rim', 'Close the landscape delivery and blower-truck invoices.', 'Walk the 270 LF perimeter and replace missing tags.'],
  ['Reopen summer access', 'Reconcile pool build costs with the original allowance and record berry receipts.', 'Inspect access to berry rows.'],
  ['Plan the holiday grid', 'Map the full solar holiday grid across the frontage and buildings.', 'Mark planting lanes that must stay free of lighting runs.'],
  ['Install solar stations', 'Check panels and micro-stations against the lighting order.', 'Inventory spare tags.'],
  ['Test holiday circuits', 'Test dusk operation at the gate and all holiday stations.', 'Check row markers.'],
  ['Check the southeast beds', 'Confirm delivery and test lighting schedules for each holiday.', 'Inspect the three tiers.'],
  ['Check dormant beds', 'Bring the full solar holiday grid online and record remaining costs.', 'Reconcile field losses.'],
  ['Review the year', 'Reconcile holiday kit sales.', 'Recheck cultivar balances.']
];

const maintenance = seasonal.map((_, index) => [
  months[index] + ' · Field maintenance',
  'Reconcile receipts, labor and upcoming orders with available funds.',
  'Review the Drive map, update losses and fill only recorded openings.'
]);

const coverage = {
  '2027-02': ['27.BR-BLU', '27.BR-BLK', '27.BR-RSP'],
  '2027-03': ['27.BR-GRP', '27.BR-ELD', '27.CH-Z2', '27.CIT-GH', '27.BR-HON', '27.BR-CHK'],
  '2027-04': ['27.BR-FIG', '27.LS-RD']
};

function plannedMulch() {
  const { byBlock } = summarizeMulchByBlockAndPhase(listCanonicalFarmRows());
  const orders = {};
  for (const [month, codes] of Object.entries(coverage)) {
    const sum = field => codes.reduce((total, code) => total + byBlock[code][field], 0);
    const items = codes.map(code => [code, byBlock[code].maxGoalCuFt]);
    orders[month] = { items, options: false, total: sum('maxGoalCuFt') };
  }
  return orders;
}

function makeMonth(year, index, entry, orders) {
  const id = year + '-' + String(index + 1).padStart(2, '0');
  const [title, ...actions] = entry.length === 3 ? [...entry, ...seasonal[index]] : entry;
  const groups = categories.map(([key, label], position) => {
    const tasks = [actions[position]].flat().map((text, step) => ({ id: 'survey-' + id + '-' + key + '-' + (step + 1), text }));
    return { label, tasks };
  });
  const staging = index === 9;
  const mulch = orders[staging ? year + '-11' : id];
  const prior = { '2028-02': '2027-02', '2028-03': '2027-03' }[id];
  const fillCapacity = orders[prior]?.total;
  return { id, name: months[index], title, groups, mulch, staging, fillCapacity };
}

function buildRoadmap() {
  const orders = plannedMulch();
  const plans = { 2027: launch, 2028: expansion, 2029: terrace, 2030: maintenance, 2031: maintenance };
  return Object.fromEntries(Object.entries(plans).map(([year, entries]) => [
    year, entries.map((entry, index) => makeMonth(year, index, entry, orders))
  ]));
}

export const monthlyRoadmap = buildRoadmap();
const taskIds = new Set(Object.values(monthlyRoadmap).flat().flatMap(month => month.groups)
  .flatMap(group => group.tasks).map(task => task.id));

export function roadmapDone(snapshot) {
  if (!snapshot) throw new Error('Open a family session to update the plan.');
  const done = readFarmSetting(snapshot, setting, {});
  if (!done || typeof done !== 'object' || Array.isArray(done) || Object.values(done).some(value => typeof value !== 'boolean')) {
    throw new Error('Check the saved monthly plan in App Settings before continuing.');
  }
  return done;
}

export function setRoadmapTask(id, checked) {
  if (!taskIds.has(id) || typeof checked !== 'boolean') throw new Error('Invalid monthly task.');
  const next = { ...roadmapDone(getSnapshot()) };
  if (checked) next[id] = true;
  else delete next[id];
  const value = JSON.stringify(next);
  if (value.length > 49000) throw new Error('Monthly plan exceeds the settings limit.');
  return upsertRow('App_Settings', { key: setting, value });
}
