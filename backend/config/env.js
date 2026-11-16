// Fail at startup on missing config instead of on the first request that needs it.
const missingConfig = (env = process.env) => {
  const has = (key) => Boolean(String(env[key] || '').trim());
  const missing = ['MONGODB_URI', 'JWT_SECRET'].filter((key) => !has(key));
  // OAuth callbacks and the HTTPS redirect need the public origin in production.
  if (env.NODE_ENV === 'production' && !has('APP_URL') && !has('VERCEL_PROJECT_PRODUCTION_URL'))
    missing.push('APP_URL');
  return missing;
};

const assertConfig = (env = process.env) => {
  const missing = missingConfig(env);
  if (missing.length) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}. See backend/.env.example.`);
  }
};

module.exports = { missingConfig, assertConfig };
