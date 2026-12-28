// @ts-check
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

/** @param {string|Date} [instant] */
export function central(instant = new Date()) {
  return clock.format(new Date(instant)).replace(' ', 'T');
}

/** Central civil time. Prefer the first occurrence of the repeated autumn hour.
 * @param {string} input */
export function instant(input) {
  const local = input.length === 16 ? input + ':00' : input;
  for (const offset of ['-05:00', '-06:00']) {
    const date = new Date(local + offset);
    if (Number.isFinite(+date) && central(date) === local) return date.toISOString();
  }
  throw Error('Check the date and Central time.');
}

/** @param {string} day @param {number} [delta] */
export function shift(day, delta = 0) {
  const date = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) throw Error('Check date.');
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** @param {string} day @param {number} n */
export function month(day, n) {
  const first = new Date(day.slice(0, 7) + '-01T00:00Z');
  first.setUTCMonth(first.getUTCMonth() + n + 1);
  first.setUTCDate(0);
  first.setUTCDate(Math.min(Number(day.slice(-2)), first.getUTCDate()));
  return first.toISOString().slice(0, 10);
}

/** @param {string} from @param {string} to @param {boolean} [monthly] */
export function range(from, to, monthly = false) {
  if (shift(from) > shift(to)) throw Error('End date must follow start date.');
  const list = [];
  for (let day = from; day <= to; day = monthly ? month(from, list.length) : shift(day, 1)) {
    if (list.length >= 3660) throw Error('Choose a shorter range.');
    list.push(day);
  }
  return list;
}
