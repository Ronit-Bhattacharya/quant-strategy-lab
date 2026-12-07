import {
  registerMarketDataProvider,
  type MarketDataProvider,
  type MarketDataRequest,
  type MarketDataResponse,
} from './market-data';

export function createYahooFinanceProvider(): MarketDataProvider {
  return {
    id: 'yahoo_finance',
    description: 'Yahoo Finance daily historical data through the same-origin yfinance API.',
    capabilities: {
      priceHistory: true,
      adjustedClose: true,
      volume: true,
      pointInTimeUniverse: false,
    },
    async getBars(request: MarketDataRequest): Promise<MarketDataResponse> {
      if (request.frequency !== 'daily') {
        throw new Error('Yahoo Finance V1 supports daily bars only.');
      }
      const response = await fetch('/api/yahoo_market_data', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          instruments: request.instruments,
          startDate: request.startDate,
          endDate: request.endDate,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error || `Yahoo market data HTTP ${response.status}`);
      return body as MarketDataResponse;
    },
  };
}

let registered = false;
export function enableYahooFinanceMarketData() {
  if (registered) return;
  registerMarketDataProvider(createYahooFinanceProvider());
  registered = true;
}
