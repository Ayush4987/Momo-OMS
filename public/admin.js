const loginPanel = document.querySelector('#loginPanel');
const dashboard = document.querySelector('#dashboard');
const orderList = document.querySelector('#orders');
const money = value => `₹${value.toLocaleString('en-IN')}`;
let orders = [];
let currentFilter = 'unpaid';
const pendingPayments = new Map();

const showDashboard = () => { loginPanel.classList.add('hidden'); dashboard.classList.remove('hidden'); loadOrders(); };

async function loadOrders() {
  const [ordersResult, summaryResult] = await Promise.all([
    fetch('/api/admin/orders', { credentials: 'same-origin', cache: 'no-store' }),
    fetch('/api/admin/summary', { credentials: 'same-origin', cache: 'no-store' })
  ]);
  if (ordersResult.status === 401 || summaryResult.status === 401) { dashboard.classList.add('hidden'); loginPanel.classList.remove('hidden'); return; }
  if (!ordersResult.ok || !summaryResult.ok) throw new Error('Unable to load dashboard data.');
  orders = await ordersResult.json();
  const summary = await summaryResult.json();
  loginPanel.classList.add('hidden'); dashboard.classList.remove('hidden');
  document.querySelector('#orderCount').textContent = orders.length;
  document.querySelector('#unpaidCount').textContent = orders.filter(order => order.paymentStatus === 'unpaid').length;
  document.querySelector('#totalReceived').textContent = money(summary.totalReceived);
  document.querySelector('#chickenPlatesRemaining').textContent = summary.chickenPlatesRemaining.toLocaleString('en-IN');
  document.querySelector('#paneerPlatesRemaining').textContent = summary.paneerPlatesRemaining.toLocaleString('en-IN');
  document.querySelector('#chickenPlatesInput').value = summary.chickenPlatesRemaining;
  document.querySelector('#paneerPlatesInput').value = summary.paneerPlatesRemaining;
  renderOrders();
}

function renderOrders() {
  document.querySelectorAll('[data-filter]').forEach(button => {
    const active = button.dataset.filter === currentFilter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });

  const visibleOrders = orders.filter(order => order.paymentStatus === currentFilter);
  orderList.innerHTML = visibleOrders.length ? visibleOrders.map(order => {
    const items = [order.chicken && `${order.chicken} Chicken`, order.paneer && `${order.paneer} Paneer`].filter(Boolean).join(' · ');
    const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(order.createdAt));
    const pending = pendingPayments.get(order.id);
    const paymentButton = pending
      ? `<button class="payment pending" data-id="${order.id}" data-action="revert-payment">Paid in <strong>${pending.remaining}s</strong> · Revert</button>`
      : `<button class="payment ${order.paymentStatus}" data-id="${order.id}" data-action="${order.paymentStatus === 'paid' ? 'mark-unpaid' : 'mark-paid'}">${order.paymentStatus === 'paid' ? 'Paid ✓' : 'Mark paid'}</button>`;
    return `<tr><td data-label="Token"><strong class="token-small">#${String(order.token).padStart(2, '0')}</strong></td><td data-label="Order">${items}</td><td data-label="Total">${money(order.total)}</td><td data-label="Placed at">${time}</td><td data-label="Payment">${paymentButton}</td></tr>`;
  }).join('') : '<tr><td colspan="5" class="empty">No orders in this view.</td></tr>';
}

async function updatePayment(id, paymentStatus) {
  const result = await fetch(`/api/admin/orders/${id}/payment`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentStatus }) });
  if (!result.ok) throw new Error('Unable to update payment status.');
  await loadOrders();
}

function startPaymentCountdown(id) {
  if (pendingPayments.has(id)) return;
  const pending = { remaining: 5, timer: null };
  pending.timer = setInterval(async () => {
    pending.remaining -= 1;
    if (pending.remaining > 0) {
      renderOrders();
      return;
    }
    clearInterval(pending.timer);
    pendingPayments.delete(id);
    try { await updatePayment(id, 'paid'); } catch (error) { renderOrders(); }
  }, 1000);
  pendingPayments.set(id, pending);
  renderOrders();
}

function revertPayment(id) {
  const pending = pendingPayments.get(id);
  if (!pending) return;
  clearInterval(pending.timer);
  pendingPayments.delete(id);
  renderOrders();
}

document.querySelector('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const result = await fetch('/api/admin/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: document.querySelector('#pin').value }) });
  if (!result.ok) { document.querySelector('#loginError').textContent = 'Incorrect PIN. Please try again.'; return; }
  document.querySelector('#pin').value = '';
  document.querySelector('#loginError').textContent = '';
  showDashboard();
});

orderList.addEventListener('click', async event => {
  const button = event.target.closest('[data-id]');
  if (!button) return;
  const id = button.dataset.id;
  if (button.dataset.action === 'mark-paid') return startPaymentCountdown(id);
  if (button.dataset.action === 'revert-payment') return revertPayment(id);
  if (button.dataset.action === 'mark-unpaid') {
    button.disabled = true;
    try { await updatePayment(id, 'unpaid'); } catch (error) { button.disabled = false; }
  }
});

document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  currentFilter = button.dataset.filter;
  renderOrders();
}));
document.querySelector('#refresh').addEventListener('click', loadOrders);
document.querySelector('#inventoryForm').addEventListener('submit', async event => {
  event.preventDefault();
  const message = document.querySelector('#inventoryMessage');
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  message.textContent = 'Saving…';
  try {
    const result = await fetch('/api/admin/inventory', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chickenPlatesRemaining: document.querySelector('#chickenPlatesInput').value, paneerPlatesRemaining: document.querySelector('#paneerPlatesInput').value }) });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error || 'Unable to save plate count.');
    message.textContent = 'Plate count saved.';
    await loadOrders();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
document.querySelector('#logout').addEventListener('click', async () => { await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }); dashboard.classList.add('hidden'); loginPanel.classList.remove('hidden'); });
loadOrders();
setInterval(() => { if (!dashboard.classList.contains('hidden')) loadOrders(); }, 15000);
