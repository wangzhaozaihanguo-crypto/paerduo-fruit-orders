const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const root = __dirname;
const preferredDataDir = process.env.DATA_DIR || (process.env.RENDER ? "/tmp/paerduo-fruit-data" : path.join(root, "data"));
let dataDir = preferredDataDir;
let ordersFile = path.join(dataDir, "orders.json");
const port = Number(process.env.PORT || 8080);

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

function ensureStore() {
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

function readOrders() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(ordersFile, "utf8"));
  } catch {
    return [];
  }
}

function writeOrders(orders) {
  ensureStore();
  fs.writeFileSync(ordersFile, JSON.stringify(orders, null, 2), "utf8");
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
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
  if (url.pathname === "/api/orders" && request.method === "GET") {
    sendJson(response, 200, readOrders());
    return;
  }

  if (url.pathname === "/api/orders" && request.method === "POST") {
    const order = await readBody(request);
    if (!isValidOrder(order)) {
      sendJson(response, 400, { error: "订单信息不完整" });
      return;
    }
    const orders = readOrders();
    const savedOrder = {
      ...order,
      status: order.status || "待付款",
      createdAt: order.createdAt || new Date().toISOString(),
    };
    orders.unshift(savedOrder);
    writeOrders(orders);
    sendJson(response, 201, savedOrder);
    return;
  }

  if (url.pathname === "/api/orders" && request.method === "DELETE") {
    writeOrders([]);
    sendJson(response, 200, { ok: true });
    return;
  }

  const orderMatch = url.pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (orderMatch && request.method === "PATCH") {
    const payload = await readBody(request);
    const allowedStatuses = new Set(["待付款", "已付款", "已配送"]);
    if (!allowedStatuses.has(payload.status)) {
      sendJson(response, 400, { error: "订单状态不正确" });
      return;
    }
    const orders = readOrders();
    const order = orders.find((item) => item.id === decodeURIComponent(orderMatch[1]));
    if (!order) {
      sendJson(response, 404, { error: "订单不存在" });
      return;
    }
    order.status = payload.status;
    order.updatedAt = new Date().toISOString();
    writeOrders(orders);
    sendJson(response, 200, order);
    return;
  }

  if (orderMatch && request.method === "DELETE") {
    const id = decodeURIComponent(orderMatch[1]);
    writeOrders(readOrders().filter((item) => item.id !== id));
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

ensureStore();
if (require.main === module) {
  server.listen(port, () => {
    console.log(`耙耳朵鲜果园订单服务器已启动：http://localhost:${port}`);
  });
}

module.exports = { server, readOrders, writeOrders };
