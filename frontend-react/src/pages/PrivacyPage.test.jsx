import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import PrivacyPage from './PrivacyPage';

const sources = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.jsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });

// An old key that is only ever removed, and the name of a downloaded file.
const NOT_STORED = ['rankit_auth', 'rankit_backup_'];

test('lists every cookie and storage key in the code', () => {
  render(<PrivacyPage />);
  const listed = screen.getByRole('table').textContent;

  const files = [
    ...sources('src').filter((path) => !path.includes('PrivacyPage')),
    '../backend/utils/authCookie.js',
    '../backend/controllers/oauthController.js'
  ];
  const names = files.flatMap((path) => readFileSync(path, 'utf8').match(/['`]rankit_\w+/g) || []);
  const keys = new Set(names.map((name) => name.slice(1)).filter((name) => !NOT_STORED.includes(name)));

  expect([...keys]).toEqual(expect.arrayContaining(['rankit_session', 'rankit_device', 'rankit_user', 'rankit_theme']));
  const missing = [...keys].filter((key) => !listed.includes(key) && !key.startsWith('rankit_ui_'));
  expect(missing).toEqual([]);
  expect(listed).toContain('rankit_ui_community');
  expect(listed).toContain('rankit_ui_… with your user ID');
});

test('says who to contact and where to complain', () => {
  render(<PrivacyPage />);
  expect(screen.getAllByRole('link', { name: /@gmail\.com/ })[0]).toHaveAttribute(
    'href',
    expect.stringMatching(/^mailto:/)
  );
  expect(screen.getByRole('link', { name: 'National Privacy Commission' })).toBeInTheDocument();
});
