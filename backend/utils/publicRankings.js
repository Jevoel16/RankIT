// What people without an account get: names, ranks and placement points. Scores and deductions stay with staff.
// Fields are picked, not removed, so a new field stays private until it is added here.
const pick = (row, keys) => Object.fromEntries(keys.filter((key) => key in row).map((key) => [key, row[key]]));

const EVENT_ROW = ['contestantId', 'contestantNumber', 'contestantName', 'liveRank'];
const BREAKDOWN_ROW = ['category', 'eventId', 'eventName', 'eventRank', 'weightedPoints'];
const CATEGORY_ROW = ['rank', 'contestantName', 'categoryName', 'categoryTotalPoints', 'eventsPlayed'];
const OVERALL_ROW = [
  'rank',
  'contenderKey',
  'contestantName',
  'weightedTotal',
  'categoryTotals',
  'categoryEventCounts',
  'categoryBreakdown'
];

const withBreakdown = (keys) => (row) => ({
  ...pick(row, keys),
  eventBreakdown: row.eventBreakdown.map((item) => pick(item, BREAKDOWN_ROW))
});

module.exports = {
  publicEventRow: (row) => pick(row, EVENT_ROW),
  publicCategoryRow: withBreakdown(CATEGORY_ROW),
  publicOverallRow: withBreakdown(OVERALL_ROW)
};
