'use strict';

const Alpaca = require('@alpacahq/alpaca-trade-api');
const config = require('./config');

const alpaca = new Alpaca({
  keyId: config.alpaca.keyId,
  secretKey: config.alpaca.secretKey,
  paper: config.alpaca.paper,
  feed: 'iex',
});

// Alpaca paper supports US equities only. We refuse anything else loudly so the
// caller can log + alert without us silently dropping the order.
const SUPPORTED_EXCHANGES = new Set(['NASDAQ', 'NYSE', 'OTHER', 'UNKNOWN', null, undefined]);

class UnsupportedMarketError extends Error {}

async function getLatestPrice(symbol) {
  const quote = await alpaca.getLatestTrade(symbol);
  return quote?.Price ?? quote?.price ?? null;
}

function computeQty(usdPerCall, referencePrice) {
  if (!referencePrice || referencePrice <= 0) return null;
  const qty = Math.floor(usdPerCall / referencePrice);
  return qty >= 1 ? qty : null;
}

/**
 * Place a paper order from an extracted call.
 * Bracket order when both target and stop are present and entry is a limit.
 * Otherwise market or plain limit.
 */
async function placeOrderFromCall(call) {
  if (!call.ticker) throw new Error('No ticker on call');
  if (!call.action || call.action === 'HOLD') {
    throw new Error(`Action ${call.action} is not orderable`);
  }
  if (!SUPPORTED_EXCHANGES.has(call.exchange)) {
    throw new UnsupportedMarketError(
      `Alpaca paper does not support ${call.exchange}. Logged but not ordered.`
    );
  }

  const symbol = call.ticker.toUpperCase();
  const side = call.action === 'BUY' ? 'buy' : 'sell';

  // Decide quantity: explicit qty > USD amount > default USD per call.
  let qty = call.quantity ?? null;
  if (!qty) {
    const usd = call.amount_currency ?? config.alpaca.usdPerCall;
    const refPrice = call.entry_price ?? (await getLatestPrice(symbol));
    qty = computeQty(usd, refPrice);
  }
  if (!qty || qty < 1) {
    throw new Error(`Could not determine a sensible qty for ${symbol}`);
  }

  const useLimit = typeof call.entry_price === 'number' && call.entry_price > 0;
  const useBracket =
    useLimit &&
    typeof call.target_price === 'number' &&
    typeof call.stop_loss === 'number' &&
    call.action === 'BUY';

  const base = {
    symbol,
    qty,
    side,
    time_in_force: 'day',
  };

  let payload;
  if (useBracket) {
    payload = {
      ...base,
      type: 'limit',
      limit_price: call.entry_price,
      order_class: 'bracket',
      take_profit: { limit_price: call.target_price },
      stop_loss: { stop_price: call.stop_loss },
    };
  } else if (useLimit) {
    payload = { ...base, type: 'limit', limit_price: call.entry_price };
  } else {
    payload = { ...base, type: 'market' };
  }

  const order = await alpaca.createOrder(payload);
  return order;
}

module.exports = { placeOrderFromCall, UnsupportedMarketError };
