const mongoose = require('mongoose');

// Stop any single query after 10s so one slow query can't hold a function open (Vercel caps at 30s).
const QUERY_TIMEOUT_MS = 10000;
const QUERY_OPS = [
  'find',
  'findOne',
  'countDocuments',
  'findOneAndUpdate',
  'updateOne',
  'updateMany',
  'deleteOne',
  'deleteMany'
];
mongoose.plugin((schema) => {
  schema.pre(QUERY_OPS, function () {
    if (this.getOptions().maxTimeMS == null) this.maxTimeMS(QUERY_TIMEOUT_MS);
  });
  schema.pre('aggregate', function () {
    this.options.maxTimeMS ??= QUERY_TIMEOUT_MS;
  });
});

// Cache the connection on `global` so warm serverless invocations reuse it
// instead of opening a new pool per request.
const cached = global.__rankitMongoose || (global.__rankitMongoose = { conn: null, promise: null });

const connectDB = async () => {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    const error = new Error('MONGODB_URI is not configured.');
    error.code = 'DB_UNAVAILABLE';
    throw error;
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 })
      .then((instance) => {
        console.log(`MongoDB connected: ${instance.connection.host}`);
        return instance;
      })
      .catch((error) => {
        cached.promise = null;
        throw error;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
};

module.exports = connectDB;
