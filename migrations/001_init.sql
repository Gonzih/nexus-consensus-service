-- nexus-consensus-service: initial schema

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TYPE truth_stability AS ENUM ('STABLE', 'CONTESTED', 'SPLIT', 'INVERSION');

CREATE TABLE analyses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  query_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  model_count INTEGER NOT NULL,
  agreement_score FLOAT NOT NULL CHECK (agreement_score >= 0 AND agreement_score <= 100),
  stability truth_stability NOT NULL,
  agreed_claims JSONB NOT NULL DEFAULT '[]',
  disputed_claims JSONB NOT NULL DEFAULT '[]',
  inversion_pairs JSONB NOT NULL DEFAULT '[]',
  similarity_matrix JSONB NOT NULL DEFAULT '{}',
  raw_responses JSONB NOT NULL DEFAULT '[]'
);

CREATE INDEX idx_analyses_query_id ON analyses(query_id);
CREATE INDEX idx_analyses_created_at ON analyses(created_at DESC);
CREATE INDEX idx_analyses_stability ON analyses(stability);
