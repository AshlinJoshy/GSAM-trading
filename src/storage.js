'use strict';

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'agent.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id            TEXT PRIMARY KEY,
    chat_id       TEXT NOT NULL,
    author        TEXT,
    body          TEXT NOT NULL,
    timestamp     INTEGER NOT NULL,
    seen_at       INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE TABLE IF NOT EXISTS calls (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id      TEXT NOT NULL UNIQUE,
    is_trade_call   INTEGER NOT NULL,
    payload_json    TEXT NOT NULL,
    created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (message_id) REFERENCES messages(id)
  );

  CREATE TABLE IF NOT EXISTS orders (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id      TEXT NOT NULL,
    alpaca_order_id TEXT,
    status          TEXT NOT NULL,
    error           TEXT,
    payload_json    TEXT,
    created_at      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    FOREIGN KEY (message_id) REFERENCES messages(id)
  );

  CREATE INDEX IF NOT EXISTS idx_messages_chat_ts
    ON messages (chat_id, timestamp DESC);
`);

const insertMessageStmt = db.prepare(`
  INSERT OR IGNORE INTO messages (id, chat_id, author, body, timestamp)
  VALUES (@id, @chat_id, @author, @body, @timestamp)
`);

const wasSeenStmt = db.prepare(`SELECT 1 FROM messages WHERE id = ?`);

const recentForChatStmt = db.prepare(`
  SELECT author, body, timestamp FROM messages
  WHERE chat_id = ?
  ORDER BY timestamp DESC
  LIMIT ?
`);

const insertCallStmt = db.prepare(`
  INSERT INTO calls (message_id, is_trade_call, payload_json)
  VALUES (?, ?, ?)
`);

const insertOrderStmt = db.prepare(`
  INSERT INTO orders (message_id, alpaca_order_id, status, error, payload_json)
  VALUES (?, ?, ?, ?, ?)
`);

function recordMessage(msg) {
  const info = insertMessageStmt.run(msg);
  return info.changes > 0; // true = newly inserted, false = duplicate
}

function wasSeen(messageId) {
  return wasSeenStmt.get(messageId) !== undefined;
}

function recentContext(chatId, limit) {
  // Returned newest-first; flip to oldest-first for the LLM.
  const rows = recentForChatStmt.all(chatId, limit);
  return rows
    .map((r) => ({
      author: r.author,
      body: r.body,
      timestamp: new Date(r.timestamp).toISOString(),
    }))
    .reverse();
}

function recordCall(messageId, payload) {
  insertCallStmt.run(messageId, payload.is_trade_call ? 1 : 0, JSON.stringify(payload));
}

function recordOrder(messageId, { alpacaOrderId, status, error, payload }) {
  insertOrderStmt.run(
    messageId,
    alpacaOrderId ?? null,
    status,
    error ?? null,
    payload ? JSON.stringify(payload) : null
  );
}

module.exports = {
  recordMessage,
  wasSeen,
  recentContext,
  recordCall,
  recordOrder,
};
