import type { StrategyDefinitionV1 } from './sdl';
import type { BacktestResult } from './backtest-engine';
import type { MarketDataRequest, UniverseSnapshot } from './market-data';
import { fetchMarketDataWithCache } from './cached-market-data';
import { runWalkForwardBacktest } from './backtest-engine';
import { enableYahooFinanceMarketData } from './yahoo-finance-provider';

export type BacktestExecutionConfig = {
  provider: 'yahoo_finance';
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
  stage: 'validating_strategy'|'configuring_provider'|'fetching_market_data'|'validating_market_data'|'running_backtest'|'complete';
  message: string;
};
export type BacktestExecutionOutput = {result:BacktestResult;marketDataWarnings:string[]};

function requiredLookbackStart(strategy: StrategyDefinitionV1) {
  const start = strategy.backtest.startDate.value;
  if (!start) throw new Error('Backtest start date is required.');
  let months=0,days=0;
  for(const i of strategy.indicators){const v=Number(i.parameters.lookbackValue??0);const u=String(i.parameters.lookbackUnit??'day');if(u==='year')months=Math.max(months,v*12);else if(u==='month')months=Math.max(months,v);else days=Math.max(days,v);if(i.parameters.period!==undefined)days=Math.max(days,Number(i.parameters.period));}
  const d=new Date(`${start}T00:00:00Z`);if(months)d.setUTCMonth(d.getUTCMonth()-months);if(days)d.setUTCDate(d.getUTCDate()-Math.ceil(days*1.6)-10);return d.toISOString().slice(0,10);
}
function buildRequest(strategy:StrategyDefinitionV1,config:BacktestExecutionConfig):MarketDataRequest{return{instruments:config.instruments,startDate:requiredLookbackStart(strategy),endDate:strategy.backtest.endDate.value||new Date().toISOString().slice(0,10),frequency:'daily',fields:['open','high','low','close','adjusted_close','volume'],adjustment:'total_return_adjusted'}}

export async function executeBacktest(strategy:StrategyDefinitionV1,config:BacktestExecutionConfig,onProgress?:(p:BacktestExecutionProgress)=>void):Promise<BacktestExecutionOutput>{
 const emit=(stage:BacktestExecutionProgress['stage'],message:string)=>onProgress?.({stage,message});
 emit('validating_strategy','Checking strategy approval and execution requirements…');if(!strategy.approval.approved)throw new Error('Approve the strategy before running a backtest.');if(!config.instruments.length)throw new Error('At least one Yahoo Finance instrument is required.');
 emit('configuring_provider','Configuring Yahoo Finance through the same-origin yfinance service…');enableYahooFinanceMarketData();const request=buildRequest(strategy,config);
 emit('fetching_market_data',`Fetching Yahoo Finance daily data for ${config.instruments.length} instrument(s)…`);const fetched=await fetchMarketDataWithCache('yahoo_finance',request,{ttlHours:24,allowStaleOnProviderFailure:true});
 if(!fetched.response.bars.length)throw new Error('Yahoo Finance returned no bars.');emit('validating_market_data','Market-data validation complete.');emit('running_backtest','Running deterministic walk-forward simulation…');
 const result=runWalkForwardBacktest({strategy,marketData:fetched.response,universeSnapshots:config.universeSnapshots,riskFreeRate:config.riskFreeRate});emit('complete','Backtest complete.');return{result,marketDataWarnings:fetched.issues};
}
