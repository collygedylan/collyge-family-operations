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
    'Map the 875 Wave-1 starter target, including 45 figs. Confirm availability and print row labels.',
    'Mark greenhouse lanes and separate the 27.BR fruit blocks from the November tree wave.'
  ], 'Set up the propagation register by cultivar. Flag purchase-only stock and order mist bench supplies.',
    ['Collect separate soil samples by block. Record soil pH and lab recommendations.', 'Stake 10-ft berry alleys and 12-ft fig alleys. Mark trellis ends and water connections.']],
  ['Cover the greenhouse and set berries', [
    'Re-skin the Gothic greenhouse with 6-mil poly. Commission the mist bench and check drainage.',
    'Compare kit receipts with costs before releasing the first nursery order.'
  ], 'Target 500 starters. Tag 100 blueberries, 300 blackberries and 100 raspberries as planted.',
    'Mark eligible mother plants. Reserve 275 of the blackberry spaces for purchased-only stock and 25 for eligible cultivars.',
    ['Build the 4-ft blueberry berms and lay twin drip lines over 5″ pine bark.', 'Set trellis end braces. String blackberry wires at 24″, 42″ and 60″ and fit removable raspberry T-bars.']],
  ['Finish trellises and tag vines', 'Reconcile the nursery invoice and price the next Wood Shop batch from actual labor.',
    ['Target 330 more starters. Tag 40 bunch grapes, 20 muscadines, 60 elderberries and 170 Juliet cherries.',
      'Pot and tag 40 citrus under cover. Enter actual pickups and planting sessions separately.'],
    'Label grape mother vines. Keep purchased muscadines separate from the winter cutting list.',
    ['Install 42″ and 66″ grape wires and a single 66″ muscadine wire.', 'Flush laterals. Check both drippers at each vine and the citrus pot stakes.']],
  ['Complete the starter planting', 'Fund entrance beds from available cash. Book the blower truck by bed length.',
    ['Set 15 Celeste, 15 Chicago Hardy and 15 Brown Turkey figs. Reconcile the 875 starter target against actual counts.',
      'Stage landscape separately. Tag the 1,350 LF roadside bed, 260 LF house bed and 130 LF hub bed by tier.'],
    'Count surviving mother plants. Recalculate cutting and liner targets before taking material.',
    'Apply 4.5″ fig rings and test micro-sprayers. Blow 3″ dark bark on 27.LS-RD, 27.LS-HSE and 27.LS-HUB, then pin the drip lines.'],
  ['Start the first mist batches', 'Cost liners, tags and bench space. Reserve money for the gate and fence.',
    'Finish the Phase 2 beds along the 860 LF driveway and 200 LF greenhouse frontage. Record actual quantities by tag.',
    ['Take eligible blueberry and citrus cuttings. Label trays by date and mother plant.',
      'Start eligible blackberry cuttings only. Record the number stuck and keep separate counts for rooted liners.'],
    'Cover 27.LS-DRV and 27.LS-GH with 3″ dark bark. Test drip flow at the far end of each bed.'],
  ['Count roots and repeat cuttings', 'Compare spring sales, nursery bills and propagation costs. Confirm the summer build budget.',
    'Reconcile missing or unreadable berry tags. Count field losses before ordering replacements.',
    ['Repeat blueberry, citrus and eligible blackberry cuttings only for remaining gaps. Count rooted trays separately.',
      'Reserve eligible landscape divisions and cuttings for 106 shop and fence spaces. Label by destination.'],
    'Check berm moisture and cane ties. Repair pinched drip lines and keep the conifer lanes mowable.'],
  ['Tip-layer Jewel', 'Collect bids for the gate, 860 LF frontage run, solar opener and driveway lighting.',
    'Map gaps by row and tag the parent canes used for layering.',
    'Tip-layer Jewel Black Raspberry. Date each tip and leave it linked to its mother until rooted.',
    'Check heat stress, emitters and mulch gaps. Review the fertilizer cutoff on each crop card.'],
  ['Build the entrance', ['Complete 860 LF of fence and install the 24-ft solar gate.', 'Set driveway bollards, check dusk operation and reconcile hardware receipts.'],
    'Check gate clearance against tagged beds. Mark the September sprinkler zones.',
    'Pot up rooted cuttings by cultivar. Record viable counts for the 2028 fill plan.',
    'Protect drip crossings at gates and inspect fence-side beds for dry spots.'],
  ['Commission yard water', 'Install the 46-head yard sprinkler system. Record costs separately from field drip.',
    'Stake 27.CT-NW1 at 8 × 6 ft. Confirm space for 800 trees and access at row ends.',
    'Inspect Jewel roots and flag raspberry suckers for October. Count hardened liners.',
    'Run sprinkler zones sequentially and correct dry areas. Keep yard watering separate from nursery mist.'],
  ['Prepare the northwest wave', 'Confirm the 800-tree delivery, mulcher availability and pickup costs.',
    'Lay out 27.CT-NW1 tags for 400 Murray, 240 Blue Ice and 160 Green Giant trees.',
    'Dig eligible raspberry suckers, pot them by mother row and log the viable starts.',
    'Stage the November mulch once. Lay out 4,800 LF of conifer poly, flush lines and check 1 GPH emitters.'],
  ['Plant Wave 1', 'Reconcile the tree invoice against received counts. Open holiday kit orders within shop capacity.',
    'Plant and tag 800 conifers in 27.CT-NW1. Record actual quantities in Planting Jobs and the cultivar cards.',
    'Move citrus under cover and inventory rooted trays before winter.',
    'Use the October allocation for rings or strips. Check each root ball and protect exposed irrigation.'],
  ['Take dormant grape cuttings', 'Close the year by separating kit margin, farm expenses and cash available for the orchard.',
    'Audit 2027 tags, missing plants and the 355-tree orchard reservation.',
    'Take dormant hardwood grape cuttings from eligible vines. Label bundles by cultivar and date.',
    'Inspect trellis tension and storm damage. Check winter drainage and the greenhouse cover.']
];

