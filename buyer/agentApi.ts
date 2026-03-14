import express, { NextFunction, Request, Response } from 'express';
import axios from 'axios';
import dotenv from 'dotenv';
import { createWalletClient, http, parseEther, defineChain, publicActions } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { decideWithLlm } from './llmDecision.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

if (!process.env.LLM_API_KEY) {
    const lexiconEnvPath = resolve(__dirname, '../../LexiconNode/.env');
    dotenv.config({ path: lexiconEnvPath, override: true });
    if (!process.env.LLM_API_KEY && existsSync(lexiconEnvPath)) {
        const raw = readFileSync(lexiconEnvPath, 'utf-8');
        const line = raw
            .split(/\r?\n/)
            .map((item) => item.trim())
            .find((item) => item.startsWith('LLM_API_KEY='));
        if (line) {
            process.env.LLM_API_KEY = line.replace(/^LLM_API_KEY=/, '').trim().replace(/^['"]|['"]$/g, '');
        }
    }
}

if (!process.env.LLM_API_KEY && process.env.DEEPSEEK_API_KEY) {
    process.env.LLM_API_KEY = process.env.DEEPSEEK_API_KEY;
}
if (!process.env.LLM_API_BASE) {
    process.env.LLM_API_BASE = process.env.DEEPSEEK_API_BASE || 'https://api.deepseek.com/v1';
}
if (!process.env.LLM_MODEL) {
    process.env.LLM_MODEL = 'deepseek-chat';
}

const app = express();
app.use(express.json());

const PORT = Number(process.env.BUYER_API_PORT || 3100);
const SELLER_URL = process.env.SELLER_URL || 'http://localhost:3000';

const goatTestnet3 = defineChain({
    id: 48816,
    name: 'GOAT Testnet3',
    nativeCurrency: {
        decimals: 18,
        name: 'BTC',
        symbol: 'BTC'
    },
    rpcUrls: {
        default: { http: ['https://rpc.testnet3.goat.network'] }
    },
    blockExplorers: {
        default: { name: 'Explorer', url: 'https://explorer.testnet3.goat.network' }
    }
});

type TestUser = {
    id: string;
    username: string;
    password: string;
    displayName: string;
};

type WalletUser = {
    id: string;
    walletAddress: `0x${string}`;
    displayName: string;
};

type SessionUser = {
    id: string;
    displayName: string;
    authType: 'test' | 'wallet';
    username?: string;
    walletAddress?: `0x${string}`;
};

const testUsers: TestUser[] = [
    { id: 'u01', username: 'alice', password: 'alice123', displayName: 'Alice' },
    { id: 'u02', username: 'bob', password: 'bob12345', displayName: 'Bob' },
    { id: 'u03', username: 'carol', password: 'carol123', displayName: 'Carol' },
    { id: 'u04', username: 'dave', password: 'dave1234', displayName: 'Dave' },
    { id: 'u05', username: 'erin', password: 'erin1234', displayName: 'Erin' }
];

const sessions = new Map<string, SessionUser>();
const walletUsers = new Map<string, WalletUser>();

let account = privateKeyToAccount(generatePrivateKey());
if (process.env.BUYER_PRIVATE_KEY) {
    account = privateKeyToAccount(process.env.BUYER_PRIVATE_KEY as `0x${string}`);
}

const client = createWalletClient({
    account,
    chain: goatTestnet3,
    transport: http()
}).extend(publicActions);

const findProductById = (
    products: Array<{ id: string; name: string; price: number }>,
    productId: string | null
) => {
    if (!productId) {
        return null;
    }
    return products.find((product) => product.id === productId) || null;
};

const resolveOffer = (targetPrice: number, budget: number, llmOffer: number | null) => {
    const minimumLikelyAccepted = Number((targetPrice * 0.8).toFixed(18));
    if (budget < minimumLikelyAccepted) {
        return null;
    }
    const base = typeof llmOffer === 'number' ? llmOffer : budget;
    return Math.max(minimumLikelyAccepted, Math.min(base, budget));
};

const getProducts = async () => {
    const productsRes = await axios.get(`${SELLER_URL}/products`);
    return productsRes.data as Array<{ id: string; name: string; price: number }>;
};

const getSessionUser = (req: Request): SessionUser | null => {
    const raw = req.headers['x-test-token'] || req.headers.authorization;
    if (!raw) {
        return null;
    }
    const token = String(raw).replace(/^Bearer\s+/i, '');
    return sessions.get(token) || null;
};

const requireSession = (req: Request, res: Response, next: NextFunction) => {
    const sessionUser = getSessionUser(req);
    if (!sessionUser) {
        return res.status(401).json({ error: 'unauthorized', message: 'Please login first' });
    }
    (req as Request & { sessionUser?: SessionUser }).sessionUser = sessionUser;
    return next();
};

const webDir = resolve(__dirname, '../web');
app.use('/web', express.static(webDir));
app.get('/', (req, res) => {
    res.sendFile(resolve(webDir, 'index.html'));
});

app.get('/auth/test-accounts', (req, res) => {
    res.json(testUsers.map((user) => ({
        username: user.username,
        password: user.password,
        displayName: user.displayName
    })));
});

app.post('/auth/login', (req, res) => {
    const { username, password } = req.body as { username?: string; password?: string };
    const user = testUsers.find((item) => item.username === username && item.password === password);
    if (!user) {
        return res.status(401).json({ error: 'invalid_credentials' });
    }
    const token = randomUUID();
    sessions.set(token, {
        id: user.id,
        displayName: user.displayName,
        authType: 'test',
        username: user.username
    });
    return res.json({
        token,
        user: {
            id: user.id,
            username: user.username,
            displayName: user.displayName
        }
    });
});

app.post('/auth/register-wallet', async (req, res) => {
    const { walletAddress, displayName } = req.body as { walletAddress?: string; displayName?: string };
    if (!walletAddress || !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
        return res.status(400).json({ error: 'invalid_wallet_address' });
    }

    const normalized = walletAddress.toLowerCase() as `0x${string}`;
    const userDisplayName = (displayName || `wallet_${normalized.slice(2, 8)}`).trim();

    const balance = await client.getBalance({ address: normalized });
    if (balance <= 0n) {
        return res.status(422).json({
            error: 'wallet_not_funded',
            message: '请先去 GOAT Faucet 领取测试币后再注册'
        });
    }

    let walletUser = walletUsers.get(normalized);
    if (!walletUser) {
        walletUser = {
            id: `w_${normalized.slice(2, 10)}`,
            walletAddress: normalized,
            displayName: userDisplayName
        };
        walletUsers.set(normalized, walletUser);
    }

    const token = randomUUID();
    sessions.set(token, {
        id: walletUser.id,
        displayName: walletUser.displayName,
        authType: 'wallet',
        walletAddress: walletUser.walletAddress
    });

    return res.json({
        token,
        user: walletUser
    });
});

app.post('/auth/login-wallet', (req, res) => {
    const { walletAddress } = req.body as { walletAddress?: string };
    if (!walletAddress) {
        return res.status(400).json({ error: 'walletAddress is required' });
    }
    const normalized = walletAddress.toLowerCase() as `0x${string}`;
    const walletUser = walletUsers.get(normalized);
    if (!walletUser) {
        return res.status(404).json({ error: 'wallet_user_not_found' });
    }
    const token = randomUUID();
    sessions.set(token, {
        id: walletUser.id,
        displayName: walletUser.displayName,
        authType: 'wallet',
        walletAddress: walletUser.walletAddress
    });
    return res.json({
        token,
        user: walletUser
    });
});

app.get('/agent/health', async (req, res) => {
    const balance = await client.getBalance({ address: account.address });
    res.json({
        status: 'ok',
        network: goatTestnet3.name,
        buyerAddress: account.address,
        balance: balance.toString(),
        llm: {
            base: process.env.LLM_API_BASE,
            model: process.env.LLM_MODEL,
            keyConfigured: Boolean(process.env.LLM_API_KEY)
        }
    });
});

app.get('/market/products', requireSession, async (req, res) => {
    const products = await getProducts();
    return res.json(products);
});

app.get('/agent/demo-intelligence', requireSession, async (req, res) => {
    const products = await getProducts();
    const scenarios = [
        { name: '直接购买场景', query: 'Starter Icon', budget: 0.00005 },
        { name: '谈判购买场景', query: 'Premium Icon', budget: 0.00008 },
        { name: '主动放弃场景', query: '3D Avatar Rig', budget: 0.00005 }
    ];

    const outputs: Array<Record<string, unknown>> = [];

    for (const scenario of scenarios) {
        const decision = await decideWithLlm({
            query: scenario.query,
            budget: scenario.budget,
            products
        });
        const target = findProductById(products, decision.targetProductId);

        if (!target) {
            outputs.push({
                scenario: scenario.name,
                query: scenario.query,
                budget: scenario.budget,
                action: 'abort',
                reason: decision.reason || 'no_target_selected_by_llm',
                llmDecision: decision
            });
            continue;
        }

        if (decision.decision === 'abort') {
            outputs.push({
                scenario: scenario.name,
                query: scenario.query,
                budget: scenario.budget,
                action: 'abort',
                product: target,
                reason: decision.reason || 'llm_aborted',
                llmDecision: decision
            });
            continue;
        }

        if (decision.decision === 'buy_directly') {
            outputs.push({
                scenario: scenario.name,
                query: scenario.query,
                budget: scenario.budget,
                action: 'buy_directly',
                product: target,
                finalPrice: target.price,
                llmDecision: decision
            });
            continue;
        }

        const offer = resolveOffer(target.price, scenario.budget, decision.offer);
        if (offer === null) {
            outputs.push({
                scenario: scenario.name,
                query: scenario.query,
                budget: scenario.budget,
                action: 'abort',
                product: target,
                reason: 'budget_below_minimum_for_negotiation',
                llmDecision: decision
            });
            continue;
        }

        const negotiation = await axios.post(`${SELLER_URL}/negotiate`, {
            productId: target.id,
            offer,
            buyerId: account.address
        });

        if (negotiation.data.accepted) {
            outputs.push({
                scenario: scenario.name,
                query: scenario.query,
                budget: scenario.budget,
                action: 'buy_negotiated',
                product: target,
                offered: offer,
                finalPrice: negotiation.data.finalPrice,
                quoteId: negotiation.data.quoteId,
                llmDecision: decision
            });
            continue;
        }

        outputs.push({
            scenario: scenario.name,
            query: scenario.query,
            budget: scenario.budget,
            action: 'abort',
            product: target,
            reason: 'negotiation_rejected',
            counterOffer: negotiation.data.counterOffer,
            llmDecision: decision
        });
    }

    return res.json({
        success: true,
        scenarios: outputs
    });
});

app.post('/agent/decide', requireSession, async (req, res) => {
    const { query, budget } = req.body as { query?: string; budget?: number };
    if (!query || typeof budget !== 'number') {
        return res.status(400).json({ error: 'query and budget are required' });
    }

    const productsRes = await axios.get(`${SELLER_URL}/products`);
    const products = productsRes.data as Array<{ id: string; name: string; price: number }>;
    const decision = await decideWithLlm({ query, budget, products });
    const target = findProductById(products, decision.targetProductId);

    if (!target) {
        return res.status(404).json({
            action: 'abort',
            reason: decision.reason || 'no_target_selected_by_llm',
            llmDecision: decision
        });
    }

    if (decision.decision === 'abort') {
        return res.status(422).json({
            action: 'abort',
            reason: decision.reason || 'llm_aborted',
            product: target,
            llmDecision: decision
        });
    }

    if (decision.decision === 'buy_directly') {
        return res.json({
            action: 'buy_directly',
            product: target,
            finalPrice: target.price,
            needsNegotiation: false,
            llmDecision: decision
        });
    }

    const offer = resolveOffer(target.price, budget, decision.offer);
    if (offer === null) {
        return res.status(422).json({
            action: 'abort',
            reason: 'budget_below_minimum_for_negotiation',
            product: target,
            llmDecision: decision
        });
    }
    const negotiation = await axios.post(`${SELLER_URL}/negotiate`, {
        productId: target.id,
        offer,
        buyerId: account.address
    });

    if (negotiation.data.accepted) {
        return res.json({
            action: 'buy_negotiated',
            product: target,
            finalPrice: negotiation.data.finalPrice,
            quoteId: negotiation.data.quoteId,
            needsNegotiation: true,
            llmDecision: decision
        });
    }

    return res.status(422).json({
        action: 'abort',
        reason: 'negotiation_rejected',
        product: target,
        counterOffer: negotiation.data.counterOffer,
        llmDecision: decision
    });
});

app.post('/agent/decide-and-buy', requireSession, async (req, res) => {
    const { query, budget } = req.body as { query?: string; budget?: number };
    if (!query || typeof budget !== 'number') {
        return res.status(400).json({ error: 'query and budget are required' });
    }

    const productsRes = await axios.get(`${SELLER_URL}/products`);
    const products = productsRes.data as Array<{ id: string; name: string; price: number }>;
    const decision = await decideWithLlm({ query, budget, products });
    const target = findProductById(products, decision.targetProductId);

    if (!target) {
        return res.status(404).json({
            action: 'abort',
            reason: decision.reason || 'no_target_selected_by_llm',
            llmDecision: decision
        });
    }

    if (decision.decision === 'abort') {
        return res.status(422).json({
            action: 'abort',
            reason: decision.reason || 'llm_aborted',
            product: target,
            llmDecision: decision
        });
    }

    let quoteId: string | undefined;
    let finalPrice = target.price;

    if (decision.decision === 'negotiate') {
        const offer = resolveOffer(target.price, budget, decision.offer);
        if (offer === null) {
            return res.status(422).json({
                action: 'abort',
                reason: 'budget_below_minimum_for_negotiation',
                product: target,
                llmDecision: decision
            });
        }
        const negotiation = await axios.post(`${SELLER_URL}/negotiate`, {
            productId: target.id,
            offer,
            buyerId: account.address
        });
        if (!negotiation.data.accepted) {
            return res.status(422).json({
                action: 'abort',
                reason: 'negotiation_rejected',
                product: target,
                counterOffer: negotiation.data.counterOffer,
                llmDecision: decision
            });
        }
        quoteId = negotiation.data.quoteId;
        finalPrice = Number(negotiation.data.finalPrice);
    }

    const challengeRes = await axios.get(`${SELLER_URL}/resource/${target.id}`, {
        params: { quoteId },
        validateStatus: () => true
    });

    if (challengeRes.status !== 402) {
        return res.status(500).json({ error: `Expected 402 challenge, got ${challengeRes.status}` });
    }

    const payTo = String(challengeRes.headers['x-payment-address']);
    const amount = String(challengeRes.headers['x-payment-amount']);
    const safeAmount = Number(amount).toFixed(18);

    const txHash = await client.sendTransaction({
        account,
        to: payTo as `0x${string}`,
        value: parseEther(safeAmount)
    });

    await client.waitForTransactionReceipt({ hash: txHash });

    const downloadRes = await axios.get(`${SELLER_URL}/resource/${target.id}`, {
        params: { quoteId },
        headers: {
            Authorization: txHash
        }
    });

    return res.json({
        success: true,
        decision: {
            query,
            budget,
            strategy: decision,
            productId: target.id,
            productName: target.name,
            finalPrice,
            quoteId: quoteId || null
        },
        payment: {
            to: payTo,
            amount: safeAmount,
            txHash
        },
        resource: downloadRes.data
    });
});

app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return res.status(500).json({
        error: 'buyer_agent_error',
        message
    });
});

app.listen(PORT, () => {
    console.log(`Buyer Agent API running on http://localhost:${PORT}`);
    console.log(`Buyer Wallet: ${account.address}`);
});
