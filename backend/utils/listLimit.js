// Every list endpoint returns at most `max` rows; ?limit and ?skip page through the rest.
const listLimit = (query, { fallback = 200, max = 500 } = {}) => {
  const toInt = (value) => (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null);
  const limit = Math.min(toInt(query.limit) || fallback, max);
  const skip = toInt(query.skip) || 0;
  return { limit, skip };
};

module.exports = { listLimit };
