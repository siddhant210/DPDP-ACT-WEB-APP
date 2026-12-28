-- Where a business keeps personal data (its "data map").
CREATE TABLE data_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('software','cloud','device','paper','other')),
  processor_id uuid,
  country text NOT NULL DEFAULT 'India',
  source text NOT NULL DEFAULT '',
  data_items text[] NOT NULL DEFAULT '{}',
  purpose_codes text[] NOT NULL DEFAULT '{}',
  owner text NOT NULL DEFAULT '',
  erase_steps text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (org_id, name),
  FOREIGN KEY (org_id, processor_id) REFERENCES processors (org_id, id)
);
ALTER TABLE data_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_assets FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON data_assets USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON data_assets TO dpdp_app;

-- Vendors can be told by themselves, by a signed message to their system or by an email with a private link.
ALTER TABLE processors
  ADD notify text NOT NULL DEFAULT 'manual' CHECK (notify IN ('manual','email','webhook')),
  ADD hook_url text,
  ADD hook_secret_enc text,
  ADD link_nonce text NOT NULL DEFAULT gen_random_uuid()::text, -- changing it cancels every link sent before
  ADD last_notified_at timestamptz,
  ADD CHECK (notify <> 'webhook' OR (hook_url IS NOT NULL AND hook_secret_enc IS NOT NULL)),
  ADD CHECK (notify <> 'email' OR contact_email <> '');
ALTER TABLE processor_tasks
  ADD attempts int NOT NULL DEFAULT 0,
  ADD next_attempt_at timestamptz NOT NULL DEFAULT now(),
  ADD sent_at timestamptz,
  ADD last_error text,
  ADD confirmed_via text;
CREATE INDEX processor_tasks_open ON processor_tasks (org_id, processor_id) WHERE confirmed_at IS NULL;

ALTER TABLE organisations
  ADD age_check boolean NOT NULL DEFAULT false,
  ADD guardian_check_url text NOT NULL DEFAULT '';
-- Kept only for children, encrypted, so that we can tell when they turn 18.
ALTER TABLE principals ADD birth_enc text, ADD adult_notice_at timestamptz;
