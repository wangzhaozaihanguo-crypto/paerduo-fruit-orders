const ORDER_KEY = "paerduo_fruit_orders";
const HAS_ORDER_API = location.protocol === "http:" || location.protocol === "https:";

const products = [
  {
    id: "mango",
    name: "海南小台芒",
    spec: "5斤家庭装",
    price: 39.9,
    tag: "香甜软糯",
    stock: "今日 28 份",
    desc: "果香足，适合小朋友和老人吃。想要熟一点可以在备注里说明。",
    pos: "70% 42%",
  },
  {
    id: "orange",
    name: "四川耙耙柑",
    spec: "5斤装",
    price: 32.9,
    tag: "皮薄汁多",
    stock: "今日 35 份",
    desc: "水分足，酸甜平衡，家里日常吃很划算。",
    pos: "36% 50%",
  },
  {
    id: "berry",
    name: "云南蓝莓",
    spec: "125g x 2盒",
    price: 29.9,
    tag: "粒粒精选",
    stock: "今日 18 份",
    desc: "早上到货，口感清甜，适合早餐、酸奶和孩子零食。",
    pos: "88% 58%",
  },
  {
    id: "grape",
    name: "阳光玫瑰",
    spec: "2斤精品装",
    price: 49.9,
    tag: "脆甜多汁",
    stock: "今日 16 份",
    desc: "颗粒饱满，送人或自己吃都好看。当天售完不补。",
    pos: "58% 58%",
  },
  {
    id: "strawberry",
    name: "奶油草莓",
    spec: "一盒约 500g",
    price: 36.8,
    tag: "现到现卖",
    stock: "今日 20 份",
    desc: "香气足，建议当天吃完。配送时会尽量轻拿轻放。",
    pos: "48% 66%",
  },
  {
    id: "family",
    name: "老板娘家庭果篮",
    spec: "3-4人混搭装",
    price: 68,
    tag: "省心搭配",
    stock: "今日 12 份",
    desc: "按当天新鲜水果搭配，适合不知道买什么的家庭。",
    pos: "50% 48%",
  },
];

const cart = new Map();
const productGrid = document.querySelector("#productGrid");
const cartItems = document.querySelector("#cartItems");
const cartTotal = document.querySelector("#cartTotal");
const orderForm = document.querySelector("#orderForm");
const orderResult = document.querySelector("#orderResult");
const orderText = document.querySelector("#orderText");
const copyOrder = document.querySelector("#copyOrder");
const payHint = document.querySelector("#payHint");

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

function createOrderId() {
  const stamp = new Date();
  const date = `${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, "0")}${String(stamp.getDate()).padStart(2, "0")}`;
  const suffix = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
  return `PD${date}${suffix}`;
}

async function submitOrder(order) {
  if (HAS_ORDER_API) {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(order),
    });
    if (!response.ok) throw new Error("订单提交失败");
    return response.json();
  }

  const orders = getLocalOrders();
  orders.unshift(order);
  saveLocalOrders(orders);
  return order;
}

function renderProducts() {
  productGrid.innerHTML = products
    .map(
      (item) => `
        <article class="product-card">
          <div
            class="product-photo"
            style="--image: url('assets/fruit-hero.png'); --pos: ${item.pos};"
          >
            <span class="tag">${item.tag}</span>
          </div>
          <div class="product-body">
            <div class="product-title">
              <h3>${item.name}</h3>
              <span class="price">${money(item.price)}</span>
            </div>
            <p class="spec">${item.spec}</p>
            <p class="desc">${item.desc}</p>
            <div class="card-actions">
              <span class="stock">${item.stock}</span>
              <button class="btn primary" type="button" data-add="${item.id}">加入购物篮</button>
            </div>
          </div>
        </article>
      `
    )
    .join("");
}

function renderCart() {
  if (cart.size === 0) {
    cartItems.className = "cart-empty";
    cartItems.textContent = "还没有选择水果";
    cartTotal.textContent = "¥0";
    return;
  }

  cartItems.className = "";
  const lines = [...cart.values()];
  cartItems.innerHTML = lines
    .map(
      ({ product, qty }) => `
        <div class="cart-line">
          <div>
            <strong>${product.name}</strong>
            <small>${product.spec} x ${qty}</small>
          </div>
          <div class="qty">
            <button type="button" aria-label="减少 ${product.name}" data-minus="${product.id}">-</button>
            <span>${qty}</span>
            <button type="button" aria-label="增加 ${product.name}" data-plus="${product.id}">+</button>
          </div>
        </div>
      `
    )
    .join("");

  const total = lines.reduce((sum, item) => sum + item.product.price * item.qty, 0);
  cartTotal.textContent = money(total);
}

function changeQty(id, delta) {
  const product = products.find((item) => item.id === id);
  if (!product) return;

  const current = cart.get(id)?.qty || 0;
  const next = current + delta;
  if (next <= 0) {
    cart.delete(id);
  } else {
    cart.set(id, { product, qty: next });
  }
  renderCart();
}

function buildOrderText(order) {
  const items = order.items.map((item) => `${item.name}（${item.spec}）x ${item.qty}，${money(item.subtotal)}`).join("\n");
  return `耙耳朵鲜果园订单
订单号：${order.id}
收货人：${order.customer.name}
电话：${order.customer.phone}
地址：${order.customer.address}
配送时间：${order.customer.time}
支付方式：${order.customer.pay}

商品：
${items}

合计：${money(order.total)}
备注：${order.customer.note || "无"}

请微信付款后备注订单号：${order.id}`;
}

productGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (button) changeQty(button.dataset.add, 1);
});

cartItems.addEventListener("click", (event) => {
  const plus = event.target.closest("[data-plus]");
  const minus = event.target.closest("[data-minus]");
  if (plus) changeQty(plus.dataset.plus, 1);
  if (minus) changeQty(minus.dataset.minus, -1);
});

orderForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (cart.size === 0) {
    alert("请先选择要购买的水果。");
    return;
  }

  const submitButton = orderForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = "正在提交...";

  try {
    const data = Object.fromEntries(new FormData(orderForm));
    const lines = [...cart.values()];
    const items = lines.map(({ product, qty }) => ({
      id: product.id,
      name: product.name,
      spec: product.spec,
      price: product.price,
      qty,
      subtotal: Number((product.price * qty).toFixed(1)),
    }));
    const total = Number(items.reduce((sum, item) => sum + item.subtotal, 0).toFixed(1));

    const order = {
      id: createOrderId(),
      createdAt: new Date().toISOString(),
      status: "待付款",
      customer: {
        name: data.name.trim(),
        phone: data.phone.trim(),
        address: data.address.trim(),
        time: data.time,
        pay: data.pay,
        note: data.note.trim(),
      },
      items,
      total,
    };

    const savedOrder = await submitOrder(order);
    orderText.value = buildOrderText(savedOrder);
    payHint.textContent = savedOrder.id;
    orderResult.hidden = false;
    cart.clear();
    renderCart();
    orderForm.reset();
    orderResult.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch {
    alert("订单提交失败，请检查网络或稍后再试。");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "提交订单";
  }
});

copyOrder.addEventListener("click", async () => {
  orderText.select();
  try {
    await navigator.clipboard.writeText(orderText.value);
    copyOrder.textContent = "已复制";
    setTimeout(() => {
      copyOrder.textContent = "复制订单内容";
    }, 1600);
  } catch {
    document.execCommand("copy");
  }
});

renderProducts();
renderCart();
