const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const root = __dirname;
const preferredDataDir = process.env.DATA_DIR || (process.env.RENDER ? "/tmp/paerduo-fruit-data" : path.join(root, "data"));
let dataDir = preferredDataDir;
let ordersFile = path.join(dataDir, "orders.json");
const port = Number(process.env.PORT || 8080);
const databaseUrl = process.env.DATABASE_URL;
const adminPassword = process.env.ADMIN_PASSWORD || "paerduo888";

let sqlClient;
let dbReady;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

function usingDatabase() {
  return Boolean(databaseUrl);
}

function getSql() {
  if (!sqlClient) {
    const { neon } = require("@neondatabase/serverless");
    sqlClient = neon(databaseUrl);
  }
  return sqlClient;
}

function ensureFileStore() {
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  } catch (error) {
    if (process.env.RENDER && error.code === "EACCES") {
      dataDir = "/tmp/paerduo-fruit-data";
      ordersFile = path.join(dataDir, "orders.json");
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    } else {
      throw error;
    }
  }
  if (!fs.existsSync(ordersFile)) fs.writeFileSync(ordersFile, "[]", "utf8");
}

async function ensureDatabaseStore() {
  const sql = getSql();
  await sql`
    CREATE TABLE IF NOT EXISTS fruit_orders (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT '待付款',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ,
      payload JSONB NOT NULL
    )
  `;
}

async function ensureStore() {
  if (!usingDatabase()) {
    ensureFileStore();
    return;
  }
  if (!dbReady) dbReady = ensureDatabaseStore();
  await dbReady;
}

async function readOrders() {
  await ensureStore();
  if (usingDatabase()) {
    const sql = getSql();
    const rows = await sql`SELECT payload FROM fruit_orders ORDER BY created_at DESC`;
    return rows.map((row) => row.payload);
  }

  try {
    return JSON.parse(fs.readFileSync(ordersFile, "utf8"));
  } catch {
    return [];
  }
}

async function saveOrder(order) {
  await ensureStore();
  if (usingDatabase()) {
    const sql = getSql();
    await sql`
      INSERT INTO fruit_orders (id, status, created_at, updated_at, payload)
      VALUES (
        ${order.id},
        ${order.status},
        ${order.createdAt},
        ${order.updatedAt || null},
        ${JSON.stringify(order)}::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        status = EXCLUDED.status,
        updated_at = EXCLUDED.updated_at,
        payload = EXCLUDED.payload
    `;
    return order;
  }

  const orders = await readOrders();
  const existingIndex = orders.findIndex((item) => item.id === order.id);
  if (existingIndex >= 0) {
    orders[existingIndex] = order;
  } else {
    orders.unshift(order);
  }
  fs.writeFileSync(ordersFile, JSON.stringify(orders, null, 2), "utf8");
  return order;
}

async function updateOrderStatus(id, status) {
  await ensureStore();
  const updatedAt = new Date().toISOString();

  if (usingDatabase()) {
    const sql = getSql();
    const rows = await sql`SELECT payload FROM fruit_orders WHERE id = ${id} LIMIT 1`;
    if (rows.length === 0) return null;
    const order = { ...rows[0].payload, status, updatedAt };
    await sql`
      UPDATE fruit_orders
      SET status = ${status}, updated_at = ${updatedAt}, payload = ${JSON.stringify(order)}::jsonb
      WHERE id = ${id}
    `;
    return order;
  }

  const orders = await readOrders();
  const order = orders.find((item) => item.id === id);
  if (!order) return null;
  order.status = status;
  order.updatedAt = updatedAt;
  fs.writeFileSync(ordersFile, JSON.stringify(orders, null, 2), "utf8");
  return order;
}

async function deleteOrder(id) {
  await ensureStore();
  if (usingDatabase()) {
    const sql = getSql();
    await sql`DELETE FROM fruit_orders WHERE id = ${id}`;
    return;
  }

  const orders = await readOrders();
  fs.writeFileSync(ordersFile, JSON.stringify(orders.filter((item) => item.id !== id), null, 2), "utf8");
}

