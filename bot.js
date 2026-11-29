require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const express = require('express');

const token = process.env.TELEGRAM_BOT_TOKEN;
const bot = new TelegramBot(token, { polling: true });

// Responde a CUALQUIER mensaje
bot.on('message', (msg) => {
  console.log('Mensaje recibido:', msg.text);
  bot.sendMessage(msg.chat.id, '✅ ¡Funciona! Recibí: ' + msg.text);
});

// Responde a /start
bot.onText(/\/start/, (msg) => {
  console.log('Start recibido');
  bot.sendMessage(msg.chat.id, '🎉 ¡Bot funcionando!');
});

const PORT = process.env.PORT || 10000;
const app = express();
app.get('/health', (req, res) => res.send('OK'));
app.listen(PORT, () => {
  console.log('🤖 Bot iniciado en modo Polling...');
  console.log(`Servidor web en puerto ${PORT}`);
});