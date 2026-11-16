import { accountStatus } from './roles';

test('account status matches what the server lets through', () => {
  expect(accountStatus({ role: 'admin', hasPassword: true, disabled: true })).toBe('disabled');
  expect(accountStatus({ role: 'pending', hasPassword: true })).toBe('pending');
  expect(accountStatus({ role: 'tabulator', hasPassword: false })).toBe('setup');
  expect(accountStatus({ role: 'tabulator', hasPassword: true })).toBe('active');
});
