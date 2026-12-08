import { NextRequest, NextResponse } from 'next/server';
import { extractTextFromPdfStreamBuffer } from '@/services/ticketBrandingService';

export const dynamic = 'force-dynamic';

interface AIRequestPayload {
  mode: 'flight' | 'hotel' | 'ticket' | 'train' | 'hotel-voucher';
  provider?: string;
  model?: string;
  apiKey?: string;
  customEndpoint?: string;
  imageBase64?: string;
  mimeType?: string;
  extractedPdfText?: string;
  subType?: 'customer' | 'agent';
}

const FLIGHT_SYSTEM_PROMPT = `You are an expert OCR & travel data extraction AI for travel agency Travel BZAR.
You receive screenshots of flight search engines (MakeMyTrip Partner / myPartner, EaseMyTrip, IndiGo agent, etc.) or raw OCR text.
Your job is to extract the exact trip route, exact departure/return dates, exact passenger count, and ALL visible fare option tiers into strictly valid JSON.

CRITICAL EXTRACTION RULES:
1. EXACT DATES: Read the exact departure date (and return date if round-trip) from the top search bar ("DEPART" / "RETURN" box, e.g. "Fri, Feb 5, 2027" -> "05 Feb 2027"). Always include the day, month, and year shown.
2. EXACT PASSENGER COUNT: Read the exact number of travellers from "PASSENGERS & CLASS" (e.g. "3 Travellers, Economy" -> 3, "2 Adults, 1 Child" -> 3). Never default to 1 if a count > 1 is shown.
3. EXTRACT ALL FARE TIERS (SAVER, FLEXI, CORPORATE, etc.): When a flight card is expanded showing multiple fare rows/tiers (such as "SAVER", "Flexi Plus", "Corporate" / "PARTNER EXCLUSIVE RATE", "IndiGo Upfront", etc.), extract EACH tier as a separate entry in the "flights" array!
   - Map "SAVER" / "Value" / "Saver" -> "value"
   - Map "Flexi Plus" / "Flexi" / "Flex" -> "flex"
   - Map "Corporate" / "SME" / "PARTNER EXCLUSIVE RATE" -> "sme"
   - Map "Classic" / "Upfront" -> "classic"
   - Map "Non-Refundable" / "Special" -> "special_non_refundable"
4. PORTAL TOTAL FARE: Portal screenshots show the total fare for ALL passengers combined. Always extract the actual payable "Offer price" (the lower/un-crossed price, e.g. 21301 rather than strikethrough 21333) into BOTH "baseFare" and "offerPrice" WITHOUT dividing by passengerCount.
5. INCLUSIONS PER TIER: Check baggage and "Meal-Complimentary"/"Meal-Chargeable" and "Free seats"/"Seat-Chargeable" accurately for each tier.

JSON schema:
{
  "trip": {
    "tripType": "one-way" | "return",
    "fromCity": string, // e.g. "Mumbai" or "BOM"
    "toCity": string, // e.g. "Durgapur" or "RDP"
    "departDate": string, // e.g. "05 Feb 2027"
    "returnDate": string | null,
    "passengerCount": number, // exact count from header, e.g. 3
    "cabinClass": "Economy" | "Premium Economy" | "Business"
  },
  "flights": [
    {
      "airline": string, // e.g. "IndiGo"
      "flightNumber": string, // e.g. "6E 5241"
      "departureTime": string, // e.g. "17:10"
      "arrivalTime": string, // e.g. "19:40"
      "duration": string, // e.g. "2h 30m"
      "stops": "Non-stop" | "1 Stop" | string,
      "baseFare": number, // actual payable Offer price on portal for all pax, e.g. 21301
      "offerPrice": number, // same payable Offer price, e.g. 21301
      "fareCategory": "value" | "sme" | "flex" | "classic" | "special_non_refundable",
      "cabinBaggage": string, // e.g. "7 Kg"
      "checkInBaggage": string, // e.g. "15 Kg"
      "mealIncluded": boolean,
      "seatIncluded": boolean
    }
  ]
}

Return ONLY the raw JSON object, without backticks or markdown preamble.`;

