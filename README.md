# 耙耳朵鲜果园订单系统

这是一个适合前期试运营的水果订购网站：

- 客户网页下单
- 老板娘后台查看订单
- 微信收款码人工确认付款
- 后台手动标记已付款、已配送

## 本地运行

```bash
npm start
```

打开：

- 客户页：http://localhost:8080/
- 后台页：http://localhost:8080/admin.html

## Render 部署

项目已包含 `render.yaml`。在 Render 里选择 Blueprint 或 Web Service 部署后：

- Build Command: `npm install`
- Start Command: `npm start`
- 环境变量 `DATA_DIR=/var/data`
- 挂载持久磁盘到 `/var/data`
- 环境变量 `ADMIN_PASSWORD` 设置为老板娘后台密码
- 环境变量 `DATABASE_URL` 可填写 Neon Postgres 连接串，用于长期保存订单

部署成功后，Render 会给出一个公网地址，例如：

```text
https://paerduo-fruit-orders.onrender.com/
```

老板娘后台地址：

```text
https://paerduo-fruit-orders.onrender.com/admin.html
```

默认后台密码是 `paerduo888`。正式使用前建议在 Render 的 Environment 里设置 `ADMIN_PASSWORD`。
