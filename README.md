# GSAM-trading

A WhatsApp → Claude → Alpaca pipeline. Listens to a WhatsApp group, extracts
stock recommendations from messages with Claude, alerts you on Telegram, and
auto-places paper trades on Alpaca for backtesting.

## Flow

```
WhatsApp group msg
       │
       ▼
whatsapp-web.js  ── dedupe by msg id ──► SQLite log
       │
       ▼                       (last 10 msgs as context)
Claude (record_stock_call tool) ◄─────────────┘
       │
       ▼
is_trade_call & conviction ≥ MIN_CONVICTION_FOR_TRADE?
       │
       ├── no  ──► Telegram alert (skipped) + log
       │
       └── yes ──► Alpaca paper order (bracket if TP+SL given)
                          │
                          ▼
                   Telegram alert + log
```

## Prerequisites

- Node 20+
- A WhatsApp account on a phone (you'll scan a QR on first run)
- An Anthropic API key
- An Alpaca paper-trading key pair (https://app.alpaca.markets/paper/)
- A Telegram bot — talk to `@BotFather`, then get your `chat_id` from
  `https://api.telegram.org/bot<TOKEN>/getUpdates` after sending it `/start`

## Setup

```bash
npm install
cp .env.example .env
# fill in keys, leave WHATSAPP_GROUP_ID empty for the first run
npm start
```

On first start the agent prints a QR code. Scan it from
**WhatsApp → Settings → Linked Devices**. After the session caches in
`.wwebjs_auth/` you won't need to re-scan.

Because `WHATSAPP_GROUP_ID` is blank on the first boot, the agent runs in
*discovery* mode and lists every chat it can see, e.g.:

```
- GROUP | 1203630xxxxxx@g.us | Friday Stock Picks
- DM    | 9198xxxxxx@c.us    | Mom
```

Copy the `@g.us` id of your stock group into `.env` as `WHATSAPP_GROUP_ID` and
restart. From then on the agent only acts on messages from that group.

## What gets sent to Telegram

Every detected trade call produces a Telegram message like:

```
📈 Stock call detected
From: Julia
Ticker: NVDA (NASDAQ)
Action: BUY
Entry: $138
Target: $165
Stop:  $130
Horizon: short
Conviction: high

"loading nvda here, target 165, sl 130"

📬 Paper order: BUY 7 NVDA (limit) — id 9c3f...
```

If conviction is below the gate, the call is logged but no order is placed —
you still get a notification so you can decide.

## Constraints & gotchas

- **US equities only.** Alpaca paper trades NASDAQ/NYSE. Calls flagged with
  `exchange=NSE/BSE/LSE` are logged and alerted but skipped at the order step.
- **Position sizing:** if the message doesn't say how much, we deploy
  `TRADE_USD_PER_CALL` (default $1000) divided by entry price (or live price
  for market orders), floored to whole shares.
- **Idempotency:** every message is keyed by its WhatsApp id, so restarts will
  not re-trigger orders for messages already processed.
- **Bracket orders** require both `target_price` and `stop_loss` and only on
  BUY calls. Anything else degrades to a plain limit or market order.
- **Conviction gate:** by default `MIN_CONVICTION_FOR_TRADE=medium`. Low-
  conviction calls notify but don't trade.
- **Dry run:** `DRY_RUN=true` notifies without placing any orders.

## Local data

- `.wwebjs_auth/` — WhatsApp Web session (gitignored)
- `data/agent.db` — SQLite log of every message, every Claude extraction,
  every order attempt. Use this to backtest "who's right" later.

## Layout

```
src/
  index.js     # wire-up + per-message pipeline
  config.js    # env loading
  schema.js    # Claude tool schema + system prompt
  extractor.js # Claude API caller
  whatsapp.js  # whatsapp-web.js bootstrap
  telegram.js  # alert formatter + sender
  alpaca.js    # paper-trade order placement
  storage.js   # SQLite (messages, calls, orders)
```
