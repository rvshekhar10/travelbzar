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
} from 'lucide-react';
import {
  AISettings,
  DEFAULT_AI_SETTINGS,
  RECOMMENDED_AI_MODELS,
  AIProvider,
  getStoredAISettings,
  saveStoredAISettings,
} from '@/services/aiSettingsService';

export default function AISettingsPage() {
  const [settings, setSettings] = useState<AISettings>(DEFAULT_AI_SETTINGS);
  const [showApiKey, setShowApiKey] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [testingModel, setTestingModel] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    async function load() {
      const s = await getStoredAISettings();
      setSettings(s);
    }
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveStoredAISettings(settings);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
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
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Failed to connect with selected AI model.',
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
            Empower your Flight, Hotel, and Ticket OCR tools with OpenRouter and recommended free Nemotron models for 100% precise document reading.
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
        </div>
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
              <span>Get Free OpenRouter Key</span>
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
                <option value="openrouter">OpenRouter (Recommended - Hundreds of Models & Free Options)</option>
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
                  onChange={(e) => setSettings({ ...settings, apiKey: e.target.value.trim() })}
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
              <h3 className="text-sm font-black text-[#061B33]">Model Selection (Recommended: Nemotron Free)</h3>
            </div>
            <span className="text-[10px] font-bold bg-emerald-100 text-[#078A32] px-2 py-0.5 rounded-md">
              Zero Cost Models Available
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {RECOMMENDED_AI_MODELS.map((m) => {
              const isSelected = settings.model === m.id;
              return (
                <div
                  key={m.id}
                  onClick={() => setSettings({ ...settings, model: m.id })}
                  className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'border-[#078A32] bg-emerald-50/60 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-xs font-black text-slate-900">{m.name}</span>
                      {m.isFree && (
                        <span className="text-[9px] font-extrabold uppercase bg-emerald-600 text-white px-1.5 py-0.2 rounded">
                          FREE
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">{m.description}</p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-mono truncate max-w-[170px]">{m.id}</span>
                    <span className="font-bold text-slate-600">{m.contextLength}</span>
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
              placeholder="e.g. nvidia/nemotron-4-340b-instruct:free or anthropic/claude-3.5-sonnet"
              value={settings.model}
              onChange={(e) => setSettings({ ...settings, model: e.target.value.trim() })}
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
