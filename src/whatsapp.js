'use strict';

const path = require('path');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const config = require('./config');

function buildClient() {
  return new Client({
    authStrategy: new LocalAuth({
      dataPath: path.join(__dirname, '..', '.wwebjs_auth'),
    }),
    puppeteer: {
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    },
  });
}

/**
 * Start the WhatsApp listener.
 * @param {(payload: {id: string, chatId: string, author: string, body: string, timestamp: number, isGroup: boolean}) => Promise<void>} onMessage
 */
async function start(onMessage) {
  const client = buildClient();

  client.on('qr', (qr) => {
    console.log('\n[whatsapp] Scan this QR with the WhatsApp app on your phone:');
    qrcode.generate(qr, { small: true });
  });

  client.on('authenticated', () => {
    console.log('[whatsapp] Authenticated. Session cached in .wwebjs_auth/');
  });

  client.on('auth_failure', (m) => {
    console.error('[whatsapp] Auth failure:', m);
  });

  client.on('ready', async () => {
    console.log('[whatsapp] Client ready.');
    if (!config.whatsapp.groupId) {
      console.log(
        '[whatsapp] WHATSAPP_GROUP_ID is not set. Listing chats so you can pick one:'
      );
      const chats = await client.getChats();
      for (const c of chats) {
        console.log(`  - ${c.isGroup ? 'GROUP' : 'DM   '} | ${c.id._serialized} | ${c.name}`);
      }
      console.log('\n[whatsapp] Copy the id of your stock group into .env then restart.');
    } else {
      console.log(`[whatsapp] Filtering on group: ${config.whatsapp.groupId}`);
    }
  });

  client.on('disconnected', (reason) => {
    console.error('[whatsapp] Disconnected:', reason);
    process.exit(1);
  });

  client.on('message', async (msg) => {
    try {
      const chat = await msg.getChat();
      const isGroup = chat.isGroup === true;

      // If a target group is configured, ignore everything else.
      if (config.whatsapp.groupId && chat.id._serialized !== config.whatsapp.groupId) {
        return;
      }
      // If no group configured, only process so we can log; don't act.
      if (!config.whatsapp.groupId) {
        console.log(
          `[whatsapp] (discovery) chat=${chat.id._serialized} from=${msg.author || msg.from}: ${msg.body}`
        );
        return;
      }
      // Skip empty / non-text messages.
      if (!msg.body || !msg.body.trim()) return;

      let authorName = 'unknown';
      try {
        const contact = await msg.getContact();
        authorName = contact.pushname || contact.name || contact.number || authorName;
      } catch {
        // best-effort; ignore
      }

      await onMessage({
        id: msg.id._serialized,
        chatId: chat.id._serialized,
        author: authorName,
        body: msg.body,
        timestamp: msg.timestamp * 1000,
        isGroup,
      });
    } catch (err) {
      console.error('[whatsapp] Handler error:', err);
    }
  });

  await client.initialize();
  return client;
}

module.exports = { start };
