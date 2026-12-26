-- Runs as the database OWNER. The application connects as "dpdp_app", which is
-- not an owner, cannot bypass row-level security, and cannot alter history.

-- ───────────── Control plane: staff accounts and organisations ─────────────
-- (No customer personal data lives here.)
CREATE TABLE organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  name text NOT NULL,
  legal_name text NOT NULL,
  industry text NOT NULL,
  address text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  contact_is_dpo boolean NOT NULL DEFAULT false,
  board_complaint_url text NOT NULL DEFAULT '',
  is_significant boolean NOT NULL DEFAULT false,
  allow_children boolean NOT NULL DEFAULT false,
  auto_erase boolean NOT NULL DEFAULT false,
  request_sla_days int NOT NULL DEFAULT 30 CHECK (request_sla_days BETWEEN 1 AND 90),
  allowed_origins text[] NOT NULL DEFAULT '{}',
  plan text NOT NULL DEFAULT 'trial',
  plan_expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  name text NOT NULL,
  password_hash text NOT NULL,
  totp_secret_enc text,
  totp_enabled boolean NOT NULL DEFAULT false,
  totp_last_step bigint NOT NULL DEFAULT 0,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  org_id uuid NOT NULL REFERENCES organisations ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','dpo','agent','auditor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, user_id)
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  org_id uuid REFERENCES organisations ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('web','mobile')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE user_tokens (
  token_hash text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('verify','reset','invite')),
  user_id uuid REFERENCES users ON DELETE CASCADE,
  org_id uuid REFERENCES organisations ON DELETE CASCADE,
  email text NOT NULL,
  role text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- Proof that each business accepted your Terms and Data Processing Agreement.
CREATE TABLE agreement_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  user_id uuid,
  signatory_name text NOT NULL,
  signatory_title text NOT NULL,
  document text NOT NULL,
  version text NOT NULL,
  content_sha256 text NOT NULL,
  content text NOT NULL,
  ip text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  plan text NOT NULL,
  amount_paise bigint NOT NULL,
  provider_link_id text UNIQUE,
  provider_payment_id text UNIQUE,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE TABLE rate_limits (
  key text PRIMARY KEY,
  count int NOT NULL,
  resets_at timestamptz NOT NULL
);

-- ───────────── Tenant data: every table below is isolated by org_id ─────────
CREATE TABLE processors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  name text NOT NULL,
  service text NOT NULL,
  recipient_type text NOT NULL DEFAULT 'processor' CHECK (recipient_type IN ('processor','fiduciary')),
  contact_email text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT 'India',
  contract_signed_on date,
  contract_expires_on date,
  security_reviewed_on date,
  notes text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id)
);

CREATE TABLE purposes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  code text NOT NULL CHECK (code ~ '^[a-z0-9_]{2,60}$'),
  name text NOT NULL,
  description text NOT NULL,
  data_items text[] NOT NULL CHECK (cardinality(data_items) > 0),
  legal_basis text NOT NULL DEFAULT 'consent' CHECK (legal_basis IN ('consent','legitimate_use')),
  legitimate_use_clause text,
  tracking_or_ads boolean NOT NULL DEFAULT false,
  retention_days int NOT NULL DEFAULT 1095 CHECK (retention_days BETWEEN 1 AND 36500),
  processor_ids uuid[] NOT NULL DEFAULT '{}',
  translations jsonb NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (org_id, code),
  CHECK (legal_basis = 'consent' OR legitimate_use_clause IS NOT NULL)
);

CREATE TABLE notice_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  version text NOT NULL,
  content jsonb NOT NULL,
  content_sha256 text NOT NULL,
  published_by uuid,
  published_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, version),
  UNIQUE (org_id, id)
);

CREATE TABLE notice_drafts (
  org_id uuid PRIMARY KEY REFERENCES organisations,
  texts jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE principals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  name_enc text,
  contact_enc text,
  contact_hash text,
  contact_kind text CHECK (contact_kind IN ('email','mobile')),
  contact_verified_at timestamptz,
  category text NOT NULL DEFAULT 'adult' CHECK (category IN ('adult','child','disability')),
  guardian_enc text,
  guardian_contact_hash text,
  guardian_status text NOT NULL DEFAULT 'not_required' CHECK (guardian_status IN ('not_required','pending','verified','rejected')),
  guardian_method text,
  guardian_reference text,
  guardian_verified_by uuid,
  guardian_verified_at timestamptz,
  nominee_enc text,
  language text NOT NULL DEFAULT 'en',
  external_ref text,
  legal_hold_reason text,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  erasure_notice_at timestamptz,
  erasure_due_at timestamptz,
  erased_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id)
);
CREATE UNIQUE INDEX principals_contact ON principals (org_id, contact_hash) WHERE contact_hash IS NOT NULL;
CREATE INDEX principals_guardian ON principals (org_id, guardian_contact_hash) WHERE guardian_contact_hash IS NOT NULL;

