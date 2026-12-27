-- Players can apply to a division from the public tournament page; the organizer
-- reviews each request before any player, team or registration row exists.
-- Additive only: every existing division stays closed to registration.
ALTER TABLE divisions ADD COLUMN registration_open INTEGER NOT NULL DEFAULT 0;
ALTER TABLE divisions ADD COLUMN registration_deadline TEXT;
ALTER TABLE divisions ADD COLUMN registration_max_teams INTEGER;
ALTER TABLE tournaments ADD COLUMN registration_note TEXT;

CREATE TABLE IF NOT EXISTS registration_requests (
  id TEXT PRIMARY KEY,
  division_id TEXT NOT NULL,
  members TEXT NOT NULL,
  members_key TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  club_name TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','waitlist','rejected','cancelled')),
  reject_reason TEXT,
  status_token_hash TEXT NOT NULL UNIQUE,
  submission_hash TEXT,
  ip_hash TEXT,
  registration_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT,
  FOREIGN KEY(division_id) REFERENCES divisions(id) ON DELETE CASCADE,
  FOREIGN KEY(registration_id) REFERENCES registrations(id) ON DELETE SET NULL,
  FOREIGN KEY(reviewed_by) REFERENCES app_users(id) ON DELETE SET NULL
);

-- One live request per contact phone and line-up in a division, enforced during
-- the write. A club contact may send several different teams with one phone.
CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_requests_live_team
ON registration_requests(division_id,contact_phone,members_key)
WHERE status IN ('pending','approved','waitlist');
CREATE INDEX IF NOT EXISTS idx_registration_requests_division ON registration_requests(division_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_registration_requests_ip ON registration_requests(ip_hash,created_at);
