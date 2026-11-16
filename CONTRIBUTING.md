# Contributing

RankIT is source-available under the [Sprucetrap Source-Available License](LICENSE). Bug reports and small fixes are welcome.

## Setup

Follow Getting Started in the [README](README.md#getting-started). You need Node.js 26 and a local MongoDB.

## Branches and commits

- Branch from `main` as `feat/short-description` or `fix/short-description`.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat: add CSV export`, `fix: keep the score form after an error`. Keep the subject under 72 characters, then one bullet per change in the body.
- Don't put a version number in commit messages. Versions follow SemVer and are bumped once per release.

## Before you open a pull request

Run these in both `backend/` and `frontend-react/`:

```bash
npm run lint
npm run format
npm test
```

and `npm run build` in `frontend-react/`. CI runs the same checks.

- Add a test for every bug fix and every new function with logic.
- Update the README with every user-facing change.
- Fill in the pull request template.

## Code of conduct

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
