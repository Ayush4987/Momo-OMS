require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const QRCode = require('qrcode');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || 'momo-admin';
const ADMIN_SESSION_TTL_SECONDS = Math.max(300, Number.parseInt(process.env.ADMIN_SESSION_TTL_SECONDS, 10) || 28800);
const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || ADMIN_PIN;
const CUSTOMER_COOKIE = 'momo_customer_id';
const CUSTOMER_COOKIE_TTL_SECONDS = 31536000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'orders.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify({ lastToken: 0, orders: [] }, null, 2));
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function readStore() {
  const contents = fs.readFileSync(DATA_FILE, 'utf8').trim();
  if (!contents) return { lastToken: 0, orders: [] };
  return JSON.parse(contents);
}

function writeStore(store) {
  const temporary = `${DATA_FILE}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(store, null, 2));
  fs.renameSync(temporary, DATA_FILE);
}

function cookieValue(request, name) {
  const cookie = request.headers.cookie || '';
  const entry = cookie.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

function getCustomerId(request, response) {
  const existingId = cookieValue(request, CUSTOMER_COOKIE);
  if (existingId) return existingId;

  const customerId = crypto.randomUUID();
  response.append('Set-Cookie', `${CUSTOMER_COOKIE}=${customerId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${CUSTOMER_COOKIE_TTL_SECONDS}`);
  return customerId;
}

function signSession(payload) {
  return crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payload).digest('hex');
}

function createSessionToken() {
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000;
  const payload = `${expiresAt}.${crypto.randomBytes(32).toString('hex')}`;
  return `${Buffer.from(payload).toString('base64url')}.${signSession(payload)}`;
}

function validSessionToken(token) {
  if (!token) return false;
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) return false;

  let payload;
  try {
    payload = Buffer.from(encodedPayload, 'base64url').toString('utf8');
  } catch (error) {
    return false;
  }

  const [expiresAt, nonce] = payload.split('.');
  if (!nonce || Number.parseInt(expiresAt, 10) <= Date.now()) return false;

  const expectedSignature = signSession(payload);
  const providedBuffer = Buffer.from(signature, 'utf8');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
  return providedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

function adminOnly(request, response, next) {
  if (validSessionToken(cookieValue(request, 'momo_admin_session'))) return next();
  return response.status(401).json({ error: 'Admin sign-in required.' });
}

function getPublicUrl(request) {
  return (process.env.PUBLIC_URL || `${request.protocol}://${request.get('host')}`).replace(/\/$/, '');
}

app.post('/api/orders', (request, response) => {
  const chicken = Number.parseInt(request.body.chicken, 10) || 0;
  const paneer = Number.parseInt(request.body.paneer, 10) || 0;
  if (chicken < 0 || paneer < 0 || chicken + paneer < 1 || chicken > 50 || paneer > 50) {
    return response.status(400).json({ error: 'Please select at least one plate (up to 50 of each type).' });
  }

  const store = readStore();
  const customerId = getCustomerId(request, response);
  const order = {
    id: crypto.randomUUID(),
    customerId,
    token: store.lastToken + 1,
    chicken,
    paneer,
    total: chicken * 79 + paneer * 69,
    paymentStatus: 'unpaid',
    createdAt: new Date().toISOString()
  };
  store.lastToken = order.token;
  store.orders.unshift(order);
  writeStore(store);
  response.status(201).json(order);
});

app.get('/api/orders/tokens', (request, response) => {
  const customerId = getCustomerId(request, response);
  const tokens = readStore().orders.filter(order => order.customerId === customerId).map(order => ({
    id: order.id,
    token: order.token,
    chicken: order.chicken,
    paneer: order.paneer,
    total: order.total,
    paymentStatus: order.paymentStatus,
    createdAt: order.createdAt
  }));
  response.json(tokens);
});

app.post('/api/admin/login', (request, response) => {
  if (String(request.body.pin || '') !== ADMIN_PIN) {
    return response.status(401).json({ error: 'That PIN is not correct.' });
  }
  response.setHeader('Set-Cookie', `momo_admin_session=${createSessionToken()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ADMIN_SESSION_TTL_SECONDS}`);
  response.json({ ok: true });
});

app.post('/api/admin/logout', adminOnly, (request, response) => {
  response.setHeader('Set-Cookie', 'momo_admin_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  response.json({ ok: true });
});

app.get('/api/admin/orders', adminOnly, (request, response) => {
  response.json(readStore().orders);
});

app.patch('/api/admin/orders/:id/payment', adminOnly, (request, response) => {
  const status = request.body.paymentStatus;
  if (!['paid', 'unpaid'].includes(status)) return response.status(400).json({ error: 'Invalid payment status.' });
  const store = readStore();
  const order = store.orders.find(item => item.id === request.params.id);
  if (!order) return response.status(404).json({ error: 'Order not found.' });
  order.paymentStatus = status;
  writeStore(store);
  response.json(order);
});

app.get('/api/qr', async (request, response, next) => {
  try {
    const svg = await QRCode.toString(`${getPublicUrl(request)}/`, { type: 'svg', margin: 2, width: 320, color: { dark: '#24130b', light: '#fffaf4' } });
    response.type('image/svg+xml').send(svg);
  } catch (error) { next(error); }
});

app.get('/api/qr-info', (request, response) => response.json({ url: `${getPublicUrl(request)}/` }));
app.get('/admin', (request, response) => response.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/{*splat}', (request, response) => response.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((error, request, response, next) => {
  console.error(`Request failed: ${error.message}`);
  if (response.headersSent) return next(error);
  response.status(500).json({ error: 'The server could not complete that request.' });
});

const server = app.listen(PORT, () => console.log(`Momo OMS is running at http://localhost:${PORT}`));
server.on('error', error => {
  console.error(`Unable to start Momo OMS: ${error.message}`);
  process.exitCode = 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`Momo OMS received ${signal} and is stopping.`);
    server.close(() => process.exit(0));
  });
}
