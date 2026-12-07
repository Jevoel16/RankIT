// A score sheet's total on a 0-100 scale: each criterion counts as (value / maxScore) x weight%.
const weightedTotal = (criteria = [], scores = []) => {
  const total = criteria.reduce((sum, criterion) => {
    const score = scores.find((item) => item.criteriaName === criterion.label);
    const maxScore = Number(criterion.maxScore) || 0;
    if (!score || maxScore <= 0) return sum;
    return sum + (Number(score.value) / maxScore) * Number(criterion.weight || 0);
  }, 0);
  return Number(total.toFixed(4));
};

module.exports = { weightedTotal };
