// A tiny in-memory cache. Its .del() is NOT Express's app.del(), so UpgradeLens should leave it alone.
const store = new Map();

const cache = {
  get: (key) => store.get(key),
  set: (key, value) => store.set(key, value),
  del: (key) => store.delete(key),
};

module.exports = cache;