const expansion = [
  ['Fund the southeast expansion', 'Close winter kit orders. Confirm the southeast fence quote and supplier dates for 355 orchard trees.',
    'Mark the 28.OR orchard blocks and check 16-ft alleys against the exclusion boundary.',
    'Sort the 904 propagated starts target into 798 production and 106 landscape spaces. Count live roots before reserving purchased fill-ins.',
    'Request utility marks before digging. Test orchard soil pH and check the sprayer supply.'],
  ['Finish the fence and start the orchard', ['Complete the southeast 660 LF fence extension.', 'Reserve 60 gal of matte-black stain. Check surface readiness and schedule application.'],
    ['Plant 140 apples and 70 pears in the southeast orchard. Tag cultivar and planting date.',
      'Set 720 propagated starts in open spaces. Target 300 blueberries, 220 eligible blackberries and 200 raspberries.',
      'Buy and tag the 50 remaining patented or purchase-only blackberries after counting occupied spaces.'],
    'Release hardened liners by tray and cultivar. Keep failed liners out of the planted count.',
    'Apply 3.5″ hardwood orchard rings. Check blueberry berms, cane strips and trellis anchors before filling gaps.'],
  ['Complete 355 orchard spaces', 'Apply matte-black stain when the fence is ready. Reconcile actual gallons and labor.',
    ['Set 110 peaches and 35 mixed stone fruit to finish the orchard. Check all 355 tree tags.',
      'Plant 58 propagated grapes and pot 20 propagated citrus. Fill 20 muscadine and 10 cherry spaces with purchased stock.'],
    'Reconcile the 798 production starts and 80 purchased fill-ins. Recalculate replacements from actual survival.',
    'Check orchard micro-sprayers and bare graft gaps. Tie the new vines and restore mulch and drip coverage.'],
  ['Plant the shop and fence borders', 'Confirm roof scopes and sequence the white and black roof work around farm traffic.',
    'Tag 27.LS-SHOP and 27.LS-FNC. Target 106 propagated landscape starts plus 136 purchased plants across the two beds.',
    'Close the 904-start plan. Record rooted divisions separately from fixed purchases and flag remaining shortages.',
    'Blow 3″ dark shredded bark across the 120 LF shop and 410 LF fence beds. Check surface drip.'],
  ['Open berry sales', 'Start the first commercial berry sales as fruit ripens. Log pounds, receipts and picking time.',
    'Mark picking lanes and audit cultivar tags against the harvest list.',
    'Take replacement blueberry and citrus cuttings where permitted. Label May batches.',
    'Check both blueberry lines, keep mulch off crowns and clear access to the stand.'],
  ['Track the first berry margin', 'Reconcile berry cash flow after picking labor, packaging and spoilage. Release funded roof work.',
    'Tag harvest lots by cultivar and record yield from each picking pass.',
    'Count rooted May trays. Repeat eligible blackberry cuttings for confirmed losses.',
    'Train canes to the wires, inspect raspberry cross-arms and check the first tree wave for shaping.'],
  ['Close the exterior work', 'Inspect white and black roofs. Reconcile invoices by building.',
    'Mark heat losses in the new orchard and review missing labels.',
    'Tip-layer Jewel only for replacement demand. Label the destination row.',
    'Review crop-specific feed cutoffs. Check pressure at the last orchard sprayer.'],
  ['Reserve Wave 2', 'Confirm the 450-tree northwest and 350-tree southeast deliveries within the season’s cash balance.',
    'Mark 28.CT-NW2 and 28.CT-SE1 boundaries and turning space.',
    'Count viable liners and harden summer batches. Reconcile cuttings still under mist.',
    'Check the fence, gate and bollards. Flag damaged irrigation crossings before mowing.'],
  ['Stake both tree blocks', 'Book tree transport and price both mulch coverage options.',
    'Prepare 450 tags for 28.CT-NW2 and 350 for 28.CT-SE1. Check row lengths at 6-ft spacing.',
    'Inspect layered tips and mark eligible raspberry suckers.',
    'Confirm 8-ft alley access and inspect fall connections at both blocks.'],
  ['Stage two delivery lanes', 'Confirm the Wave-2 order against the cash ledger and tag stock.',
    'Bundle tags by block and cultivar. Mark the handoff point for each trailer load.',
    'Lift rooted suckers and separate established tip layers. Label winter trays.',
    'Stage the November mulch once. Split 4,800 LF of poly into 2,700 LF northwest and 2,100 LF southeast.'],
  ['Plant Wave 2', 'Record freight and labor separately for the two blocks.',
    'Plant and tag 800 trees. Set 450 in 28.CT-NW2 and 350 in 28.CT-SE1 for a cumulative target of 1,600.',
    'Move citrus under cover and audit remaining liners.',
    'Apply the staged mulch. Test both blocks for uniform drip and review winterization.'],
  ['Close the orchard year', 'Review berry margin and the pool build budget before committing winter lumber orders.',
    'Count orchard survivors and compare both tree waves with their tag lists.',
    'Take labeled dormant grape cuttings only for open positions.',
    'Drain exposed lines, inspect braces and record remaining mulch stock by wood type.']
];

