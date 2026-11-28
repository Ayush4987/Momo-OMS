const quantities = {
  vegMomoSteam: 0,
  nonVegMomoSteam: 0,
  kotheyVegMomo: 0,
  kotheyNonVegMomo: 0,
  soupVeg: 0,
  soupNonVeg: 0
};

const rates = { vegMomoSteam: 69, nonVegMomoSteam: 79, kotheyVegMomo: 99, kotheyNonVegMomo: 119, soupVeg: 45, soupNonVeg: 49 };
const itemLabels = { vegMomoSteam: 'Veg momo steam', nonVegMomoSteam: 'Non veg momo steam', kotheyVegMomo: 'Kothey veg momo', kotheyNonVegMomo: 'Kothey non veg momo', soupVeg: 'Soup veg', soupNonVeg: 'Soup non veg' };
const poolFor = { vegMomoSteam: 'vegMomo', kotheyVegMomo: 'vegMomo', nonVegMomoSteam: 'nonVegMomo', kotheyNonVegMomo: 'nonVegMomo' };
const money = value => `₹${value.toLocaleString('en-IN')}`;
const availability = { vegMomo: null, nonVegMomo: null };
const menuAvailability = { vegMomoSteam: true, nonVegMomoSteam: true, kotheyVegMomo: true, kotheyNonVegMomo: true, soupVeg: true, soupNonVeg: true };
let orderHistory = [];
let currentView = 'history';

function validOrders(orders) { return orders.filter(order => order && order.id && Number.isInteger(order.token)); }
function replaceOrderHistory(orders) { orderHistory = validOrders(orders).sort((left, right) => right.token - left.token); }

function saveOrder(order) {
  replaceOrderHistory([{ ...order, ...Object.fromEntries(Object.keys(quantities).map(kind => [kind, order[kind] || 0])), paymentStatus: order.paymentStatus || 'unpaid' }, ...orderHistory]);
}

function orderItems(order) {
  return Object.keys(itemLabels).filter(kind => order[kind]).map(kind => `${order[kind]} × ${itemLabels[kind]}`).join(' · ');
}

function orderDate(order) {
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(order.createdAt));
}

function renderReceipt(order) {
  const receipt = document.querySelector('#receipt');
  receipt.replaceChildren();
  const items = document.createElement('span'); items.textContent = orderItems(order);
  const total = document.createElement('strong'); total.textContent = money(order.total);
  const payment = document.createElement('span'); payment.className = `customer-payment-status ${order.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`; payment.textContent = order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid';
  receipt.append(items, total, payment);
}

function renderOrderHistory() {
  const orderView = document.querySelector('#orderView');
  const tokenView = document.querySelector('#tokenView');
  const historyList = document.querySelector('#tokenHistory');
  const latestOrder = orderHistory[0];
  const showHistory = Boolean(latestOrder) && currentView === 'history';
  orderView.classList.toggle('hidden', showHistory); tokenView.classList.toggle('hidden', !showHistory);
  if (!showHistory) return;
  document.querySelector('#tokenIntro').textContent = orderHistory.length > 1 ? 'Your latest token' : 'Your token number';
  document.querySelector('#tokenNumber').textContent = String(latestOrder.token).padStart(2, '0');
  renderReceipt(latestOrder);
  historyList.replaceChildren(...orderHistory.map(order => {
    const item = document.createElement('article'); item.className = 'history-item';
    const token = document.createElement('strong'); token.className = 'history-token'; token.textContent = `#${String(order.token).padStart(2, '0')}`;
    const details = document.createElement('div'); const items = document.createElement('span'); items.textContent = orderItems(order);
    const date = document.createElement('small'); date.textContent = orderDate(order);
    const payment = document.createElement('small'); payment.className = `customer-payment-status ${order.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`; payment.textContent = order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid';
    details.append(items, date, payment);
    const total = document.createElement('strong'); total.textContent = money(order.total); item.append(token, details, total); return item;
  }));
}

