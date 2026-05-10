'use strict';

const config = require('./config');
const whatsapp = require('./whatsapp');
const { extractCall } = require('./extractor');
const storage = require('./storage');
const { sendTelegram, buildAlert, buildSkippedAlert } = require('./telegram');
const { placeOrderFromCall, UnsupportedMarketError } = require('./alpaca');

const CONVICTION_RANK = { low: 0, medium: 1, high: 2 };

function meetsConvictionGate(call) {
  const min = CONVICTION_RANK[config.behaviour.minConviction] ?? 1;
  const got = CONVICTION_RANK[call.conviction] ?? -1;
  return got >= min;
}

async function handleMessage(msg) {
  // Idempotency: skip messages we've already processed (e.g. on restart).
  if (storage.wasSeen(msg.id)) return;

  const inserted = storage.recordMessage({
    id: msg.id,
    chat_id: msg.chatId,
    author: msg.author,
    body: msg.body,
    timestamp: msg.timestamp,
  });
  if (!inserted) return; // race-safe duplicate guard

  const context = storage.recentContext(msg.chatId, config.behaviour.contextWindow + 1)
    .filter((m) => m.body !== msg.body || m.author !== msg.author); // crude self-strip

  let call;
  try {
    call = await extractCall(
      {
        author: msg.author,
        body: msg.body,
        timestamp: new Date(msg.timestamp).toISOString(),
      },
      context
    );
  } catch (err) {
    console.error('[extractor] failed:', err);
    return;
  }

  storage.recordCall(msg.id, call);

  if (!call.is_trade_call) {
    console.log(`[skip] not a trade call: ${call.reasoning}`);
    return;
  }

  // Notify-only path: no order, just alert.
  if (config.behaviour.dryRun) {
    await sendTelegram(buildSkippedAlert(call, 'DRY_RUN=true; notify-only mode')).catch((e) =>
      console.error('[telegram] failed:', e)
    );
    storage.recordOrder(msg.id, { status: 'dry_run' });
    return;
  }

  if (!meetsConvictionGate(call)) {
    const reason = `Conviction ${call.conviction ?? 'unknown'} < required ${config.behaviour.minConviction}`;
    await sendTelegram(buildSkippedAlert(call, reason)).catch((e) =>
      console.error('[telegram] failed:', e)
    );
    storage.recordOrder(msg.id, { status: 'skipped_low_conviction', error: reason });
    return;
  }

  let order = null;
  let orderError = null;
  try {
    order = await placeOrderFromCall(call);
    storage.recordOrder(msg.id, {
      alpacaOrderId: order.id,
      status: order.status ?? 'submitted',
      payload: order,
    });
  } catch (err) {
    orderError = err.message || String(err);
    const status = err instanceof UnsupportedMarketError ? 'unsupported_market' : 'order_failed';
    storage.recordOrder(msg.id, { status, error: orderError });
    console.error('[alpaca] order failed:', orderError);
  }

  await sendTelegram(buildAlert({ call, order, error: orderError })).catch((e) =>
    console.error('[telegram] failed:', e)
  );
}

async function main() {
  console.log('[boot] GSAM trading agent starting');
  console.log(`[boot] dryRun=${config.behaviour.dryRun} minConviction=${config.behaviour.minConviction}`);
  console.log(`[boot] alpaca paper=${config.alpaca.paper} usdPerCall=${config.alpaca.usdPerCall}`);

  // Sanity-ping Telegram so we fail fast on a bad token.
  try {
    await sendTelegram('🤖 GSAM trading agent online.');
  } catch (err) {
    console.error('[boot] Telegram check failed:', err.message);
    process.exit(1);
  }

  const client = await whatsapp.start(handleMessage);

  const shutdown = async (sig) => {
    console.log(`[shutdown] ${sig} — destroying WhatsApp client`);
    try {
      await client.destroy();
    } catch (e) {
      console.error('[shutdown] error:', e);
    }
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});
