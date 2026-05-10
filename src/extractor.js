'use strict';

const Anthropic = require('@anthropic-ai/sdk');
const config = require('./config');
const { extractStockCallTool, SYSTEM_PROMPT } = require('./schema');

const client = new Anthropic({ apiKey: config.anthropic.apiKey });

function formatContext(contextMessages) {
  if (!contextMessages || contextMessages.length === 0) return '(no prior context)';
  return contextMessages
    .map((m) => `[${m.timestamp}] ${m.author}: ${m.body}`)
    .join('\n');
}

/**
 * Run a single extraction over a new WhatsApp message.
 * @param {{author: string, body: string, timestamp: string}} message
 * @param {Array<{author: string, body: string, timestamp: string}>} contextMessages
 * @returns {Promise<object>} the structured tool input
 */
async function extractCall(message, contextMessages) {
  const userPrompt = [
    'Recent group context (oldest first):',
    formatContext(contextMessages),
    '',
    'NEW MESSAGE TO CLASSIFY:',
    `[${message.timestamp}] ${message.author}: ${message.body}`,
  ].join('\n');

  const response = await client.messages.create({
    model: config.anthropic.model,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    tools: [extractStockCallTool],
    tool_choice: { type: 'tool', name: extractStockCallTool.name },
    messages: [{ role: 'user', content: userPrompt }],
  });

  const toolUse = response.content.find((c) => c.type === 'tool_use');
  if (!toolUse) {
    throw new Error('Claude did not return a tool_use block');
  }
  return toolUse.input;
}

module.exports = { extractCall };
