import { getStoredAISettings } from './aiSettingsService';
import { extractFlightDataFromImageFile, OcrParseResult } from './ocrFlightService';
import { fuseDualHotelData } from './ocrHotelService';
import { HotelBookingDetails } from './hotelQuoteService';
import { TicketSummaryInsight, parsePdfTicketInsights, extractTextFromPdfStreamBuffer } from './ticketBrandingService';

/**
 * Converts a File object to base64 data string
 */
export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result as string;
      const base64 = res.split(',')[1] || res;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Intelligent AI Flight OCR caller:
 * If AI is enabled and configured, calls /api/ai-ocr with multimodal screenshot vision.
 * Falls back transparently to sharp + tesseract if AI is off or fails.
 */
export async function extractFlightDataWithAI(
  file: File,
  useAIPower: boolean,
  onProgress?: (progress: number, status: string) => void
): Promise<OcrParseResult> {
  if (useAIPower) {
    try {
      const aiSettings = await getStoredAISettings();
      if (aiSettings.apiKey) {
        onProgress?.(30, `Analyzing with AI (${aiSettings.model.split('/')[1] || aiSettings.model})...`);
        const base64 = await fileToBase64(file);

        const res = await fetch('/api/ai-ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'flight',
            provider: aiSettings.provider,
            model: aiSettings.model,
            apiKey: aiSettings.apiKey,
            customEndpoint: aiSettings.customEndpoint,
            imageBase64: base64,
            mimeType: file.type || 'image/jpeg',
          }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data?.trip && json.data?.flights) {
            onProgress?.(100, 'AI Vision extraction complete!');
            return {
              trip: json.data.trip,
              flights: json.data.flights,
              rawText: json.rawResponse || JSON.stringify(json.data),
            };
          }
        } else {
          const err = await res.json().catch(() => ({}));
          console.warn('AI OCR returned error, using fallback:', err);
        }
      }
    } catch (aiErr) {
      console.warn('AI Flight OCR failed, falling back to standard OCR:', aiErr);
    }
  }

  // Fallback to standard OCR
  onProgress?.(50, 'Extracting rates via standard OCR...');
  return extractFlightDataFromImageFile(file, onProgress);
}

/**
 * Intelligent AI Hotel OCR caller:
 * Multimodal vision analysis for MMT customer or agent rate cards.
 */
export async function extractHotelDataWithAI(
  file: File,
  type: 'customer' | 'agent',
  useAIPower: boolean,
  onProgress?: (status: string) => void
): Promise<{ text: string; data: Partial<HotelBookingDetails> }> {
  if (useAIPower) {
    try {
      const aiSettings = await getStoredAISettings();
      if (aiSettings.apiKey) {
        onProgress?.(`AI Vision scanning ${type} rates...`);
        const base64 = await fileToBase64(file);

        const res = await fetch('/api/ai-ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'hotel',
            subType: type,
            provider: aiSettings.provider,
            model: aiSettings.model,
            apiKey: aiSettings.apiKey,
            customEndpoint: aiSettings.customEndpoint,
            imageBase64: base64,
            mimeType: file.type || 'image/jpeg',
          }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            return {
              text: json.rawResponse || JSON.stringify(json.data),
              data: json.data,
            };
          }
        }
      }
    } catch (aiErr) {
      console.warn('AI Hotel OCR failed, falling back to standard OCR:', aiErr);
    }
  }

  // Fallback to server/tesseract OCR
  const formData = new FormData();
  formData.append('image', file);

  const res = await fetch('/api/ocr-flight', {
    method: 'POST',
    body: formData,
  });

  const data = await res.json();
  const rawText = data.rawText || '';

  if (type === 'customer') {
    return { text: rawText, data: fuseDualHotelData(rawText, '') };
  } else {
    return {
      text: rawText,
      data: {
        agentAppPrice: fuseDualHotelData('', rawText).agentAppPrice,
        hotelName: fuseDualHotelData('', rawText).hotelName,
      },
    };
  }
}

/**
 * Intelligent AI PDF Ticket Parser:
 * Decompresses PDF streams and passes the contents to AI for 100% accurate PNR & passenger table extraction.
 */
export async function extractTicketInsightsWithAI(
  pdfBuffer: ArrayBuffer,
  useAIPower: boolean
): Promise<TicketSummaryInsight> {
  const extractedText = extractTextFromPdfStreamBuffer(pdfBuffer);

  if (useAIPower) {
    try {
      const aiSettings = await getStoredAISettings();
      if (aiSettings.apiKey) {
        const res = await fetch('/api/ai-ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'ticket',
            provider: aiSettings.provider,
            model: aiSettings.model,
            apiKey: aiSettings.apiKey,
            customEndpoint: aiSettings.customEndpoint,
            extractedPdfText: extractedText.slice(0, 8000), // pass relevant ticket stream text
          }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data?.pnr && json.data?.passengers) {
            return {
              ...json.data,
              importantInfoNotes: json.data.importantInfoNotes || [
                'Web check-in opens 48 hours prior to domestic flight departure.',
                'A valid government-issued photo ID is mandatory at airport security and boarding gates.',
                'Check-in baggage allowance: 15 Kg per adult passenger (Cabin: 7 Kg).',
                'Boarding gates close strictly 25 minutes before scheduled flight departure.',
              ],
              platformServiceFees: 'INR 0.00',
              fareCurrencyNote: 'Inclusive of all taxes and service charges. Amount in Indian Rupees.',
            };
          }
        }
      }
    } catch (aiErr) {
      console.warn('AI Ticket parsing failed, running regex fallback:', aiErr);
    }
  }

  // Regex fallback
  return parsePdfTicketInsights(pdfBuffer);
}