// The final three years share seasonal nursery and field-care windows.
const seasonal = [
  ['Reconcile liner stock with winter losses and purchase-only varieties.', 'Review pH reports, row access and winter damage.'],
  ['Check dormant cutting bundles. Label the mist bench by cultivar.', 'Inspect trellis braces and remove damaged ties before growth resumes.'],
  ['Count rooted grapes and surviving raspberry starts before planning replacements.', 'Flush filters and reconnect one drip zone at a time. Check orchard sprayers.'],
  ['Compare nursery counts to open positions and reserve mother plants.', 'Check bark depth and mark thin areas. Keep trunk flares clear.'],
  ['Start eligible blueberry and citrus cuttings for documented gaps.', 'Check berm moisture and surface lines during early berry picking.'],
  ['Review May rooting and take eligible blackberry cuttings only as needed.', 'Check tree leaders, shape established rows and flag leaning trellis posts.'],
  ['Tip-layer Jewel for open positions and label the mother cane.', 'Review nitrogen cutoffs, heat stress and end-of-line pressure.'],
  ['Count viable rooted material by cultivar and begin hardening batches.', 'Inspect row access, valve boxes and gate clearance before fall deliveries.'],
  ['Mark rooted layers and eligible suckers for the fall lift.', 'Check the next block at 8 × 6 ft and keep delivery headlands open.'],
  ['Lift eligible raspberry suckers and pot viable starts for winter.', 'Stage the November mulch once and test 4,800 LF of poly with 1 GPH emitters.'],
  ['Protect the mist bench and move citrus indoors.', 'Apply the staged volume using rings or strips. Water in and check the new tags.'],
  ['Take dormant hardwood grape cuttings for approved replacement rows.', 'Inspect anchors, isolate exposed irrigation and record winter repairs.']
];
const terrace = [
  ['Price the sunken hangout', 'Confirm 27.PH-POOL funding, site review and utility locations.', 'Map the 27.LS-POOL perimeter outside equipment access.'],
  ['Reserve the lumber', 'Confirm the lumber-wall plan, drainage scope and delivery sequence.', 'Mark staging lanes clear of orchard and conifer tags.'],
  ['Start the terrace build', 'Schedule site work and drainage for the sunken pool hangout.', 'Check access to the house, greenhouse and berry rows during construction.'],
  ['Finish the timber perimeter', 'Finish the lumber walls and check drainage and access before planting.', 'Plant and tag 194 in 27.LS-POOL by tier. Cover 270 LF with 3″ dark bark and pin the drip line.'],
  ['Inspect the pool rim', 'Close the landscape delivery and blower-truck invoices.', 'Walk the 270 LF perimeter and replace missing tags.'],
  ['Reopen summer access', 'Reconcile pool build costs with the original allowance and record berry receipts.', 'Audit terrace tags after settling and check Wave 1 tree heights.'],
  ['Plan the holiday grid', 'Map the full solar holiday grid across the frontage and buildings.', 'Mark tree and berry lanes that must stay free of lighting runs.'],
  ['Install solar stations', 'Check panels and micro-stations against the lighting order.', 'Map the Wave-3 boundary and inventory 800 tag blanks.'],
  ['Test holiday circuits', 'Test dusk operation at the gate and all holiday stations.', 'Stake 29.CT-SE2 and label row starts.'],
  ['Stage the southeast wave', 'Confirm delivery and test lighting schedules for each holiday.', 'Sort Wave-3 tags into 400 Murray, 240 Blue Ice and 160 Green Giant.'],
  ['Plant Wave 3', 'Bring the full solar holiday grid online and record remaining costs.', 'Plant and tag 800 in 29.CT-SE2. Audit the cumulative target of 2,400.'],
  ['Review three tree waves', 'Reconcile holiday kit sales and fund the 2030 pilot.', 'Measure the oldest Murray Leylands and flag candidates for next season.']
];
const pilot = [
  ['Budget the pilot', 'Set a Choose-&-Cut pilot budget and track shop orders against it.', 'Review 27.CT-NW1 Murray growth records and tag gaps.'],
  ['Review visitor access', 'Plan parking and a check-in point away from field equipment.', 'Walk the visitor route and flag rows to exclude.'],
  ['Prepare the stand', 'Cost wrapping supplies and test the sale log.', 'Match surviving trees to tags across the first three waves.'],
  ['Mark potential sale trees', 'Draft price bands from actual growing and handling costs.', 'Grade Murray Leylands by height and shape. Keep unready trees in production.'],
  ['Track berry income', 'Record berry income and earmark Wave-4 purchase funds.', 'Verify picking tags and mark the customer route through the stand.'],
  ['Measure the pilot crop', 'Estimate available appointment slots from the current grade count.', 'Recheck leaders and update sale candidates after shaping.'],
  ['Plan timed visits', 'Draft appointment and pickup instructions. Review staffing.', 'Separate pilot tags from stock reserved for 2031.'],
  ['Confirm Wave 4', 'Reserve 800 conifers and reconcile supply costs.', 'Map 30.CT-SE3 and prepare its row labels.'],
  ['Count marketable trees', 'Set the pilot booking limit from the verified sale list.', 'Walk 27.CT-NW1 and identify only ready Murray Leylands.'],
  ['Open pilot bookings', 'Test checkout and confirm visitor slots against tagged supply.', 'Stage 800 Wave-4 tags and mark the pilot rows separately.'],
  ['Plant Wave 4 and open the pilot', 'Soft-launch Choose-&-Cut by appointment on ready 27.CT-NW1 Murray Leylands.', 'Plant and tag 800 in 30.CT-SE3. Record pilot cuts separately from the 3,200 cumulative planting target.'],
  ['Reconcile pilot sales', 'Compare receipts and labor per tree. Close bookings when tagged supply is sold.', 'Mark cut stumps and carry remaining sale tags into the 2031 inventory.']
];
const rotation = [
  ['Set the annual rotation', 'Review the pilot margin and plan the first full 800-tree annual Choose-&-Cut rotation.', 'Reconcile 27.CT-NW1 survivors and subtract pilot cuts before forecasting sales.'],
  ['Plan staffing', 'Cost sales-day help and tree handling supplies.', 'Count readable tags in the oldest blocks and replace damaged markers.'],
  ['Map the harvest route', 'Review check-in, parking and loading areas.', 'Flag ready and reserve rows separately. Keep young blocks out of the sale route.'],
  ['Grade the first rotation', 'Compare current grades with the 800-tree target before advertising.', 'Record height and shape by tag. Retain immature trees for a later year.'],
  ['Fund Wave 5', 'Reconcile farm stand income and reserve the final southeast order.', 'Audit berry and orchard production tags against picking logs.'],
  ['Confirm marketable stock', 'Update expected revenue by price band and handling cost.', 'Recheck all proposed sale trees after shaping.'],
  ['Prepare the booking calendar', 'Set appointment limits from verified inventory and staffing.', 'Mark sale lanes and check the reserve list for duplicate tags.'],
  ['Reserve the last wave', 'Confirm the final 800-tree delivery, tag stock and trucking.', 'Mark 31.CT-SE4 boundaries and row ends.'],
  ['Publish available grades', 'Open bookings only for verified trees and record deposits separately.', 'Count the sale tags and compare the total with the rotation target.'],
  ['Stage harvest and planting', 'Check wrapping stock, receipts and pickup instructions.', 'Bundle the 800 Wave-5 tags separately from harvest tags.'],
  ['Plant Wave 5 and start full sales', 'Open the first full Choose-&-Cut season. Target 800 annually, limited to marketable stock.', 'Plant and tag 800 in 31.CT-SE4. Reconcile 4,000 cumulative plantings separately from harvests.'],
  ['Close the first rotation', 'Reconcile Choose-&-Cut receipts and actual sales against the 800-tree target.', 'Match each cut to a tag, mark vacant spaces and prepare the next replant list.']
];


