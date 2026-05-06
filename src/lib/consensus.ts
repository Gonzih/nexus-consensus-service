/**
 * Consensus Engine — core logic for the Convergence Pipeline
 *
 * Computes:
 * - Semantic similarity scores between model response pairs (TF-IDF cosine)
 * - Inversion detection (direct contradiction via negation/antonym patterns)
 * - Truth stability classification: STABLE | CONTESTED | SPLIT | INVERSION
 * - Consensus agreement score 0-100
 * - Agreed vs. disputed claims
 *
 * Principle: friction between model disagreements = intelligence, not error.
 * NEVER collapse contradictions. Surface them as structured signal.
 */

export type TruthStability = 'STABLE' | 'CONTESTED' | 'SPLIT' | 'INVERSION';

export interface ModelResponse {
  model: string;
  provider: string;
  content: string;
  latency_ms?: number;
  metadata?: Record<string, unknown>;
}

export interface SimilarityPair {
  model_a: string;
  model_b: string;
  score: number; // 0-1
}

export interface InversionPair {
  model_a: string;
  model_b: string;
  claim_a: string;
  claim_b: string;
  inversion_signal: string;
}

export interface ConsensusResult {
  agreement_score: number; // 0-100
  stability: TruthStability;
  similarity_matrix: SimilarityPair[];
  agreed_claims: string[];
  disputed_claims: string[];
  inversion_pairs: InversionPair[];
}

// Tokenize text into term frequency map
function termFrequency(text: string): Map<string, number> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);

  const freq = new Map<string, number>();
  for (const token of tokens) {
    freq.set(token, (freq.get(token) ?? 0) + 1);
  }
  return freq;
}

// Cosine similarity between two TF maps
function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  const allTerms = new Set([...a.keys(), ...b.keys()]);
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const term of allTerms) {
    const va = a.get(term) ?? 0;
    const vb = b.get(term) ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Detect direct contradictions / inversions
const INVERSION_PATTERNS = [
  { signal: 'negation', a: /\bis\b/, b: /\bis not\b/ },
  { signal: 'negation', a: /\bwill\b/, b: /\bwill not\b/ },
  { signal: 'negation', a: /\bcan\b/, b: /\bcannot\b/ },
  { signal: 'negation', a: /\byes\b/, b: /\bno\b/ },
  { signal: 'antonym', a: /\bincreases?\b/, b: /\bdecreases?\b/ },
  { signal: 'antonym', a: /\bpositive\b/, b: /\bnegative\b/ },
  { signal: 'antonym', a: /\btrue\b/, b: /\bfalse\b/ },
  { signal: 'antonym', a: /\bsafe\b/, b: /\bdangerous\b/ },
  { signal: 'antonym', a: /\beffective\b/, b: /\bineffective\b/ },
  { signal: 'antonym', a: /\brecommend\b/, b: /\bagainst\b/ },
];

function detectInversion(
  contentA: string,
  contentB: string,
  modelA: string,
  modelB: string
): InversionPair | null {
  const lowerA = contentA.toLowerCase();
  const lowerB = contentB.toLowerCase();

  for (const pattern of INVERSION_PATTERNS) {
    const aHasFirst = pattern.a.test(lowerA);
    const bHasFirst = pattern.a.test(lowerB);
    const aHasSecond = pattern.b.test(lowerA);
    const bHasSecond = pattern.b.test(lowerB);

    if (aHasFirst && bHasSecond && !aHasSecond && !bHasFirst) {
      return {
        model_a: modelA,
        model_b: modelB,
        claim_a: contentA.slice(0, 200),
        claim_b: contentB.slice(0, 200),
        inversion_signal: `${pattern.signal}: pattern "${pattern.a.source}" vs "${pattern.b.source}"`,
      };
    }
  }

  return null;
}

// Extract key sentences as candidate claims
function extractClaims(content: string): string[] {
  return content
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20 && s.length < 300)
    .slice(0, 10);
}

