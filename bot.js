require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');
const express = require('express');
const bodyParser = require('body-parser');

const token = process.env.TELEGRAM_BOT_TOKEN;
const ADMIN_ID = 8586608023; // Tu ID de Telegram
const WEBHOOK_URL = 'https://bot-suscripciones.onrender.com';

// Iniciamos el bot en modo Webhook (NO polling)
const bot = new TelegramBot(token, { polling: false });

const DB_PATH = path.join(__dirname, 'suscripciones.json');
const USERS_PATH = path.join(__dirname, 'usuarios.json');

// Funciones seguras para leer archivos (evita que crashee si están vacíos)
function leerDB() {
  try {
    if (!fs.existsSync(DB_PATH)) return [];
    const data = fs.readFileSync(DB_PATH, 'utf8').trim();
    if (!data) return [];
    return JSON.parse(data);
  } catch (e) {
    console.error('Error leyendo DB:', e.message);
    return [];
  }
}
function guardarDB(data) { fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2)); }

function leerUsuarios() {
  try {
    if (!fs.existsSync(USERS_PATH)) return {};
    const data = fs.readFileSync(USERS_PATH, 'utf8').trim();
    if (!data) return {};
    return JSON.parse(data);
  } catch (e) {
    console.error('Error leyendo usuarios:', e.message);
    return {};
  }
}
function guardarUsuarios(data) { fs.writeFileSync(USERS_PATH, JSON.stringify(data, null, 2)); }

const LIMITES = { gratis: 1, mensual: 999, premium: 999 };
const SUSCRIPCIONES_PREDEFINIDAS = [
  { nombre: 'Netflix' }, { nombre: 'Disney+' }, { nombre: 'Spotify' },
  { nombre: 'YouTube Premium' }, { nombre: 'HBO Max' }, { nombre: 'PayPal' },
  { nombre: 'Apple TV+' }, { nombre: 'Amazon Prime' }
];
const tempData = new Map();

// Función para mostrar el menú principal
function menuPrincipal(chatId, usuario) {
  const planEmoji = usuario.plan === 'premium' ? '🟣' : usuario.plan === 'mensual' ? '🔵' : '🟢';
  const total = usuario.total_creadas || 0;
  bot.sendMessage(chatId, `¡Hola! 👋 Soy tu asistente de alertas de suscripciones.\n\n📊 Tu plan: ${planEmoji} ${usuario.plan.toUpperCase()}\n📌 Suscripciones: ${total} / ${LIMITES[usuario.plan]}\n\nElegí una opción:`, {
    reply_markup: { inline_keyboard: [
      [{ text: 'ℹ️ ¿Qué hace?', callback_data: 'info_bot' }, { text: '💰 Ver Planes', callback_data: 'precios_bot' }],
      [{ text: '➕ Agregar Suscripción', callback_data: 'agregar_menu' }, { text: '📋 Mis Suscripciones', callback_data: 'listar_menu' }]
    ] }
  });
}

// ==========================================
// COMANDOS DE USUARIO
// ==========================================

bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const usuarios = leerUsuarios();
  const esNuevo = !usuarios[chatId];
  
  if (esNuevo) {
    usuarios[chatId] = { plan: 'gratis', desde: new Date().toISOString(), total_creadas: 0 };
    guardarUsuarios(usuarios);
    // Te avisa a vos (ADMIN_ID)
    bot.sendMessage(ADMIN_ID, `🔔 *Nuevo usuario registrado!*\n🆔 ID: \`${chatId}\`\nNombre: ${msg.from.first_name || 'Desconocido'}`, { parse_mode: 'Markdown' });
  }
  
  menuPrincipal(chatId, usuarios[chatId]);
});

bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;
  
  if (data === 'info_bot') {
    bot.sendMessage(chatId, "Te avisa 2 días antes de que te cobren tus suscripciones.\n\n✅ No pagamos por vos\n✅ No accedemos a tus cuentas\n✅ Solo un mensaje a Telegram");
  } else if (data === 'precios_bot') {
    bot.sendMessage(chatId, "💰 Planes:\n\n🟢 GRATIS - $0 (1 suscripción)\n🔵 MENSUAL - $2.500 ARS/mes (Ilimitadas)\n🟣 PREMIUM - $5.000 ARS (De por vida)\n\nPara activar, escribinos a @NexusAyuda");
  } else if (data === 'agregar_menu') {
    const usuarios = leerUsuarios();
    const usuario = usuarios[chatId] || { plan: 'gratis', total_creadas: 0 };
    if ((usuario.total_creadas || 0) >= LIMITES[usuario.plan]) {
      bot.sendMessage(chatId, `⚠️ Llegaste al límite de tu plan ${usuario.plan}.`);
      return;
    }
    mostrarMenu(chatId);
  } else if (data === 'listar_menu') {
    const db = leerDB();
    const rows = db.filter(s => s.chat_id === chatId);
    if (rows.length === 0) { bot.sendMessage(chatId, 'No tenés suscripciones.'); }
    else {
      let msg = '📋 Tus suscripciones:\n\n';
      const keyboard = [];
      rows.forEach(r => {
        msg += `🆔 ${r.id} - ${r.nombre} - Día ${r.dia_cobro}\n`;
        keyboard.push([{ text: `🗑️ Eliminar ${r.nombre}`, callback_data: `delete_${r.id}` }]);
      });
      bot.sendMessage(chatId, msg, { reply_markup: { inline_keyboard: keyboard } });
    }
  } else if (data.startsWith('delete_')) {
    const id = parseInt(data.split('_')[1]);
    let db = leerDB();
    const nueva = db.filter(s => !(s.id === id && s.chat_id === chatId));
    if (nueva.length === db.length) bot.sendMessage(chatId, '❌ No encontrada.');
    else { guardarDB(nueva); bot.sendMessage(chatId, '✅ Eliminada.'); }
  } else if (data.startsWith('select_')) {
    const sub = SUSCRIPCIONES_PREDEFINIDAS[parseInt(data.split('_')[1])];
    if (!tempData.has(chatId)) tempData.set(chatId, {});
    tempData.get(chatId).nombre = sub.nombre;
    tempData.get(chatId).step = 'esperando_monto';
    bot.sendMessage(chatId, `💰 ¿Cuánto pagás por ${sub.nombre}? (solo el número)`);
  } else if (data === 'custom') {
    if (!tempData.has(chatId)) tempData.set(chatId, {});
    tempData.get(chatId).step = 'custom_nombre';
    bot.sendMessage(chatId, '✏️ Escribí el nombre de la suscripción:');
  } else if (data === 'menu_principal') {
    const usuarios = leerUsuarios();
    menuPrincipal(chatId, usuarios[chatId] || { plan: 'gratis', total_creadas: 0 });
  }
  bot.answerCallbackQuery(query.id);
});

function mostrarMenu(chatId) {
  const keyboard = [];
  let row = [];
  SUSCRIPCIONES_PREDEFINIDAS.forEach((sub, i) => {
    row.push({ text: sub.nombre, callback_data: `select_${i}` });
    if (row.length === 3) { keyboard.push(row); row = []; }
  });
  if (row.length > 0) keyboard.push(row);
  keyboard.push([{ text: '✏️ Otro', callback_data: 'custom' }]);
  bot.sendMessage(chatId, '📋 Seleccioná:', { reply_markup: { inline_keyboard: keyboard } });
}

bot.on('message', (msg) => {
  if (!msg.text || msg.text.startsWith('/')) return;
  const chatId = msg.chat.id;
  const userData = tempData.get(chatId);
  if (!userData) return;
  
  if (userData.step === 'custom_nombre') {
    userData.nombre = msg.text.trim();
    userData.step = 'esperando_monto';
    bot.sendMessage(chatId, `💰 ¿Cuánto pagás por ${userData.nombre}? (solo el número)`);
  } else if (userData.step === 'esperando_monto') {
    const monto = parseFloat(msg.text.trim());
    if (isNaN(monto) || monto <= 0) { bot.sendMessage(chatId, '❌ Monto inválido.'); return; }
    userData.monto = monto;
    userData.step = 'esperando_dia';
    bot.sendMessage(chatId, '📅 ¿Qué día del mes te cobran? (1 al 31)');
  } else if (userData.step === 'esperando_dia') {
    const dia = parseInt(msg.text.trim());
    if (isNaN(dia) || dia < 1 || dia > 31) { bot.sendMessage(chatId, '❌ Día inválido.'); return; }
    
    console.log('=== GUARDANDO SUSCRIPCIÓN ===');
    try {
      const db = leerDB();
      const nuevaSub = {
        id: db.length > 0 ? Math.max(...db.map(s => s.id)) + 1 : 1,
        chat_id: chatId, nombre: userData.nombre, monto: userData.monto, dia_cobro: dia
      };
      db.push(nuevaSub);
      guardarDB(db);
      
      const usuarios = leerUsuarios();
      if (!usuarios[chatId]) usuarios[chatId] = { plan: 'gratis', total_creadas: 0 };
      usuarios[chatId].total_creadas = (usuarios[chatId].total_creadas || 0) + 1;
      guardarUsuarios(usuarios);
      
      bot.sendMessage(chatId, `✅ ¡Guardada!\n📝 ${userData.nombre}\n💰 $${userData.monto}\n📅 Día ${dia}\n🆔 ID: ${nuevaSub.id}`, {
        reply_markup: { inline_keyboard: [
          [{ text: '➕ Agregar otra', callback_data: 'agregar_menu' }],
          [{ text: '🏠 Menú', callback_data: 'menu_principal' }]
        ] }
      });
      tempData.delete(chatId);
    } catch (err) {
      console.error('Error guardando:', err);
      bot.sendMessage(chatId, '❌ Error al guardar.');
    }
  }
});

