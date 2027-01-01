-- case insensitive usernames
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE "user" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  email text NOT NULL,
  google_sub text NOT NULL,
  username citext,
  avatar_url text,
  is_banned boolean NOT NULL DEFAULT false,
  birthdate date,
  pronouns text[] NOT NULL DEFAULT '{}',
  terms_accepted_at timestamptz,
  last_moment_created_at timestamptz,
  CONSTRAINT user_google_sub_key UNIQUE (google_sub),
  CONSTRAINT user_username_key UNIQUE (username),
  CONSTRAINT user_username_format CHECK (username::text ~ '^[A-Za-z0-9_.-]{3,24}$'),
  CONSTRAINT user_avatar_url_https CHECK (avatar_url ~ '^https://' AND length(avatar_url) <= 2048),
  CONSTRAINT user_pronouns_allowed CHECK (pronouns <@ ARRAY['she/her', 'he/him', 'they/them']::text[])
);

-- only the sha256 of the cookie token lives here, a dump cannot be replayed as a login
CREATE TABLE session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash bytea NOT NULL,
  user_id uuid NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  rate_window_started_at timestamptz NOT NULL DEFAULT now(),
  rate_window_count integer NOT NULL DEFAULT 0,
  CONSTRAINT session_token_hash_key UNIQUE (token_hash)
);
CREATE INDEX session_user_id_idx ON session (user_id);
CREATE INDEX session_expires_at_idx ON session (expires_at);

CREATE TABLE tombstone (
  google_sub text PRIMARY KEY,
  reason text NOT NULL CONSTRAINT tombstone_reason_allowed CHECK (reason IN ('banned', 'underage')),
  report_summary text,
  created_at timestamptz NOT NULL DEFAULT now()
);
