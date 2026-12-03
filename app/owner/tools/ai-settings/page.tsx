'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Bot,
  Key,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Save,
  HelpCircle,
  ExternalLink,
  ShieldCheck,
  Eye,
  EyeOff,
  Sliders,
  Plane,
  Hotel,
  FileText,
  Activity,
  CreditCard,
  RefreshCw,
  Zap,
  Info,
} from 'lucide-react';
import {
  AISettings,
  DEFAULT_AI_SETTINGS,
  RECOMMENDED_AI_MODELS,
  AIProvider,
  getStoredAISettings,
  saveStoredAISettings,
} from '@/services/aiSettingsService';

interface KeyUsageData {
  keyLabel?: string;
  usage?: number; // USD
  limit?: number | null; // USD
  isFreeTier?: boolean;
  rateLimit?: {
    requests?: number;
    interval?: string;
  } | null;
  modelInfo?: {
    id: string;
    name: string;
    contextLength: number;
    promptPricing: string;
    completionPricing: string;
    isFree: boolean;
  } | null;
}

export default function AISettingsPage() {
  const [settings, setSettings] = useState<AISettings>(DEFAULT_AI_SETTINGS);
  const [showApiKey, setShowApiKey] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [testingModel, setTestingModel] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Live Usage and Limits State
  const [fetchingUsage, setFetchingUsage] = useState(false);
  const [usageData, setUsageData] = useState<KeyUsageData | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const s = await getStoredAISettings();
      setSettings(s);
      if (s.apiKey && s.provider === 'openrouter') {
        fetchLiveUsage(s.apiKey, s.model);
      }
    }
    load();
  }, []);

  const fetchLiveUsage = async (apiKey: string, modelId?: string) => {
    if (!apiKey) return;
    setFetchingUsage(true);
    setUsageError(null);

    try {
      const res = await fetch('/api/ai-usage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey,
          model: modelId || settings.model,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setUsageData(data);
      } else {
        setUsageError(data.error || 'Failed to fetch usage from OpenRouter');
      }
    } catch (err: any) {
      setUsageError(err.message || 'Network error fetching usage');
    } finally {
      setFetchingUsage(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveStoredAISettings(settings);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);

    if (settings.apiKey && settings.provider === 'openrouter') {
      fetchLiveUsage(settings.apiKey, settings.model);
    }
  };

  const handleTestConnection = async () => {
    if (!settings.apiKey) {
      setTestResult({
        success: false,
        message: 'Please enter your OpenRouter or provider API key first.',
      });
      return;
    }

    setTestingModel(true);
    setTestResult(null);

    try {
      const res = await fetch('/api/ai-ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'flight',
          provider: settings.provider,
          model: settings.model,
          apiKey: settings.apiKey,
          customEndpoint: settings.customEndpoint,
          extractedPdfText: 'Flights from Mumbai to Delhi. IndiGo 6E 5241. Depart 17:10 Arr 19:40. Fare 5,432',
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult({
          success: true,
          message: `Connection Verified! Model ${data.model} successfully extracted data structure.`,
        });
        // Refresh usage after test
        if (settings.provider === 'openrouter') {
          fetchLiveUsage(settings.apiKey, settings.model);
        }
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Failed to connect with selected AI model. If using free models, OpenRouter queues may be busy or rate-limited; switch to OpenAI GPT-4o Mini.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Network error while testing AI API.',
      });
    } finally {
      setTestingModel(false);
    }
  };

  return (
    <div className="py-6 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-[#078A32] text-xs font-black uppercase tracking-wider mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Intelligence Layer</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#061B33]">
            AI OCR & Vision Settings
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Empower your Flight, Hotel, and Train OCR tools with live usage tracking and high-accuracy models.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/owner/tools/flight-quote"
            className="text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 px-3 py-2 rounded-xl transition-colors"
          >
            Flight Quote
          </Link>
          <Link
            href="/owner/tools/hotel-quote"
            className="text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 px-3 py-2 rounded-xl transition-colors"
          >
            Hotel Quote
          </Link>
          <Link
            href="/owner/tools/train-ticket"
            className="text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 px-3 py-2 rounded-xl transition-colors"
          >
            Train Ticket
          </Link>
        </div>
      </div>

      {/* Live Model Usage & Limits Card */}
      <div className="bg-gradient-to-br from-slate-900 to-[#061B33] text-white p-6 rounded-3xl shadow-lg border border-slate-800 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-black text-white">Live Usage & Quota Limits</h2>
              <p className="text-[11px] text-slate-400">Real-time stats from OpenRouter for your active key & model</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchLiveUsage(settings.apiKey, settings.model)}
            disabled={fetchingUsage || !settings.apiKey}
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${fetchingUsage ? 'animate-spin text-emerald-400' : ''}`} />
            Refresh Usage
          </button>
        </div>

        {/* Usage Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="bg-slate-800/60 p-4 rounded-2xl border border-slate-700/80">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              API Credits Spent
            </span>
            <div className="text-2xl font-black text-emerald-400">
              ${usageData?.usage !== undefined ? usageData.usage.toFixed(4) : '0.0000'}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              {usageData?.isFreeTier ? 'Free Tier Account Active' : 'Paid Balance / Usage'}
            </span>
          </div>

          <div className="bg-slate-800/60 p-4 rounded-2xl border border-slate-700/80">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Spending Limit
            </span>
            <div className="text-2xl font-black text-white">
              {usageData?.limit !== null && usageData?.limit !== undefined
                ? `$${usageData.limit.toFixed(2)}`
                : 'Unlimited / Pay-as-you-go'}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Configured on OpenRouter
            </span>
          </div>

          <div className="bg-slate-800/60 p-4 rounded-2xl border border-slate-700/80">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Active Model Rate
            </span>
            <div className="text-sm font-black text-amber-300 truncate">
              {settings.model.split('/')[1] || settings.model}
            </div>
            <span className="text-[10px] text-slate-300 mt-1 block">
              {settings.model === 'openai/gpt-4o-mini' 
                ? '~$0.00015 / 1K tokens (Pennies per 100 quotes)' 
                : settings.model.endsWith(':free') 
                ? 'Free Tier (Subject to provider queue limits)' 
                : 'Standard Commercial Tier'}
            </span>
          </div>
        </div>

        {/* Free-Tier Advice Notice */}
        <div className="bg-amber-950/40 border border-amber-800/60 p-3.5 rounded-2xl text-[11px] text-amber-200 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <strong>Why are some free models currently not responding?</strong>
            <p className="text-amber-300/90 leading-relaxed">
              OpenRouter's free-tier models (like Nemotron Free or Llama Free) share a public queue that frequently gets saturated or experiences rate limits during peak hours. Furthermore, some free variants only support text prompts without image vision.
              <br />
              <strong>Recommendation:</strong> <strong>OpenAI GPT-4o Mini</strong> is extremely cheap (roughly ₹0.02 - ₹0.05 per 50 quotations), offers 100% uninterrupted uptime, and provides highest accuracy for both mobile screenshots and complex PDF tickets.
            </p>
          </div>
        </div>

        {usageError && (
          <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800/60 p-3 rounded-xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{usageError}</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. Master AI Power Toggle */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-colors ${
                  settings.enabled
                    ? 'bg-emerald-500/15 text-[#078A32]'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Bot className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[#061B33]">
                  AI Power for OCR Tools
                </h3>
                <p className="text-xs text-slate-500">
                  {settings.enabled
                    ? 'AI layer active: OCR screenshots & tickets are processed via multimodal AI vision'
                    : 'AI layer paused: Tools will run local OCR heuristics without API calls'}
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-14 h-8 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[4px] after:left-[4px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-[#078A32]"></div>
            </label>
          </div>

          {settings.enabled && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#078A32] shrink-0 mt-0.5" />
              <span>
                <strong>AI Power Enabled:</strong> Each OCR tool includes a real-time AI toggle switch so you can turn AI on or off on the fly during quote generation.
              </span>
            </div>
          )}
        </div>

        {/* 2. Provider & API Key */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Key className="w-4 h-4 text-[#078A32]" />
              <h3 className="text-sm font-black text-[#061B33]">API Provider & Credentials</h3>
            </div>
            <a
              href="https://openrouter.ai/keys"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-bold text-[#078A32] hover:underline flex items-center gap-1"
            >
              <span>Get OpenRouter API Key</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Provider Select */}
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                AI Provider (Recommended: OpenRouter)
              </label>
              <select
                value={settings.provider}
                onChange={(e) => setSettings({ ...settings, provider: e.target.value as AIProvider })}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold bg-white text-slate-800 focus:border-emerald-500"
              >
                <option value="openrouter">OpenRouter (Unified Gateway for OpenAI, Gemini & Open Models)</option>
                <option value="openai">OpenAI Direct</option>
                <option value="groq">Groq High-Speed API</option>
                <option value="custom">Custom OpenAI-Compatible Endpoint</option>
              </select>
            </div>

            {/* API Key */}
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                API Key
              </label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  placeholder="sk-or-v1-..."
                  value={settings.apiKey}
                  onChange={(e) => {
                    const key = e.target.value.trim();
                    setSettings({ ...settings, apiKey: key });
                    if (key.length > 20) fetchLiveUsage(key, settings.model);
                  }}
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 font-mono text-xs bg-white text-slate-800 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {settings.provider === 'custom' && (
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                Custom API Endpoint URL
              </label>
              <input
                type="text"
                placeholder="https://your-api.com/v1"
                value={settings.customEndpoint || ''}
                onChange={(e) => setSettings({ ...settings, customEndpoint: e.target.value.trim() })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs bg-white text-slate-800"
              />
            </div>
          )}
        </div>

        {/* 3. Model Selection */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#078A32]" />
              <h3 className="text-sm font-black text-[#061B33]">Model Selection & Pricing Limits</h3>
            </div>
            <span className="text-[10px] font-bold bg-emerald-100 text-[#078A32] px-2 py-0.5 rounded-md">
              Reliable Models
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {RECOMMENDED_AI_MODELS.map((m) => {
              const isSelected = settings.model === m.id;
              return (
                <div
                  key={m.id}
                  onClick={() => {
                    setSettings({ ...settings, model: m.id });
                    if (settings.apiKey) fetchLiveUsage(settings.apiKey, m.id);
                  }}
                  className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'border-[#078A32] bg-emerald-50/60 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-xs font-black text-slate-900">{m.name}</span>
                      <span className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                        m.badge === 'RECOMMENDED' 
                          ? 'bg-[#078A32] text-white' 
                          : m.badge === 'FLAGSHIP'
                          ? 'bg-purple-600 text-white'
                          : m.isFree
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-700 text-white'
                      }`}>
                        {m.badge || (m.isFree ? 'FREE' : 'PAID')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">{m.description}</p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                    <span className="font-mono truncate max-w-[170px]">{m.id}</span>
                    <span className="font-semibold text-emerald-800">{m.costPer1k}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Custom Model ID Entry */}
          <div className="pt-2">
            <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
              Or Custom OpenRouter Model ID:
            </label>
            <input
              type="text"
              placeholder="e.g. openai/gpt-4o-mini or anthropic/claude-3.5-sonnet"
              value={settings.model}
              onChange={(e) => {
                const mod = e.target.value.trim();
                setSettings({ ...settings, model: mod });
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs bg-white text-slate-800"
            />
          </div>
        </div>

        {/* Test Result Banner */}
        {testResult && (
          <div
            className={`p-4 rounded-2xl border text-xs flex items-start gap-2.5 ${
              testResult.success
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-[#078A32] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{testResult.message}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <button
            type="submit"
            className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 bg-[#078A32] hover:bg-[#056B27] active:scale-95 text-white font-black py-3.5 px-6 rounded-2xl shadow-lg transition-all cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saveSuccess ? 'Settings Saved Successfully!' : 'Save AI Configuration'}</span>
          </button>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testingModel}
            className="w-full sm:w-auto px-6 py-3.5 bg-slate-900 hover:bg-slate-800 active:scale-95 disabled:opacity-50 text-white font-bold text-xs rounded-2xl shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <Bot className="w-4 h-4 text-emerald-400" />
            <span>{testingModel ? 'Testing AI Model...' : 'Test Connection'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
