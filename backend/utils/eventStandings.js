const Event = require('../models/Event');
const Contestant = require('../models/Contestant');
const {
  buildSportsStandings,
  buildSportsBracket,
  buildSportsRankings,
  getTopFourFromPregame
} = require('./sportsStandings');

// Event placements earn these points toward the master report, category and overall standings.
const POINTS_BY_RANK = Object.freeze({ 1: 10, 2: 7, 3: 5, 4: 3, 5: 2, 6: 1, 7: 0 });
const pointsForRank = (rank) => POINTS_BY_RANK[Number(rank) || 0] || 0;

const buildSportsState = async (eventId) => {
  const { contestants, matches, standings } = await buildSportsStandings(eventId);
  const rankings = buildSportsRankings({ standings, matches });
  const bracket = buildSportsBracket(matches, contestants);
  const topFour = getTopFourFromPregame(standings).map((item, index) => ({
    rank: index + 1,
    contestantId: item.contestantId,
    contestantName: item.contestantName,
    contestantNumber: item.contestantNumber,
    pregameWins: item.pregameWins,
    scoreDiff: item.scoreDiff
  }));

  return {
    rankings,
    standings,
    bracket,
    topFour
  };
};

// One event's standings, used by the tabulator, the public board, frozen results and the master
// report: average sheet total minus deductions (criteria events) or bracket placement (sports).
const buildRankings = async (eventId) => {
  const event = await Event.findById(eventId).select('category');
  if (event?.category === 'Sports Events Category') {
    const state = await buildSportsState(eventId);
    return state.rankings;
  }

  const contestants = await Contestant.aggregate([
    {
      $match: { eventId }
    },
    {
      $lookup: {
        from: 'scoresheets',
        let: { contestantId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [{ $eq: ['$contestantId', '$$contestantId'] }, { $eq: ['$eventId', eventId] }]
              }
            }
          },
          {
            $group: {
              _id: null,
              totalScore: { $sum: '$totalScore' },
              averageScore: { $avg: '$totalScore' },
              submissions: { $sum: 1 },
              latestSubmittedAt: { $max: '$submittedAt' }
            }
          }
        ],
        as: 'stats'
      }
    },
    {
      $unwind: {
        path: '$stats',
        preserveNullAndEmptyArrays: true
      }
    },
    {
      $addFields: {
        totalScore: { $ifNull: ['$stats.totalScore', 0] },
        averageScore: { $ifNull: ['$stats.averageScore', 0] },
        submissions: { $ifNull: ['$stats.submissions', 0] },
        latestSubmittedAt: '$stats.latestSubmittedAt',
        deductionPoints: {
          $sum: {
            $map: {
              input: { $ifNull: ['$grievances', []] },
              as: 'entry',
              in: { $ifNull: ['$$entry.deductionPoints', 0] }
            }
          }
        }
      }
    },
    {
      $addFields: {
        adjustedAverageScore: { $subtract: ['$averageScore', '$deductionPoints'] },
        adjustedTotalScore: { $subtract: ['$totalScore', '$deductionPoints'] }
      }
    },
    {
      $sort: {
        adjustedAverageScore: -1,
        adjustedTotalScore: -1,
        contestantNumber: 1,
        name: 1
      }
    },
    {
      $setWindowFields: {
        sortBy: {
          adjustedAverageScore: -1
        },
        output: {
          // Competition ranking (1, 1, 3), the same rule as category and overall standings.
          liveRank: {
            $rank: {}
          }
        }
      }
    },
    {
      $project: {
        _id: 0,
        contestantId: '$_id',
        contestantName: '$name',
        contestantNumber: 1,
        liveRank: 1,
        averageScore: { $round: ['$adjustedAverageScore', 2] },
        rawAverageScore: { $round: ['$averageScore', 2] },
        totalScore: { $round: ['$adjustedTotalScore', 2] },
        deductionPoints: { $round: ['$deductionPoints', 2] },
        submissions: 1,
        latestSubmittedAt: 1
      }
    },
    {
      $sort: {
        liveRank: 1,
        averageScore: -1,
        contestantNumber: 1,
        contestantName: 1
      }
    }
  ]);

  return contestants;
};

module.exports = { POINTS_BY_RANK, pointsForRank, buildSportsState, buildRankings };
