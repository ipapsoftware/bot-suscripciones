require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const express = require('express');

const token = process.env.TELEGRAM_BOT_TOKEN;

console.log('=== DIAGNÓSTICO ===');
console.log('Token (primeros 20 chars):', token ? token.substring(0, 20) + '...' : 'NO DEFINIDO');
console.log('Token length:', token ? token.length : 0);
console.log('===================');

const bot = new TelegramBot(token, { polling: true });

// Log detallado de errores de polling
bot.on('polling_error', (err) => {
  console.error('=== POLLING ERROR DETALLADO ===');
  console.error('Error completo:', JSON.stringify(err, null, 2));
  console.error('Error code:', err.code);
  console.error('Error message:', err.message);
  console.error('Error response:', err.response ? err.response.body : 'sin response');
  console.error('=============================');
});

bot.onText(/\/start/, (msg) => {
  console.log('START recibido de:', msg.chat.id);
  bot.sendMessage(msg.chat.id, '🎉 ¡NEXUS BOT FUNCIONA! [v4]').catch(err => {
    console.error('Error al enviar mensaje:', err);
  });
});

bot.on('message', (msg) => {
  console.log('Mensaje recibido:', msg.text);
});

const PORT = process.env.PORT || 10000;
const app = express();
app.get('/health', (req, res) => res.send('OK'));
app.listen(PORT, () => {
  console.log('🤖 Bot iniciado en modo Polling...');
  console.log(`Servidor web en puerto ${PORT}`);
});