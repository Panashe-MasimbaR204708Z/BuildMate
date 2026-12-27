-- Phase 4: daily Workers AI spend, so a budget guard can stop calls before the free allocation runs out.

CREATE TABLE ai_usage (
  day      TEXT NOT NULL,            -- UTC date, YYYY-MM-DD
  feature  TEXT NOT NULL,            -- 'chat' or 'draft'
  calls    INTEGER NOT NULL DEFAULT 0,
  neurons  REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (day, feature)
);