function updateOrder() {
  for (const kind of Object.keys(quantities)) document.querySelector(`#${kind}Count`).textContent = quantities[kind];
  const total = Object.keys(quantities).reduce((sum, kind) => sum + quantities[kind] * rates[kind], 0);
  document.querySelector('#total').textContent = money(total); updateAvailabilityControls();
  document.querySelector('#placeOrder').disabled = total === 0;
  document.querySelector('#orderMessage').textContent = total ? 'Your order will be sent straight to the kitchen.' : 'Choose one or more plates to continue.';
}

function updateAvailabilityControls() {
  const selected = { vegMomo: quantities.vegMomoSteam + quantities.kotheyVegMomo, nonVegMomo: quantities.nonVegMomoSteam + quantities.kotheyNonVegMomo };
  for (const kind of Object.keys(quantities)) {
    const pool = poolFor[kind]; const stock = pool ? availability[pool] : null;
    const row = document.querySelector(`[data-kind="${kind}"]`); const plusButton = row.querySelector(`[data-change="${kind}:1"]`); const message = row.querySelector('.availability');
    const enabled = menuAvailability[kind] !== false;
    const unavailable = !enabled || (pool && stock === 0);
    row.querySelectorAll('.stepper button').forEach(button => {
      button.disabled = unavailable || (button.dataset.change === `${kind}:1` && pool ? selected[pool] >= stock : false);
    });
    row.classList.toggle('unavailable', unavailable);
<<<<<<< HEAD
    message.textContent = unavailable ? 'Not available at the moment' : '';
=======
    if (stock === null) message.textContent = 'Checking availability…';
    else if (stock === 0) message.textContent = 'Not available at the moment';
    else message.textContent = `${stock.toLocaleString('en-IN')} plates remaining`;
>>>>>>> 4d464654b540bc15de0b1442d1ff42479703714c
  }
}

async function loadInventory() {
  try {
    const result = await fetch('/api/inventory', { credentials: 'same-origin', cache: 'no-store' });
    if (!result.ok) return;
    const inventory = await result.json(); availability.vegMomo = Number(inventory.vegMomo); availability.nonVegMomo = Number(inventory.nonVegMomo); Object.assign(menuAvailability, inventory.menuAvailability || {}); updateOrder();
  } catch (error) { /* Server-side validation remains active. */ }
}

document.querySelectorAll('[data-change]').forEach(button => button.addEventListener('click', event => {
  event.preventDefault(); const [kind, amount] = button.dataset.change.split(':'); quantities[kind] = Math.max(0, quantities[kind] + Number(amount)); updateOrder();
}));

document.querySelector('#placeOrder').addEventListener('click', async event => {
  event.preventDefault(); const button = document.querySelector('#placeOrder'); button.disabled = true; button.textContent = 'Creating token…';
  try {
    const result = await fetch('/api/orders', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(quantities) });
    const order = await result.json(); if (!result.ok) throw new Error(order.error); saveOrder(order); await loadInventory(); currentView = 'history'; renderOrderHistory();
  } catch (error) {
    document.querySelector('#orderMessage').textContent = error.message || 'Unable to create your token. Please try again.'; await loadInventory(); button.disabled = false; button.textContent = 'Get token';
  }
});

document.querySelector('#newOrder').addEventListener('click', event => {
  event.preventDefault(); for (const kind of Object.keys(quantities)) quantities[kind] = 0; updateOrder(); currentView = 'order'; document.querySelector('#placeOrder').textContent = 'Place Order'; renderOrderHistory();
});

async function loadServerOrderHistory() {
  try { const result = await fetch('/api/orders/tokens', { credentials: 'same-origin', cache: 'no-store' }); if (!result.ok) return; replaceOrderHistory(await result.json()); renderOrderHistory(); } catch (error) { /* Keep the current local view. */ }
}

window.addEventListener('storage', event => { if (event.key === null) loadServerOrderHistory(); });
updateOrder(); renderOrderHistory(); loadServerOrderHistory(); loadInventory(); setInterval(loadServerOrderHistory, 5000); setInterval(loadInventory, 10000);