// ==========================================
// PANEL DE ADMINISTRACIÓN (SOLO PARA VOS)
// ==========================================

// 1. Activar planes
bot.onText(/\/activar (\d+) (gratis|mensual|premium)/, (msg, match) => {
  if (msg.chat.id !== ADMIN_ID) return;
  const userId = parseInt(match[1]);
  const plan = match[2];
  const usuarios = leerUsuarios();
  if (!usuarios[userId]) usuarios[userId] = { plan: 'gratis', total_creadas: 0 };
  usuarios[userId].plan = plan;
  usuarios[userId].desde = new Date().toISOString();
  guardarUsuarios(usuarios);
  bot.sendMessage(msg.chat.id, `✅ Usuario ${userId} activado: ${plan.toUpperCase()}`);
  bot.sendMessage(userId, `🎉 ¡Tu plan fue actualizado a ${plan.toUpperCase()}!`);
});

// 2. Ver lista de usuarios
bot.onText(/\/lista/, (msg) => {
  if (msg.chat.id !== ADMIN_ID) return;
  const usuarios = leerUsuarios();
  const ids = Object.keys(usuarios);
  if (ids.length === 0) {
    bot.sendMessage(msg.chat.id, '📭 No hay usuarios registrados.');
    return;
  }
  let lista = '📋 *Lista de Usuarios:*\n\n';
  ids.forEach(id => {
    const u = usuarios[id];
    const planEmoji = u.plan === 'premium' ? '🟣' : u.plan === 'mensual' ? '🔵' : '🟢';
    lista += `🆔 ${id} - ${planEmoji} ${u.plan.toUpperCase()} (${u.total_creadas || 0} subs)\n`;
  });
  bot.sendMessage(msg.chat.id, lista, { parse_mode: 'Markdown' });
});

// 3. Bajar de plan (si no pagan)
bot.onText(/\/bajar (\d+)/, (msg, match) => {
  if (msg.chat.id !== ADMIN_ID) return;
  const userId = parseInt(match[1]);
  const usuarios = leerUsuarios();
  if (usuarios[userId]) {
    usuarios[userId].plan = 'gratis';
    guardarUsuarios(usuarios);
    bot.sendMessage(msg.chat.id, `⬇️ Usuario ${userId} bajado a plan GRATIS.`);
    bot.sendMessage(userId, `⚠️ Tu plan fue revertido a GRATIS por falta de pago.`);
  } else {
    bot.sendMessage(msg.chat.id, '❌ Usuario no encontrado.');
  }
});

// ==========================================
// CRON JOB (ALERTAS DIARIAS)
// ==========================================
cron.schedule('0 9 * * *', () => {
  console.log('Revisando suscripciones...');
  const fechaAlerta = new Date();
  fechaAlerta.setDate(fechaAlerta.getDate() + 2);
  const diaAlerta = fechaAlerta.getDate();
  const db = leerDB();
  const subs = db.filter(s => s.dia_cobro === diaAlerta);
  subs.forEach(s => {
    bot.sendMessage(s.chat_id, `⚠️ ALERTA\n\n📝 ${s.nombre}\n💰 $${s.monto}\n📅 Se cobra en 2 días (día ${s.dia_cobro})`);
  });
  console.log(`Enviadas: ${subs.length}`);
});

// ==========================================
// SERVIDOR WEB (WEBHOOK)
// ==========================================
const PORT = process.env.PORT || 10000;
const app = express();
app.use(bodyParser.json());

app.post('/webhook', (req, res) => {
  bot.processUpdate(req.body);
  res.sendStatus(200);
});

app.get('/health', (req, res) => res.send('OK'));

app.listen(PORT, () => {
  console.log('🤖 Bot iniciado en modo Webhook...');
  console.log(`Servidor web en puerto ${PORT}`);
  bot.setWebHook(`${WEBHOOK_URL}/webhook`).then(() => {
    console.log('✅ Webhook configurado');
  }).catch(err => {
    console.error('❌ Error webhook:', err);
  });
});