import { DataTable } from '../components/ui';
import usePageTitle from '../hooks/usePageTitle';

const EMAIL = 'sprucetrap16@gmail.com';

// Keep in step with the code: PrivacyPage.test.jsx fails when a cookie or storage key is missing here.
const STORED = [
  {
    id: 'rankit_session',
    kind: 'Cookie',
    purpose: 'Keeps you signed in.',
    lasts: '2 hours without activity, 12 hours at most. Removed when you sign out.'
  },
  {
    id: 'rankit_device',
    kind: 'Cookie',
    purpose:
      "Remembers that you signed in on this browser, so someone guessing your password elsewhere can't lock you out. It holds your username.",
    lasts: '30 days after your last sign-in. Signing out keeps it.'
  },
  {
    id: 'rankit_oauth',
    kind: 'Cookie',
    purpose: 'Checks that you are the person who started a Google or GitHub sign-in.',
    lasts: '10 minutes, or until you come back from Google or GitHub.'
  },
  {
    id: 'rankit_setup',
    kind: 'Cookie',
    purpose: 'Lets you set a password after your first sign-in.',
    lasts: '15 minutes, or until the password is set.'
  },
  {
    id: 'rankit_user',
    kind: 'Local storage',
    purpose: 'Your user ID, username and role, so your pages open faster.',
    lasts: 'Until you sign out, or the next visit after your session ends.'
  },
  {
    id: 'rankit_ui_… with your user ID',
    kind: 'Local storage',
    purpose: 'The tab and event you last opened in a staff page.',
    lasts: 'Until you sign out, or the next visit after your session ends.'
  },
  {
    id: 'rankit_ui_community',
    kind: 'Local storage',
    purpose: 'The ranking view, event and category you last picked on the public page.',
    lasts: 'Until you clear your browser data.'
  },
  {
    id: 'rankit_theme',
    kind: 'Local storage',
    purpose: 'Your light or dark choice.',
    lasts: 'Until you pick System or clear your browser data.'
  }
];

const COLUMNS = [
  { key: 'id', header: 'Name', render: (row) => <strong>{row.id}</strong> },
  { key: 'kind', header: 'Kind' },
  { key: 'purpose', header: 'Purpose' },
  { key: 'lasts', header: 'Lasts' }
];

export default function PrivacyPage() {
  usePageTitle('Privacy');
  const email = <a href={`mailto:${EMAIL}`}>{EMAIL}</a>;

  return (
    <article className="statement">
      <h1>Privacy</h1>
      <p>
        RankIT tabulates scores for school events. I&apos;m Sprucetrap, and I built and run this site. For anything on
        this page, email {email}.
      </p>
      <p>There are no ads, no trackers and no visitor analytics here, and I don&apos;t sell data.</p>

      <h2>If you are a contestant or a judge</h2>
      <p>
        You may be listed here without ever having signed up, because the event&apos;s organizers type in the names.
        They use RankIT to run the event and keep its official result.
      </p>
      <ul>
        <li>
          <strong>Contestants and teams:</strong> your name, number, event, the scores judges gave you, and any
          deduction with its points and reason.
        </li>
        <li>
          <strong>Judges:</strong> your name and the scores you gave.
        </li>
        <li>
          <strong>Public:</strong> the live rankings show a contestant&apos;s name, rank and points. The data behind
          them also holds the number, average score and points deducted, which anyone can look up. Organizers can hide
          an event. Search engines are asked not to list the site.
        </li>
        <li>
          <strong>Staff only:</strong> each judge&apos;s scores, judges&apos; names and the reasons for deductions.
        </li>
      </ul>
      <p>
        To see, correct or remove your entry, ask the organizers or email me with the event&apos;s name. A parent or
        guardian can ask for a child.
      </p>

      <h2>If you have an account</h2>
      <ul>
        <li>
          From Google I keep your account ID and email address, and from GitHub your account ID and username. They let
          you sign in, and admins see the address or username so they know who they are giving access to.
        </li>
        <li>
          I keep your RankIT username, your role, and your password as a one-way hash that can&apos;t be read back.
        </li>
        <li>
          An activity log records sign-ins, scores, deductions, downloads and changes to accounts and events, with the
          account that made them, so a result can be checked later.
        </li>
        <li>
          To stop password guessing, sign-in attempts are counted under a scrambled code for 15 minutes, and by network
          address for up to an hour.
        </li>
      </ul>
      <p>You need an account only to work on events. I use this data to give you the access you asked for.</p>

      <h2>Who else handles the data</h2>
      <ul>
        <li>Vercel hosts the site, so your network address passes through its servers.</li>
        <li>MongoDB Atlas stores the database.</li>
        <li>Google or GitHub, only if you sign in with them. They learn that you signed in to RankIT.</li>
        <li>Event admins can download reports and backups. Backups never contain passwords.</li>
      </ul>

      <h2>Cookies and browser storage</h2>
      <p>
        These are needed to sign you in and keep it safe, or they remember a choice you made. None are used to track
        you, so there is no cookie banner.
      </p>
      <DataTable caption="Cookies and browser storage" columns={COLUMNS} rows={STORED} pageSize={STORED.length} />

      <h2>How long data is kept</h2>
      <ul>
        <li>Events, contestants and scores stay until an admin deletes the event, which removes all three.</li>
        <li>Accounts stay until they are deleted.</li>
        <li>
          The activity log has no end date. After a deletion it still shows what was done, including the username of a
          deleted account.
        </li>
        <li>Backups that admins downloaded are files on their own devices.</li>
      </ul>

      <h2>Your rights</h2>
      <p>
        Under the Philippine Data Privacy Act you can be told what is held about you, see it, get a copy, correct it,
        object to its use and have it erased. Email me and I&apos;ll reply within a week. If that doesn&apos;t settle
        it, you can complain to the <a href="https://privacy.gov.ph">National Privacy Commission</a>.
      </p>

      <h2>Delete your account</h2>
      <p>
        Ask an event admin, or email me from the address you signed up with. You can unlink Google or GitHub yourself
        under Connected accounts.
      </p>

      <p className="muted">Last updated 23 December 2026.</p>
    </article>
  );
}
