import assert from 'node:assert/strict';
import { conveyor, filterTasks, schedule, updateTask } from '../src/engine/planting-schedule-engine.js';
import * as client from '../src/core/cfo-data-client.js';

export async function checkSchedule(tables) {
  const jobs = schedule(client.getSnapshot());
  assert.deepEqual([new Set(jobs.map(job => job.row.id)).size, jobs.filter(job => job.propagation).length, (await import('../src/views/auger-field-card.js')).protocol.length], [jobs.length, 10, 5]);
  assert.deepEqual([...new Set(filterTasks(jobs, { fast: true }).map(j => j.blockCode))].sort(), ['27.CIT-GH', '27.LS-RD', '27.PH-POOL']);
  for (const [month, text] of [['November', '35–40 PSI'], ['May', '16 irrigation'], ['October', 'citrus']]) assert.equal(jobs.filter(j => j.month === month && j.title.includes(text)).length, 5);
  assert.equal(jobs.filter(job => job.planting).length, 104);
  assert(jobs.every(job => !/tree|orchard|conifer/i.test(job.title)));
  assert(jobs.every(job => job.badge && job.blockCode && job.guide), 'Missing field placement');
  assert.deepEqual(conveyor(jobs).map(({ year, deck, target }) => [deck, target, filterTasks(jobs, { year }).reduce((n, j) => n + (j.plantingGoal ?? 0), 0)]), [[60,5059,5059], [60,5059,0], [60,5059,0], [60,5059,0], [60,5059,0]]);
  const wave = filterTasks(jobs, { year: 2027, season: 'Spring', zone: 'GH_30X84', status: 'Open', plantingType: 'PRODUCTION', phaseStage: 0, plantingMonth: 'Mar – Apr' });
  for (const job of wave) for (const action of [['check', 2], ['done']]) updateTask(job.row.id, ...action);
  assert.throws(() => updateTask(wave[0].row.id, 'check', 2), { message: 'Reopen this job first.' });
  assert.equal(conveyor(schedule(client.getSnapshot()))[4].total, 190);
  updateTask('PLAN_2028_PROP_B', 'cuttings', '123');
  await client.syncNow();
  const saved = Object.fromEntries(schedule(tables).map(job => [job.row.id, job]));
  assert(wave.every(job => saved[job.row.id].status === 'Done' && saved[job.row.id].checks[2]) && saved.PLAN_2028_PROP_B.cuttings === '123');
  for (const job of wave) updateTask(job.row.id, 'reopen');
  await client.syncNow();
  assert.equal(conveyor(schedule(tables))[4].total, 0);
}
