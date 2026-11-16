// The only allowed eventStatus moves. Documented in docs/state-machines.md.
const EVENT_STATUS = Object.freeze({ SCHEDULED: 'scheduled', LIVE: 'live', FINALIZED: 'finalized' });

const TRANSITIONS = Object.freeze({
  scheduled: Object.freeze(['live', 'finalized']),
  live: Object.freeze(['scheduled', 'finalized']),
  // Reopening goes back to live; the frozen results are cleared.
  finalized: Object.freeze(['live'])
});

const canTransition = (from, to) => (TRANSITIONS[from || EVENT_STATUS.SCHEDULED] || []).includes(to);

module.exports = { EVENT_STATUS, TRANSITIONS, canTransition };