CREATE TABLE consent_events (
  seq bigint GENERATED ALWAYS AS IDENTITY,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  principal_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  purpose_code text NOT NULL,
  action text NOT NULL CHECK (action IN ('granted','declined','withdrawn')),
  notice_version_id uuid NOT NULL,
  language text NOT NULL,
  source text NOT NULL CHECK (source IN ('portal','api','staff','system')),
  identity_method text NOT NULL,
  actor text NOT NULL CHECK (actor IN ('principal','guardian','business','system')),
  created_at timestamptz NOT NULL DEFAULT now(),
  event_hash text NOT NULL DEFAULT '',
  FOREIGN KEY (org_id, principal_id) REFERENCES principals (org_id, id),
  FOREIGN KEY (org_id, notice_version_id) REFERENCES notice_versions (org_id, id)
);
CREATE INDEX consent_latest ON consent_events (org_id, principal_id, purpose_code, seq DESC);
CREATE INDEX consent_receipt ON consent_events (org_id, receipt_id);

CREATE VIEW current_consents WITH (security_invoker = true) AS
  SELECT DISTINCT ON (org_id, principal_id, purpose_code) *
  FROM consent_events ORDER BY org_id, principal_id, purpose_code, seq DESC;

CREATE TABLE principal_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  contact_hash text NOT NULL,
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otps_contact ON principal_otps (org_id, contact_hash, created_at DESC);

-- A portal session proves control of a contact; it may precede a principal row.
CREATE TABLE principal_sessions (
  token_hash text PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES organisations,
  contact_enc text NOT NULL,
  contact_hash text NOT NULL,
  contact_kind text NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE TABLE requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  ref text NOT NULL,
  principal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('access','correction','erasure','nomination','grievance')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','rejected')),
  details_enc text,
  response_enc text,
  assigned_to uuid,
  due_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  UNIQUE (org_id, ref),
  FOREIGN KEY (org_id, principal_id) REFERENCES principals (org_id, id)
);
CREATE INDEX requests_open ON requests (org_id, status, due_at);

-- Work your vendors must confirm: stop processing (s.6(6)) or erase (s.8(7)(b)).
CREATE TABLE processor_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  processor_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('stop_processing','erase')),
  purpose_code text,
  who_enc text, -- tells the vendor which person; cleared as soon as the vendor confirms
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  confirmed_by uuid,
  FOREIGN KEY (org_id, processor_id) REFERENCES processors (org_id, id),
  FOREIGN KEY (org_id, principal_id) REFERENCES principals (org_id, id)
);

CREATE TABLE breaches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  ref text NOT NULL,
  title text NOT NULL,
  nature text NOT NULL,
  extent text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  occurred_at timestamptz,
  aware_at timestamptz NOT NULL,
  impact text NOT NULL DEFAULT '',
  cause text NOT NULL DEFAULT '',
  mitigation text NOT NULL DEFAULT '',
  safety_steps text NOT NULL DEFAULT '',
  prevention text NOT NULL DEFAULT '',
  board_initial_at timestamptz,
  board_detailed_at timestamptz,
  principals_notified_at timestamptz,
  principals_notified_count int NOT NULL DEFAULT 0,
  board_reference text NOT NULL DEFAULT '',
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, ref)
);

CREATE TABLE assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  kind text NOT NULL CHECK (kind IN ('dpia','audit')),
  title text NOT NULL,
  assessor text NOT NULL DEFAULT '',
  answers jsonb NOT NULL DEFAULT '{}',
  risk text NOT NULL DEFAULT 'medium' CHECK (risk IN ('low','medium','high')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','completed')),
  next_due_on date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE safeguards (
  org_id uuid NOT NULL REFERENCES organisations,
  code text NOT NULL,
  status text NOT NULL CHECK (status IN ('no','partial','yes')),
  evidence text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, code)
);

CREATE TABLE webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  url text NOT NULL,
  secret_enc text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id)
);

CREATE TABLE webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  webhook_id uuid NOT NULL,
  event text NOT NULL,
  payload jsonb NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, webhook_id) REFERENCES webhooks (org_id, id) ON DELETE CASCADE
);
CREATE INDEX webhook_due ON webhook_deliveries (org_id, next_attempt_at) WHERE delivered_at IS NULL;

-- Outgoing email/SMS. Bodies are encrypted and removed after sending.
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations,
  principal_id uuid,
  kind text NOT NULL,
  payload_enc text,
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, principal_id) REFERENCES principals (org_id, id)
);
CREATE INDEX messages_due ON messages (org_id, next_attempt_at) WHERE sent_at IS NULL;

CREATE TABLE audit_log (
  org_id uuid NOT NULL REFERENCES organisations,
  seq bigint NOT NULL,
  at timestamptz NOT NULL,
  actor_type text NOT NULL,
  actor_id text NOT NULL,
  action text NOT NULL,
  subject text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  prev_hash text NOT NULL,
  hash text NOT NULL,
  PRIMARY KEY (org_id, seq)
);

