import type { MarketDataRequest, MarketDataResponse } from './market-data';
import { fetchValidatedMarketData } from './market-data';
import { cacheMarketData, getCachedMarketData } from './universe-cache';

export type CachedFetchResult = {
  response: MarketDataResponse;
  issues: string[];
  cache: 'hit' | 'miss' | 'stale_fallback';
};

export async function fetchMarketDataWithCache(
  providerId: string,
  request: MarketDataRequest,
  options?: { ttlHours?: number; allowStaleOnProviderFailure?: boolean },
): Promise<CachedFetchResult> {
  const cached = await getCachedMarketData(providerId, request);
  if (cached.hit && cached.value) {
    return { response: cached.value, issues: [], cache: 'hit' };
  }

  try {
    const fetched = await fetchValidatedMarketData(providerId, request);
    await cacheMarketData(providerId, fetched.response, options?.ttlHours ?? 24);
    return {
      response: fetched.response,
      issues: fetched.issues.map(issue => issue.message),
      cache: 'miss',
    };
  } catch (error) {
    if (options?.allowStaleOnProviderFailure) {
      const stale = await getCachedMarketData(providerId, request, true);
      if (stale.hit && stale.value) {
        return {
          response: stale.value,
          issues: [
            `Provider request failed; stale cache from ${stale.createdAt} was used.`,
            error instanceof Error ? error.message : 'Provider request failed.',
          ],
          cache: 'stale_fallback',
        };
      }
    }
    throw error;
  }
}
