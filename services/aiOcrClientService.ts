import { getStoredAISettings } from './aiSettingsService';
import { extractFlightDataFromImageFile, OcrParseResult } from './ocrFlightService';
import { fuseDualHotelData } from './ocrHotelService';
import { HotelBookingDetails } from './hotelQuoteService';
import { TicketSummaryInsight, parsePdfTicketInsights, extractTextFromPdfStreamBuffer } from './ticketBrandingService';
import { IrctcTicketInsights, normalizeTrainFare, parseIrctcTrainTicketInsights } from './trainTicketService';
import {
  HotelVoucherDetails,
  extractHotelVoucherRawText,
  parseHotelVoucherFromText,
  sanitizeSupplierBranding,
} from './hotelVoucherService';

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

/**
 * Intelligent AI IRCTC Train Ticket Parser:
 * Decompresses IRCTC PDF streams and passes the content to AI (e.g. Nemotron/Gemini/Llama)
 * for high-precision PNR, train name/no, station codes, journey date, passengers, and fare extraction.
 * Transparently falls back to fast JS stream regex parsing if AI is disabled or unavailable.
 */
export async function extractTrainTicketInsightsWithAI(
  pdfBuffer: ArrayBuffer,
  useAIPower: boolean,
  onProgress?: (status: string) => void
): Promise<IrctcTicketInsights> {
  // 1. Fast JS stream regex extraction as foundation
  const baseInsights = await parseIrctcTrainTicketInsights(pdfBuffer);

  if (useAIPower) {
    try {
      const aiSettings = await getStoredAISettings();
      if (aiSettings.apiKey) {
        onProgress?.(`AI Vision extracting train details (${aiSettings.model.split('/')[1] || aiSettings.model})...`);
        const extractedText = baseInsights.rawText || extractTextFromPdfStreamBuffer(pdfBuffer);

        const res = await fetch('/api/ai-ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'train',
            provider: aiSettings.provider,
            model: aiSettings.model,
            apiKey: aiSettings.apiKey,
            customEndpoint: aiSettings.customEndpoint,
            extractedPdfText: extractedText.slice(0, 8000),
          }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            const aiData = json.data;
            return {
              pnr: aiData.pnr || baseInsights.pnr,
              trainNo: aiData.trainNo || baseInsights.trainNo,
              trainName: aiData.trainName || baseInsights.trainName,
              fromStation: aiData.fromStation || baseInsights.fromStation,
              toStation: aiData.toStation || baseInsights.toStation,
              dateOfJourney: aiData.dateOfJourney || baseInsights.dateOfJourney,
              scheduledDeparture: aiData.scheduledDeparture || baseInsights.scheduledDeparture,
              scheduledArrival: aiData.scheduledArrival || baseInsights.scheduledArrival,
              travelClass: aiData.travelClass || baseInsights.travelClass,
              quota: aiData.quota || baseInsights.quota,
              totalFare: normalizeTrainFare(aiData.totalFare) || baseInsights.totalFare,
              passengers: Array.isArray(aiData.passengers) && aiData.passengers.length > 0
                ? aiData.passengers.map((p: any, idx: number) => ({
                    name: p.name || `Passenger ${idx + 1}`,
                    age: p.age ? String(p.age) : undefined,
                    gender: p.gender || undefined,
                    bookingStatus: p.bookingStatus || 'CNF',
                    currentStatus: p.currentStatus || p.bookingStatus || 'CNF',
                  }))
                : baseInsights.passengers,
              rawText: baseInsights.rawText,
            };
          }
        } else {
          console.warn('AI Train OCR returned non-ok status, falling back to JS regex');
        }
      }
    } catch (aiErr) {
      console.warn('AI Train Ticket parsing error, using JS regex fallback:', aiErr);
    }
  }

  return baseInsights;
}

/**
 * Intelligent Hybrid Hotel Voucher Extractor:
 * - For PDFs: extracts full multi-page streams via `extractHotelVoucherRawText` and runs
 *   deterministic JS parsing + optional AI extraction (`mode: 'hotel-voucher'`) to capture
 *   every policy, fee, room detail, guest name, and amenity without losing third-party detail.
 * - For Images/Screenshots: runs AI Vision (if enabled) or server Tesseract OCR + JS parser.
 */
