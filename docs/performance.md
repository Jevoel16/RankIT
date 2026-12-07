# Performance

Budgets from my performance checklist and where RankIT stands. Re-measure after any change that touches loading.

## Latest numbers

| Measure | Budget | Now | Measured |
|---|---|---|---|
| Initial JS (gzip) | 170 KB | 91.8 KB | 2026-11-16, `vite build` |
| CSS (gzip) | | 7.7 KB | 2026-11-16, `vite build` |
| PDF chunk (gzip, staff pages only) | | 461 KB | 2026-11-16, `vite build` |
| Lighthouse mobile (performance, accessibility, best practices, SEO) | 90 each | not measured yet | |
| Lighthouse accessibility, mobile, local build (`/`, `/login`, `/accessibility`, `/display`, 404) | 100 (accessibility goal) | 100 on all five | 2026-11-17, `vite preview` |
| axe-core violations on the same routes (WCAG 2.2 AA + best practice) | 0 | 0 | 2026-11-17 |
| LCP / INP / CLS | 2.5 s / 200 ms / 0.1 | not measured yet | |

## Checklist

| # | Item | Status |
|---|---|---|
| 1 | Lighthouse 90+ on mobile, Core Web Vitals | Not measured yet; needs a Lighthouse run against the live site. |
| 2 | Initial JS ≤ 170 KB, lazy routes | Pass. Staff consoles and `/display` load on demand, so the PDF renderer only ships with them. |
| 3 | Fonts | Pass. One self-hosted Inter variable file (Latin subset, weights 400–800, 47 KB), preloaded, with `font-display: swap`. |
| 4 | Images | Pass. The logo has explicit width and height; the app has no photos. |
| 5 | Server | Pass. Vercel compresses responses; hashed assets get `max-age=31536000, immutable`; list endpoints are capped. |
| 6 | Database | Pass. Indexes on the event, user, score sheet, match, audit and contestant fields used in filters and sorts. |
| 7 | Client | Pass. Polls pause while the tab is hidden, and responses for an event you've switched away from are dropped. |
| 8 | Measure before and after | Commit bodies carry the numbers, e.g. the lazy-loading change (579.6 KB → 91.8 KB). |
| 9 | Modern Web Guidance `performance/` guides | Check them before the next optimization; no optimization has been made since the skill was added. |
