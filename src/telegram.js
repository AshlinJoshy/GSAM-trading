'use strict';

const config = require('./config');

const API_BASE = `https://api.telegram.org/bot${config.telegram.token}`;

async function sendTelegram(text) {
  const res = await fetch(`${API_BASE}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: config.telegram.chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Telegram sendMessage failed: ${res.status} ${body}`);
  }
  return res.json();
}

function escape(s) {
  if (s === null || s === undefined) return '—';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fmtPrice(n, currency) {
  if (n === null || n === undefined) return '—';
  const sym = currency === 'INR' ? '₹' : currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '$';
  return `${sym}${n}`;
}

function buildAlert({ call, order, error }) {
  const lines = [];
  lines.push(`<b>📈 Stock call detected</b>`);
  lines.push(`<b>From:</b> ${escape(call.recommender)}`);
  lines.push(
    `<b>Ticker:</b> ${escape(call.ticker)}` +
      (call.exchange ? ` (${escape(call.exchange)})` : '')
  );
  lines.push(`<b>Action:</b> ${escape(call.action)}`);
  lines.push(`<b>Entry:</b> ${escape(fmtPrice(call.entry_price, call.currency))}`);
  lines.push(`<b>Target:</b> ${escape(fmtPrice(call.target_price, call.currency))}`);
  lines.push(`<b>Stop:</b> ${escape(fmtPrice(call.stop_loss, call.currency))}`);
  if (call.horizon) lines.push(`<b>Horizon:</b> ${escape(call.horizon)}`);
  if (call.conviction) lines.push(`<b>Conviction:</b> ${escape(call.conviction)}`);
  if (call.raw_quote) {
    lines.push('');
    lines.push(`<i>"${escape(call.raw_quote)}"</i>`);
  }
  lines.push('');
  if (order) {
    lines.push(
      `<b>📬 Paper order:</b> ${escape(order.side?.toUpperCase())} ${escape(order.qty)} ${escape(order.symbol)} ` +
        `(${escape(order.type)}) — id <code>${escape(order.id)}</code>`
    );
  } else if (error) {
    lines.push(`<b>⚠️ Order skipped:</b> ${escape(error)}`);
  } else {
    lines.push(`<b>📭 No order placed</b> (notify-only).`);
  }
  return lines.join('\n');
}

function buildSkippedAlert(call, reason) {
  const lines = [];
  lines.push(`<b>👀 Stock call detected (no order)</b>`);
  lines.push(`<b>From:</b> ${escape(call.recommender)}`);
  lines.push(`<b>Ticker:</b> ${escape(call.ticker)}`);
  lines.push(`<b>Action:</b> ${escape(call.action)}`);
  lines.push(`<b>Reason:</b> ${escape(reason)}`);
  if (call.raw_quote) {
    lines.push('');
    lines.push(`<i>"${escape(call.raw_quote)}"</i>`);
  }
  return lines.join('\n');
}

module.exports = { sendTelegram, buildAlert, buildSkippedAlert };