const HOTEL_SYSTEM_PROMPT = `You are an expert travel agency OCR AI for Travel BZAR.
Extract hotel booking and pricing information from MMT customer app or agent portal screenshots/text into strictly valid JSON.

JSON schema:
{
  "hotelName": string, // e.g. "Welcomhotel by ITC Hotels, Dwarka, New Delhi"
  "starRating": string, // e.g. "5 Star Luxury Hotel"
  "location": string, // e.g. "Sector 10 Dwarka, Delhi"
  "checkInDate": string, // e.g. "11 Nov 2026, Wed"
  "checkInTime": string, // e.g. "3:00 PM"
  "checkOutDate": string, // e.g. "12 Nov 2026, Thu"
  "checkOutTime": string, // e.g. "12:00 PM"
  "nights": number, // e.g. 1
  "guestSummary": string, // e.g. "2 Adults • 1 Room"
  "adultsCount": number, // e.g. 2
  "roomsCount": number, // e.g. 1
  "roomType": string, // e.g. "Deluxe Room Double"
  "mealPlan": string, // e.g. "Room with Breakfast"
  "inclusions": string[], // e.g. ["Room with Breakfast", "20% off on session of Spa"]
  "customerAppPrice": number, // e.g. 6321
  "agentAppPrice": number // e.g. 6003
}

Return ONLY the raw JSON object, without markdown fence or commentary.`;

const TICKET_SYSTEM_PROMPT = `You are an expert airline ticket parser AI for Travel BZAR.
You receive decoded PDF text or e-ticket contents from Indian domestic/international airlines (IndiGo, Air India, Akasa, SpiceJet, etc.).
Extract all itinerary details and passengers into strictly valid JSON.

JSON schema:
{
  "bookingDate": string, // e.g. "20 Aug 2026"
  "tripType": string, // "ONE WAY · DOMESTIC"
  "status": string, // "CONFIRMED"
  "pnr": string, // e.g. "TCN43D"
  "sector": string, // e.g. "IXR → DEL"
  "travelDate": string, // e.g. "25 Aug 2026"
  "travellerCountSummary": string, // e.g. "2 ADT + 1 INF"
  "airline": string, // e.g. "IndiGo"
  "flightNumber": string, // e.g. "6E – 5207"
  "fareTypeAndBaggage": string, // e.g. "ECONOMY · PER ADULT : CHECK-IN 15 KG · CABIN 7 KG"
  "originCode": string, // "IXR"
  "departureTime": string, // "14:50"
  "departureDateFormatted": string,
  "originAirportName": string,
  "originCity": string,
  "destCode": string, // "DEL"
  "arrivalTime": string, // "16:45"
  "arrivalDateFormatted": string,
  "destAirportName": string,
  "destTerminalCity": string,
  "duration": string, // "1 h 55 m"
  "stops": string, // "NON STOP"
  "passengers": [
    {
      "name": string,
      "type": string, // "Adult (M)" | "Adult (F)" | "Child" | "Infant"
      "pnr": string,
      "ticketNo": string,
      "seat": string,
      "ffNo": string
    }
  ],
  "totalFare": string // e.g. "INR 18,900.00"
}

Return ONLY the raw JSON object, without code fence or markdown.`;

const TRAIN_SYSTEM_PROMPT = `You are an expert railway ticket parser AI for Travel BZAR.
You receive decoded text from IRCTC Electronic Reservation Slips (ERS) or booked Indian Railways tickets.
Extract journey, train, passenger, and fare details into strictly valid JSON.

JSON schema:
{
  "pnr": string, // e.g. "2100399633" (10-digit PNR)
  "trainNo": string, // e.g. "22824"
  "trainName": string, // e.g. "BBS TEJAS RAJ" or "TEJAS RAJ EXP"
  "fromStation": string, // e.g. "BOKARO STEEL CITY (BKSC)"
  "toStation": string, // e.g. "BHUBANESWAR (BBS)"
  "dateOfJourney": string, // e.g. "03-Dec-2026"
  "scheduledDeparture": string, // e.g. "07:30"
  "scheduledArrival": string, // e.g. "17:30"
  "travelClass": string, // e.g. "AC 2 TIER (2A)" or "3A"
  "quota": string, // e.g. "GENERAL QUOTA (GN)"
  "distance": string, // e.g. "608 KM"
  "totalFare": string, // Final all-inclusive "Total Fare" with exact decimals and no commas, e.g. "6241.80" or "4500" (do NOT strip decimal point or use base "Ticket Fare" if "Total Fare" is present)
  "passengers": [
    {
      "name": string, // e.g. "SUNIL KUMAR AGAR"
      "age": string, // e.g. "56"
      "gender": string, // e.g. "Male"
      "bookingStatus": string, // e.g. "A2/CNF/44 - UB"
      "currentStatus": string // e.g. "A2/CNF/44 - UB" or "CNF"
    }
  ]
}

Return ONLY the raw JSON object, without code fence or markdown commentary.`;