// Planned quantities only. An omitted count uses the complete block.
// Within the grape block, spacing distinguishes bunch grapes from muscadines.
const coverage = {
  '2027-02': [['27.BR-BLU', 100], ['27.BR-BLK', 300], ['27.BR-RSP', 100]],
  '2027-03': [['27.BR-GRP', 40, 8], ['27.BR-GRP', 20, 16], ['27.BR-ELD'], ['27.CH-Z2', 170], ['27.CIT-GH', 40]],
  '2027-04': [['27.BR-FIG'], ['27.LS-RD'], ['27.LS-HSE'], ['27.LS-HUB']],
  '2027-05': [['27.LS-DRV'], ['27.LS-GH']],
  '2027-11': [['27.CT-NW1']],
  '2028-02': [['28.OR-APL'], ['28.OR-PER'], ['27.BR-BLU', 300], ['27.BR-BLK', 270], ['27.BR-RSP', 200]],
  '2028-03': [['28.OR-PCH'], ['28.OR-STN'], ['27.BR-GRP', 58, 8], ['27.BR-GRP', 20, 16], ['27.CH-Z2', 10], ['27.CIT-GH', 20]],
  '2028-04': [['27.LS-SHOP'], ['27.LS-FNC']],
  '2028-11': [['28.CT-NW2'], ['28.CT-SE1']],
  '2029-04': [['27.LS-POOL']],
  '2029-11': [['29.CT-SE2']],
  '2030-11': [['30.CT-SE3']],
  '2031-11': [['31.CT-SE4']]
};

