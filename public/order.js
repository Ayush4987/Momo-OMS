const quantities = { chicken: 0, paneer: 0 };
const rates = { chicken: 79, paneer: 69 };
const money = value => `₹${value.toLocaleString('en-IN')}`;
const availability = { chicken: null, paneer: null };
let orderHistory = [];
let currentView = 'history';

function validOrders(orders) {
  return orders.filter(order => order && order.id && Number.isInteger(order.token));
}

function replaceOrderHistory(orders) {
  orderHistory = validOrders(orders).sort((left, right) => right.token - left.token);
}

function saveOrder(order) {
  const savedOrder = {
    id: order.id,
    token: order.token,
    chicken: order.chicken,
    paneer: order.paneer,
    total: order.total,
    paymentStatus: order.paymentStatus || 'unpaid',
    createdAt: order.createdAt
  };
  replaceOrderHistory([savedOrder, ...orderHistory]);
}

function orderItems(order) {
  return [
    order.chicken ? `${order.chicken} × Chicken Momo` : '',
    order.paneer ? `${order.paneer} × Paneer Momo` : ''
  ].filter(Boolean).join(' · ');
}

function orderDate(order) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    day: 'numeric',
    month: 'short'
  }).format(new Date(order.createdAt));
}

function renderReceipt(order) {
  const receipt = document.querySelector('#receipt');
  receipt.replaceChildren();
  const items = document.createElement('span');
  items.textContent = orderItems(order);
  const total = document.createElement('strong');
  total.textContent = money(order.total);
  const payment = document.createElement('span');
  payment.className = `customer-payment-status ${order.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`;
  payment.textContent = order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid';
  receipt.append(items, total, payment);
}

function renderOrderHistory() {
  const orderView = document.querySelector('#orderView');
  const tokenView = document.querySelector('#tokenView');
  const historyList = document.querySelector('#tokenHistory');
  const latestOrder = orderHistory[0];
  const hasHistory = Boolean(latestOrder);
  const showHistory = hasHistory && currentView === 'history';

  orderView.classList.toggle('hidden', showHistory);
  tokenView.classList.toggle('hidden', !showHistory);
  if (!showHistory) return;

  document.querySelector('#tokenIntro').textContent = orderHistory.length > 1 ? 'Your latest token' : 'Your token number';
  document.querySelector('#tokenNumber').textContent = String(latestOrder.token).padStart(2, '0');
  renderReceipt(latestOrder);
  historyList.replaceChildren(...orderHistory.map(order => {
    const item = document.createElement('article');
    item.className = 'history-item';

    const token = document.createElement('strong');
    token.className = 'history-token';
    token.textContent = `#${String(order.token).padStart(2, '0')}`;

    const details = document.createElement('div');
    const items = document.createElement('span');
    items.textContent = orderItems(order);
    const date = document.createElement('small');
    date.textContent = orderDate(order);
    const payment = document.createElement('small');
    payment.className = `customer-payment-status ${order.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`;
    payment.textContent = order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid';
    details.append(items, date, payment);

    const total = document.createElement('strong');
    total.textContent = money(order.total);
    item.append(token, details, total);
    return item;
  }));
}

const updateOrder = () => {
  document.querySelector('#chickenCount').textContent = quantities.chicken;
  document.querySelector('#paneerCount').textContent = quantities.paneer;
  const total = quantities.chicken * rates.chicken + quantities.paneer * rates.paneer;
  document.querySelector('#total').textContent = money(total);
  updateAvailabilityControls();
  document.querySelector('#placeOrder').disabled = total === 0;
  document.querySelector('#orderMessage').textContent = total ? 'Your order will be sent straight to the kitchen.' : 'Choose one or more plates to continue.';
};

function updateAvailabilityControls() {
  for (const kind of ['chicken', 'paneer']) {
    const stock = availability[kind];
    const row = document.querySelector(`#${kind}Count`).closest('.item-row');
    const plusButton = row.querySelector(`[data-change="${kind}:1"]`);
    const message = document.querySelector(`#${kind}Availability`);
    const unavailable = stock === 0;

    if (stock !== null && quantities[kind] > stock) quantities[kind] = stock;
    plusButton.disabled = stock === 0 || (stock !== null && quantities[kind] >= stock);
    row.classList.toggle('unavailable', unavailable);
    // if (stock === null) message.textContent = 'Checking availability…';
    // else if (stock === 0) message.textContent = 'Not available at the moment';
    // else message.textContent = `${stock.toLocaleString('en-IN')} plates remaining`;
  }
};

async function loadInventory() {
  try {
    const result = await fetch('/api/inventory', { credentials: 'same-origin', cache: 'no-store' });
    if (!result.ok) return;
    const inventory = await result.json();
    availability.chicken = Number(inventory.chicken);
    availability.paneer = Number(inventory.paneer);
    updateOrder();
  } catch (error) {
    // The server still enforces inventory if this public status request fails.
  }
};
document.querySelectorAll('[data-change]').forEach(button => button.addEventListener('click', event => {
  event.preventDefault();
  const [kind, amount] = button.dataset.change.split(':');
  quantities[kind] = Math.max(0, quantities[kind] + Number(amount));
  updateOrder();
}));
document.querySelector('#placeOrder').addEventListener('click', async event => {
  event.preventDefault();
  const button = document.querySelector('#placeOrder');
  button.disabled = true; button.textContent = 'Creating token…';
  try {
    const result = await fetch('/api/orders', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(quantities) });
    const responseText = await result.text();
    let order;
    try {
      order = JSON.parse(responseText);
    } catch (parseError) {
      throw new Error('The server returned an invalid response. Please refresh and try again.');
    }
    if (!result.ok) throw new Error(order.error);
    saveOrder(order);
    await loadInventory();
    currentView = 'history';
    renderOrderHistory();
  } catch (error) {
    document.querySelector('#orderMessage').textContent = error.message || 'Unable to create your token. Please try again.';
    await loadInventory();
    button.disabled = false; button.textContent = 'Get token';
  }
});
document.querySelector('#newOrder').addEventListener('click', event => {
  event.preventDefault();
  quantities.chicken = 0; quantities.paneer = 0; updateOrder();
  currentView = 'order';
  document.querySelector('#placeOrder').textContent = 'Place Order';
  renderOrderHistory();
});

async function loadServerOrderHistory() {
  try {
    const result = await fetch('/api/orders/tokens', { credentials: 'same-origin', cache: 'no-store' });
    if (!result.ok) return;
    const orders = await result.json();
    replaceOrderHistory(orders);
    renderOrderHistory();
  } catch (error) {
    // The locally saved history remains available if the server cannot be reached.
  }
}

window.addEventListener('storage', event => {
  if (event.key === null) loadServerOrderHistory();
});

updateOrder();
renderOrderHistory();
loadServerOrderHistory();
loadInventory();
setInterval(loadServerOrderHistory, 5000);
setInterval(loadInventory, 10000);