// Find commonly asserted claims across responses
function findAgreedClaims(responses: ModelResponse[], threshold = 0.65): string[] {
  if (responses.length < 2) return [];

  const allClaims = responses.flatMap((r) => extractClaims(r.content));
  const agreed: string[] = [];

  for (const claim of allClaims) {
    const claimTf = termFrequency(claim);
    let supportCount = 0;

    for (const response of responses) {
      const respTf = termFrequency(response.content);
      const sim = cosineSimilarity(claimTf, respTf);
      if (sim >= threshold) supportCount++;
    }

    if (supportCount >= Math.ceil(responses.length * 0.6)) {
      agreed.push(claim);
    }
  }

  // Deduplicate similar claims
  const deduped: string[] = [];
  for (const claim of agreed) {
    const claimTf = termFrequency(claim);
    const isDuplicate = deduped.some((existing) => {
      return cosineSimilarity(claimTf, termFrequency(existing)) > 0.85;
    });
    if (!isDuplicate) deduped.push(claim);
  }

  return deduped.slice(0, 10);
}

function findDisputedClaims(responses: ModelResponse[], similarityPairs: SimilarityPair[]): string[] {
  if (responses.length < 2) return [];

  const lowSimilarityPairs = similarityPairs.filter((p) => p.score < 0.4);
  const disputed: string[] = [];

  for (const pair of lowSimilarityPairs) {
    const respA = responses.find((r) => r.model === pair.model_a);
    const respB = responses.find((r) => r.model === pair.model_b);
    if (!respA || !respB) continue;

    const claimsA = extractClaims(respA.content).slice(0, 3);
    const claimsB = extractClaims(respB.content).slice(0, 3);

    for (const ca of claimsA) {
      for (const cb of claimsB) {
        const sim = cosineSimilarity(termFrequency(ca), termFrequency(cb));
        if (sim < 0.3 && ca.length > 30 && cb.length > 30) {
          disputed.push(`[${pair.model_a}] ${ca}`);
          disputed.push(`[${pair.model_b}] ${cb}`);
        }
      }
    }
  }

  return [...new Set(disputed)].slice(0, 10);
}

function classifyStability(
  agreementScore: number,
  inversionPairs: InversionPair[],
  responses: ModelResponse[]
): TruthStability {
  if (inversionPairs.length > 0) return 'INVERSION';

  // Check if responses split into roughly equal opposing camps
  const modelCount = responses.length;
  if (modelCount >= 3 && agreementScore < 40) {
    return 'SPLIT';
  }

  if (agreementScore >= 70) return 'STABLE';
  return 'CONTESTED';
}

export function computeConsensus(responses: ModelResponse[]): ConsensusResult {
  if (responses.length === 0) {
    return {
      agreement_score: 0,
      stability: 'SPLIT',
      similarity_matrix: [],
      agreed_claims: [],
      disputed_claims: [],
      inversion_pairs: [],
    };
  }

  if (responses.length === 1) {
    return {
      agreement_score: 100,
      stability: 'STABLE',
      similarity_matrix: [],
      agreed_claims: extractClaims(responses[0].content).slice(0, 5),
      disputed_claims: [],
      inversion_pairs: [],
    };
  }

  // Build similarity matrix
  const similarityMatrix: SimilarityPair[] = [];
  const inversionPairs: InversionPair[] = [];

  for (let i = 0; i < responses.length; i++) {
    for (let j = i + 1; j < responses.length; j++) {
      const a = responses[i];
      const b = responses[j];

      const tfA = termFrequency(a.content);
      const tfB = termFrequency(b.content);
      const score = cosineSimilarity(tfA, tfB);

      similarityMatrix.push({ model_a: a.model, model_b: b.model, score });

      const inversion = detectInversion(a.content, b.content, a.model, b.model);
      if (inversion) inversionPairs.push(inversion);
    }
  }

  // Agreement score = mean pairwise similarity * 100
  const meanSim =
    similarityMatrix.reduce((sum, p) => sum + p.score, 0) / similarityMatrix.length;
  const agreementScore = Math.round(meanSim * 100);

  const stability = classifyStability(agreementScore, inversionPairs, responses);
  const agreedClaims = findAgreedClaims(responses);
  const disputedClaims = findDisputedClaims(responses, similarityMatrix);

  return {
    agreement_score: agreementScore,
    stability,
    similarity_matrix: similarityMatrix,
    agreed_claims: agreedClaims,
    disputed_claims: disputedClaims,
    inversion_pairs: inversionPairs,
  };
}
