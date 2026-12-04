-- InvestCircle database schema (PostgreSQL).
-- Tables added phase by phase per PHASES.md; currently covers Phase 1-6.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar TEXT,
  badge TEXT NOT NULL DEFAULT '',
  accuracy INTEGER,
  accuracy_details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS accuracy INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS accuracy_details JSONB;
-- Follower counts used to be typed-in numbers; they now come from `follows`.
ALTER TABLE users DROP COLUMN IF EXISTS follower_count;
ALTER TABLE users DROP COLUMN IF EXISTS following_count;

-- Who follows whom; profile follower/following counts are counted from here.
CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id),
  followee_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);

CREATE TABLE IF NOT EXISTS posts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tickers TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS comments (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  parent_id INTEGER REFERENCES comments(id),
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One reaction per user per comment; 'insightful' or 'flame'.
CREATE TABLE IF NOT EXISTS comment_reactions (
  comment_id INTEGER NOT NULL REFERENCES comments(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);

CREATE TABLE IF NOT EXISTS votes (
  post_id INTEGER NOT NULL REFERENCES posts(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  value INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS news_items (
  id SERIAL PRIMARY KEY,
  source TEXT NOT NULL,
  headline TEXT NOT NULL,
  body TEXT NOT NULL,
  full_article TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  image TEXT,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Doubles as portfolio holdings: buy_price/buy_date/quantity are set when the
-- user records an actual holding, left NULL for a plain watchlist add.
CREATE TABLE IF NOT EXISTS watchlist_items (
  user_id INTEGER NOT NULL REFERENCES users(id),
  ticker TEXT NOT NULL,
  buy_price REAL,
  buy_date TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, ticker)
);

-- Notifications table: user_id IS NULL represents global broadcast alerts.
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  actor_id INTEGER REFERENCES users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Recorded "give your voice" clips, shared with everyone viewing that story.
-- news_id is the story's id as the frontend knows it ("live-<finnhub id>" or a seeded news_items id).
CREATE TABLE IF NOT EXISTS voice_reactions (
  id SERIAL PRIMARY KEY,
  news_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  stance TEXT CHECK (stance IN ('bullish', 'bearish')),
  comment TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  video BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS voice_reactions_news_id ON voice_reactions (news_id);

-- Every live story the feed has served. Lets any serverless instance look a
-- story up by id, and keeps stories that people recorded clips on in the feed
-- after they rotate out of the latest batch.
CREATE TABLE IF NOT EXISTS live_stories (
  id BIGINT PRIMARY KEY,
  ticker TEXT,
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  published_at TIMESTAMPTZ NOT NULL
);
