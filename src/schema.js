'use strict';

// Tool schema Claude is forced to call. The shape doubles as our normalised
// internal representation of an extracted call.
const extractStockCallTool = {
  name: 'record_stock_call',
  description:
    'Record the structured details of a stock recommendation found in a WhatsApp message. ' +
    'If the message is not a stock recommendation (e.g. small talk, news link with no view, ' +
    'a question with no recommendation), set is_trade_call=false and leave trade fields null.',
  input_schema: {
    type: 'object',
    properties: {
      is_trade_call: {
        type: 'boolean',
        description:
          'True ONLY if the message contains an actionable buy/sell recommendation for a ' +
          'specific named ticker or company. False for chit-chat, questions, generic market ' +
          'commentary, or news shares without a clear directional view.',
      },
      reasoning: {
        type: 'string',
        description:
          'One short sentence explaining why this is or is not a trade call.',
      },
      ticker: {
        type: ['string', 'null'],
        description:
          'The stock ticker symbol if identifiable (e.g. "AAPL", "RELIANCE", "TSLA"). ' +
          'If the message names the company but not the ticker, infer the ticker. Null if unclear.',
      },
      company_name: {
        type: ['string', 'null'],
        description: 'Human-readable company name if mentioned, else null.',
      },
      exchange: {
        type: ['string', 'null'],
        enum: ['NASDAQ', 'NYSE', 'NSE', 'BSE', 'LSE', 'OTHER', 'UNKNOWN', null],
        description:
          'Exchange the stock trades on. Use NSE/BSE for Indian stocks, NASDAQ/NYSE for US.',
      },
      currency: {
        type: ['string', 'null'],
        enum: ['USD', 'INR', 'GBP', 'EUR', 'OTHER', 'UNKNOWN', null],
        description: 'Currency the prices are quoted in. Null if no prices given.',
      },
      action: {
        type: ['string', 'null'],
        enum: ['BUY', 'SELL', 'HOLD', null],
        description: 'Direction of the recommendation.',
      },
      entry_price: {
        type: ['number', 'null'],
        description:
          'Suggested entry price. Null if the call is "at market" or unspecified. ' +
          'Strip currency symbols and use the numeric value.',
      },
      target_price: {
        type: ['number', 'null'],
        description: 'Target / take-profit price. Null if not specified.',
      },
      stop_loss: {
        type: ['number', 'null'],
        description: 'Stop-loss price. Null if not specified.',
      },
      quantity: {
        type: ['number', 'null'],
        description: 'Number of shares if specified. Null if only an amount or no size given.',
      },
      amount_currency: {
        type: ['number', 'null'],
        description:
          'Amount of money to deploy if specified (e.g. "put $5000 in"). Null otherwise.',
      },
      horizon: {
        type: ['string', 'null'],
        enum: ['intraday', 'short', 'medium', 'long', null],
        description:
          'Time horizon. intraday = same-day, short = days/weeks, medium = months, long = year+.',
      },
      conviction: {
        type: ['string', 'null'],
        enum: ['low', 'medium', 'high', null],
        description:
          'How strongly is the recommendation phrased? "high" for strong language ' +
          '("loading up", "all in", "must buy"), "medium" for normal recommendations, ' +
          '"low" for tentative ("might be worth a look", "watching this").',
      },
      recommender: {
        type: ['string', 'null'],
        description: 'Name of the person making the recommendation, as it appears in the chat.',
      },
      raw_quote: {
        type: ['string', 'null'],
        description:
          'Verbatim snippet from the message that contains the recommendation. ' +
          'Used so the human can verify the extraction.',
      },
    },
    required: ['is_trade_call', 'reasoning'],
  },
};

const SYSTEM_PROMPT = `You are an extraction agent embedded in a WhatsApp stock-discussion group.
Your job: read each new message (with prior messages as context) and decide whether it
contains an actionable stock recommendation. If it does, extract structured fields and
call the record_stock_call tool. If it doesn't, still call the tool with is_trade_call=false.

Rules:
- A "trade call" requires a specific named stock AND a directional view (buy / sell / hold).
- Generic market commentary ("Nifty looks weak today"), news shares without a view, or
  questions ("anyone watching TSLA?") are NOT trade calls.
- "Stop loss" / "SL" → stop_loss. "Target" / "TP" / "till it hits" → target_price.
  "CMP" or no price given → entry_price = null (means market order).
- If the message references an earlier recommendation ("agree with what Julia said about XYZ"),
  use the prior messages in context to fill in the original ticker / prices.
- Numbers may use Indian conventions (lakh, crore) or symbols ($, ₹, Rs, INR). Normalise to plain numbers.
- Be strict about conviction. Default to "medium" only when the wording is clearly directional.

Always call record_stock_call exactly once. Never reply with prose.`;

module.exports = { extractStockCallTool, SYSTEM_PROMPT };
