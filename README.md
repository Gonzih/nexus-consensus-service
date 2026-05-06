# nexus-consensus-service

Consensus engine for the [Balanced Intelligence Convergence Pipeline](https://github.com/Gonzih/nexus-protocols).

**Role in pipeline: STEP 3** — receives model responses after fan-out, before Evidence Ladder recording.

## Core principle

> "NEVER depend on ONE. Never accept ONE answer, never rely on ONE source."
> Friction between model disagreements = intelligence, not error.

This service does not collapse contradictions. It surfaces them as structured signal.

## What it computes

Given an array of model responses, it produces:

- **Semantic similarity scores** between all response pairs (TF-IDF cosine)
- **Inversion detection** — direct contradictions via negation/antonym pattern matching
- **Truth stability classification**: `STABLE` | `CONTESTED` | `SPLIT` | `INVERSION`
- **Consensus agreement score** 0–100 (mean pairwise similarity)
- **Agreed claims** — sentences supported by ≥60% of models
- **Disputed claims** — content where models diverge

## Routes

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/analyze` | Submit model responses, get consensus analysis + stored ID |
| `GET` | `/analysis/:id` | Retrieve a stored analysis by ID |
| `GET` | `/health` | Service liveness check |

### POST /analyze

```json
{
  "query_id": "uuid",
  "responses": [
    { "model": "gpt-4o", "provider": "openai", "content": "..." },
    { "model": "claude-3-5-sonnet-20241022", "provider": "anthropic", "content": "..." },
    { "model": "gemini-1.5-pro", "provider": "gemini", "content": "..." }
  ]
}
```

Response:
```json
{
  "id": "uuid",
  "query_id": "uuid",
  "model_count": 3,
  "agreement_score": 72,
  "stability": "STABLE",
  "agreed_claims": ["..."],
  "disputed_claims": [],
  "inversion_pairs": [],
  "similarity_matrix": [
    { "model_a": "gpt-4o", "model_b": "claude-3-5-sonnet-20241022", "score": 0.74 }
  ]
}
```

## Truth stability classifications

| Classification | Meaning |
|---------------|---------|
| `STABLE` | Agreement ≥ 70%, no inversions |
| `CONTESTED` | Agreement 40–69%, no inversions |
| `SPLIT` | < 40% agreement across ≥3 models |
| `INVERSION` | Direct contradiction detected between any two models |

## Environment

```bash
DATABASE_URL=postgresql://...
PORT=3001
```

## Development

```bash
npm ci
npm run dev
npm test
npm run build
```

## Deploy (Railway)

```bash
railway up
```

Uses `railway.toml` with healthcheck at `/health`.
