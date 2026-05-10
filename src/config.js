'use strict';

require('dotenv').config();

function required(name) {
  const v = process.env[name];
  if (!v || v.trim() === '') {
    throw new Error(`Missing required env var: ${name}`);
  }
  return v.trim();
}

function optional(name, fallback) {
  const v = process.env[name];
  return v && v.trim() !== '' ? v.trim() : fallback;
}

function bool(name, fallback) {
  const v = process.env[name];
  if (v === undefined) return fallback;
  return /^(1|true|yes|y)$/i.test(v.trim());
}

const config = {
  anthropic: {
    apiKey: required('ANTHROPIC_API_KEY'),
    model: optional('ANTHROPIC_MODEL', 'claude-sonnet-4-6'),
  },
  telegram: {
    token: required('TELEGRAM_BOT_TOKEN'),
    chatId: required('TELEGRAM_CHAT_ID'),
  },
  alpaca: {
    keyId: required('ALPACA_API_KEY'),
    secretKey: required('ALPACA_API_SECRET'),
    paper: bool('ALPACA_PAPER', true),
    usdPerCall: Number(optional('TRADE_USD_PER_CALL', '1000')),
  },
  whatsapp: {
    // groupId is optional — if not set, the agent runs in discovery mode
    // and just logs the chat ids of every message it sees.
    groupId: optional('WHATSAPP_GROUP_ID', null),
  },
  behaviour: {
    minConviction: optional('MIN_CONVICTION_FOR_TRADE', 'medium'),
    contextWindow: Number(optional('CONTEXT_WINDOW', '10')),
    dryRun: bool('DRY_RUN', false),
  },
};

module.exports = config;