-- ───────────── Tamper evidence ─────────────
CREATE FUNCTION iso(t timestamptz) RETURNS text LANGUAGE sql STABLE SET timezone = 'UTC' AS
  $$ SELECT to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') $$;

CREATE FUNCTION consent_hash(e consent_events) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(e.id, e.org_id, e.principal_id, e.receipt_id, e.purpose_code,
    e.action, e.notice_version_id, e.language, e.source, e.identity_method, e.actor, iso(e.created_at))::text, 'UTF8')), 'hex') $$;

CREATE FUNCTION audit_hash(a audit_log) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(a.org_id, a.seq, iso(a.at), a.actor_type, a.actor_id, a.action,
    a.subject, a.details, a.prev_hash)::text, 'UTF8')), 'hex') $$;

-- seq, time and hashes are always assigned by the database, never by the caller.
CREATE FUNCTION audit_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE last audit_log;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.org_id::text, 42));
  SELECT * INTO last FROM audit_log WHERE org_id = NEW.org_id ORDER BY seq DESC LIMIT 1;
  NEW.seq := coalesce(last.seq, 0) + 1;
  NEW.at := clock_timestamp();
  NEW.prev_hash := coalesce(last.hash, repeat('0', 64));
  NEW.hash := audit_hash(NEW);
  RETURN NEW;
END $$;
CREATE TRIGGER audit_chain BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_before_insert();

CREATE FUNCTION consent_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.created_at := clock_timestamp();
  NEW.event_hash := consent_hash(NEW);
  RETURN NEW;
END $$;
CREATE TRIGGER consent_seal BEFORE INSERT ON consent_events FOR EACH ROW EXECUTE FUNCTION consent_before_insert();

-- Every consent event is automatically written into the audit chain.
CREATE FUNCTION consent_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_log (org_id, actor_type, actor_id, action, subject, details)
  VALUES (NEW.org_id, NEW.actor, NEW.principal_id::text, 'consent.' || NEW.action, 'consent:' || NEW.id,
    jsonb_build_object('event_hash', NEW.event_hash, 'purpose', NEW.purpose_code, 'receipt', NEW.receipt_id));
  RETURN NULL;
END $$;
CREATE TRIGGER consent_audit AFTER INSERT ON consent_events FOR EACH ROW EXECUTE FUNCTION consent_after_insert();

CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['audit_log','consent_events','notice_versions','agreement_acceptances'] LOOP
    EXECUTE format('CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION refuse_change()', t);
    EXECUTE format('CREATE TRIGGER no_truncate BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION refuse_change()', t);
  END LOOP;
END $$;

-- Returns one row per problem; no rows means the history is intact.
CREATE FUNCTION verify_history(o uuid) RETURNS TABLE (problem text) LANGUAGE sql STABLE AS $$
  WITH chain AS (
    SELECT a AS rec, a.seq, a.hash, a.prev_hash,
      lag(a.hash, 1, repeat('0', 64)) OVER (ORDER BY a.seq) AS expected_prev,
      row_number() OVER (ORDER BY a.seq) AS n
    FROM audit_log a WHERE a.org_id = o)
  SELECT 'Audit entry ' || seq || ' was changed or its link is broken' FROM chain
    WHERE hash <> audit_hash(rec) OR prev_hash <> expected_prev OR seq <> n
  UNION ALL
  SELECT 'Consent event ' || e.id || ' was changed' FROM consent_events e
    WHERE e.org_id = o AND e.event_hash <> consent_hash(e)
  UNION ALL
  SELECT 'Consent event ' || e.id || ' does not match the audit log' FROM consent_events e
    LEFT JOIN audit_log a ON a.org_id = e.org_id AND a.subject = 'consent:' || e.id AND a.details->>'event_hash' = e.event_hash
    WHERE e.org_id = o AND a.seq IS NULL
  UNION ALL
  SELECT 'Consent event for ' || a.subject || ' is missing' FROM audit_log a
    LEFT JOIN consent_events e ON e.org_id = a.org_id AND a.subject = 'consent:' || e.id
    WHERE a.org_id = o AND a.subject LIKE 'consent:%' AND e.id IS NULL
$$;
CREATE INDEX audit_subject ON audit_log (org_id, subject);

-- ───────────── Tenant isolation ─────────────
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['processors','purposes','notice_versions','notice_drafts','principals','consent_events',
    'principal_otps','principal_sessions','requests','processor_tasks','breaches','assessments','safeguards',
    'webhooks','webhook_deliveries','messages','audit_log'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I USING (org_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (org_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO dpdp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dpdp_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO dpdp_app;
REVOKE UPDATE, DELETE ON audit_log, consent_events, notice_versions, agreement_acceptances FROM dpdp_app;
REVOKE DELETE ON organisations, principals, requests, breaches, payments FROM dpdp_app;
REVOKE ALL ON schema_migrations FROM dpdp_app;
