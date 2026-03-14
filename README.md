# AgentMarket - GOAT Hackathon 2026

## 1. 项目概述 (Project Overview)
**项目名称**: AgentMarket
**目标**: 构建一个基于 x402 协议的去中心化数字资源交易市场，实现 Seller Agent 和 Buyer Agent 之间的自主谈判与交易。
**Hackathon 目标**: 在 3 小时内完成 MVP，部署至 GOAT Testnet3 测试网。
**详细文档**: 请查看 [PRD.md](PRD.md) 获取完整的产品需求与架构设计。
**用户指南**: 请查看 [USER_GUIDE.md](USER_GUIDE.md) 获取 Seller/Buyer 完整操作手册。

## 2. 核心角色 (Core Roles)

### 2.1 Seller Agent (商家代理)
- **功能**:
  - 管理数字资源（上传、定价）。
  - 提供 HTTP 接口供外部访问。
  - **智能谈判**: 接收 Buyer 的报价，根据预设策略（如最低接受价、库存压力等）决定是否接受砍价。
  - **x402 支付网关**: 拦截未付费请求，返回 `402 Payment Required`，验证链上支付凭证。

### 2.2 Buyer Agent (买家代理)
- **功能**:
  - 接收用户自然语言需求（"我想买个头像，预算 5 USDC"）。
  - 检索 Seller Agent 的商品列表。
  - **LLM 决策**: 通过真实 LLM 决定直购 / 谈判 / 放弃，并给出谈判报价。
  - **自动支付**: 谈判成功后，自动在 GOAT Testnet3 链上发起转账，并获取资源。

## 3. 技术栈 (Tech Stack)
- **语言**: TypeScript (Node.js)
- **框架**:
  - Server: Express.js (轻量级 API 服务)
  - Blockchain: `viem` (轻量级以太坊交互库)
- **协议**: **x402** (HTTP 402 Payment Required)
- **网络**: GOAT Testnet3

## 4. 快速开始 (Quick Start)

### 1. 安装依赖
```bash
cd AgentMarket
npm install
```

### 2. 配置环境
复制 `.env.example` 到 `.env` 并填入私钥（可选，Buyer 会自动生成临时钱包）：
```bash
cp .env.example .env
```
*注意：Buyer Agent 启动时会显示钱包地址，请向该地址转入少量 GOAT Testnet3 BTC 以进行测试。*

### 3. 启动 Seller Agent
```bash
npm run seller
# 运行在 http://localhost:3000
```

### 4. 启动 Buyer Agent
```bash
npm run buyer
# 交互式 CLI
```

### 5. 启动 Buyer Agent API（LLM 决策）
```bash
npm run buyer:api
# 运行在 http://localhost:3100
```

## 5. 交互流程 (Workflow)
1. **Discovery**: Buyer 获取 `/products`。
2. **Negotiation**: Buyer 发现价格高于预算，调用 `/negotiate`。Seller 返回 `accepted: true, newPrice: ...`。
3. **Request (Fail)**: Buyer 请求 `/resource/:id`。
4. **Challenge**: Seller 返回 `402 Payment Required`，Header 包含支付详情。
5. **Payment**: Buyer Agent 调用钱包在 GOAT Testnet3 支付。
6. **Request (Success)**: Buyer 再次请求 `/resource/:id`，Header 带上 `Authorization: <TxHash>`。
7. **Settlement**: Seller 验证 TxHash 有效且金额正确，返回资源数据。
