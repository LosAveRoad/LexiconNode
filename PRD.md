# AgentMarket - 项目需求文档 (PRD)

| 版本 | 日期 | 作者 | 状态 | 备注 |
|---|---|---|---|---|
| v1.0 | 2026-03-14 | Trae | Draft | GOAT Hackathon 2026 Submission |

## 1. 执行摘要 (Executive Summary)

**AgentMarket** 是一个基于 **x402 (HTTP 402 Payment Required)** 协议构建的去中心化数字资源交易市场，专为 Autonomous Agents（自主智能体）设计。

本项目旨在解决当前 AI Agent 生态中缺乏标准化、去中心化交易协议的问题。通过 AgentMarket，Seller Agent 可以自动化定价和销售数字资产（如数据集、API 访问权、算力），Buyer Agent 可以根据用户意图自主寻找、谈判并购买所需资源，全程无需人工干预，且交易记录与支付结算完全上链。

**核心目标**:
*   在 3 小时 Hackathon 内完成 MVP。
*   实现基于 x402 的支付网关。
*   部署并测试于 **GOAT Testnet3** 测试网。
*   展示 Agent 之间的自主谈判 (Negotiation) 能力。

## 2. 核心价值与痛点 (Value Proposition)

### 2.1 痛点
*   **支付孤岛**: 目前 Agent 多运行在封闭平台，缺乏统一的跨平台支付标准。
*   **人工介入**: 交易往往需要人类确认，限制了 Agent 的自主性。
*   **信任缺失**: 缺乏去中心化的验证机制，难以确认 Agent 的履约能力。

### 2.2 解决方案
*   **x402 协议**: 利用 HTTP 标准状态码 `402` 实现原生加密货币支付，无需注册账户，即插即用。
*   **链上结算**: 所有交易在 GOAT Testnet3 链上完成，公开透明，不可篡改。
*   **智能谈判**: Seller 和 Buyer 内置谈判策略，模拟真实市场博弈，实现价格发现。

## 3. 用户角色 (User Personas)

### 3.1 商家代理 (Seller Agent)
*   **职责**: 托管数字资源，设定底价与谈判策略，验证链上支付。
*   **行为**: 24/7 在线，自动响应询价，自动交付资源。
*   **动机**: 最大化收益，快速去库存。

### 3.2 买家代理 (Buyer Agent)
*   **职责**: 理解人类意图，搜索最优资源，执行购买决策。
*   **行为**: 根据预算约束进行比价和砍价，自动签名发送交易。
*   **动机**: 以最低成本满足用户需求。

### 3.3 终端用户 (End User)
*   **职责**: 发布自然语言指令（Intent），提供资金。
*   **行为**: "帮我买一个高质量的 Icon 集合，预算 0.001 ETH"。
*   **收益**: 获得最终资源，无需关心交易细节。

## 4. 功能需求 (Functional Requirements)

### 4.1 资源管理 (Resource Management)
*   [Seller] 支持上传文件/文本内容，生成唯一资源 ID。
*   [Seller] 设置基础价格 (Base Price) 和最低接受价 (Reserve Price)。
*   [Buyer] 支持通过关键词搜索资源列表 (`GET /products`)。

### 4.2 智能谈判 (Autonomous Negotiation)
*   [Buyer] 当资源价格 > 用户预算时，自动触发谈判流程。
*   [Buyer] 发送报价请求 (`POST /negotiate`)，包含 `productId` 和 `offerAmount`。
*   [Seller] 评估报价：
    *   若 `offer >= reservePrice`，返回 `Accepted` 及 `quoteId`（报价有效期 5 分钟）。
    *   若 `offer < reservePrice`，返回 `Rejected` 或 `CounterOffer`（还价）。
*   [System] 谈判记录（报价单）可选择性上链（MVP阶段仅链下协商，链上支付）。

### 4.3 支付与交付 (Payment & Delivery - x402 Core)
*   [Buyer] 请求下载资源 (`GET /resource/:id`)。
*   [Seller] 检查请求头 `Authorization`。若缺失或无效，返回 `402 Payment Required`。
    *   **Response Headers**:
        *   `x-payment-address`: Seller 钱包地址
        *   `x-payment-amount`: 协商后的价格 (或原价)
        *   `x-payment-currency`: BTC (GOAT Testnet3)