const HOTEL_VOUCHER_SYSTEM_PROMPT = `You are an expert hotel confirmation voucher parser AI for Travel BZAR.
You receive multi-page text or screenshots of hotel booking vouchers from any platform.
Your job is to extract EVERY SINGLE DETAIL faithfully into strictly valid JSON—including confirmation numbers, hotel name & address, guest names, room details, inclusions, room amenities, remarks, special instructions, check-in instructions, mandatory fees (e.g. gala dinner charges), optional fees (breakfast, shuttle, rollaway bed), ID/couple/pet policies, booking terms & conditions, and categorized hotel amenities.

CRITICAL ACCURACY RULES:
1. STRICTLY NO HALLUCINATION OR RANDOM NAMES: Extract ONLY what is explicitly written in the provided document. If a guest/traveller name, phone, email, or any field is NOT present in the uploaded document, return "" (empty string) or [] (empty array). NEVER invent or copy placeholder names!
2. EXACT HOTEL NAME & ADDRESS: Extract the property's exact name and address (such as from "Hotel Address Details" or "Hotel in <City>"). NEVER confuse the travel agency's name/address ("TRAVEL BZAR", "LAXMI KUNJ", "DHANBAD", "9007210697", "travelbzar@gmail.com") with the hotel's name, address, phone, or email!
3. COMPLETE POLICIES & FEES: Extract every policy point, mandatory fee, optional fee, check-in instruction, and booking term completely.
4. STRIP THIRD-PARTY SUPPLIER BRANDING: Remove supplier URLs or digital signature text ("mytravelagent.online", "travelboutiqueonline.com", "TBO Tek Limited", "Digitally signed by...").

JSON schema:
{
  "bookingStatus": string, // "CONFIRMED" or exact status
  "bookingId": string, // Booking ID or Reference No, or ""
  "confirmationNo": string, // Supplier Confirmation No, or ""
  "hotelConfirmationNo": string, // Hotel Confirmation Number, or ""
  "bookingDate": string, // Booking Date string, or ""
  "hotelName": string, // Exact Hotel/Property Name only
  "starRating": string, // Star rating if stated, or ""
  "hotelAddress": string, // Full Hotel/Property street address (NOT agency address)
  "hotelCity": string, // Hotel city if stated, or ""
  "hotelPhone": string, // Hotel phone ONLY (never 9007210697), or ""
  "hotelEmail": string, // Hotel email(s) ONLY (never travelbzar@gmail.com), or ""
  "leadGuestName": string, // Exact lead/primary guest name ONLY if stated, else ""
  "checkInDate": string, // Exact check-in date, or ""
  "checkInTime": string, // Exact check-in time, or ""
  "checkInWindowEnd": string, // Check-in end window if stated, or ""
  "checkOutDate": string, // Exact check-out date, or ""
  "checkOutTime": string, // Exact check-out time, or ""
  "nights": number, // Number of nights
  "totalAdults": number,
  "totalChildren": number,
  "rooms": [
    {
      "roomNumber": number,
      "roomType": string,
      "adultsCount": number,
      "childrenCount": number,
      "adultNames": string[], // Exact adult guest names if listed, else []
      "childNames": string[], // Exact child guest names if listed, else []
      "mealPlan": string,
      "inclusions": string[],
      "roomSizeOrBed": string,
      "roomAmenities": string[]
    }
  ],
  "specialServiceRequest": string,
  "remarks": string[],
  "idProofPolicy": string[],
  "guestProfilePolicy": string[],
  "petsPolicy": string[],
  "cardsAccepted": string,
  "checkInInstructions": string[],
  "specialInstructions": string[],
  "mandatoryFees": string[],
  "optionalFees": string[],
  "hotelPolicies": string[],
  "bookingTermsAndConditions": string[],
  "hotelAmenities": [
    {
      "category": string,
      "items": string
    }
  ]
}

Return ONLY the raw JSON object, without code fence or markdown commentary.`;

