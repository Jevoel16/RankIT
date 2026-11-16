import { pageTitle } from './usePageTitle';

test('page titles end with the app name', () => {
  expect(pageTitle('Admin')).toBe('Admin · RankIT');
  expect(pageTitle(null)).toBe('RankIT');
});
