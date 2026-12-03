import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { apiKey, model } = await req.json();

    if (!apiKey) {
      return NextResponse.json({ error: 'API key is required' }, { status: 400 });
    }

    // Query OpenRouter API Key details & credits
    const authRes = await fetch('https://openrouter.ai/api/v1/auth/key', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (!authRes.ok) {
      const err = await authRes.text();
      return NextResponse.json(
        { error: `OpenRouter returned error (${authRes.status}): ${err.slice(0, 200)}` },
        { status: authRes.status }
      );
    }

    const authData = await authRes.json();
    const keyInfo = authData.data || {};

    // Also fetch model endpoint details to check pricing & context limit
    let modelDetails: any = null;
    if (model) {
      try {
        const modelsRes = await fetch('https://openrouter.ai/api/v1/models', {
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        });
        if (modelsRes.ok) {
          const modelsData = await modelsRes.json();
          modelDetails = modelsData.data?.find((m: any) => m.id === model);
        }
      } catch (e) {
        console.warn('Could not fetch model details from OpenRouter:', e);
      }
    }

    return NextResponse.json({
      success: true,
      keyLabel: keyInfo.label || 'Default Key',
      usage: keyInfo.usage || 0, // USD amount used
      limit: keyInfo.limit, // USD limit if configured
      isFreeTier: keyInfo.is_free_tier ?? false,
      rateLimit: keyInfo.rate_limit || null, // e.g. { requests: 20, interval: '10s' }
      modelInfo: modelDetails
        ? {
            id: modelDetails.id,
            name: modelDetails.name,
            contextLength: modelDetails.context_length,
            promptPricing: modelDetails.pricing?.prompt ? `${Number(modelDetails.pricing.prompt) * 1000000} / 1M tokens` : 'Free',
            completionPricing: modelDetails.pricing?.completion ? `${Number(modelDetails.pricing.completion) * 1000000} / 1M tokens` : 'Free',
            isFree: modelDetails.id.endsWith(':free') || (Number(modelDetails.pricing?.prompt || 0) === 0),
          }
        : null,
    });
  } catch (err: any) {
    console.error('Error fetching AI usage:', err);
    return NextResponse.json({ error: err.message || 'Failed to fetch usage' }, { status: 500 });
  }
}
