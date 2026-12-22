// The bracket's state is derived from its matches. Documented in docs/state-machines.md.
const BRACKET_STATE = Object.freeze({
  PREGAME: 'pregame',
  SEMIFINALS: 'semifinals',
  FINALS: 'finals',
  PLACING: 'placing'
});

const bracketState = (matches) => {
  const finals = matches.filter((match) => match.stage === 'top1' || match.stage === 'top3');
  if (finals.some((match) => match.winnerContestantId)) return BRACKET_STATE.PLACING;
  if (finals.length) return BRACKET_STATE.FINALS;
  if (matches.some((match) => match.stage === 'top4')) return BRACKET_STATE.SEMIFINALS;
  return BRACKET_STATE.PREGAME;
};

// Throws when a result would contradict matches that depend on it.
const assertCanRecord = (state, { stage, changesWinner = false }) => {
  if (stage === 'pregame' && state !== BRACKET_STATE.PREGAME) {
    throw new Error('Pregame is closed: the top-4 pairings already exist.');
  }
  if (stage === 'top4' && changesWinner && state === BRACKET_STATE.PLACING) {
    throw new Error("Can't change who won this semifinal: the final or third-place match already has a result.");
  }
};

module.exports = { BRACKET_STATE, bracketState, assertCanRecord };
