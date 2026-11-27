import {
  AgenticBrowserRuntime,
  type ToolCall,
  type ToolOutcome,
} from './runtime';
import type { RouterProfile } from './architect';

export type ChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: OpenAIToolCall[];
};

export type OpenAIToolCall = {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
};

export type ModelToolLoopResult = {
  finalText: string;
  messages: ChatMessage[];
  toolOutcomes: ToolOutcome[];
  rounds: number;
};

export type ModelToolLoopOptions = {
  profile: RouterProfile;
  runtime: AgenticBrowserRuntime;
  systemPrompt: string;
  userMessage: string;
  existingMessages?: ChatMessage[];
  maxRounds?: number;
  timeoutMs?: number;
};

const DEFAULT_MAX_ROUNDS = 6;
const DEFAULT_TIMEOUT_MS = 45_000;

function routerEndpoint(baseUrl: string) {
  return `${baseUrl.replace(/\/$/, '')}/chat/completions`;
}

function validateProfile(profile: RouterProfile) {
  const localhost = /^http:\/\/localhost(?::\d+)?(?:\/|$)/i.test(profile.baseUrl);
  const https = /^https:\/\//i.test(profile.baseUrl);
  if (!https && !localhost) {
    throw new Error('Router must use HTTPS except during localhost development.');
  }
  if (!profile.model.trim()) throw new Error('Router model is required.');
  if (!profile.apiKey.trim()) throw new Error('Router API key is required.');
}

function parseArguments(raw: string): unknown {
  try {
    const value = JSON.parse(raw || '{}');
    if (value === null || Array.isArray(value) || typeof value !== 'object') {
      throw new Error('Tool arguments must be a JSON object.');
    }
    return value;
  } catch (error) {
    throw new Error(
      `Invalid tool arguments: ${error instanceof Error ? error.message : 'JSON parse failed.'}`,
    );
  }
}

async function requestModel(
  profile: RouterProfile,
  messages: ChatMessage[],
  tools: unknown[],
  timeoutMs: number,
) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(routerEndpoint(profile.baseUrl), {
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
        tools,
        tool_choice: 'auto',
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Router HTTP ${response.status}: ${body.slice(0, 400)}`);
    }

    const data = await response.json();
    const message = data?.choices?.[0]?.message;
    if (!message || message.role !== 'assistant') {
      throw new Error('Router returned no assistant message.');
    }

    return message as ChatMessage;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function runModelToolLoop(
  options: ModelToolLoopOptions,
): Promise<ModelToolLoopResult> {
  validateProfile(options.profile);

  const maxRounds = Math.max(1, Math.min(options.maxRounds ?? DEFAULT_MAX_ROUNDS, 12));
  const timeoutMs = Math.max(1_000, Math.min(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 120_000));
  const runtime = options.runtime;
  const tools = runtime.listModelVisibleSiteActions();

  if (!tools.length) throw new Error('No registered model-visible site actions are available.');

  runtime.beginExecution();

  const messages: ChatMessage[] = [
    { role: 'system', content: options.systemPrompt },
    ...(options.existingMessages ?? []),
    { role: 'user', content: options.userMessage },
  ];

  const outcomes: ToolOutcome[] = [];

  for (let round = 1; round <= maxRounds; round += 1) {
    const assistant = await requestModel(options.profile, messages, tools, timeoutMs);
    messages.push(assistant);

    const requested = assistant.tool_calls ?? [];
    if (!requested.length) {
      const finalText = typeof assistant.content === 'string' ? assistant.content : '';
      if (!finalText.trim()) throw new Error('Model finished without text or tool calls.');
      return { finalText, messages, toolOutcomes: outcomes, rounds: round };
    }

    const calls: ToolCall[] = requested.map(call => ({
      id: call.id,
      name: call.function.name,
      arguments: parseArguments(call.function.arguments),
    }));

    const roundOutcomes = await runtime.dispatchToolCalls(calls);
    outcomes.push(...roundOutcomes);

    for (const outcome of roundOutcomes) {
      messages.push(runtime.toModelToolMessage(outcome) as ChatMessage);
    }
  }

  throw new Error(`Model tool loop stopped after ${maxRounds} rounds without a final answer.`);
}
