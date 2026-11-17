import usePageTitle from '../hooks/usePageTitle';

const ISSUES_URL = 'https://github.com/Jevoel16/RankIT/issues/new?template=bug_report.md';

export default function AccessibilityPage() {
  usePageTitle('Accessibility');

  return (
    <article className="statement">
      <h1>Accessibility</h1>
      <p>
        RankIT aims to meet WCAG 2.2 level AA on every page, in both light and dark themes, from 360px phones up to the
        projector view.
      </p>

      <h2>What is checked</h2>
      <ul>
        <li>Every public page scores 100 in the Lighthouse accessibility audit and has no axe-core violations.</li>
        <li>
          Every action works with a keyboard alone, with a visible focus ring that the sticky header never covers.
        </li>
        <li>Sign-in uses Google or GitHub, or a username and password. There are no puzzles or codes to copy.</li>
        <li>Animations stop when your device asks for reduced motion.</li>
      </ul>

      <h2>Known gaps</h2>
      <ul>
        <li>Exported PDF result sheets are not tagged, so screen readers read them without table structure.</li>
      </ul>

      <h2>Report a problem</h2>
      <p>
        If something blocks you, <a href={ISSUES_URL}>open an issue on GitHub</a> with the page, what you tried and the
        browser or assistive technology you use. I reply within a week.
      </p>
    </article>
  );
}
