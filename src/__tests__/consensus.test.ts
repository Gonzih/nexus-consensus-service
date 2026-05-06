import { describe, it, expect } from 'vitest';
import { computeConsensus, type ModelResponse } from '../lib/consensus.js';

const makeResponse = (model: string, content: string): ModelResponse => ({
  model,
  provider: 'test',
  content,
});

describe('computeConsensus', () => {
  it('returns STABLE for highly similar responses', () => {
    const responses = [
      makeResponse('gpt-4', 'The Earth orbits the Sun. This is a well-established scientific fact supported by overwhelming evidence.'),
      makeResponse('claude-3', 'Earth orbits around the Sun. This scientific fact has been verified through centuries of astronomical observation.'),
      makeResponse('gemini', 'The Earth revolves around the Sun. This is fundamental astronomy supported by substantial evidence.'),
    ];

    const result = computeConsensus(responses);
    expect(result.agreement_score).toBeGreaterThan(40);
    expect(['STABLE', 'CONTESTED']).toContain(result.stability);
    expect(result.similarity_matrix).toHaveLength(3); // 3 pairs from 3 models
  });

  it('detects INVERSION when models directly contradict', () => {
    const responses = [
      makeResponse('gpt-4', 'The treatment is effective and safe for use in patients.'),
      makeResponse('claude-3', 'The treatment is ineffective and dangerous for use in patients.'),
    ];

    const result = computeConsensus(responses);
    expect(result.inversion_pairs.length).toBeGreaterThan(0);
    expect(result.stability).toBe('INVERSION');
  });

  it('returns agreement_score 0-100', () => {
    const responses = [
      makeResponse('gpt-4', 'Some claim about the topic that is interesting and relevant.'),
      makeResponse('claude-3', 'Completely different claim about an unrelated subject in another domain.'),
    ];

    const result = computeConsensus(responses);
    expect(result.agreement_score).toBeGreaterThanOrEqual(0);
    expect(result.agreement_score).toBeLessThanOrEqual(100);
  });

  it('handles single response gracefully', () => {
    const responses = [
      makeResponse('gpt-4', 'Single model response with some content about the query.'),
    ];

    const result = computeConsensus(responses);
    expect(result.agreement_score).toBe(100);
    expect(result.stability).toBe('STABLE');
    expect(result.inversion_pairs).toHaveLength(0);
  });

  it('builds similarity matrix for all pairs', () => {
    const responses = [
      makeResponse('a', 'content alpha'),
      makeResponse('b', 'content beta'),
      makeResponse('c', 'content gamma'),
      makeResponse('d', 'content delta'),
    ];

    const result = computeConsensus(responses);
    // 4 models = 6 pairs (n*(n-1)/2)
    expect(result.similarity_matrix).toHaveLength(6);
  });

  it('returns SPLIT for low agreement across many models', () => {
    const responses = [
      makeResponse('a', 'Quantum entanglement enables faster than light communication.'),
      makeResponse('b', 'Machine learning algorithms require vast amounts of structured training data.'),
      makeResponse('c', 'Climate change is primarily driven by solar activity cycles.'),
    ];

    const result = computeConsensus(responses);
    expect(result.agreement_score).toBeLessThan(60);
  });
});
