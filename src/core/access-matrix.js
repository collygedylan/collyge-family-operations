import { auth, moduleAccess, requireWrite, expireLogin, rememberLogin } from './family-auth.js';

export const levels = ['HIDDEN', 'VIEW_ONLY', 'FULL_EDIT'];
export const roles = ['SUPER_ADMIN', 'FAMILY_OPS'];
const restricted = ['boston_tracker', 'personal_finance', 'user_role_access'];

export function fixedAccess(role, module) {
  return role !== 'SUPER_ADMIN' && restricted.includes(module);
}

export function resolveAccess(rules, subject, role, module) {
  if (fixedAccess(role, module)) return 'HIDDEN';
  const find = name => rules.find(item => item.subject === name && item.module === module)?.access;
  return find(subject) ?? find(role) ?? 'FULL_EDIT';
}

export async function loadAccess() {
  const { users, rules } = await auth.readAccess();
  const { user, permissions } = auth.session();
  const modules = Object.keys(permissions);
  const writable = ['user_role_access', 'table-management'].every(id => moduleAccess(user.username, id) === 'FULL_EDIT');
  return { users, rules, modules, writable };
}

export async function saveAccess(model, subject, module, access) {
  requireWrite('user_role_access');
  requireWrite('table-management');
  const session = auth.session();
  const { user } = session;
  const receipt = await auth.setAccess(subject, module, access);
  if (receipt.written !== 1) throw Error('Permission change was not confirmed.');
  model.rules = model.rules.filter(row => row.subject !== subject || row.module !== module);
  model.rules.push({ subject, module, access });
  const next = resolveAccess(model.rules, user.username, user.role, module);
  if (next !== session.permissions[module]) {
    rememberLogin({ ...session, permissions: { ...session.permissions, [module]: next } });
    return true;
  }
  return false;
}

export async function resetPassword(username) {
  requireWrite('user_role_access');
  requireWrite('table-management');
  const self = username === auth.session().user.username;
  const result = await auth.resetPassword(username);
  if (!result.reset) throw Error('Password reset was not confirmed.');
  if (self) expireLogin();
}
