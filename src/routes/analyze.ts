/**
 * POST /analyze — submit model responses for consensus analysis
 * GET  /analysis/:id — retrieve a stored analysis
 *
 * OpenAPI:
 * paths:
 *   /analyze:
 *     post:
 *       summary: Compute consensus across model responses
 *       requestBody:
 *         required: true
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [query_id, responses]
 *               properties:
 *                 query_id:
 *                   type: string
 *                   format: uuid
 *                 responses:
 *                   type: array
 *                   items:
 *                     type: object
 *                     required: [model, provider, content]
 *       responses:
 *         '200':
 *           description: Consensus analysis result
 */

import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../lib/db.js';
import { computeConsensus, type ModelResponse } from '../lib/consensus.js';

export const analyzeRouter = Router();

const ModelResponseSchema = z.object({
  model: z.string(),
  provider: z.string(),
  content: z.string().min(1),
  latency_ms: z.number().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const AnalyzeRequestSchema = z.object({
  query_id: z.string().uuid(),
  responses: z.array(ModelResponseSchema).min(1).max(20),
});

analyzeRouter.post('/', async (req, res) => {
  try {
    const body = AnalyzeRequestSchema.safeParse(req.body);
    if (!body.success) {
      return res.status(400).json({ error: 'Invalid request', details: body.error.issues });
    }

    const { query_id, responses } = body.data;
    const result = computeConsensus(responses as ModelResponse[]);

    const id = uuidv4();
    await pool.query(
      `INSERT INTO analyses (
        id, query_id, model_count, agreement_score, stability,
        agreed_claims, disputed_claims, inversion_pairs, similarity_matrix, raw_responses
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        id,
        query_id,
        responses.length,
        result.agreement_score,
        result.stability,
        JSON.stringify(result.agreed_claims),
        JSON.stringify(result.disputed_claims),
        JSON.stringify(result.inversion_pairs),
        JSON.stringify(result.similarity_matrix),
        JSON.stringify(responses),
      ]
    );

    return res.status(200).json({
      id,
      query_id,
      model_count: responses.length,
      agreement_score: result.agreement_score,
      stability: result.stability,
      agreed_claims: result.agreed_claims,
      disputed_claims: result.disputed_claims,
      inversion_pairs: result.inversion_pairs,
      similarity_matrix: result.similarity_matrix,
    });
  } catch (err) {
    console.error('[analyze] error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

analyzeRouter.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('SELECT * FROM analyses WHERE id = $1', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Analysis not found' });
    }

    const row = result.rows[0];
    return res.json({
      id: row.id,
      query_id: row.query_id,
      created_at: row.created_at,
      model_count: row.model_count,
      agreement_score: row.agreement_score,
      stability: row.stability,
      agreed_claims: row.agreed_claims,
      disputed_claims: row.disputed_claims,
      inversion_pairs: row.inversion_pairs,
      similarity_matrix: row.similarity_matrix,
    });
  } catch (err) {
    console.error('[analyze] GET error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});
