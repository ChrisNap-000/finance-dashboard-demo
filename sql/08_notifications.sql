-- Push notifications: which devices get them, which alerts are on, what was
-- already sent, and the transactions the daily job checks. Run after 01 to 06, then run 06_sync_and_server.sql again:
-- it adds the MFA rule to these tables and removes the public key's access.
-- Safe to run again at any time: saved devices, choices and history are kept.

BEGIN;


-- ============================================================
-- 1. push_subscriptions
-- ============================================================
-- One row per device that turned notifications on. endpoint is the address
-- Apple, Google, Mozilla or Microsoft gave that browser; p256dh_key and
-- auth_secret encrypt each message so only that device can read it.
--
-- Only the server reads and writes this table, with the service role key
-- (src/app/api/notifications/, scripts/send-notifications.mjs), so signed-in
-- users get no permission on it. The policy is a second layer.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  push_subscription_id  SERIAL PRIMARY KEY,
  endpoint              TEXT NOT NULL UNIQUE,
  p256dh_key            TEXT NOT NULL,
  auth_secret           TEXT NOT NULL,
  device_name           TEXT NOT NULL,
  user_id               UUID NOT NULL REFERENCES auth.users(id),
  inserted_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON push_subscriptions FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO service_role;

DROP POLICY IF EXISTS "users_own_push_subscriptions" ON push_subscriptions;
CREATE POLICY "users_own_push_subscriptions" ON push_subscriptions
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ============================================================
-- 2. notification_settings
-- ============================================================
-- One row per user: a switch per alert, for all of their devices. No row means
-- the defaults below. show_details puts names and amounts in the message, which
-- can be read on a locked phone, so it starts off.
CREATE TABLE IF NOT EXISTS notification_settings (
  notification_settings_id  SERIAL PRIMARY KEY,
  new_records               BOOLEAN NOT NULL DEFAULT TRUE,
  connection                BOOLEAN NOT NULL DEFAULT TRUE,
  retirement                BOOLEAN NOT NULL DEFAULT TRUE,
  budget                    BOOLEAN NOT NULL DEFAULT TRUE,
  subscription              BOOLEAN NOT NULL DEFAULT TRUE,
  suspicious                BOOLEAN NOT NULL DEFAULT TRUE,
  show_details              BOOLEAN NOT NULL DEFAULT FALSE,
  user_id                   UUID NOT NULL UNIQUE DEFAULT auth.uid() REFERENCES auth.users(id),
  inserted_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON notification_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON notification_settings TO service_role;

DROP POLICY IF EXISTS "users_read_own_notification_settings" ON notification_settings;
CREATE POLICY "users_read_own_notification_settings" ON notification_settings
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_notification_settings" ON notification_settings;
CREATE POLICY "users_insert_own_notification_settings" ON notification_settings
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_update_own_notification_settings" ON notification_settings;
CREATE POLICY "users_update_own_notification_settings" ON notification_settings
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_notification_settings_updated_at
  BEFORE UPDATE ON notification_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ============================================================
-- 3. notification_log
-- ============================================================
-- When each alert was last sent, so the daily job doesn't repeat itself.
-- alert_key names one situation, such as 'connection:3'. The job deletes a
-- connection's row once it works again, so the next failure alerts right away.
-- It holds no names or amounts beyond what is in the key.
--
-- Signed-in users can read their own rows. Only the job writes.
CREATE TABLE IF NOT EXISTS notification_log (
  notification_log_id  SERIAL PRIMARY KEY,
  alert_key            TEXT NOT NULL,
  sent_at              TIMESTAMPTZ NOT NULL,
  user_id              UUID NOT NULL REFERENCES auth.users(id),
  inserted_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, alert_key)
);

ALTER TABLE notification_log ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON notification_log FROM authenticated;
GRANT SELECT ON notification_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON notification_log TO service_role;

DROP POLICY IF EXISTS "users_read_own_notification_log" ON notification_log;
CREATE POLICY "users_read_own_notification_log" ON notification_log
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE TRIGGER trg_notification_log_updated_at
  BEFORE UPDATE ON notification_log
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();


-- ============================================================
-- 4. get_user_transactions()
-- ============================================================
-- Every transaction of one user, pending ones included, with the same columns
-- and rules as get_filtered_transactions (sql/04_app_functions.sql): overrides
-- applied, and is_pnl_included for pnl_flag. The daily job needs its own
-- because it uses the service role key, which skips row-level security, and
-- get_filtered_transactions would then return every user's rows. inserted_at is
-- extra: it tells the job which rows are new.
CREATE OR REPLACE FUNCTION get_user_transactions(p_user_id UUID)
RETURNS TABLE (
  transaction_id INT,
  transaction_date DATE,
  account_name TEXT,
  transaction_type TEXT,
  vendor_name TEXT,
  amount NUMERIC,
  category TEXT,
  notes TEXT,
  pnl_flag BOOLEAN,
  is_pending BOOLEAN,
  inserted_at TIMESTAMPTZ
)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    t.transaction_id,
    t.transaction_date,
    a.account_name,
    COALESCE(ovr.transaction_type, t.transaction_type),
    COALESCE(ovr.vendor_name, t.vendor_name),
    t.amount,
    COALESCE(ovr.category, t.category),
    COALESCE(ovr.notes, t.notes),
    is_pnl_included(ovr.pnl_override, a.account_name, t.amount, COALESCE(ovr.transaction_type, t.transaction_type), COALESCE(ovr.vendor_name, t.vendor_name)),
    t.is_pending,
    t.inserted_at
  FROM fct_transactions t
  JOIN dim_accounts a ON a.account_id = t.account_id
  LEFT JOIN transaction_overrides ovr ON ovr.transaction_id = t.transaction_id
  WHERE t.user_id = p_user_id;
$$;

REVOKE EXECUTE ON FUNCTION get_user_transactions(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_user_transactions(UUID) TO authenticated, service_role;


-- Inserting into a table with a SERIAL id also needs its sequence
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

COMMIT;
