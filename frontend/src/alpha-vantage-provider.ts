import {
  registerMarketDataProvider,
  type MarketBar,
  type MarketDataProvider,
  type MarketDataRequest,
  type MarketDataResponse,
} from './market-data';

export type AlphaVantageProviderOptions = {
  apiKey: string;
  baseUrl?: string;
};

const DEFAULT_BASE_URL = 'https://www.alphavantage.co/query';

function numeric(value: unknown, field: string) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`Alpha Vantage returned invalid ${field}.`);
  return n;
}

function requestedOutputSize(request: MarketDataRequest) {
  const start = new Date(`${request.startDate}T00:00:00Z`).getTime();
  const end = new Date(`${request.endDate}T00:00:00Z`).getTime();
  const days = (end - start) / 86_400_000;
  return days > 140 ? 'full' : 'compact';
}

function providerSymbol(symbol: string, providerSymbol?: string) {
  return providerSymbol?.trim() || symbol.trim();
}

function ensureSupported(request: MarketDataRequest) {
  if (request.frequency !== 'daily') throw new Error('Alpha Vantage V1 adapter supports daily bars only.');
  if (request.adjustment !== 'total_return_adjusted') {
    throw new Error('Alpha Vantage V1 adapter currently requires total_return_adjusted data.');
  }
  if (!request.instruments.length) throw new Error('At least one instrument is required.');
}

export function createAlphaVantageProvider(options: AlphaVantageProviderOptions): MarketDataProvider {
  const apiKey = options.apiKey.trim();
  if (!apiKey) throw new Error('Alpha Vantage API key is required.');
  const baseUrl = options.baseUrl?.trim() || DEFAULT_BASE_URL;

  return {
    id: 'alpha_vantage',
    description: 'Alpha Vantage adjusted daily equity time-series adapter.',
    capabilities: {
      priceHistory: true,
      adjustedClose: true,
      volume: true,
      pointInTimeUniverse: false,
    },

    async getBars(request: MarketDataRequest): Promise<MarketDataResponse> {
      ensureSupported(request);
      const retrievedAt = new Date().toISOString();
      const bars: MarketBar[] = [];

      // Intentionally sequential. Provider quotas can be strict; callers should cache upstream.
      for (const instrument of request.instruments) {
        const symbol = providerSymbol(instrument.symbol, instrument.providerSymbol);
        const url = new URL(baseUrl);
        url.searchParams.set('function', 'TIME_SERIES_DAILY_ADJUSTED');
        url.searchParams.set('symbol', symbol);
        url.searchParams.set('outputsize', requestedOutputSize(request));
        url.searchParams.set('apikey', apiKey);

        const response = await fetch(url.toString(), { method: 'GET', credentials: 'omit' });
        if (!response.ok) throw new Error(`Alpha Vantage HTTP ${response.status} for ${symbol}.`);
        const payload = await response.json();

        // Alpha Vantage may communicate errors/throttling inside a successful JSON response.
        if (payload['Error Message']) throw new Error(`Alpha Vantage error for ${symbol}: ${payload['Error Message']}`);
        if (payload['Note']) throw new Error(`Alpha Vantage rate limit for ${symbol}: ${payload['Note']}`);
        if (payload['Information']) throw new Error(`Alpha Vantage information for ${symbol}: ${payload['Information']}`);

        const series = payload['Time Series (Daily)'];
        if (!series || typeof series !== 'object') throw new Error(`Alpha Vantage returned no daily series for ${symbol}.`);

        for (const [date, row] of Object.entries(series) as [string, any][]) {
          if (date < request.startDate || date > request.endDate) continue;
          bars.push({
            instrument,
            date,
            open: numeric(row['1. open'], 'open'),
            high: numeric(row['2. high'], 'high'),
            low: numeric(row['3. low'], 'low'),
            close: numeric(row['4. close'], 'close'),
            adjustedClose: numeric(row['5. adjusted close'], 'adjusted close'),
            volume: numeric(row['6. volume'], 'volume'),
            source: `Alpha Vantage TIME_SERIES_DAILY_ADJUSTED:${symbol}`,
            retrievedAt,
          });
        }
      }

      bars.sort((a,b) => {
        const ak = `${a.instrument.exchange}:${a.instrument.symbol}:${a.date}`;
        const bk = `${b.instrument.exchange}:${b.instrument.symbol}:${b.date}`;
        return ak.localeCompare(bk);
      });

      return {
        request,
        bars,
        metadata: {
          provider: 'alpha_vantage',
          retrievedAt,
          adjustmentNotes: 'TIME_SERIES_DAILY_ADJUSTED; adjusted-close field mapped explicitly.',
          licensingNotes: 'Use subject to Alpha Vantage terms, entitlement, and provider quotas.',
        },
      };
    },
  };
}

export function registerAlphaVantageProvider(options: AlphaVantageProviderOptions) {
  const provider = createAlphaVantageProvider(options);
  registerMarketDataProvider(provider);
  return provider;
}
