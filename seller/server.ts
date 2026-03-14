import express from 'express';
import { createPublicClient, http, formatUnits, defineChain } from 'viem';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const SELLER_ADDRESS = process.env.SELLER_ADDRESS || '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'; // Demo address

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

// Mock Database
interface Product {
    id: string;
    name: string;
    price: number; // in BTC
    content: string;
}

const products: Product[] = [
    { id: '1', name: 'Premium Icon Set', price: 0.0001, content: 'https://example.com/download/icons.zip' },
    { id: '2', name: 'AI Model Weights', price: 0.0005, content: 'https://example.com/download/weights.bin' },
    { id: '3', name: 'Starter Icon Set', price: 0.00004, content: 'https://example.com/download/starter-icons.zip' },
];

// Negotiation State
const quotes = new Map<string, number>(); // quoteId -> acceptedPrice

// Blockchain Client
const publicClient = createPublicClient({
    chain: goatTestnet3,
    transport: http()
});

// Middleware: x402 Payment Guard
const paymentGuard = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    const productId = req.params.id;
    const quoteId = req.query.quoteId as string;
    
    const product = products.find(p => p.id === productId);
    if (!product) {
        return res.status(404).json({ error: 'Product not found' });
    }

    let finalPrice = product.price;
    if (quoteId && quotes.has(quoteId)) {
        finalPrice = quotes.get(quoteId)!;
        console.log(`[Seller] Using negotiated price: ${finalPrice} BTC`);
    }

    if (!authHeader || !authHeader.startsWith('0x')) {
        // 402 Payment Required
        console.log(`[Seller] 402 Payment Required for ${product.name}`);
        return res.status(402).set({
            'x-payment-address': SELLER_ADDRESS,
            'x-payment-amount': finalPrice.toString(),
            'x-payment-currency': 'BTC',
            'x-payment-network': 'goat-testnet3'
        }).json({
            error: 'Payment Required',
            payment_details: {
                address: SELLER_ADDRESS,
                amount: finalPrice,
                currency: 'BTC',
                network: 'goat-testnet3'
            }
        });
    }

    // Verify Payment
    const txHash = authHeader;
    try {
        console.log(`[Seller] Verifying transaction: ${txHash}`);
        const tx = await publicClient.getTransaction({ hash: txHash as `0x${string}` });
        
        // Basic Verification Checks
        if (tx.to?.toLowerCase() !== SELLER_ADDRESS.toLowerCase()) {
            throw new Error('Wrong recipient');
        }
        
        const valueInEth = parseFloat(formatUnits(tx.value, 18));
        if (valueInEth < finalPrice * 0.99) { // Allow small tolerance for float math
            throw new Error(`Insufficient amount: got ${valueInEth}, needed ${finalPrice}`);
        }

        console.log(`[Seller] Payment verified!`);
        next();
    } catch (err: any) {
        console.error(`[Seller] Payment verification failed: ${err.message}`);
        return res.status(403).json({ error: 'Invalid Payment', details: err.message });
    }
};

// Routes

// 1. Discovery
app.get('/products', (req, res) => {
    res.json(products.map(({ content, ...p }) => p)); // Hide content
});

// 2. Negotiation
app.post('/negotiate', (req, res) => {
    const { productId, offer, buyerId } = req.body;
    const product = products.find(p => p.id === productId);
    
    if (!product) return res.status(404).json({ error: 'Product not found' });

    console.log(`[Seller] Negotiation received for ${product.name}: Offer ${offer} BTC`);

    // Simple Logic: Accept if offer >= 80% of price
    if (offer >= product.price * 0.8) {
        const quoteId = Math.random().toString(36).substring(7);
        quotes.set(quoteId, offer);
        
        // Auto-expire quote after 5 minutes
        setTimeout(() => quotes.delete(quoteId), 5 * 60 * 1000);

        return res.json({
            accepted: true,
            quoteId,
            finalPrice: offer,
            message: 'Deal accepted! Use this quoteId to purchase.'
        });
    }

    return res.json({
        accepted: false,
        counterOffer: product.price * 0.9, // Counter with 10% discount
        message: 'Offer too low.'
    });
});

// 3. Purchase / Download (Protected)
app.get('/resource/:id', paymentGuard, (req, res) => {
    const product = products.find(p => p.id === req.params.id);
    res.json({
        success: true,
        data: product?.content,
        message: 'Thank you for your purchase!'
    });
});

app.listen(PORT, () => {
    console.log(`Seller Agent running on http://localhost:${PORT}`);
    console.log(`Payment Address: ${SELLER_ADDRESS}`);
});
