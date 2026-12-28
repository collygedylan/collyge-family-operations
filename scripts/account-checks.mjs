import assert from 'node:assert/strict';
import { resolveAccess } from '../src/core/access-matrix.js';

export function checkRules(jeff, karen) {
  const rules = [{ subject: 'FAMILY_OPS', module: 'que', access: 'HIDDEN' }];
  assert([jeff, karen].every(user => resolveAccess(rules, user.username, user.role, 'que') === 'HIDDEN'));
  rules.push({ subject: jeff.username, module: 'que', access: 'FULL_EDIT' });
  assert.equal(resolveAccess(rules, jeff.username, jeff.role, 'que'), 'FULL_EDIT');
  assert.equal(resolveAccess(rules, karen.username, karen.role, 'que'), 'HIDDEN');
  assert.equal(resolveAccess(rules, jeff.username, jeff.role, 'personal_finance'), 'HIDDEN');
}