*   [Buyer] 解析 402 响应，调用本地钱包（Viem）构建交易。
*   [Buyer] **[上链操作]** 发送 BTC 交易至 GOAT Testnet3 网络。
*   [Buyer] 等待交易确认 (1 block confirmation)。
*   [Buyer] 再次请求资源，Header 携带 `Authorization: <TxHash>`。
*   [Seller] **[链上验证]** 调用 RPC 节点查询 TxHash：
    *   验证 `to` 地址是否为 Seller。
    *   验证 `value` 是否 >= 订单价格。
    *   验证 `blockConfirmations > 0`。
*   [Seller] 验证通过，流式传输资源数据。

## 5. 技术架构 (Technical Architecture)

### 5.1 技术栈
*   **Runtime**: Node.js (TypeScript)
*   **Server Framework**: Express.js
*   **Blockchain Client**: `viem` (轻量级，高性能)
*   **Network**: GOAT Testnet3
*   **Data Storage**: In-memory (MVP) / SQLite (Future)

### 5.2 交互时序图 (Sequence Diagram)

```mermaid
sequenceDiagram
    participant User
    participant BuyerAgent
    participant SellerAgent
    participant GOATTestnet3

    User->>BuyerAgent: "买个Icon，预算0.0008 BTC"
    BuyerAgent->>SellerAgent: GET /products
    SellerAgent-->>BuyerAgent: List [{id: 1, price: 0.001}]
    
    Note over BuyerAgent: Price (0.001) > Budget (0.0008)
    
    BuyerAgent->>SellerAgent: POST /negotiate {offer: 0.0008}
    SellerAgent-->>BuyerAgent: {accepted: true, quoteId: "q123"}
    
    BuyerAgent->>SellerAgent: GET /resource/1?quoteId=q123
    SellerAgent-->>BuyerAgent: 402 Payment Required (Addr: 0xS..., Amt: 0.0008)
    
    Note over BuyerAgent: Construct & Sign Tx
    BuyerAgent->>GOATTestnet3: Send Transaction (0.0008 BTC)
    GOATTestnet3-->>BuyerAgent: TxHash: 0xTx123...
    
    BuyerAgent->>SellerAgent: GET /resource/1 (Auth: 0xTx123...)
    SellerAgent->>GOATTestnet3: GetTransaction(0xTx123...)
    GOATTestnet3-->>SellerAgent: Tx Details (Confirmed)
    
    SellerAgent-->>BuyerAgent: 200 OK (Resource Data)
    BuyerAgent->>User: "购买成功！文件已保存"
```

## 6. 上链设计 (On-Chain Design Details)

### 6.1 网络选择
*   **GOAT Testnet3**: 选择 GOAT Network 是因为它是一个 BTC Layer 2，拥有低 Gas 费和快速确认时间。

### 6.2 交易结构
为了保持简单高效，MVP 阶段不部署自定义智能合约，而是利用原生 BTC (ERC20-like on GOAT) 转账的 `data` 字段（可选）来携带元数据。

*   **To**: Seller Address
*   **Value**: Negotiated Price (in Wei/Sats)
*   **Data (Input Data)**: `Hex(quoteId)` (可选，用于关联特定报价单)

### 6.3 验证机制 (Proof of Payment)
Seller 仅依赖链上数据进行验证，不信任 Buyer 的口头承诺。
*   **安全性**: 必须等待至少 1 个区块确认，防止双花或未打包交易。
*   **幂等性**: Seller 应记录已使用的 TxHash，防止重放攻击（同一个 TxHash 买多次资源）。

## 7. 非功能需求 (Non-Functional Requirements)
*   **响应速度**: 支付验证应在 3 秒内完成（依赖 Base 网络出块时间）。
*   **容错性**: 网络波动导致 RPC 失败时，Seller 应返回 `503` 并允许重试。
*   **安全性**: 私钥必须存储在 `.env` 中，绝不硬编码。

## 8. 未来规划 (Roadmap)
*   **Phase 1 (Current)**: 基础 x402 支付 + 简单谈判。
*   **Phase 2**: 引入 **Smart Invoice** 合约，资金托管在合约中，直到 Buyer 确认收货（解决 Seller 不发货风险）。
*   **Phase 3**: **Reputation System** (信誉系统)，根据历史交易记录为 Agent 评分，高信誉 Agent 可获得更低折扣。
*   **Phase 4**: 支持 ERC-20 代币支付 (USDC)。

## 9. 交付物清单 (Deliverables)
1.  源代码仓库 (GitHub)
2.  演示视频 (Demo Video)
3.  此 PRD 文档
4.  测试用例与运行截图
