export type ProvenanceStatus =
  | 'confirmed'
  | 'extracted'
  | 'inferred'
  | 'missing'
  | 'conflicting'
  | 'unsupported';

export type SourceRef = {
  sourceType: 'user' | 'artifact' | 'system';
  sourceName: string;
  locator?: string;
  excerpt?: string;
};

export type Provenanced<T> = {
  value: T | null;
  status: ProvenanceStatus;
  sources: SourceRef[];
  confidence?: number;
};

export type Operator =
  | 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq'
  | 'crosses_above' | 'crosses_below'
  | 'in' | 'not_in';

export type IndicatorType =
  | 'momentum' | 'fip' | 'sma' | 'ema' | 'rsi'
  | 'volatility' | 'drawdown' | 'price' | 'volume'
  | 'custom_external';

export type Indicator = {
  id: string;
  type: IndicatorType;
  parameters: Record<string, string | number | boolean>;
  outputField: string;
  provenance: SourceRef[];
};

export type Operand =
  | { kind: 'indicator'; ref: string }
  | { kind: 'constant'; value: string | number | boolean };

export type Condition = {
  id: string;
  left: Operand;
  operator: Operator;
  right: Operand;
  provenance: SourceRef[];
};

export type RankingRule = {
  id: string;
  indicatorRef: string;
  direction: 'ascending' | 'descending';
  weight: number;
  provenance: SourceRef[];
};

export type StrategyDefinitionV1 = {
  schemaVersion: '1.0';
  id: string;
  name: Provenanced<string>;
  description: Provenanced<string>;
  universe: Provenanced<{
    type: 'index' | 'exchange' | 'custom';
    id: string;
    exchange?: string;
    currency?: string;
  }>;
  data: {
    priceField: Provenanced<'adjusted_close' | 'close'>;
    frequency: Provenanced<'daily' | 'weekly' | 'monthly'>;
    requiredFields: string[];
  };
  indicators: Indicator[];
  filters: Condition[];
  ranking: {
    method: Provenanced<'none' | 'single' | 'weighted_rank_sum'>;
    rules: RankingRule[];
  };
  entryRules: Condition[];
  exitRules: Condition[];
  selection: {
    method: Provenanced<'top_n' | 'all_eligible'>;
    count: Provenanced<number>;
  };
  portfolio: {
    direction: Provenanced<'long_only'>;
    weighting: Provenanced<'equal_weight' | 'signal_weighted' | 'inverse_volatility'>;
    cashAllowed: Provenanced<boolean>;
  };
  rebalance: {
    frequency: Provenanced<'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annually' | 'signal_driven'>;
    schedule: Provenanced<'period_end' | 'period_start' | 'signal_event'>;
  };
  execution: {
    signalTiming: Provenanced<'close'>;
    tradeTiming: Provenanced<'next_open' | 'next_close'>;
  };
  backtest: {
    startDate: Provenanced<string>;
    endDate: Provenanced<string | null>;
    initialCapital: Provenanced<number>;
    transactionCostBps: Provenanced<number>;
    slippageBps: Provenanced<number>;
    benchmark: Provenanced<string | null>;
  };
  approval: {
    approved: boolean;
    approvedAt?: string;
  };
};

export type ValidationIssue = {
  code: string;
  severity: 'error' | 'warning';
  path: string;
  message: string;
};

export type ValidationResult = {
  status: 'ready_for_approval' | 'approved' | 'needs_input' | 'unsupported' | 'invalid';
  issues: ValidationIssue[];
  questions: string[];
};

const src = (excerpt: string): SourceRef => ({
  sourceType: 'user', sourceName: 'Strategy description', excerpt
});
const extracted = <T>(value: T, excerpt: string): Provenanced<T> => ({
  value, status: 'extracted', sources: [src(excerpt)], confidence: 0.9
});
const missing = <T>(): Provenanced<T> => ({value: null, status: 'missing', sources: []});

const match = (text: string, regex: RegExp) => text.match(regex);
const slug = (text: string) => (text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48) || 'strategy');

