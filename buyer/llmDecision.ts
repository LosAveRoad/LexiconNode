import axios from 'axios';

export interface ProductCandidate {
    id: string;
    name: string;
    price: number;
}

export interface LlmDecision {
    targetProductId: string | null;
    decision: 'buy_directly' | 'negotiate' | 'abort';
    offer: number | null;
    reason: string;
}

interface DecideArgs {
    query: string;
    budget: number;
    products: ProductCandidate[];
}

const extractJsonObject = (content: string): string => {
    const start = content.indexOf('{');
    const end = content.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
        throw new Error('LLM did not return valid JSON');
    }
    return content.slice(start, end + 1);
};

const normalizeDecision = (raw: any): LlmDecision => {
    if (!raw || typeof raw !== 'object') {
        throw new Error('Invalid LLM decision payload');
    }
    if (!['buy_directly', 'negotiate', 'abort'].includes(raw.decision)) {
        throw new Error('LLM decision action is invalid');
    }
    return {
        targetProductId: typeof raw.targetProductId === 'string' ? raw.targetProductId : null,
        decision: raw.decision,
        offer: typeof raw.offer === 'number' ? raw.offer : null,
        reason: typeof raw.reason === 'string' ? raw.reason : ''
    };
};

export const decideWithLlm = async ({ query, budget, products }: DecideArgs): Promise<LlmDecision> => {
    const apiKey = process.env.LLM_API_KEY;
    const baseUrl = process.env.LLM_API_BASE || 'https://api.deepseek.com/v1';
    const model = process.env.LLM_MODEL || 'deepseek-chat';

    if (!apiKey) {
        throw new Error('LLM_API_KEY is missing');
    }

    const systemPrompt = [
        'You are a buyer agent deciding whether to buy, negotiate, or abort.',
        'Always return one valid JSON object only.',
        'If a matched product price is within budget, choose buy_directly.',
        'If a product name matches query but is over budget, choose negotiate.',
        'For negotiate, offer must be <= budget and > 0.',
        'If no product matches query at all, choose abort.',
        'JSON schema:',
        '{"targetProductId":"string|null","decision":"buy_directly|negotiate|abort","offer":"number|null","reason":"string"}'
    ].join(' ');

    const userPrompt = JSON.stringify(
        {
            query,
            budget,
            products
        },
        null,
        2
    );

    const response = await axios.post(
        `${baseUrl.replace(/\/$/, '')}/chat/completions`,
        {
            model,
            temperature: 0.2,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
            ]
        },
        {
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            timeout: 20000
        }
    );

    const content = response.data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
        throw new Error('LLM response content is empty');
    }

    const parsed = JSON.parse(extractJsonObject(content));
    return normalizeDecision(parsed);
};
