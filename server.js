const express = require('express');
const cors    = require('cors');

const app = express();
app.use(express.json());
app.use(cors());

const BOT_TOKEN  = process.env.BOT_TOKEN;
const STARS_PRICE = 10; // звёзд за одно нажатие
const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

// ─── вспомогалка: запрос к Bot API ─────────────────────────────────────────
async function botApi(method, body = {}) {
  const res = await fetch(`${API}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

// ─── 1. Фронт запрашивает invoice link ─────────────────────────────────────
// Вызывается когда пользователь нажимает тумблер
app.post('/create-invoice', async (req, res) => {
  const { user_id } = req.body;

  if (!user_id) {
    return res.status(400).json({ ok: false, error: 'user_id required' });
  }

  const result = await botApi('createInvoiceLink', {
    title:          'Nuclear Button Press',
    description:    'One press of the Nuclear Button 💥',
    payload:        `press_${user_id}_${Date.now()}`,  // уникальный ID платежа
    currency:       'XTR',          // Telegram Stars — всегда XTR
    prices: [{ label: 'Press', amount: STARS_PRICE }],
    provider_token: '',             // пустой — обязательно для Stars
  });

  if (result.ok) {
    res.json({ ok: true, invoice_link: result.result });
  } else {
    console.error('createInvoiceLink error:', result);
    res.status(500).json({ ok: false, error: result.description });
  }
});

// ─── 2. Webhook от Telegram ─────────────────────────────────────────────────
// Telegram шлёт сюда все события: pre_checkout_query и successful_payment
app.post('/webhook', async (req, res) => {
  const update = req.body;
  console.log('Webhook update:', JSON.stringify(update, null, 2));

  // ── 2a. Pre-checkout: нужно подтвердить в течение 10 секунд ──
  if (update.pre_checkout_query) {
    const pcq = update.pre_checkout_query;
    console.log(`Pre-checkout от user ${pcq.from.id}, сумма: ${pcq.total_amount} Stars`);

    await botApi('answerPreCheckoutQuery', {
      pre_checkout_query_id: pcq.id,
      ok: true,
      // ok: false + error_message: 'текст' — если нужно отклонить
    });
  }

  // ── 2b. Successful payment — деньги списаны, разблокируем кнопку ──
  if (update.message?.successful_payment) {
    const payment = update.message.successful_payment;
    const user_id = update.message.from.id;

    console.log(`✅ Оплата получена от user ${user_id}`);
    console.log(`   charge_id: ${payment.telegram_payment_charge_id}`);
    console.log(`   payload:   ${payment.invoice_payload}`);
    console.log(`   amount:    ${payment.total_amount} Stars`);

    // Здесь можно сохранить в БД если нужна история платежей
    // await db.savePayment({ user_id, charge_id: payment.telegram_payment_charge_id, ... });
  }

  res.sendStatus(200); // всегда отвечаем 200, иначе Telegram будет повторять запрос
});

// ─── 3. Установка Webhook ───────────────────────────────────────────────────
// Вызывается один раз при деплое
app.get('/set-webhook', async (req, res) => {
  const webhookUrl = `${process.env.BACKEND_URL}/webhook`;
  const result = await botApi('setWebhook', { url: webhookUrl });
  res.json(result);
});

// ─── 4. Проверка что сервер живой ──────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ status: 'Nuclear Button backend is running 🚀' });
});

// ─── Старт ──────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