function plannedMulch() {
  const rows = listCanonicalFarmRows();
  const { byBlock } = summarizeMulchByBlockAndPhase(rows);
  const orders = {};
  for (const [month, batches] of Object.entries(coverage)) {
    const order = {};
    for (const [code, count, spacing] of batches) {
      const match = rows.find(row => row.blockCode === code && (!spacing || row.inRowSpacingFt === spacing));
      const block = byBlock[code];
      if (block.ringCuFt !== block.stripCuFt) {
        order['3.5′ rings'] = (order['3.5′ rings'] ?? 0) + block.ringCuFt;
        order['3′ strips'] = (order['3′ strips'] ?? 0) + block.stripCuFt;
        continue;
      }
      const wood = match.mulchWoodType;
      const amount = count ? count * match.mulchVol.perPlantCuFt : block.maxGoalCuFt;
      order[wood] = (order[wood] ?? 0) + amount;
    }
    orders[month] = order;
  }
  return orders;
}

function makeMonth(year, index, entry, orders) {
  const id = year + '-' + String(index + 1).padStart(2, '0');
  const [title, ...actions] = entry.length === 3 ? [...entry, ...seasonal[index]] : entry;
  const groups = categories.map(([key, label], position) => {
    const tasks = [actions[position]].flat().map((text, step) => ({ id: id + '-' + key + '-' + (step + 1), text }));
    return { label, tasks };
  });
  const staging = index === 9;
  const mulch = orders[staging ? year + '-11' : id];
  return { id, name: months[index], title, groups, mulch, staging };
}

function buildRoadmap() {
  const orders = plannedMulch();
  const plans = { 2027: launch, 2028: expansion, 2029: terrace, 2030: pilot, 2031: rotation };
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
