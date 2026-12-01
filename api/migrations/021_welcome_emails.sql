-- One row per owner who has been sent the welcome email, so it is never sent twice.
CREATE TABLE IF NOT EXISTS welcome_emails (
  user_id text PRIMARY KEY,
  sent_at timestamptz NOT NULL DEFAULT now()
);
