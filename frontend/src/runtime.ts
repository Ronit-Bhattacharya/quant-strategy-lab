import { invokeSiteAction, siteActions, type SiteAction } from './capabilities';

export type AgentDefinition = {
  name: string;
  function?: { description?: string };
  instructions?: string;
  tools?: unknown[];
  input_schema?: object;
  output_schema?: object;
};

export type NetworkDefinition = {
  metadata?: { name?: string; description?: string; front_man?: string };
  tools?: AgentDefinition[];
};

export type ToolCall = {
  id: string;
  name: string;
  arguments: unknown;
};

export type ToolOutcome = {
  toolCallId: string;
  name: string;
  status: 'success' | 'failed' | 'denied' | 'unknown';
  result?: unknown;
  error?: string;
};

export type RuntimeLimits = {
  maxToolCalls: number;
  maxElapsedMs: number;
};

export type RuntimeEvent = {
  type: 'tool_proposed' | 'tool_started' | 'tool_finished' | 'tool_failed';
  name: string;
  at: string;
  details?: unknown;
};

type ConfirmationHandler = (proposal: {
  action: SiteAction;
  call: ToolCall;
}) => Promise<boolean>;

const DEFAULT_LIMITS: RuntimeLimits = {
  maxToolCalls: 12,
  maxElapsedMs: 90_000,
};

export class AgenticBrowserRuntime {
  network?: NetworkDefinition;
  readonly events: RuntimeEvent[] = [];
  readonly limits: RuntimeLimits;
  private toolCalls = 0;
  private startedAt = 0;
  private confirmation?: ConfirmationHandler;

  constructor(options?: {
    limits?: Partial<RuntimeLimits>;
    confirmation?: ConfirmationHandler;
  }) {
    this.limits = { ...DEFAULT_LIMITS, ...(options?.limits || {}) };
    this.confirmation = options?.confirmation;
  }

  async load(manifestUrl = '/agent-manifest.json', networkName = 'quant_strategy_lab') {
    const manifest = await fetch(manifestUrl).then(r => {
      if (!r.ok) throw new Error(`Manifest HTTP ${r.status}`);
      return r.json();
    });
    const entry = manifest.networks?.find((n: any) => n.name === networkName);
    if (!entry) throw new Error(`Exact network '${networkName}' not found`);
    const url = new URL(entry.hocon, new URL(manifestUrl, window.location.href));
    const network = await fetch(url).then(r => {
      if (!r.ok) throw new Error(`Network HTTP ${r.status}`);
      return r.json();
    });
    this.validate(network, entry.front_man);
    this.network = network;
    return network;
  }

  validate(n: NetworkDefinition, manifestFront?: string) {
    if (!n || !Array.isArray(n.tools) || !n.tools.length) throw new Error('Network has no agents');
    const names = n.tools.map(a => a.name);
    if (new Set(names).size !== names.length) throw new Error('Duplicate agent names');
    const front = manifestFront || n.metadata?.front_man;
    if (!front || !names.includes(front)) throw new Error('Invalid or missing front agent');
    for (const agent of n.tools) {
      for (const tool of agent.tools || []) {
        if (typeof tool === 'string' && !names.includes(tool) && !tool.startsWith('http')) {
          throw new Error(`Missing agent reference: ${tool}`);
        }
      }
    }
    return true;
  }

  beginExecution() {
    this.startedAt = Date.now();
    this.toolCalls = 0;
    this.events.length = 0;
  }

  listModelVisibleSiteActions() {
    return Array.from(siteActions.values()).map(action => ({
      type: 'function',
      function: {
        name: action.name,
        description: action.purpose,
        parameters: action.inputSchema,
      },
    }));
  }

  async dispatchToolCall(call: ToolCall): Promise<ToolOutcome> {
    if (!this.startedAt) this.beginExecution();
    this.enforceBudget();

    const action = siteActions.get(call.name);
    if (!action) {
      return this.fail(call, `Unknown or unavailable site action '${call.name}'.`);
    }

    this.events.push({ type: 'tool_proposed', name: call.name, at: new Date().toISOString(), details: { effect: action.effect } });

    if (action.requiresConfirmation || action.effect === 'write' || action.effect === 'irreversible') {
      if (!this.confirmation) return { toolCallId: call.id, name: call.name, status: 'denied', error: 'Runtime confirmation handler is not configured.' };
      const approved = await this.confirmation({ action, call });
      if (!approved) return { toolCallId: call.id, name: call.name, status: 'denied', error: 'User denied the proposed action.' };
    }

    this.toolCalls += 1;
    this.events.push({ type: 'tool_started', name: call.name, at: new Date().toISOString() });

    try {
      const result = await invokeSiteAction(call.name, call.arguments);
      this.events.push({ type: 'tool_finished', name: call.name, at: new Date().toISOString() });
      return { toolCallId: call.id, name: call.name, status: 'success', result };
    } catch (error) {
      return this.fail(call, error instanceof Error ? error.message : 'Tool invocation failed.');
    }
  }

  async dispatchToolCalls(calls: ToolCall[]) {
    const outcomes: ToolOutcome[] = [];
    for (const call of calls) {
      this.enforceBudget();
      outcomes.push(await this.dispatchToolCall(call));
    }
    return outcomes;
  }

  toModelToolMessage(outcome: ToolOutcome) {
    return {
      role: 'tool',
      tool_call_id: outcome.toolCallId,
      name: outcome.name,
      content: JSON.stringify({ status: outcome.status, result: outcome.result ?? null, error: outcome.error ?? null }),
    };
  }

  private enforceBudget() {
    if (this.toolCalls >= this.limits.maxToolCalls) throw new Error(`Execution stopped: tool-call budget ${this.limits.maxToolCalls} exceeded.`);
    if (this.startedAt && Date.now() - this.startedAt > this.limits.maxElapsedMs) throw new Error(`Execution stopped: elapsed-time budget ${this.limits.maxElapsedMs}ms exceeded.`);
  }

  private fail(call: ToolCall, message: string): ToolOutcome {
    this.events.push({ type: 'tool_failed', name: call.name, at: new Date().toISOString(), details: message });
    return { toolCallId: call.id, name: call.name, status: 'failed', error: message };
  }
}