export async function extractHotelVoucherWithAI(
  file: File,
  useAIPower: boolean,
  onProgress?: (status: string) => void
): Promise<{ voucher: HotelVoucherDetails; rawText: string }> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  let rawText = '';

  if (isPdf) {
    onProgress?.('Decoding multi-page PDF voucher streams...');
    const buffer = await file.arrayBuffer();
    rawText = extractHotelVoucherRawText(buffer);
  }

  let baseVoucher = parseHotelVoucherFromText(rawText);

  if (useAIPower) {
    try {
      const aiSettings = await getStoredAISettings();
      if (aiSettings.apiKey) {
        onProgress?.(`AI extracting full voucher & hotel policies (${aiSettings.model.split('/')[1] || aiSettings.model})...`);

        const payload: Record<string, any> = {
          mode: 'hotel-voucher',
          provider: aiSettings.provider,
          model: aiSettings.model,
          apiKey: aiSettings.apiKey,
          customEndpoint: aiSettings.customEndpoint,
        };

        if (isPdf && rawText.trim().length >= 80) {
          payload.extractedPdfText = rawText.slice(0, 18000);
        } else {
          payload.imageBase64 = await fileToBase64(file);
          payload.mimeType = file.type || 'image/jpeg';
        }

        const res = await fetch('/api/ai-ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            const ai = json.data as Partial<HotelVoucherDetails>;
            const pickArr = <T,>(aiArr?: T[], fbArr?: T[]): T[] =>
              Array.isArray(aiArr) && aiArr.length > 0 ? aiArr : fbArr || [];

            const cleanArr = (arr: string[]): string[] =>
              arr.map((s) => sanitizeSupplierBranding(String(s))).filter(Boolean);

            const isFillerValue = (v?: string): boolean => {
              const t = (v || '').trim().toLowerCase();
              return (
                !t ||
                /^(?:n\/?a|na|none|null|undefined|nil|-|--|—|not\s+(?:specified|available|provided|applicable)|unknown|tba|tbd|to\s+be\s+advised|confirmed\s+(?:guest|hotel\s+property)|address\s+confirmed\s+with\s+hotel)$/i.test(
                  t
                )
              );
            };

            const cleanText = (v?: string): string => {
              const s = sanitizeSupplierBranding(String(v || ''));
              return isFillerValue(s) ? '' : s;
            };

            const cleanGuest = (v?: string): string => {
              const s = cleanText(v);
              if (!s) return '';
              if (
                /^(?:guest(?:\s*\d+)?|adult(?:\s*\d+)?|child(?:\s*\d+)?|lead\s+guest|traveller|traveler|customer(?:\s+name)?|passenger(?:\s*\d+)?|mr\.?\s+guest|ms\.?\s+guest)$/i.test(
                  s
                )
              ) {
                return '';
              }
              return s;
            };

            const cleanHotelField = (v?: string): string => {
              const s = cleanText(v);
              if (!s) return '';
              // Guard against AI copying Travel BZAR's own agency details into hotel name/address
              if (/travel\s*bzar|laxmi\s*kunj|rani\s*bandh|dhaiya|dhanbad|9007210697/i.test(s)) {
                return '';
              }
              return s;
            };

            const aiHotelName = cleanHotelField(ai.hotelName);
            const aiHotelAddress = cleanHotelField(ai.hotelAddress);
            const aiLeadGuest = cleanGuest(ai.leadGuestName);

            const merged: HotelVoucherDetails = {
              bookingStatus: cleanText(ai.bookingStatus) || baseVoucher.bookingStatus || 'CONFIRMED',
              bookingId: cleanText(ai.bookingId) || baseVoucher.bookingId,
              confirmationNo: cleanText(ai.confirmationNo) || baseVoucher.confirmationNo,
              hotelConfirmationNo: cleanText(ai.hotelConfirmationNo) || baseVoucher.hotelConfirmationNo,
              bookingDate: cleanText(ai.bookingDate) || baseVoucher.bookingDate,
              hotelName: aiHotelName || baseVoucher.hotelName,
              starRating: cleanText(ai.starRating) || baseVoucher.starRating,
              hotelAddress: aiHotelAddress || baseVoucher.hotelAddress,
              hotelCity: cleanHotelField(ai.hotelCity) || baseVoucher.hotelCity,
              hotelPhone:
                ai.hotelPhone && !ai.hotelPhone.includes('9007210697') && !isFillerValue(ai.hotelPhone)
                  ? ai.hotelPhone.trim()
                  : baseVoucher.hotelPhone,
              hotelEmail:
                ai.hotelEmail && !/travelbzar/i.test(ai.hotelEmail) && !isFillerValue(ai.hotelEmail)
                  ? ai.hotelEmail.trim()
                  : baseVoucher.hotelEmail,
              leadGuestName: aiLeadGuest || baseVoucher.leadGuestName,
              checkInDate: cleanText(ai.checkInDate) || baseVoucher.checkInDate,
              checkInTime: cleanText(ai.checkInTime) || baseVoucher.checkInTime,
              checkInWindowEnd: cleanText(ai.checkInWindowEnd) || baseVoucher.checkInWindowEnd,
              checkOutDate: cleanText(ai.checkOutDate) || baseVoucher.checkOutDate,
              checkOutTime: cleanText(ai.checkOutTime) || baseVoucher.checkOutTime,
              nights: Number(ai.nights) > 0 ? Number(ai.nights) : baseVoucher.nights,
              totalAdults: Number(ai.totalAdults) > 0 ? Number(ai.totalAdults) : baseVoucher.totalAdults,
              totalChildren: Number(ai.totalChildren) >= 0 && ai.totalChildren !== undefined
                ? Number(ai.totalChildren)
                : baseVoucher.totalChildren,
              rooms:
                Array.isArray(ai.rooms) && ai.rooms.length > 0
                  ? ai.rooms.map((r, i) => ({
                      roomNumber: r.roomNumber || i + 1,
                      roomType: cleanText(r.roomType) || baseVoucher.rooms[i]?.roomType || '',
                      adultsCount: Number(r.adultsCount) || baseVoucher.rooms[i]?.adultsCount || 1,
                      childrenCount: Number(r.childrenCount) || 0,
                      adultNames: Array.isArray(r.adultNames)
                        ? r.adultNames.map((n) => cleanGuest(n)).filter(Boolean)
                        : baseVoucher.rooms[i]?.adultNames || [],
                      childNames: Array.isArray(r.childNames)
                        ? r.childNames.map((n) => cleanGuest(n)).filter(Boolean)
                        : baseVoucher.rooms[i]?.childNames || [],
                      mealPlan: cleanText(r.mealPlan) || baseVoucher.rooms[i]?.mealPlan || '',
                      inclusions: cleanArr(pickArr(r.inclusions, baseVoucher.rooms[i]?.inclusions)),
                      roomSizeOrBed: cleanText(r.roomSizeOrBed) || baseVoucher.rooms[i]?.roomSizeOrBed || '',
                      roomAmenities: cleanArr(pickArr(r.roomAmenities, baseVoucher.rooms[i]?.roomAmenities)),
                    }))
                  : baseVoucher.rooms,
              specialServiceRequest: ai.specialServiceRequest || baseVoucher.specialServiceRequest,
              remarks: cleanArr(pickArr(ai.remarks, baseVoucher.remarks)),
              idProofPolicy: cleanArr(pickArr(ai.idProofPolicy, baseVoucher.idProofPolicy)),
              guestProfilePolicy: cleanArr(pickArr(ai.guestProfilePolicy, baseVoucher.guestProfilePolicy)),
              petsPolicy: cleanArr(pickArr(ai.petsPolicy, baseVoucher.petsPolicy)),
              cardsAccepted: ai.cardsAccepted || baseVoucher.cardsAccepted,
              checkInInstructions: cleanArr(pickArr(ai.checkInInstructions, baseVoucher.checkInInstructions)),
              specialInstructions: cleanArr(pickArr(ai.specialInstructions, baseVoucher.specialInstructions)),
              mandatoryFees: cleanArr(pickArr(ai.mandatoryFees, baseVoucher.mandatoryFees)),
              optionalFees: cleanArr(pickArr(ai.optionalFees, baseVoucher.optionalFees)),
              hotelPolicies: cleanArr(pickArr(ai.hotelPolicies, baseVoucher.hotelPolicies)),
              bookingTermsAndConditions: cleanArr(
                pickArr(ai.bookingTermsAndConditions, baseVoucher.bookingTermsAndConditions)
              ),
              hotelAmenities: pickArr(ai.hotelAmenities, baseVoucher.hotelAmenities),
            };

            return {
              voucher: merged,
              rawText: rawText || json.rawResponse || JSON.stringify(ai),
            };
          }
        } else {
          console.warn('AI Hotel Voucher OCR returned non-ok status, using JS parser fallback');
        }
      }
    } catch (aiErr) {
      console.warn('AI Hotel Voucher extraction error, falling back to JS parser:', aiErr);
    }
  }

  // Fallback for image uploads when AI is OFF or failed
  if (!isPdf && !rawText) {
    try {
      onProgress?.('Running standard image OCR on voucher...');
      const formData = new FormData();
      formData.append('image', file);
      const res = await fetch('/api/ocr-flight', { method: 'POST', body: formData });
      if (res.ok) {
        const data = await res.json();
        rawText = data.rawText || '';
        baseVoucher = parseHotelVoucherFromText(rawText);
      }
    } catch (imgErr) {
      console.warn('Image OCR fallback failed:', imgErr);
    }
  }

  return { voucher: baseVoucher, rawText };
}


