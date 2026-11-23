import { db } from '@/lib/firebase/config';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export type AIProvider = 'openrouter' | 'openai' | 'gemini' | 'groq' | 'custom';

export interface AIModelOption {
  id: string;
  name: string;
  provider: AIProvider;
  isFree?: boolean;
  contextLength?: string;
  description: string;
}

export const RECOMMENDED_AI_MODELS: AIModelOption[] = [
  {
    id: 'nvidia/nemotron-4-340b-instruct:free',
    name: 'NVIDIA Nemotron-4 340B (Free)',
    provider: 'openrouter',
    isFree: true,
    contextLength: '128k',
    description: 'High-intelligence reasoning & instruction model by NVIDIA (Free on OpenRouter)',
  },
  {
    id: 'meta-llama/llama-3.2-11b-vision-instruct:free',
    name: 'Meta Llama 3.2 11B Vision (Free)',
    provider: 'openrouter',
    isFree: true,
    contextLength: '128k',
    description: 'High accuracy free vision & OCR parser for screenshots and documents',
  },
  {
    id: 'google/gemini-flash-1.5-exp:free',
    name: 'Google Gemini 1.5 Flash (Free)',
    provider: 'openrouter',
    isFree: true,
    contextLength: '1M',
    description: 'Ultra-fast multimodal vision & deep document parsing (Free on OpenRouter)',
  },
  {
    id: 'qwen/qwen-2.5-vl-72b-instruct:free',
    name: 'Qwen 2.5 VL 72B (Free)',
    provider: 'openrouter',
    isFree: true,
    contextLength: '32k',
    description: 'Specialized vision-language model for tables, fares, and receipts',
  },
  {
    id: 'openai/gpt-4o-mini',
    name: 'OpenAI GPT-4o Mini',
    provider: 'openrouter',
    isFree: false,
    contextLength: '128k',
    description: 'Fast, affordable commercial vision model by OpenAI',
  },
  {
    id: 'google/gemini-2.0-flash-exp:free',
    name: 'Google Gemini 2.0 Flash (Experimental Free)',
    provider: 'openrouter',
    isFree: true,
    contextLength: '1M',
    description: 'Next-generation Gemini with state-of-the-art multimodal extraction',
  },
];

export interface AISettings {
  enabled: boolean; // Master toggle: use AI OCR when enabled, fall back to Tesseract when disabled
  provider: AIProvider;
  apiKey: string; // OpenRouter or provider API key
  model: string; // Selected model ID
  customEndpoint?: string; // Optional custom OpenAI-compatible endpoint
  temperature: number; // 0.1 for high precision OCR extraction
}

export const DEFAULT_AI_SETTINGS: AISettings = {
  enabled: true,
  provider: 'openrouter',
  apiKey: '',
  model: 'nvidia/nemotron-4-340b-instruct:free',
  customEndpoint: 'https://openrouter.ai/api/v1',
  temperature: 0.1,
};

const STORAGE_KEY = 'travelbzar_ai_ocr_settings_v1';
const FIRESTORE_DOC_PATH = 'system_settings/ai_ocr_config';

/**
 * Loads stored AI OCR settings from local storage or Firestore
 */
export async function getStoredAISettings(): Promise<AISettings> {
  if (typeof window !== 'undefined') {
    try {
      const local = localStorage.getItem(STORAGE_KEY);
      if (local) {
        return { ...DEFAULT_AI_SETTINGS, ...JSON.parse(local) };
      }
    } catch (e) {
      console.warn('Could not read AI settings from localStorage:', e);
    }
  }

  // Fallback to Firestore for persistent shared agency config
  try {
    if (db) {
      const snap = await getDoc(doc(db, FIRESTORE_DOC_PATH));
      if (snap.exists()) {
        const firestoreData = snap.data() as Partial<AISettings>;
        return { ...DEFAULT_AI_SETTINGS, ...firestoreData };
      }
    }
  } catch (err) {
    console.warn('Could not read AI settings from Firestore:', err);
  }

  return DEFAULT_AI_SETTINGS;
}

/**
 * Saves AI OCR settings to localStorage and Firestore
 */
export async function saveStoredAISettings(settings: AISettings): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (e) {
      console.warn('Could not write AI settings to localStorage:', e);
    }
  }

  try {
    if (db) {
      await setDoc(doc(db, FIRESTORE_DOC_PATH), settings, { merge: true });
    }
  } catch (err) {
    console.warn('Could not write AI settings to Firestore:', err);
  }
}
