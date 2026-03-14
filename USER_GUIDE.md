# AgentMarket 用户使用指南（完整）

## 1. 你现在最关心的两个问题

### 1.1 现在有没有实现 AI Agent 决策 + 购买？
- 已实现“Agent 自动决策 + 自动购买”的完整链路。
- 当前“决策逻辑”是 LLM 驱动（模型选择目标商品、直购/谈判/放弃、谈判报价）。
- 购买流程是链上真实交易（GOAT Testnet3）+ x402 挑战响应（402 Payment Required）+ 资源回传。

### 1.2 Agent 需不需要 API？
- 需要。
- 本项目现在同时支持：
- Buyer CLI（交互式）
- Buyer API（服务化，便于前端/其他 Agent 调用）

## 2. 架构与角色

### 2.1 Seller Agent
- 负责商品管理、谈判和支付验证。
- 核心接口：
- `GET /products`
- `POST /negotiate`
- `GET /resource/:id`（受 x402 保护）

### 2.2 Buyer Agent
- 负责决策与购买执行。
- 两种运行方式：
- CLI：`npm run buyer`
- API：`npm run buyer:api`

## 3. 环境准备

### 3.1 安装依赖

```bash
cd /Users/akuya/Desktop/AgentAuto/AgentMarket
npm install
```

### 3.2 配置环境变量

创建 `.env`（可参考 `.env.example`）：

```env
PORT=3000
SELLER_ADDRESS=0xYourSellerAddress
BUYER_PRIVATE_KEY=0xYourBuyerPrivateKey
LLM_API_KEY=sk-xxxx
LLM_API_BASE=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
BUYER_API_PORT=3100
SELLER_URL=http://localhost:3000
```

说明：
- `SELLER_ADDRESS`：Seller 收款地址，Seller 验证交易时会校验 `to`。
- `BUYER_PRIVATE_KEY`：Buyer 支付签名账户私钥。
- `LLM_API_KEY`：调用真实 LLM 的鉴权密钥（必填）。
- `LLM_API_BASE`：OpenAI 兼容网关地址（默认 OpenAI 官方地址）。
- `LLM_MODEL`：决策模型名称（如 `gpt-4.1-mini`）。
- `BUYER_API_PORT`：Buyer API 监听端口，默认 `3100`。

如果你把 Key 写在 `LexiconNode/.env`，Buyer API 也会自动读取，不需要重复填写。

### 3.3 领取测试币
- 网络：GOAT Testnet3（chainId: 48816）
- Faucet：`https://bridge.testnet3.goat.network/faucet`
- 请给 Buyer 钱包充足测试币（至少覆盖商品金额 + gas）。

## 4. Seller 使用流程

### 4.1 启动 Seller

```bash
npm run seller
```

启动成功后会看到：
- `Seller Agent running on http://localhost:3000`
- `Payment Address: ...`

### 4.2 Seller 核心行为
- `GET /products`：返回商品列表（隐藏原始 content）。
- `POST /negotiate`：报价 >= 原价 80% 则成交，返回 `quoteId`。
- `GET /resource/:id`：
- 无支付凭证：返回 `402` + `x-payment-*` 头
- 有支付凭证（TxHash）：链上校验通过后返回资源数据

## 5. Buyer CLI 使用流程

### 5.1 启动 Buyer CLI

```bash
npm run buyer
```

### 5.2 CLI 操作步骤
1. 选择 `Browse Products` 查看商品。
2. 选择 `Auto-Buy (Demo)`，输入 query 和 budget。
3. Buyer 自动：
- 拉取商品
- 调用 LLM 做决策（buy_directly / negotiate / abort）
- 在 LLM 决定谈判时调用 `/negotiate`
- 请求 `/resource/:id` 拿到 `402` 支付挑战
- 解析 `x-payment-address` 和 `x-payment-amount`
- 发链上交易并等待确认
- 二次请求资源并下载结果

## 6. Buyer API 使用流程（推荐给前端/多 Agent 编排）

### 6.1 启动 Buyer API

```bash
npm run buyer:api
```

启动后可直接访问网站：

```text
http://localhost:3100
```

网页内置 5 个测试账号，可直接登录使用：
- alice / alice123
- bob / bob12345
- carol / carol123
- dave / dave1234
- erin / erin1234

也支持钱包地址用户：
- 先去 Faucet 给钱包地址领测试币
- 在网页「钱包注册 / 登录」区域输入地址并注册
- 注册成功后会自动登录并可直接使用 Agent 功能

### 6.2 健康检查

```bash
curl http://localhost:3100/agent/health
```

### 6.3 仅决策（不购买）

```bash
curl -X POST http://localhost:3100/agent/decide \
  -H "Content-Type: application/json" \
  -d '{"query":"Icon","budget":0.00008}'
```

返回内容包含：
- `action`: `buy_directly | buy_negotiated | abort`
- `finalPrice`
- `quoteId`（若谈判成功）

### 6.4 决策并自动购买（链上）

```bash
curl -X POST http://localhost:3100/agent/decide-and-buy \
  -H "Content-Type: application/json" \
  -d '{"query":"Icon","budget":0.00008}'
```

返回内容包含：
- 决策结果（目标商品、最终价格、quoteId）
- 支付信息（to、amount、txHash）
- 资源数据（resource）

## 7. API 总览

### 7.1 Seller API
- `GET /products`
- `POST /negotiate`
- `GET /resource/:id`

### 7.2 Buyer API
- `GET /agent/health`
- `POST /agent/decide`
- `POST /agent/decide-and-buy`

## 8. 常见问题（FAQ）

### 8.1 报 `insufficient funds for transfer`
- Buyer 钱包余额不足，补充测试币。
- 预算过高时建议先调低商品价格或预算。

### 8.2 报 `Expected 402 challenge`
- Seller 端路由或中间件未启动正确。
- 确认 `npm run seller` 正常运行在 `3000`。

### 8.3 报 `Wrong recipient`
- Buyer 支付目标地址与 `SELLER_ADDRESS` 不一致。
- 确认 Seller 的环境变量和 Buyer 解析到的支付地址一致。

## 9. 你现在最小可用演示顺序

1. 启动 Seller：`npm run seller`
2. 启动 Buyer API：`npm run buyer:api`
3. 调用：
- `/agent/decide`
- `/agent/decide-and-buy`
4. 在 GOAT 浏览器查看 `txHash`，演示链上支付成功