export function compileStrategyV1(text: string): StrategyDefinitionV1 {
  const universeMatch = match(text, /\b(nifty\s*500|nifty\s*50|nifty\s*100|nifty\s*200)\b/i);
  const lookbackMatch = match(text, /\b(\d+)\s*[- ]?(day|days|month|months|year|years)\b/i);
  const topMatch = match(text, /\btop\s*(\d+)\b/i);
  const rebalanceMatch = match(text, /\b(daily|weekly|monthly|quarterly|annually)\b/i);
  const hasMomentum = /\bmomentum\b/i.test(text);
  const hasFip = /\b(fip|frog in the pan)\b/i.test(text);
  const hasEqualWeight = /\bequal(?:ly)?[- ]?weight(?:ed|ing)?\b/i.test(text);

  const indicators: Indicator[] = [];
  const rankingRules: RankingRule[] = [];
  if (hasMomentum) {
    const parameters: Record<string,string|number|boolean> = {method:'total_return'};
    if (lookbackMatch) {
      parameters.lookbackValue = Number(lookbackMatch[1]);
      parameters.lookbackUnit = lookbackMatch[2].replace(/s$/,'');
    }
    indicators.push({id:'momentum_1',type:'momentum',parameters,outputField:'momentum',provenance:[src('momentum')]});
    rankingRules.push({id:'rank_momentum',indicatorRef:'momentum_1',direction:'descending',weight:1,provenance:[src('momentum')]});
  }
  if (hasFip) {
    const parameters: Record<string,string|number|boolean> = {formula:'negative_frequency_minus_positive_frequency'};
    if (lookbackMatch) {
      parameters.lookbackValue = Number(lookbackMatch[1]);
      parameters.lookbackUnit = lookbackMatch[2].replace(/s$/,'');
    }
    indicators.push({id:'fip_1',type:'fip',parameters,outputField:'fip',provenance:[src(hasFip?'FIP':'')]});
    rankingRules.push({id:'rank_fip',indicatorRef:'fip_1',direction:'ascending',weight:1,provenance:[src('FIP')]});
  }

  const universeValue = universeMatch ? universeMatch[1].toUpperCase().replace(/\s+/g,'_') : null;
  return {
    schemaVersion:'1.0', id:slug(text.slice(0,80)),
    name: extracted('User-defined equity strategy', text.slice(0,120)),
    description: extracted(text.trim(), text.trim()),
    universe: universeValue ? extracted({type:'index',id:universeValue,exchange:'NSE',currency:'INR'}, universeMatch![0]) : missing(),
    data:{priceField: extracted('adjusted_close','default presented for confirmation'),frequency:extracted('daily','default presented for confirmation'),requiredFields:['adjusted_close']},
    indicators,
    filters:[],
    ranking:{method: rankingRules.length>1?extracted('weighted_rank_sum','combined ranks'):rankingRules.length===1?extracted('single','single ranking signal'):missing(),rules:rankingRules},
    entryRules:[], exitRules:[],
    selection:{method:topMatch?extracted('top_n',topMatch[0]):missing(),count:topMatch?extracted(Number(topMatch[1]),topMatch[0]):missing()},
    portfolio:{direction:extracted('long_only','equity portfolio'),weighting:hasEqualWeight?extracted('equal_weight','equal weight'):missing(),cashAllowed:missing()},
    rebalance:{frequency:rebalanceMatch?extracted(rebalanceMatch[1].toLowerCase() as any,rebalanceMatch[0]):missing(),schedule:rebalanceMatch?extracted('period_end','proposed for confirmation'):missing()},
    execution:{signalTiming:missing(),tradeTiming:missing()},
    backtest:{startDate:missing(),endDate:missing(),initialCapital:missing(),transactionCostBps:missing(),slippageBps:missing(),benchmark:missing()},
    approval:{approved:false}
  };
}

function checkP<T>(p: Provenanced<T>, path: string, label: string, issues: ValidationIssue[], questions: string[], required=true) {
  if (!required) return;
  if (p.status === 'unsupported') issues.push({code:'UNSUPPORTED',severity:'error',path,message:`${label} is unsupported.`});
  else if (p.status === 'conflicting') issues.push({code:'CONFLICT',severity:'error',path,message:`${label} has conflicting sources.`});
  else if (p.value === null || p.status === 'missing') {
    issues.push({code:'MISSING',severity:'error',path,message:`${label} is required.`});
    questions.push(`What should be used for ${label.toLowerCase()}?`);
  }
}

export function validateStrategyV1(s: StrategyDefinitionV1): ValidationResult {
  const issues: ValidationIssue[]=[]; const questions:string[]=[];
  checkP(s.universe,'universe','Eligible stock universe',issues,questions);
  if (!s.indicators.length) {issues.push({code:'NO_INDICATOR',severity:'error',path:'indicators',message:'At least one deterministic indicator is required.'});questions.push('Which measurable indicator or factor defines stock eligibility or ranking?');}
  checkP(s.selection.method,'selection.method','Selection method',issues,questions);
  if (s.selection.method.value==='top_n') {
    checkP(s.selection.count,'selection.count','Number of selected stocks',issues,questions);
    if (s.selection.count.value !== null && s.selection.count.value <= 0) issues.push({code:'INVALID_TOP_N',severity:'error',path:'selection.count',message:'Selection count must be greater than zero.'});
  }
  checkP(s.portfolio.weighting,'portfolio.weighting','Portfolio weighting method',issues,questions);
  checkP(s.rebalance.frequency,'rebalance.frequency','Rebalance frequency',issues,questions);
  checkP(s.execution.signalTiming,'execution.signalTiming','Signal timing',issues,questions);
  checkP(s.execution.tradeTiming,'execution.tradeTiming','Trade execution timing',issues,questions);
  checkP(s.backtest.startDate,'backtest.startDate','Backtest start date',issues,questions);
  checkP(s.backtest.initialCapital,'backtest.initialCapital','Initial simulated capital',issues,questions);
  checkP(s.backtest.transactionCostBps,'backtest.transactionCostBps','Transaction cost assumption',issues,questions);
  checkP(s.backtest.slippageBps,'backtest.slippageBps','Slippage assumption',issues,questions);
  for (const r of s.ranking.rules) if (!s.indicators.some(i=>i.id===r.indicatorRef)) issues.push({code:'BROKEN_REFERENCE',severity:'error',path:`ranking.rules.${r.id}`,message:`Indicator '${r.indicatorRef}' does not exist.`});
  const unsupported=issues.some(i=>i.code==='UNSUPPORTED');
  const invalid=issues.some(i=>['INVALID_TOP_N','BROKEN_REFERENCE'].includes(i.code));
  const status = unsupported?'unsupported':invalid?'invalid':issues.length?'needs_input':s.approval.approved?'approved':'ready_for_approval';
  return {status,issues,questions:[...new Set(questions)]};
}

export function approveStrategyV1(s:StrategyDefinitionV1):StrategyDefinitionV1 {
  const v=validateStrategyV1(s);
  if(v.issues.length) throw new Error('Strategy cannot be approved while validation issues remain.');
  return {...s,approval:{approved:true,approvedAt:new Date().toISOString()}};
}
