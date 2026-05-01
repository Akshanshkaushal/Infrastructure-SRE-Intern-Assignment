CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS work_items (
  id uuid PRIMARY KEY,
  component_id text NOT NULL,
  component_type text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('P0', 'P1', 'P2', 'P3')),
  title text NOT NULL,
  status text NOT NULL CHECK (status IN ('OPEN', 'INVESTIGATING', 'RESOLVED', 'CLOSED')),
  first_signal_at timestamptz NOT NULL,
  last_signal_at timestamptz NOT NULL,
  signal_count integer NOT NULL DEFAULT 0,
  alert_channels jsonb NOT NULL DEFAULT '[]'::jsonb,
  escalation_minutes integer NOT NULL DEFAULT 60,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_work_items_status_severity
  ON work_items (status, severity, first_signal_at);

CREATE INDEX IF NOT EXISTS idx_work_items_component_active
  ON work_items (component_id, status, last_signal_at DESC);

CREATE TABLE IF NOT EXISTS rca_records (
  id uuid PRIMARY KEY,
  work_item_id uuid NOT NULL UNIQUE REFERENCES work_items(id) ON DELETE CASCADE,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  category text NOT NULL,
  fix_applied text NOT NULL,
  prevention_steps text NOT NULL,
  submitted_by text NOT NULL,
  mttr_seconds integer NOT NULL CHECK (mttr_seconds >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS work_item_signal_links (
  work_item_id uuid NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  signal_id text NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (work_item_id, signal_id)
);

DROP INDEX IF EXISTS idx_signal_links_signal_id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_signal_links_signal_id_unique
  ON work_item_signal_links (signal_id);

CREATE TABLE IF NOT EXISTS work_item_transitions (
  id uuid PRIMARY KEY,
  work_item_id uuid NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  from_status text NOT NULL,
  to_status text NOT NULL,
  actor text NOT NULL,
  transitioned_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_work_item_transitions_work_item
  ON work_item_transitions (work_item_id, transitioned_at DESC);

CREATE TABLE IF NOT EXISTS signal_aggregates (
  bucket timestamptz NOT NULL,
  component_id text NOT NULL,
  component_type text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('P0', 'P1', 'P2', 'P3')),
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, component_id, severity)
);

CREATE INDEX IF NOT EXISTS idx_signal_aggregates_bucket
  ON signal_aggregates (bucket DESC);
