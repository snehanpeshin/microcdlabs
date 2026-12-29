CREATE TABLE IF NOT EXISTS enquiries (
 id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 kind TEXT NOT NULL CHECK(kind IN ('consultation','quote')),
 email TEXT NOT NULL, details TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new'
);