export async function POST(req: NextRequest) {
  try {
    const body: AIRequestPayload = await req.json();
    const {
      mode,
      provider = 'openrouter',
      model = 'nvidia/nemotron-4-340b-instruct:free',
      apiKey,
      customEndpoint = 'https://openrouter.ai/api/v1',
      imageBase64,
      mimeType = 'image/jpeg',
      extractedPdfText,
      subType,
    } = body;

    const key = apiKey || process.env.OPENROUTER_API_KEY || process.env.AI_OCR_API_KEY || '';

    if (!key) {
      return NextResponse.json(
        {
          error:
            'AI API Key is missing. Please configure your OpenRouter / AI API key under "AI OCR Settings".',
        },
        { status: 400 }
      );
    }

    let systemPrompt = FLIGHT_SYSTEM_PROMPT;
    if (mode === 'hotel') systemPrompt = HOTEL_SYSTEM_PROMPT;
    if (mode === 'ticket') systemPrompt = TICKET_SYSTEM_PROMPT;
    if (mode === 'train') systemPrompt = TRAIN_SYSTEM_PROMPT;
    if (mode === 'hotel-voucher') systemPrompt = HOTEL_VOUCHER_SYSTEM_PROMPT;

    // Build user message content: vision multimodal if image is provided, else text
    const userContent: any[] = [];

    if (imageBase64) {
      userContent.push({
        type: 'text',
        text: `Please analyze this uploaded travel screenshot/document (${mode} ${subType || ''}) and extract the complete data structure into JSON according to the schema:`,
      });
      userContent.push({
        type: 'image_url',
        image_url: {
          url: `data:${mimeType};base64,${imageBase64}`,
        },
      });
    }

    if (extractedPdfText) {
      userContent.push({
        type: 'text',
        text: `Here is the decoded textual content of the ticket/document:\n\n${extractedPdfText}\n\nPlease extract all details into the specified JSON schema.`,
      });
    }

    const endpoint =
      provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1/chat/completions'
        : customEndpoint.endsWith('/chat/completions')
        ? customEndpoint
        : `${customEndpoint.replace(/\/+$/, '')}/chat/completions`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
      'HTTP-Referer': 'https://travelbzar.com',
      'X-Title': 'Travel BZAR AI OCR',
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent.length === 1 && typeof userContent[0].text === 'string' ? userContent[0].text : userContent },
        ],
        temperature: 0.1,
        ...(mode === 'hotel-voucher' ? { max_tokens: 4096 } : {}),
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('AI OCR Provider HTTP Error:', res.status, errText);
      return NextResponse.json(
        {
          error: `AI Provider (${model}) returned error ${res.status}: ${errText.slice(0, 300)}`,
        },
        { status: res.status }
      );
    }

    const aiResponse = await res.json();
    const rawContent = aiResponse.choices?.[0]?.message?.content || '';

    // Strip any markdown code fences if model returned them
    const cleanedJson = rawContent
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    try {
      const parsedData = JSON.parse(cleanedJson);
      return NextResponse.json({
        success: true,
        model,
        data: parsedData,
        rawResponse: rawContent,
      });
    } catch (parseErr) {
      console.warn('Could not parse AI raw content as JSON directly:', rawContent);
      // Fallback regex match for { ... }
      const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return NextResponse.json({
          success: true,
          model,
          data: parsed,
          rawResponse: rawContent,
        });
      }
      throw new Error(`AI response was not valid JSON: ${rawContent.slice(0, 200)}`);
    }
  } catch (error: any) {
    console.error('AI OCR processing error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to extract data via AI OCR' },
      { status: 500 }
    );
  }
}
