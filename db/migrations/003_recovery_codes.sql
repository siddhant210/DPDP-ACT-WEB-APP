-- One-time codes for people who lose their phone, and a safe way to move two-step login to a new phone.
CREATE TABLE user_recovery_codes (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code_hash)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON user_recovery_codes TO dpdp_app;
-- The new phone's key waits here until it is proved. The old phone keeps working until then.
ALTER TABLE users ADD COLUMN totp_next_enc text, ADD COLUMN totp_next_at timestamptz;
