import {
  StrategyDefinitionV1,
  ValidationResult,
  validateStrategyV1,
} from './sdl';

import {
  compileProductionStrategy,
} from './strategy-compiler';

export type RouterProfile = {
  baseUrl: string;
  model: string;
  apiKey: string;
};

export type ArtifactSummary = {
  name: string;
  mediaType: string;
  size: number;
  text?: string;
};

export type ArchitectTurn = {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
};

export type ArchitectState = {
  strategy: StrategyDefinitionV1 | null;
  validation: ValidationResult | null;
  turns: ArchitectTurn[];
  questions: string[];
  busy: boolean;
  error: string | null;
};

const MAX_ARTIFACT_TEXT = 20_000;
const MAX_TURNS = 12;
const TIMEOUT_MS = 45_000;

const SYSTEM_PROMPT = `You are StrategyArchitect in an open agentic equity-research website.
Your only job is to extract, clarify, and update a Strategy Definition Language V1 object.

NON-NEGOTIABLE RULES
1. Never invent an investment rule, formula, data source, date, cost, benchmark, execution time, or portfolio parameter.
2. Use status "extracted" only for values directly present in user text or artifacts.
3. Use status "inferred" only for a plausible interpretation that still requires confirmation.
4. Use status "missing" and null for required values not supplied.
5. Use status "conflicting" when sources disagree.
6. Use status "unsupported" when the requested calculation cannot be represented by the supplied SDL vocabulary.
7. Preserve each rule's provenance using sourceType, sourceName, locator, and a short excerpt.
8. Do not calculate returns, ranks, prices, NAV, risk metrics, or backtest results.
9. Do not output executable code.
10. Return JSON only, with exactly two top-level properties: "strategy" and "assistantMessage".
11. Ask no more than four targeted questions at once. Ask only material questions needed for an executable backtest.
12. Never place credentials or private context in the strategy.

SUPPORTED INDICATORS
momentum, fip, sma, ema, rsi, volatility, drawdown, price, volume, custom_external.

The returned strategy must preserve schemaVersion "1.0" and match the SDL object supplied in the user message.`;

function endpoint(baseUrl: string) {
  return `${baseUrl.replace(/\/$/, '')}/chat/completions`;
}

function safeJson(text: string): any {
  const cleaned = text.trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/, '')
    .trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first < 0 || last <= first) throw new Error('The model did not return a JSON object.');
  return JSON.parse(cleaned.slice(first, last + 1));
}

function assertSafeStrategy(candidate: any): StrategyDefinitionV1 {
  if (!candidate || candidate.schemaVersion !== '1.0') throw new Error('Invalid SDL version.');
  if (!candidate.id || !candidate.name || !candidate.description) throw new Error('Strategy identity is incomplete.');
  if (!candidate.universe || !candidate.data || !Array.isArray(candidate.indicators)) throw new Error('Core SDL sections are missing.');
  if (!candidate.ranking || !candidate.selection || !candidate.portfolio) throw new Error('Portfolio SDL sections are missing.');
  if (!candidate.rebalance || !candidate.execution || !candidate.backtest || !candidate.approval) throw new Error('Execution SDL sections are missing.');
  candidate.approval = { approved: false };
  return candidate as StrategyDefinitionV1;
}

async function callRouter(profile: RouterProfile, messages: {role:string;content:string}[]) {
  if (!/^https:\/\//i.test(profile.baseUrl) && !/^http:\/\/localhost(?::\d+)?/i.test(profile.baseUrl)) {
    throw new Error('Use HTTPS, except for localhost development.');
  }
  if (!profile.model.trim()) throw new Error('Model is required.');
  if (!profile.apiKey.trim()) throw new Error('API key is required.');

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(endpoint(profile.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${profile.apiKey}`,
      },
      body: JSON.stringify({
        model: profile.model,
        temperature: 0.1,
        stream: false,
        messages,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Router returned HTTP ${response.status}: ${body.slice(0, 300)}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('Router response did not contain assistant content.');
    return content;
  } finally {
    window.clearTimeout(timer);
  }
}

function artifactContext(artifacts: ArtifactSummary[]) {
  return artifacts.map(a => ({
    name: a.name,
    mediaType: a.mediaType,
    size: a.size,
    text: a.text?.slice(0, MAX_ARTIFACT_TEXT),
  }));
}

export async function architectInitialTurn(
  narrative: string,
  artifacts: ArtifactSummary[],
  profile?: RouterProfile,
): Promise<{strategy: StrategyDefinitionV1; assistantMessage: string; validation: ValidationResult}> {
  if (!narrative.trim()) throw new Error('Describe the strategy before starting the architect.');

  // Safe deterministic fallback keeps the product usable before inference is configured.
  if (!profile) {
    const strategy = compileProductionStrategy(narrative);
    const validation = validateStrategyV1(strategy);
    return {
      strategy,
      validation,
      assistantMessage: validation.questions.length
        ? `I extracted the rules I could verify. Please answer these questions: ${validation.questions.slice(0,4).join(' ')}`
        : 'I extracted the strategy. Review every rule before approval.',
    };
  }

  const skeleton = compileProductionStrategy(narrative);
  const userPayload = {
    task: 'Extract the user strategy into SDL V1. Preserve missing fields. Return JSON only.',
    narrative,
    artifacts: artifactContext(artifacts),
    sdlSkeleton: skeleton,
  };
  const raw = await callRouter(profile, [
    {role:'system', content:SYSTEM_PROMPT},
    {role:'user', content:JSON.stringify(userPayload)},
  ]);
  const parsed = safeJson(raw);
  const strategy = assertSafeStrategy(parsed.strategy);
  const validation = validateStrategyV1(strategy);
  return {strategy, validation, assistantMessage:String(parsed.assistantMessage || 'Review the extracted strategy.')};
}

export async function architectFollowUp(
  current: StrategyDefinitionV1,
  priorTurns: ArchitectTurn[],
  answer: string,
  profile?: RouterProfile,
): Promise<{strategy: StrategyDefinitionV1; assistantMessage: string; validation: ValidationResult}> {
  if (!answer.trim()) throw new Error('Enter an answer before continuing.');
  if (!profile) throw new Error('Follow-up interpretation requires an inference router. You can still edit SDL fields manually.');

  const payload = {
    task: 'Update the existing SDL using only the new user answer. Keep unrelated fields unchanged. Return JSON only.',
    currentStrategy: current,
    currentValidation: validateStrategyV1(current),
    recentConversation: priorTurns.slice(-MAX_TURNS),
    userAnswer: answer,
  };
  const raw = await callRouter(profile, [
    {role:'system', content:SYSTEM_PROMPT},
    {role:'user', content:JSON.stringify(payload)},
  ]);
  const parsed = safeJson(raw);
  const strategy = assertSafeStrategy(parsed.strategy);
  const validation = validateStrategyV1(strategy);
  return {strategy, validation, assistantMessage:String(parsed.assistantMessage || 'I updated the strategy. Review the changes.')};
}

export function publicRouterProfile(profile: RouterProfile) {
  return {baseUrl: profile.baseUrl, model: profile.model};
}
