const ORDER_KEY = "paerduo_fruit_orders";
const HAS_ORDER_API = location.protocol === "http:" || location.protocol === "https:";

const adminOrders = document.querySelector("#adminOrders");
const statTotal = document.querySelector("#statTotal");
const statPending = document.querySelector("#statPending");
const statPaid = document.querySelector("#statPaid");
const statDone = document.querySelector("#statDone");
const filterButtons = document.querySelectorAll("[data-filter]");
const seedOrder = document.querySelector("#seedOrder");
const clearOrders = document.querySelector("#clearOrders");

let currentFilter = "all";
let adminPassword = sessionStorage.getItem("paerduo_admin_password") || "";

const money = (value) => `¥${Number(value).toFixed(value % 1 === 0 ? 0 : 1)}`;

function getLocalOrders() {
  try {
    return JSON.parse(localStorage.getItem(ORDER_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveLocalOrders(orders) {
  localStorage.setItem(ORDER_KEY, JSON.stringify(orders));
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Password": adminPassword,
      ...(options.headers || {}),
    },
  });
  if (response.status === 401) {
    sessionStorage.removeItem("paerduo_admin_password");
    adminPassword = "";
    throw new Error("NEED_PASSWORD");
  }
  if (!response.ok) throw new Error("接口请求失败");
  return response.status === 204 ? null : response.json();
}

function ensureAdminPassword() {
  if (adminPassword) return true;
  const input = prompt("请输入老板娘后台密码");
  if (!input) return false;
  adminPassword = input.trim();
  sessionStorage.setItem("paerduo_admin_password", adminPassword);
  return true;
}

async function getOrders() {
  if (HAS_ORDER_API) return api("/api/orders");
  return getLocalOrders();
}

async function saveStatus(id, status) {
  if (HAS_ORDER_API) return api(`/api/orders/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });

  const orders = getLocalOrders();
  const order = orders.find((item) => item.id === id);
  if (order) {
    order.status = status;
    order.updatedAt = new Date().toISOString();
  }
  saveLocalOrders(orders);
  return order;
}

async function removeOrder(id) {
  if (HAS_ORDER_API) return api(`/api/orders/${id}`, { method: "DELETE" });
  saveLocalOrders(getLocalOrders().filter((item) => item.id !== id));
  return null;
}

async function clearAllOrders() {
  if (HAS_ORDER_API) return api("/api/orders", { method: "DELETE" });
  saveLocalOrders([]);
  return null;
}

async function createSeedOrder() {
  const now = new Date();
  const order = {
    id: `PD${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}TEST`,
    createdAt: now.toISOString(),
    status: "待付款",
    customer: {
      name: "王姐",
      phone: "13800000000",
      address: "幸福小区 3 栋 2 单元 801",
      time: "今天 17:00-20:00",
      pay: "微信转账给老板娘",
      note: "芒果要熟一点",
    },
    items: [
      { id: "mango", name: "海南小台芒", spec: "5斤家庭装", price: 39.9, qty: 1, subtotal: 39.9 },
      { id: "berry", name: "云南蓝莓", spec: "125g x 2盒", price: 29.9, qty: 1, subtotal: 29.9 },
    ],
    total: 69.8,
  };

  if (HAS_ORDER_API) return api("/api/orders", { method: "POST", body: JSON.stringify(order) });
  const orders = getLocalOrders();
  orders.unshift(order);
  saveLocalOrders(orders);
  return order;
}

function formatTime(value) {
  return new Date(value).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusClass(status) {
  if (status === "已付款") return "paid";
  if (status === "已配送") return "done";
  return "pending";
}

function renderStats(orders) {
  statTotal.textContent = orders.length;
  statPending.textContent = orders.filter((item) => item.status === "待付款").length;
  statPaid.textContent = orders.filter((item) => item.status === "已付款").length;
  statDone.textContent = orders.filter((item) => item.status === "已配送").length;
}

async function renderAdmin() {
  if (!ensureAdminPassword()) {
    adminOrders.innerHTML = `
      <div class="empty-state">
        <h3>需要后台密码</h3>
        <p>请输入老板娘后台密码后才能查看订单。</p>
      </div>
    `;
    return;
  }

  let orders = [];
  try {
    orders = await getOrders();
  } catch (error) {
    if (error.message === "NEED_PASSWORD") {
      adminOrders.innerHTML = `
        <div class="empty-state">
          <h3>后台密码不正确</h3>
          <p>请刷新页面后重新输入老板娘后台密码。</p>
        </div>
      `;
      return;
    }
    adminOrders.innerHTML = `
      <div class="empty-state">
        <h3>暂时连不上订单后台</h3>
        <p>请确认服务器已经启动，或稍后刷新重试。</p>
      </div>
    `;
    return;
  }

  renderStats(orders);
  const visible = currentFilter === "all" ? orders : orders.filter((item) => item.status === currentFilter);

  if (visible.length === 0) {
    adminOrders.innerHTML = `
      <div class="empty-state">
        <h3>暂时没有订单</h3>
        <p>客户下单后会出现在这里。你也可以先点“生成一条测试订单”试一下流程。</p>
      </div>
    `;
    return;
  }

  adminOrders.innerHTML = visible
    .map((order) => {
      const items = order.items.map((item) => `<li>${item.name} ${item.spec} x ${item.qty}</li>`).join("");
      return `
        <article class="order-card">
          <div class="order-card-head">
            <div>
              <strong>${order.id}</strong>
              <small>${formatTime(order.createdAt)}</small>
            </div>
            <span class="status ${statusClass(order.status)}">${order.status}</span>
          </div>
          <div class="order-info">
            <div>
              <b>${order.customer.name}</b>
              <span>${order.customer.phone}</span>
              <span>${order.customer.address}</span>
            </div>
            <div>
              <b>${money(order.total)}</b>
              <span>${order.customer.time}</span>
              <span>${order.customer.pay}</span>
            </div>
          </div>
          <ul class="order-items">${items}</ul>
          ${order.customer.note ? `<p class="order-note">备注：${order.customer.note}</p>` : ""}
          <div class="order-actions">
            <button class="btn secondary" type="button" data-status="已付款" data-id="${order.id}">标记已付款</button>
            <button class="btn secondary" type="button" data-status="已配送" data-id="${order.id}">标记已配送</button>
            <button class="btn danger" type="button" data-delete="${order.id}">删除</button>
          </div>
        </article>
      `;
    })
    .join("");
}

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    currentFilter = button.dataset.filter;
    filterButtons.forEach((item) => item.classList.toggle("active", item === button));
    renderAdmin();
  });
});

adminOrders.addEventListener("click", async (event) => {
  const statusButton = event.target.closest("[data-status]");
  const deleteButton = event.target.closest("[data-delete]");
  if (statusButton) {
    await saveStatus(statusButton.dataset.id, statusButton.dataset.status);
    renderAdmin();
  }
  if (deleteButton && confirm("确定删除这条订单吗？")) {
    await removeOrder(deleteButton.dataset.delete);
    renderAdmin();
  }
});

seedOrder.addEventListener("click", async () => {
  await createSeedOrder();
  renderAdmin();
});

clearOrders.addEventListener("click", async () => {
  if (!confirm("确定清空所有订单吗？")) return;
  await clearAllOrders();
  renderAdmin();
});

renderAdmin();