async function clearOrders() {
  await ensureStore();
  if (usingDatabase()) {
    const sql = getSql();
    await sql`DELETE FROM fruit_orders`;
    return;
  }
  fs.writeFileSync(ordersFile, "[]", "utf8");
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

function isAdminRequest(request) {
  return request.headers["x-admin-password"] === adminPassword;
}

function requireAdmin(request, response) {
  if (isAdminRequest(request)) return true;
  sendJson(response, 401, { error: "需要老板娘后台密码" });
  return false;
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        request.destroy();
        reject(new Error("请求内容太大"));
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("JSON 格式错误"));
      }
    });
    request.on("error", reject);
  });
}

function isValidOrder(order) {
  return Boolean(
    order &&
      order.id &&
      order.customer &&
      order.customer.name &&
      order.customer.phone &&
      order.customer.address &&
      Array.isArray(order.items) &&
      order.items.length > 0 &&
      Number(order.total) > 0
  );
}

async function handleApi(request, response, url) {
  if (url.pathname === "/api/health" && request.method === "GET") {
    sendJson(response, 200, { ok: true, storage: usingDatabase() ? "neon" : "file" });
    return;
  }

  if (url.pathname === "/api/orders" && request.method === "GET") {
    if (!requireAdmin(request, response)) return;
    sendJson(response, 200, await readOrders());
    return;
  }

  if (url.pathname === "/api/orders" && request.method === "POST") {
    const order = await readBody(request);
    if (!isValidOrder(order)) {
      sendJson(response, 400, { error: "订单信息不完整" });
      return;
    }
    const savedOrder = {
      ...order,
      status: order.status || "待付款",
      createdAt: order.createdAt || new Date().toISOString(),
    };
    await saveOrder(savedOrder);
    sendJson(response, 201, savedOrder);
    return;
  }

  if (url.pathname === "/api/orders" && request.method === "DELETE") {
    if (!requireAdmin(request, response)) return;
    await clearOrders();
    sendJson(response, 200, { ok: true });
    return;
  }

  const orderMatch = url.pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (orderMatch && request.method === "PATCH") {
    if (!requireAdmin(request, response)) return;
    const payload = await readBody(request);
    const allowedStatuses = new Set(["待付款", "已付款", "已配送"]);
    if (!allowedStatuses.has(payload.status)) {
      sendJson(response, 400, { error: "订单状态不正确" });
      return;
    }
    const order = await updateOrderStatus(decodeURIComponent(orderMatch[1]), payload.status);
    if (!order) {
      sendJson(response, 404, { error: "订单不存在" });
      return;
    }
    sendJson(response, 200, order);
    return;
  }

  if (orderMatch && request.method === "DELETE") {
    if (!requireAdmin(request, response)) return;
    await deleteOrder(decodeURIComponent(orderMatch[1]));
    sendJson(response, 200, { ok: true });
    return;
  }

  sendJson(response, 404, { error: "接口不存在" });
}

function serveStatic(request, response, url) {
  const requestedPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(root, requestedPath));
  if (!filePath.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("页面不存在");
      return;
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
    });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
      return;
    }
    serveStatic(request, response, url);
  } catch (error) {
    sendJson(response, 500, { error: error.message || "服务器错误" });
  }
});

if (require.main === module) {
  ensureStore()
    .then(() => {
      server.listen(port, () => {
        console.log(`耙耳朵鲜果园订单服务器已启动：http://localhost:${port}`);
        console.log(`订单存储：${usingDatabase() ? "Neon PostgreSQL" : ordersFile}`);
      });
    })
    .catch((error) => {
      console.error("订单存储初始化失败：", error);
      process.exit(1);
    });
}

module.exports = { server, readOrders, saveOrder, updateOrderStatus, deleteOrder, clearOrders };
