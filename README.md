# Quant Agentic Strategy Lab

An Open Agentic Web project that helps users turn their own equity-investment logic and supporting artifacts into a transparent, validated, backtest-ready strategy definition.

## Core principle

- Agents extract, clarify, structure, resolve capabilities, and explain.
- Deterministic services calculate indicators, rankings, portfolios, NAV, and performance.
- No inferred rule becomes executable until the user confirms it.

## Current milestone

This starter implements:

- A polished React strategy-intake and validation workflow.
- Optional artifact metadata intake (no artifact content is uploaded yet).
- A source/provenance ledger for every extracted rule.
- Missing-field and capability validation.
- A user approval gate before execution.
- A public `agent-manifest.json`.
- A resolved Neuro SAN-style data-only agent network.
- A browser runtime that fetches, validates, and inspects the network.
- Registered local site-action descriptors.
- FastAPI contracts for strategy validation and future deterministic execution.

It intentionally does **not** fabricate market data or backtest results. Backtesting remains blocked until a real data provider and quant engine are connected.

## Repository structure

```text
frontend/
  public/
    agent-manifest.json
    links.json
    agents/quant-strategy-lab.network.json
  src/
    runtime.ts
    strategy.ts
    App.tsx
    styles.css
backend/
  app/main.py
  requirements.txt
docs/
  ARCHITECTURE.md
  NEXT_MILESTONE.md
```

## Run the frontend

```bash
cd frontend
npm install
npm run dev
```

## Run the backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Public artifact URLs in local development

- `http://localhost:5173/agent-manifest.json`
- `http://localhost:5173/agents/quant-strategy-lab.network.json`
- `http://localhost:5173/links.json`

## First production target

Deploy the static frontend to HTTPS hosting. Configure hosted FastAPI only when a deterministic data/backtest capability is ready. Do not place LLM keys in manifests, agent definitions, prompts, traces, analytics, peer requests, or source control.
