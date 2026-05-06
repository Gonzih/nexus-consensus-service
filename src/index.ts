/**
 * nexus-consensus-service
 *
 * Consensus engine for the Convergence Pipeline.
 * Takes an array of model responses, computes semantic similarity,
 * detects inversions, classifies truth stability, and scores agreement.
 *
 * Role in pipeline: STEP 3 — after fan-out, before evidence recording
 *
 * Routes:
 *   POST /analyze       — submit responses, get consensus result + ID
 *   GET  /analysis/:id  — retrieve stored analysis
 *   GET  /health        — liveness check
 */

import express from 'express';
import { analyzeRouter } from './routes/analyze.js';
import { pool, runMigrations, healthCheck } from './lib/db.js';

const app = express();
const PORT = parseInt(process.env.PORT ?? '3001', 10);

app.use(express.json({ limit: '10mb' }));

// Request logging
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Health check
app.get('/health', async (_req, res) => {
  const db = await healthCheck();
  return res.status(db ? 200 : 503).json({
    status: db ? 'ok' : 'degraded',
    service: 'nexus-consensus-service',
    version: '0.1.0',
    db,
  });
});

// Routes
app.use('/analyze', analyzeRouter);
app.use('/analysis', analyzeRouter);

// 404
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

async function main() {
  if (process.env.DATABASE_URL) {
    try {
      await runMigrations();
    } catch (err) {
      console.warn('[main] migrations skipped (may already exist):', (err as Error).message);
    }
  } else {
    console.warn('[main] DATABASE_URL not set — running without persistence');
  }

  app.listen(PORT, () => {
    console.log(`[nexus-consensus-service] listening on :${PORT}`);
    console.log(`  POST /analyze`);
    console.log(`  GET  /analysis/:id`);
    console.log(`  GET  /health`);
  });
}

main().catch((err) => {
  console.error('[fatal]', err);
  pool.end();
  process.exit(1);
});
