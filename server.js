require('dotenv').config();

const crypto = require('crypto');
const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || 'momo-admin';
const ADMIN_SESSION_TTL_SECONDS = Math.max(300, Number.parseInt(process.env.ADMIN_SESSION_TTL_SECONDS, 10) || 28800);
const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || ADMIN_PIN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVER_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const CUSTOMER_COOKIE = 'momo_customer_id';
const CUSTOMER_COOKIE_TTL_SECONDS = 31536000;

if (!SUPABASE_URL || !SUPABASE_SERVER_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be configured.');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVER_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});

let supabaseHost = 'invalid';
try {
  supabaseHost = new URL(SUPABASE_URL).host;
} catch (error) {
  console.error('Supabase URL is not a valid URL.');
}
console.log(`Supabase configuration: host=${supabaseHost}, serverKeyPresent=${Boolean(SUPABASE_SERVER_KEY)}`);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function serializeOrder(order) {
  return {
    id: order.id,
    customerId: order.customer_id,
    token: Number(order.token),
    vegMomoSteam: order.veg_momo_steam || 0,
    nonVegMomoSteam: order.non_veg_momo_steam || 0,
    kotheyVegMomo: order.kothey_veg_momo || 0,
    kotheyNonVegMomo: order.kothey_non_veg_momo || 0,
    soupVeg: order.soup_veg || 0,
    soupNonVeg: order.soup_non_veg || 0,
    chicken: order.chicken,
    paneer: order.paneer,
    total: order.total,
    paymentStatus: order.payment_status,
    createdAt: order.created_at
  };
}

function databaseError(error) {
  const wrapped = new Error(error.message || 'Database request failed.');
  wrapped.status = 503;
  wrapped.code = error.code;
  wrapped.details = error.details;
  wrapped.hint = error.hint;
  wrapped.cause = error;
  return wrapped;
}

function cookieValue(request, name) {
  const cookie = request.headers.cookie || '';
  const entry = cookie.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

function getCustomerId(request, response) {
  const existingId = cookieValue(request, CUSTOMER_COOKIE);
  if (existingId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existingId)) return existingId;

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

app.post('/api/orders', async (request, response, next) => {
  const itemNames = ['vegMomoSteam', 'nonVegMomoSteam', 'kotheyVegMomo', 'kotheyNonVegMomo', 'soupVeg', 'soupNonVeg'];
  const quantities = Object.fromEntries(itemNames.map(name => [name, Number.parseInt(request.body[name], 10) || 0]));
  if (itemNames.some(name => quantities[name] < 0 || quantities[name] > 50) || itemNames.every(name => quantities[name] === 0)) {
    return response.status(400).json({ error: 'Please select at least one item (up to 50 of each type).' });
  }

  try {
    const customerId = getCustomerId(request, response);
    const { data, error } = await supabase
      .rpc('create_order', {
        p_customer_id: customerId,
        p_veg_momo_steam: quantities.vegMomoSteam,
        p_non_veg_momo_steam: quantities.nonVegMomoSteam,
        p_kothey_veg_momo: quantities.kotheyVegMomo,
        p_kothey_non_veg_momo: quantities.kotheyNonVegMomo,
        p_soup_veg: quantities.soupVeg,
        p_soup_non_veg: quantities.soupNonVeg
      })
      .single();

    if (error) {
      if (error.code === 'P0001' && (error.message.startsWith('Not enough ') || error.message.endsWith('is currently unavailable.'))) {
        return response.status(409).json({ error: error.message });
      }
      throw databaseError(error);
    }
    response.status(201).json(serializeOrder(data));
  } catch (error) {
    next(error);
  }
});

app.get('/api/orders/tokens', async (request, response, next) => {
  try {
    const customerId = getCustomerId(request, response);
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('customer_id', customerId)
      .order('token', { ascending: false });

    if (error) throw databaseError(error);
    response.json(data.map(serializeOrder));
  } catch (error) {
    next(error);
  }
});

app.get('/api/inventory', async (request, response, next) => {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('veg_momo_plates_remaining, non_veg_momo_plates_remaining, menu_veg_momo_steam_enabled, menu_non_veg_momo_steam_enabled, menu_kothey_veg_momo_enabled, menu_kothey_non_veg_momo_enabled, menu_soup_veg_enabled, menu_soup_non_veg_enabled')
      .eq('id', true)
      .single();

    if (error) throw databaseError(error);
    response.setHeader('Cache-Control', 'no-store');
    response.json({
      vegMomo: data.veg_momo_plates_remaining,
      nonVegMomo: data.non_veg_momo_plates_remaining,
      menuAvailability: {
        vegMomoSteam: data.menu_veg_momo_steam_enabled,
        nonVegMomoSteam: data.menu_non_veg_momo_steam_enabled,
        kotheyVegMomo: data.menu_kothey_veg_momo_enabled,
        kotheyNonVegMomo: data.menu_kothey_non_veg_momo_enabled,
        soupVeg: data.menu_soup_veg_enabled,
        soupNonVeg: data.menu_soup_non_veg_enabled
      }
    });
  } catch (error) {
    next(error);
  }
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

app.get('/api/admin/orders', adminOnly, async (request, response, next) => {
  try {
    const { data, error } = await supabase.from('orders').select('*').order('token', { ascending: false });
    if (error) throw databaseError(error);
    response.json(data.map(serializeOrder));
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/summary', adminOnly, async (request, response, next) => {
  try {
    const [{ data: orders, error: ordersError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from('orders').select('total, payment_status'),
      supabase.from('app_settings').select('veg_momo_plates_remaining, non_veg_momo_plates_remaining, menu_veg_momo_steam_enabled, menu_non_veg_momo_steam_enabled, menu_kothey_veg_momo_enabled, menu_kothey_non_veg_momo_enabled, menu_soup_veg_enabled, menu_soup_non_veg_enabled').eq('id', true).single()
    ]);

    if (ordersError) throw databaseError(ordersError);
    if (settingsError) throw databaseError(settingsError);

    const totalReceived = orders
      .filter(order => order.payment_status === 'paid')
      .reduce((sum, order) => sum + Number(order.total || 0), 0);

    response.json({
      totalReceived,
      vegMomoPlatesRemaining: settings.veg_momo_plates_remaining,
      nonVegMomoPlatesRemaining: settings.non_veg_momo_plates_remaining,
      menuAvailability: {
        vegMomoSteam: settings.menu_veg_momo_steam_enabled,
        nonVegMomoSteam: settings.menu_non_veg_momo_steam_enabled,
        kotheyVegMomo: settings.menu_kothey_veg_momo_enabled,
        kotheyNonVegMomo: settings.menu_kothey_non_veg_momo_enabled,
        soupVeg: settings.menu_soup_veg_enabled,
        soupNonVeg: settings.menu_soup_non_veg_enabled
      }
    });
  } catch (error) {
    next(error);
  }
});

const menuAvailabilityColumns = {
  vegMomoSteam: 'menu_veg_momo_steam_enabled',
  nonVegMomoSteam: 'menu_non_veg_momo_steam_enabled',
  kotheyVegMomo: 'menu_kothey_veg_momo_enabled',
  kotheyNonVegMomo: 'menu_kothey_non_veg_momo_enabled',
  soupVeg: 'menu_soup_veg_enabled',
  soupNonVeg: 'menu_soup_non_veg_enabled'
};

app.patch('/api/admin/menu/:item/availability', adminOnly, async (request, response, next) => {
  const column = menuAvailabilityColumns[request.params.item];
  if (!column || typeof request.body.enabled !== 'boolean') {
    return response.status(400).json({ error: 'Invalid menu availability update.' });
  }

  try {
    const { data, error } = await supabase
      .from('app_settings')
      .update({ [column]: request.body.enabled, updated_at: new Date().toISOString() })
      .eq('id', true)
      .select('menu_veg_momo_steam_enabled, menu_non_veg_momo_steam_enabled, menu_kothey_veg_momo_enabled, menu_kothey_non_veg_momo_enabled, menu_soup_veg_enabled, menu_soup_non_veg_enabled')
      .single();

    if (error) throw databaseError(error);
    response.json({
      menuAvailability: {
        vegMomoSteam: data.menu_veg_momo_steam_enabled,
        nonVegMomoSteam: data.menu_non_veg_momo_steam_enabled,
        kotheyVegMomo: data.menu_kothey_veg_momo_enabled,
        kotheyNonVegMomo: data.menu_kothey_non_veg_momo_enabled,
        soupVeg: data.menu_soup_veg_enabled,
        soupNonVeg: data.menu_soup_non_veg_enabled
      }
    });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/admin/orders/:id/payment', adminOnly, async (request, response, next) => {
  const status = request.body.paymentStatus;
  if (!['paid', 'unpaid'].includes(status)) return response.status(400).json({ error: 'Invalid payment status.' });

  try {
    const { data, error } = await supabase
      .from('orders')
      .update({ payment_status: status })
      .eq('id', request.params.id)
      .select('*')
      .maybeSingle();

    if (error) throw databaseError(error);
    if (!data) return response.status(404).json({ error: 'Order not found.' });
    response.json(serializeOrder(data));
  } catch (error) {
    next(error);
  }
});

app.get('/api/qr', async (request, response, next) => {
  try {
    const svg = await QRCode.toString(`${getPublicUrl(request)}/`, { type: 'svg', margin: 2, width: 320, color: { dark: '#24130b', light: '#fffaf4' } });
    response.type('image/svg+xml').send(svg);
  } catch (error) { next(error); }
});

app.get('/api/qr-info', (request, response) => response.json({ url: `${getPublicUrl(request)}/` }));

app.get('/api/health', async (request, response) => {
  const { error } = await supabase.from('orders').select('id', { count: 'exact', head: true });
  if (error) {
    console.error(JSON.stringify({ type: 'supabase_health_check_failed', code: error.code, message: error.message, details: error.details, hint: error.hint }));
    return response.status(503).json({ ok: false, error: 'Database unavailable.' });
  }
  response.json({ ok: true });
});

app.get('/admin', (request, response) => response.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/{*splat}', (request, response) => response.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((error, request, response, next) => {
  console.error(JSON.stringify({ type: 'request_failed', method: request.method, path: request.originalUrl, status: error.status || 500, code: error.code, message: error.message, details: error.details, hint: error.hint }));
  if (response.headersSent) return next(error);
  const status = Number.isInteger(error.status) ? error.status : 500;
  response.status(status).json({ error: status === 503 ? 'The database is temporarily unavailable. Please try again.' : 'The server could not complete that request.' });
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
