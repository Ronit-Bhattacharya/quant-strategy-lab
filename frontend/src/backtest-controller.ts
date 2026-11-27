import type { StrategyDefinitionV1 } from './sdl';
import type { BacktestResult } from './backtest-engine';
import type { MarketDataRequest, UniverseSnapshot } from './market-data';
import { fetchMarketDataWithCache } from './cached-market-data';
import { runWalkForwardBacktest } from './backtest-engine';
import { enableAlphaVantageMarketData } from './market-data-provider-bootstrap';

export type BacktestExecutionConfig = {
  provider: 'alpha_vantage';
  apiKey: string;
  instruments: Array<{
    symbol: string;
    exchange: string;
    currency: string;
    providerSymbol?: string;
  }>;
  universeSnapshots?: UniverseSnapshot[];
  riskFreeRate?: number;
};

export type BacktestExecutionProgress = {
  stage:
    | 'validating_strategy'
    | 'configuring_provider'
    | 'fetching_market_data'
    | 'validating_market_data'
    | 'running_backtest'
    | 'complete';
  message: string;
};

export type BacktestExecutionOutput = {
  result: BacktestResult;
  marketDataWarnings: string[];
};

function requiredLookbackStart(strategy: StrategyDefinitionV1): string {
  const start = strategy.backtest.startDate.value;
  if (!start) throw new Error('Backtest start date is required.');

  let months = 0;
  let days = 0;

  for (const indicator of strategy.indicators) {
    const value = Number(indicator.parameters.lookbackValue ?? 0);
    const unit = String(indicator.parameters.lookbackUnit ?? 'day');
    if (!Number.isFinite(value) || value < 0) continue;
    if (unit === 'year') months = Math.max(months, value * 12);
    else if (unit === 'month') months = Math.max(months, value);
    else days = Math.max(days, value);

    if (indicator.parameters.period !== undefined) {
      days = Math.max(days, Number(indicator.parameters.period));
    }
  }

  const date = new Date(`${start}T00:00:00Z`);
  if (months > 0) date.setUTCMonth(date.getUTCMonth() - months);
  if (days > 0) date.setUTCDate(date.getUTCDate() - Math.ceil(days * 1.6) - 10);
  return date.toISOString().slice(0, 10);
}

function buildMarketDataRequest(
  strategy: StrategyDefinitionV1,
  config: BacktestExecutionConfig,
): MarketDataRequest {
  const endDate = strategy.backtest.endDate.value || new Date().toISOString().slice(0,10);
  return {
    instruments: config.instruments,
    startDate: requiredLookbackStart(strategy),
    endDate,
    frequency: 'daily',
    fields: ['open','high','low','close','adjusted_close','volume'],
    adjustment: 'total_return_adjusted',
  };
}

export async function executeBacktest(
  strategy: StrategyDefinitionV1,
  config: BacktestExecutionConfig,
  onProgress?: (p: BacktestExecutionProgress) => void,
): Promise<BacktestExecutionOutput> {
  const emit = (stage: BacktestExecutionProgress['stage'], message: string) => onProgress?.({stage,message});

  emit('validating_strategy','Checking strategy approval and execution requirements…');
  if (!strategy.approval.approved) throw new Error('Approve the strategy before running a backtest.');
  if (!config.instruments.length) throw new Error('At least one market instrument is required.');
  if (!config.apiKey.trim()) throw new Error('A market-data API key is required.');

  emit('configuring_provider','Configuring the Alpha Vantage market-data adapter…');
  // Provider registry is intentionally configured only at execution time from user-supplied credentials.
  try {
    enableAlphaVantageMarketData(config.apiKey);
  } catch (error) {
    // The same provider may already be registered during this browser session.
    const message = error instanceof Error ? error.message : '';
    if (!message.includes('already registered')) throw error;
  }

  const request = buildMarketDataRequest(strategy, config);

  emit('fetching_market_data',`Fetching validated daily market data for ${config.instruments.length} instrument(s)…`);
  const fetched = await fetchMarketDataWithCache(
  'alpha_vantage',
  request,
  {
    ttlHours: 24,
    allowStaleOnProviderFailure: true,
  }
);

  emit('validating_market_data','Market-data contract checks complete. Preparing walk-forward simulation…');
  if (!fetched.response.bars.length) throw new Error('The provider returned no bars for the requested instruments and dates.');

  emit('running_backtest','Running deterministic walk-forward portfolio simulation…');
  const result = runWalkForwardBacktest({
    strategy,
    marketData: fetched.response,
    universeSnapshots: config.universeSnapshots,
    riskFreeRate: config.riskFreeRate,
  });

  emit('complete','Backtest complete.');
  return {
    result,
    marketDataWarnings: fetched.issues
  };
}
