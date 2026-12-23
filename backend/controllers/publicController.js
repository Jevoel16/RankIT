const Event = require('../models/Event');
const Contestant = require('../models/Contestant');
const ScoreSheet = require('../models/ScoreSheet');
const SportsMatch = require('../models/SportsMatch');
const CommunityAccess = require('../models/CommunityAccess');
const { buildSportsStandings, buildSportsRankings } = require('../utils/sportsStandings');
const { buildRankings } = require('../utils/eventStandings');
const { publicEventRow } = require('../utils/publicRankings');

const COMMUNITY_ACCESS_KEY = 'public-rankings';

const getOrCreateCommunityAccess = () => CommunityAccess.getSingleton(COMMUNITY_ACCESS_KEY);

// Anything not finalized is still being scored, so the public page shows it as in progress.
const isEventLiveForCommunity = (event) => event?.eventStatus !== 'finalized';

const getPublicLeaderboard = async (req, res) => {
  const requestedCategory = String(req.query.category || '').trim();
  const requestedEventId = String(req.query.eventId || '').trim();

  const eventFilter = {
    communityVisible: { $ne: false },
    ...(requestedCategory
      ? { category: new RegExp(`^${requestedCategory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      : {})
  };

  const [matchingEvents, categories, communityAccess] = await Promise.all([
    Event.find(eventFilter).sort({ status: 1, createdAt: -1 }),
    Event.distinct('category', { communityVisible: { $ne: false } }),
    getOrCreateCommunityAccess()
  ]);

  const selectedById = requestedEventId
    ? matchingEvents.find((item) => item._id.toString() === requestedEventId)
    : null;

  const event = selectedById || matchingEvents.find((item) => isEventLiveForCommunity(item)) || matchingEvents[0];

  if (!event) {
    return res.json({
      noActiveEvent: true,
      message: 'Stay tuned for the next event.',
      categories: (categories || []).filter(Boolean).sort(),
      events: [],
      selectedEventId: null,
      event: null,
      rankingAccess: {
        categoryRankingsEnabled: Boolean(communityAccess.categoryRankingsEnabled),
        overallRankingsEnabled: Boolean(communityAccess.overallRankingsEnabled)
      },
      leaderboard: [],
      winners: [],
      latestUpdate: null
    });
  }

  const isSportsEvent = event.category === 'Sports Events Category';

  let leaderboard;
  let latestUpdate = null;

  if (isSportsEvent) {
    const sportsState = await buildSportsStandings(event._id);
    leaderboard = buildSportsRankings({ standings: sportsState.standings, matches: sportsState.matches });

    const latestMatch = await SportsMatch.findOne({ eventId: event._id, winnerContestantId: { $ne: null } })
      .sort({ playedAt: -1, updatedAt: -1 })
      .select('playedAt stage matchNumber')
      .lean();

    if (latestMatch) {
      const stageLabel = String(latestMatch.stage || 'pregame').toUpperCase();
      latestUpdate = {
        submittedAt: latestMatch.playedAt,
        message: `A ${stageLabel} match result has been recorded!`
      };
    }
  } else {
    leaderboard = await buildRankings(event._id);

    const latestTally = await ScoreSheet.findOne({ eventId: event._id })
      .sort({ submittedAt: -1 })
      .select('contestantId submittedAt')
      .lean();

    if (latestTally) {
      const updatedContestant = await Contestant.findById(latestTally.contestantId)
        .select('name contestantNumber')
        .lean();

      const contestantLabel = updatedContestant?.contestantNumber
        ? `Contestant #${updatedContestant.contestantNumber}`
        : updatedContestant?.name || 'a contestant';

      latestUpdate = {
        submittedAt: latestTally.submittedAt,
        message: `A new score has been cast for ${contestantLabel}!`
      };
    }
  }

  // Finalized events show the results frozen at finalization; older ones finalized before
  // that rule may have none, so they fall back to the computed standings.
  const finalResults = (event.finalResults || []).map((row) => ({
    contestantId: row.contestantId,
    contestantNumber: row.contestantNumber,
    contestantName: row.contestantName,
    liveRank: row.rank
  }));
  const showFrozen = event.eventStatus === 'finalized' && finalResults.length > 0;
  const displayLeaderboard = (showFrozen ? finalResults : leaderboard).map(publicEventRow);
  const isLive = isEventLiveForCommunity(event);
  const winners = isLive ? [] : displayLeaderboard.slice(0, 3);

  const events = (matchingEvents || []).map((item) => {
    const isLiveStatus = isEventLiveForCommunity(item);
    return {
      eventId: item._id,
      eventName: item.name,
      category: item.category,
      status: item.status,
      eventStatus: item.eventStatus,
      displayStatus: isLiveStatus ? 'In-progress' : 'Ended',
      badge: isLiveStatus ? 'IN-PROGRESS' : 'ENDED'
    };
  });

  return res.json({
    noActiveEvent: false,
    categories: (categories || []).filter(Boolean).sort(),
    events,
    selectedEventId: event._id,
    event: {
      eventId: event._id,
      eventName: event.name,
      category: event.category,
      status: event.status,
      displayStatus: isLive ? 'In-progress' : 'Ended',
      badge: isLive ? 'IN-PROGRESS' : 'ENDED'
    },
    rankingAccess: {
      categoryRankingsEnabled: Boolean(communityAccess.categoryRankingsEnabled),
      overallRankingsEnabled: Boolean(communityAccess.overallRankingsEnabled)
    },
    leaderboard: displayLeaderboard,
    winners,
    latestUpdate,
    lastUpdatedAt: new Date().toISOString()
  });
};

module.exports = {
  getPublicLeaderboard
};
