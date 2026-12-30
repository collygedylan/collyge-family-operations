const keys = ['bought', 'cuttingsRooting', 'rooted', 'dead', 'planted', 'lostPlanted'];
const integer = value => Number.isSafeInteger(value) && value >= 0;

export function funnelCounts(source = {}) {
  return Object.fromEntries(keys.map(key => [key, source[key] ?? 0]));
}

export function funnel(part) {
  const counts = funnelCounts(part);
  const { bought, rooted, dead, planted } = counts;
  const liveGot = Math.max(0, bought + rooted - dead);
  return {
    ...part, ...counts, liveGot, stillNeed: Math.max(0, part.fullGoal - liveGot),
    onHand: Math.max(0, liveGot - planted), plantedLabel: liveGot ? planted + '/' + liveGot : '0',
    seasonLabel: planted + '/' + part.fullGoal
  };
}

export function rollup(parts) {
  const sum = funnelCounts();
  sum.fullGoal = 0;
  for (const part of parts) {
    for (const key of Object.keys(sum)) sum[key] += part[key] ?? 0;
  }
  return funnel(sum);
}

function validate(part) {
  const { bought, rooted, dead, lostPlanted, planted, liveGot } = part;
  if (!Object.values(funnelCounts(part)).every(integer) || !integer(bought + rooted)
    || lostPlanted > dead || dead > bought + rooted || planted > liveGot) {
    throw Error('Check available plants, rooted cuttings and losses in this zone.');
  }
  return part;
}

function capacity(part, action, positive) {
  if (action === 'rooted') return positive ? part.cuttingsRooting : Math.min(part.rooted, part.onHand);
  if (action === 'lostPlanted') return positive ? part.planted : part.lostPlanted;
  if (action === 'dead') return positive ? part.onHand : part.dead - part.lostPlanted;
  if (action === 'planted') return positive ? part.onHand : part.planted;
  if (action === 'bought') return positive ? part.stillNeed : Math.min(part.bought, part.onHand);
  return positive ? Math.max(0, part.stillNeed - part.cuttingsRooting) : part.cuttingsRooting;
}

function revise(part, action, change) {
  const next = { ...part, [action]: part[action] + change };
  if (action === 'rooted') next.cuttingsRooting -= change;
  if (action === 'lostPlanted') {
    next.dead += change;
    next.planted -= change;
  }
  return validate(funnel(next));
}

// Unscoped entries fill the scheduled zones in order. Corrections unwind in reverse.
export function adjustPlants(parts, action, delta, zone) {
  if (!keys.includes(action) || !Number.isSafeInteger(delta) || !delta) throw Error('Enter a nonzero whole number.');
  const result = [...parts];
  const targets = parts.filter(part => !zone || part.zone === zone);
  if (delta < 0) targets.reverse();
  let left = Math.abs(delta);
  for (const part of targets) {
    const surplus = delta > 0 && ['bought', 'cuttingsRooting'].includes(action) && part === targets.at(-1);
    const take = surplus ? left : Math.min(left, capacity(part, action, delta > 0));
    if (take) result[parts.indexOf(part)] = revise(part, action, Math.sign(delta) * take);
    left -= take;
    if (!left) return result;
  }
  throw Error('Insufficient quantity for that change. Check the zone and source count.');
}

export function hydrateParts(plant, saved, metrics) {
  if (!plant || metrics.lotCode) return [];
  let parts = plant.allocations.map(part => validate(funnel({ ...part, ...funnelCounts(saved?.zones?.[part.zone]) })));
  if (saved?.zones) return parts;
  if (metrics.pickedUpQty) parts = adjustPlants(parts, 'bought', metrics.pickedUpQty);
  if (metrics.plantedQty) parts = adjustPlants(parts, 'planted', metrics.plantedQty);
  return parts;
}
