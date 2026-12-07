from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse
import json
import math
import pandas as pd
import yfinance as yf

MAX_SYMBOLS = 25
MAX_DAYS = 3650


def clean_number(value):
    if value is None or pd.isna(value):
        return None
    number = float(value)
    return number if math.isfinite(number) else None


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        if urlparse(self.path).path != "/api/yahoo_market_data":
            self.send_error(404)
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length) or b"{}")
            instruments = payload.get("instruments", [])
            start_date = payload.get("startDate")
            end_date = payload.get("endDate")

            if not instruments or not start_date or not end_date:
                raise ValueError("instruments, startDate and endDate are required")
            if len(instruments) > MAX_SYMBOLS:
                raise ValueError(f"Maximum {MAX_SYMBOLS} Yahoo symbols per request")

            symbols = []
            canonical = {}
            for item in instruments:
                provider_symbol = str(item.get("providerSymbol") or item.get("symbol") or "").strip()
                symbol = str(item.get("symbol") or provider_symbol).strip().upper()
                if not provider_symbol:
                    raise ValueError("Every instrument requires symbol or providerSymbol")
                symbols.append(provider_symbol)
                canonical[provider_symbol] = {
                    "symbol": symbol,
                    "exchange": str(item.get("exchange") or "NSE"),
                    "currency": str(item.get("currency") or "INR"),
                    "providerSymbol": provider_symbol,
                }

            start_ts = pd.Timestamp(start_date)
            end_ts = pd.Timestamp(end_date)
            if start_ts >= end_ts:
                raise ValueError("startDate must be earlier than endDate")
            if (end_ts - start_ts).days > MAX_DAYS:
                raise ValueError(f"Maximum date span is {MAX_DAYS} days")

            # auto_adjust=False preserves both raw Close and Yahoo Adj Close.
            frame = yf.download(
                tickers=symbols,
                start=start_date,
                end=(end_ts + pd.Timedelta(days=1)).strftime("%Y-%m-%d"),
                auto_adjust=False,
                actions=False,
                progress=False,
                group_by="ticker",
                threads=True,
                timeout=20,
            )

            if frame is None or frame.empty:
                raise ValueError("Yahoo Finance returned no data")

            bars = []
            multi = isinstance(frame.columns, pd.MultiIndex)

            for provider_symbol in symbols:
                if multi:
                    if provider_symbol not in frame.columns.get_level_values(0):
                        continue
                    stock = frame[provider_symbol].copy()
                else:
                    stock = frame.copy()

                stock = stock.dropna(how="all")
                instrument = canonical[provider_symbol]

                for index, row in stock.iterrows():
                    close = clean_number(row.get("Close"))
                    if close is None or close <= 0:
                        continue
                    adjusted = clean_number(row.get("Adj Close"))
                    bars.append({
                        "instrument": instrument,
                        "date": pd.Timestamp(index).strftime("%Y-%m-%d"),
                        "open": clean_number(row.get("Open")),
                        "high": clean_number(row.get("High")),
                        "low": clean_number(row.get("Low")),
                        "close": close,
                        "adjustedClose": adjusted if adjusted and adjusted > 0 else close,
                        "volume": clean_number(row.get("Volume")),
                        "source": f"Yahoo Finance via yfinance:{provider_symbol}",
                        "retrievedAt": pd.Timestamp.utcnow().isoformat(),
                    })

            bars.sort(key=lambda b: (b["instrument"]["exchange"], b["instrument"]["symbol"], b["date"]))
            if not bars:
                raise ValueError("Yahoo Finance returned no valid bars for the requested symbols")

            response = {
                "request": {
                    "instruments": instruments,
                    "startDate": start_date,
                    "endDate": end_date,
                    "frequency": "daily",
                    "fields": ["open", "high", "low", "close", "adjusted_close", "volume"],
                    "adjustment": "total_return_adjusted",
                },
                "bars": bars,
                "metadata": {
                    "provider": "yahoo_finance",
                    "retrievedAt": pd.Timestamp.utcnow().isoformat(),
                    "adjustmentNotes": "Raw OHLC plus Yahoo Finance Adj Close retrieved through yfinance with auto_adjust=False.",
                    "licensingNotes": "Research/educational prototype. Yahoo Finance data usage remains subject to Yahoo terms.",
                },
            }
            self._json(200, response)
        except Exception as exc:
            self._json(400, {"error": str(exc)})

    def _json(self, status, body):
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)
