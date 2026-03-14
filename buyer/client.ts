import { createWalletClient, http, parseEther, formatEther, publicActions, defineChain } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import axios from 'axios';
import inquirer from 'inquirer';
import dotenv from 'dotenv';

dotenv.config();

const SELLER_URL = 'http://localhost:3000';

// GOAT Testnet3 Definition
const goatTestnet3 = defineChain({
    id: 48816,
    name: 'GOAT Testnet3',
    nativeCurrency: {
        decimals: 18,
        name: 'BTC',
        symbol: 'BTC',
    },
    rpcUrls: {
        default: { http: ['https://rpc.testnet3.goat.network'] },
    },
    blockExplorers: {
        default: { name: 'Explorer', url: 'https://explorer.testnet3.goat.network' },
    },
});

// Wallet Setup
let account = privateKeyToAccount(generatePrivateKey());
if (process.env.BUYER_PRIVATE_KEY) {
    account = privateKeyToAccount(process.env.BUYER_PRIVATE_KEY as `0x${string}`);
}

const client = createWalletClient({
    account,
    chain: goatTestnet3,
    transport: http()
}).extend(publicActions); // Extend to use public actions like getBalance

async function main() {
    console.log('🤖 AgentMarket Buyer Agent Initialized');
    console.log(`🔑 Wallet Address: ${account.address}`);
    
    // Check Balance
    const balance = await client.getBalance({ address: account.address });
    console.log(`💰 Balance: ${formatEther(balance)} BTC`);

    if (balance === 0n) {
        console.warn('⚠️  Warning: Balance is 0. Please fund this wallet on GOAT Testnet3 to test payments.');
    }

    while (true) {
        const { action } = await inquirer.prompt([
            {
                type: 'list',
                name: 'action',
                message: 'What would you like to do?',
                choices: ['Browse Products', 'Auto-Buy (Demo)', 'Exit']
            }
        ]);

        if (action === 'Exit') break;

        if (action === 'Browse Products') {
            await browseProducts();
        } else if (action === 'Auto-Buy (Demo)') {
            await autoBuyFlow();
        }
    }
}

async function browseProducts() {
    try {
        const res = await axios.get(`${SELLER_URL}/products`);
        console.table(res.data);
    } catch (err) {
        console.error('Failed to fetch products');
    }
}

async function autoBuyFlow() {
    // 1. User Input
    const { budgetStr, query } = await inquirer.prompt([
        { type: 'input', name: 'query', message: 'What are you looking for? (e.g., "Icon")' },
        { type: 'input', name: 'budgetStr', message: 'What is your budget (BTC)?', default: '0.00008' }
    ] as any);
    const budget = parseFloat(budgetStr);

    // 2. Search
    console.log('🔍 Searching for products...');
    const res = await axios.get(`${SELLER_URL}/products`);
    const products = res.data.filter((p: any) => p.name.toLowerCase().includes(query.toLowerCase()));

    if (products.length === 0) {
        console.log('❌ No matching products found.');
        return;
    }

    const target = products[0];
    console.log(`🎯 Found target: ${target.name} (Price: ${target.price} BTC)`);

    let finalPrice = target.price;
    let quoteId = null;

    // 3. Negotiate if needed
    if (target.price > budget) {
        console.log(`⚠️  Price exceeds budget (${budget} BTC). Initiating negotiation...`);
        try {
            const negRes = await axios.post(`${SELLER_URL}/negotiate`, {
                productId: target.id,
                offer: budget,
                buyerId: account.address
            });

            if (negRes.data.accepted) {
                console.log(`✅ Offer Accepted! New Price: ${negRes.data.finalPrice} BTC`);
                finalPrice = negRes.data.finalPrice;
                quoteId = negRes.data.quoteId;
            } else {
                console.log(`❌ Negotiation Failed. Seller counter-offer: ${negRes.data.counterOffer}`);
                const { acceptCounter } = await inquirer.prompt([{
                    type: 'confirm',
                    name: 'acceptCounter',
                    message: `Do you want to accept the counter-offer of ${negRes.data.counterOffer}?`
                }]);
                
                if (!acceptCounter) return;
                finalPrice = negRes.data.counterOffer;
                // In a real flow, we'd need another negotiation round or a specific ID for the counter offer
            }
        } catch (err) {
            console.error('Negotiation error', err);
            return;
        }
    }

    // 4. Payment
    console.log(`💸 Initiating Payment of ${finalPrice} BTC...`);
    
    // Get Seller Address (simulate getting 402 first or just know it)
    // Correct Flow: Request -> 402 -> Pay -> Request
    try {
        console.log('Requesting resource (expecting 402)...');
        const challengeRes = await axios.get(`${SELLER_URL}/resource/${target.id}`, {
            params: { quoteId },
            validateStatus: (status) => status === 402 || status === 200
        });

        if (challengeRes.status !== 402) {
            console.log('Resource already accessible without payment challenge.');
            return;
        }

        const sellerAddress = String(challengeRes.headers['x-payment-address']) as `0x${string}`;
        const amount = String(challengeRes.headers['x-payment-amount']);
        const safeAmount = Number(amount).toFixed(18);

        const hash = await client.sendTransaction({
            to: sellerAddress,
            value: parseEther(safeAmount),
            account
        });
        console.log(`✅ Transaction Sent! Hash: ${hash}`);
        console.log('Waiting for confirmation...');
        await client.waitForTransactionReceipt({ hash });

        // 5. Download
        console.log('📥 Downloading resource...');
        const downloadRes = await axios.get(`${SELLER_URL}/resource/${target.id}`, {
            params: { quoteId },
            headers: { 'Authorization': hash }
        });

        if (downloadRes.data.success) {
            console.log('🎉 Success! Resource Data:', downloadRes.data.data);
        } else {
            console.error('Failed to download:', downloadRes.data);
        }

    } catch (err: any) {
        console.error('Transaction or Download failed:', err.message || err.response?.data);
    }
}

main();
