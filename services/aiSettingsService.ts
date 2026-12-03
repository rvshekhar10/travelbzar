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
  badge?: string;
  costPer1k?: string;
}

export const RECOMMENDED_AI_MODELS: AIModelOption[] = [
  {
    id: 'openai/gpt-4o-mini',
    name: 'OpenAI GPT-4o Mini (Most Reliable & Affordable)',
    provider: 'openrouter',
    isFree: false,
    badge: 'RECOMMENDED',
    costPer1k: '~$0.00015 / 1K tokens (Pennies per 100 quotes)',
    contextLength: '128k',
    description: 'Fastest, most accurate vision and table parsing model for screenshots & PDF tickets. 100% reliable rate limit.',
  },
  {
    id: 'google/gemini-2.0-flash-exp:free',
    name: 'Google Gemini 2.0 Flash (Free)',
    provider: 'openrouter',
    isFree: true,
    badge: 'FREE VISION',
    costPer1k: '$0.00 (Free)',
    contextLength: '1M',
    description: 'Google next-gen multimodal vision. High accuracy reading flight screenshots & receipts when available.',
  },
  {
    id: 'meta-llama/llama-3.2-11b-vision-instruct:free',
    name: 'Meta Llama 3.2 11B Vision (Free)',
    provider: 'openrouter',
    isFree: true,
    badge: 'FREE TIER',
    costPer1k: '$0.00 (Free)',
    contextLength: '128k',
    description: 'Meta open vision model. Good for general image text capture, subject to OpenRouter free tier queue.',
  },
  {
    id: 'nvidia/nemotron-4-340b-instruct:free',
    name: 'NVIDIA Nemotron-4 340B (Free Text Only)',
    provider: 'openrouter',
    isFree: true,
    badge: 'TEXT ONLY',
    costPer1k: '$0.00 (Free)',
    contextLength: '128k',
    description: 'NVIDIA 340B reasoning model. Note: Supports text only (great for IRCTC PDF stream text, not image screenshots).',
  },
  {
    id: 'qwen/qwen-2.5-vl-72b-instruct:free',
    name: 'Qwen 2.5 VL 72B (Free)',
    provider: 'openrouter',
    isFree: true,
    badge: 'FREE VISION',
    costPer1k: '$0.00 (Free)',
    contextLength: '32k',
    description: 'Specialized for reading tables, ticket fares, and flight matrices without charge.',
  },
  {
    id: 'openai/gpt-4o',
    name: 'OpenAI GPT-4o (Premium Flagship)',
    provider: 'openrouter',
    isFree: false,
    badge: 'FLAGSHIP',
    costPer1k: '~$0.005 / 1K tokens',
    contextLength: '128k',
    description: 'OpenAI flagship multimodal intelligence for the most complex handwritten or blurry travel documents.',
  },
];

export interface AISettings {
  enabled: boolean; // Master toggle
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
  model: 'openai/gpt-4o-mini',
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
