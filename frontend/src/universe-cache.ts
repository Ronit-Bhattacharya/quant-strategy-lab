import type {
  InstrumentId,
  MarketDataRequest,
  MarketDataResponse,
  UniverseMember,
  UniverseSnapshot,
} from './market-data';
import { validateMarketData, validateUniverseSnapshot } from './market-data';

const DB_NAME = 'quant-strategy-lab-v1';
const DB_VERSION = 1;
const BARS_STORE = 'marketDataResponses';
const UNIVERSE_STORE = 'universeSnapshots';

export type CacheRecord<T> = {
  key: string;
  value: T;
  createdAt: string;
  expiresAt: string;
};

export type CacheLookup<T> = {
  hit: boolean;
  stale: boolean;
  value?: T;
  createdAt?: string;
  expiresAt?: string;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BARS_STORE)) {
        db.createObjectStore(BARS_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(UNIVERSE_STORE)) {
        db.createObjectStore(UNIVERSE_STORE, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed.'));
  });
}

async function putRecord<T>(storeName: string, record: CacheRecord<T>) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed.'));
  });
  db.close();
}

async function getRecord<T>(storeName: string, key: string): Promise<CacheRecord<T> | undefined> {
  const db = await openDb();
  const record = await new Promise<CacheRecord<T> | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result as CacheRecord<T> | undefined);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed.'));
  });
  db.close();
  return record;
}

async function clearStore(storeName: string) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed.'));
  });
  db.close();
}

function normalizedInstrument(i: InstrumentId) {
  return {
    symbol: i.symbol.trim().toUpperCase(),
    exchange: i.exchange.trim().toUpperCase(),
    currency: i.currency.trim().toUpperCase(),
    providerSymbol: i.providerSymbol?.trim() || '',
  };
}

export function marketDataCacheKey(providerId: string, request: MarketDataRequest) {
  const instruments = request.instruments
    .map(normalizedInstrument)
    .sort((a, b) => `${a.exchange}:${a.symbol}`.localeCompare(`${b.exchange}:${b.symbol}`));

  return JSON.stringify({
    version: 1,
    providerId,
    instruments,
    startDate: request.startDate,
    endDate: request.endDate,
    frequency: request.frequency,
    fields: [...request.fields].sort(),
    adjustment: request.adjustment,
  });
}

export async function cacheMarketData(
  providerId: string,
  response: MarketDataResponse,
  ttlHours = 24,
) {
  const errors = validateMarketData(response).filter(issue => issue.severity === 'error');
  if (errors.length) {
    throw new Error(`Refusing to cache invalid market data: ${errors[0].message}`);
  }

  const now = new Date();
  const expires = new Date(now.getTime() + Math.max(1, ttlHours) * 3_600_000);
  await putRecord<MarketDataResponse>(BARS_STORE, {
    key: marketDataCacheKey(providerId, response.request),
    value: response,
    createdAt: now.toISOString(),
    expiresAt: expires.toISOString(),
  });
}

export async function getCachedMarketData(
  providerId: string,
  request: MarketDataRequest,
  allowStale = false,
): Promise<CacheLookup<MarketDataResponse>> {
  const record = await getRecord<MarketDataResponse>(
    BARS_STORE,
    marketDataCacheKey(providerId, request),
  );

  if (!record) return { hit: false, stale: false };
  const stale = Date.now() > new Date(record.expiresAt).getTime();
  if (stale && !allowStale) return { hit: false, stale: true };

  return {
    hit: true,
    stale,
    value: record.value,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  };
}

export function universeSnapshotKey(universeId: string, asOf: string) {
  return `${universeId.trim().toUpperCase()}::${asOf}`;
}

export async function cacheUniverseSnapshot(snapshot: UniverseSnapshot) {
  const errors = validateUniverseSnapshot(snapshot).filter(issue => issue.severity === 'error');
  if (errors.length) {
    throw new Error(`Refusing to cache invalid universe snapshot: ${errors[0].message}`);
  }

  const now = new Date();
  await putRecord<UniverseSnapshot>(UNIVERSE_STORE, {
    key: universeSnapshotKey(snapshot.universeId, snapshot.asOf),
    value: snapshot,
    createdAt: now.toISOString(),
    expiresAt: '9999-12-31T23:59:59.999Z',
  });
}

export async function getUniverseSnapshot(universeId: string, asOf: string) {
  const record = await getRecord<UniverseSnapshot>(
    UNIVERSE_STORE,
    universeSnapshotKey(universeId, asOf),
  );
  return record?.value;
}

export async function clearMarketDataCache() {
  await clearStore(BARS_STORE);
}

export async function clearUniverseCache() {
  await clearStore(UNIVERSE_STORE);
}

export function parseUniverseCsv(
  csv: string,
  options: {
    universeId: string;
    asOf: string;
    pointInTime: boolean;
    source: string;
    defaultExchange?: string;
    defaultCurrency?: string;
  },
): UniverseSnapshot {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) throw new Error('Universe CSV must contain a header and at least one data row.');

  const headers = lines[0].split(',').map(value => value.trim().toLowerCase());
  const required = ['symbol'];
  for (const name of required) {
    if (!headers.includes(name)) throw new Error(`Universe CSV is missing required column '${name}'.`);
  }

  const index = (name: string) => headers.indexOf(name);
  const members: UniverseMember[] = [];

  for (const line of lines.slice(1)) {
    const values = line.split(',').map(value => value.trim());
    const symbol = values[index('symbol')];
    if (!symbol) continue;

    const effectiveFrom =
      index('effectivefrom') >= 0 && values[index('effectivefrom')]
        ? values[index('effectivefrom')]
        : options.asOf;

    const effectiveTo =
      index('effectiveto') >= 0 && values[index('effectiveto')]
        ? values[index('effectiveto')]
        : null;

    members.push({
      instrument: {
        symbol: symbol.toUpperCase(),
        exchange:
          (index('exchange') >= 0 && values[index('exchange')]) ||
          options.defaultExchange ||
          'NSE',
        currency:
          (index('currency') >= 0 && values[index('currency')]) ||
          options.defaultCurrency ||
          'INR',
        providerSymbol:
          index('providersymbol') >= 0 && values[index('providersymbol')]
            ? values[index('providersymbol')]
            : undefined,
      },
      effectiveFrom,
      effectiveTo,
      source: options.source,
    });
  }

  const snapshot: UniverseSnapshot = {
    universeId: options.universeId.trim().toUpperCase(),
    asOf: options.asOf,
    pointInTime: options.pointInTime,
    members,
    source: options.source,
  };

  const errors = validateUniverseSnapshot(snapshot).filter(issue => issue.severity === 'error');
  if (errors.length) throw new Error(errors.map(error => error.message).join(' | '));
  return snapshot;
}
