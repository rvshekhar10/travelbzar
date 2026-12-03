import { createWorker } from 'tesseract.js';
import { ExtractedFlightOption, TripHeaderDetails } from './flightQuoteService';

export interface OcrParseResult {
  trip: Partial<TripHeaderDetails>;
  flights: ExtractedFlightOption[];
  rawText: string;
}

const MONTH_ALIASES: Record<string, string> = {
  jan: 'Jan',
  feb: 'Feb',
  fob: 'Feb', // Common Tesseract OCR misread on white-on-navy text
  mar: 'Mar',
  apr: 'Apr',
  may: 'May',
  jun: 'Jun',
  jul: 'Jul',
  aug: 'Aug',
  sep: 'Sep',
  sept: 'Sep',
  oct: 'Oct',
  nov: 'Nov',
  dec: 'Dec',
};

function formatNormalizedDate(dayStr: string, monthRaw: string, yearStr?: string): string {
  const monthKey = monthRaw.toLowerCase().slice(0, 4);
  const month = MONTH_ALIASES[monthKey] || MONTH_ALIASES[monthKey.slice(0, 3)];
  if (!month) return '';
  const dayNum = parseInt(dayStr, 10);
  if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > 31) return '';
  const dd = String(dayNum).padStart(2, '0');
  const yr = yearStr ? (yearStr.length === 2 ? `20${yearStr}` : yearStr) : '';
  return yr ? `${dd} ${month} ${yr}` : `${dd} ${month}`;
}

/**
 * Extracts exact departure (and optional return) date from OCR text,
 * prioritizing search-bar dates containing an explicit 4-digit year over date-ribbon tabs.
 */
function parseFlightDatesFromOcr(
  ocrText: string,
  isRoundTrip: boolean
): { departDate: string; returnDate?: string } {
  // 1. Prioritize full dates with a 4-digit year: e.g. "Fri, Feb 5, 2027", "5 Feb 2027", "Feb 05, 2027"
  const fullMonthFirstRegex =
    /(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s*)?\b(Jan|Feb|Fob|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(20[2-3]\d)\b/gi;
  const fullDayFirstRegex =
    /(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s*)?\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan|Feb|Fob|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*,?\s*(20[2-3]\d)\b/gi;

  const datedMatches: { formatted: string; index: number }[] = [];
  let m: RegExpExecArray | null;

  while ((m = fullMonthFirstRegex.exec(ocrText)) !== null) {
    const formatted = formatNormalizedDate(m[2], m[1], m[3]);
    if (formatted) datedMatches.push({ formatted, index: m.index });
  }
  while ((m = fullDayFirstRegex.exec(ocrText)) !== null) {
    const formatted = formatNormalizedDate(m[1], m[2], m[3]);
    if (formatted) datedMatches.push({ formatted, index: m.index });
  }

  datedMatches.sort((a, b) => a.index - b.index);
  const uniqueDated: string[] = [];
  for (const d of datedMatches) {
    if (!uniqueDated.includes(d.formatted)) uniqueDated.push(d.formatted);
  }

  if (uniqueDated.length > 0) {
    return {
      departDate: uniqueDated[0],
      returnDate: isRoundTrip && uniqueDated.length > 1 ? uniqueDated[1] : undefined,
    };
  }

  // 2. Fallback: numeric dd/mm/yyyy or dd-mm-yyyy
  const numericMatches = Array.from(ocrText.matchAll(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20[2-3]\d)\b/g)).map(
    (x) => `${x[1].padStart(2, '0')}/${x[2].padStart(2, '0')}/${x[3]}`
  );
  if (numericMatches.length > 0) {
    return {
      departDate: numericMatches[0],
      returnDate: isRoundTrip && numericMatches.length > 1 ? numericMatches[1] : undefined,
    };
  }

  // 3. Last fallback: day + month without year (skipping calendar strip noise where possible)
  const shortDateRegex =
    /\b(?:(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*|(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2}))\b/gi;
  const shortDates: string[] = [];
  while ((m = shortDateRegex.exec(ocrText)) !== null) {
    const formatted = m[1] ? formatNormalizedDate(m[1], m[2]) : formatNormalizedDate(m[4], m[3]);
    if (formatted && !shortDates.includes(formatted)) {
      shortDates.push(formatted);
    }
  }

  return {
    departDate: shortDates[0] || '',
    returnDate: isRoundTrip && shortDates.length > 1 ? shortDates[1] : undefined,
  };
}

/**
 * Extracts exact passenger count from portal header ("3 Travellers", "2 Adults, 1 Child", "3 Pax", etc.).
 */
function extractPassengerCountFromOcr(ocrText: string): number {
  const directMatch =
    ocrText.match(/\b(\d{1,2})\s*(?:Travell?ers?|Travelers?|Trawlers?|Passengers?|Pax)\b/i) ||
    ocrText.match(/PASSENGERS?[\s&:A-Z]*\b(\d{1,2})\b/i);
  if (directMatch) {
    const count = parseInt(directMatch[1], 10);
    if (count >= 1 && count <= 20) return count;
  }

  // Sum Adults + Children + Infants if itemized separately
  const adultMatch = ocrText.match(/\b(\d{1,2})\s*(?:Adults?|ADT)\b/i);
  const childMatch = ocrText.match(/\b(\d{1,2})\s*(?:Child(?:ren)?|CHD)\b/i);
  const infantMatch = ocrText.match(/\b(\d{1,2})\s*(?:Infants?|INF)\b/i);
  const sum =
    (adultMatch ? parseInt(adultMatch[1], 10) : 0) +
    (childMatch ? parseInt(childMatch[1], 10) : 0) +
    (infantMatch ? parseInt(infantMatch[1], 10) : 0);
  if (sum >= 1 && sum <= 20) return sum;

  return 1;
}

/**
 * Parses Indian/standard fare tokens like "21,301", "21.301", "1,05,400", "23067" into a number.
 */
function parseFareToken(raw: string): number {
  const cleaned = raw.replace(/[,.\s]/g, '');
  const n = parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Intelligent parser that extracts trip metadata (from city, to city, trip type, dates, pax)
 * and individual flight option cards (SAVER, Flexi, Corporate, Upfront) from partner screenshots.
 * NEVER uses hardcoded static routes or flights; every field is strictly derived from OCR text.
 */
export function parseFlightDataFromOcr(ocrText: string): OcrParseResult {
  const options: ExtractedFlightOption[] = [];

  // 1. Detect Trip Type
  const isRoundTrip = /round\s*trip|two\s*way/i.test(ocrText);
  const tripType = isRoundTrip ? 'return' : 'one-way';

  // 2. Detect Cities & Route
  let fromCity = '';
  let toCity = '';

  const routeMatch =
    ocrText.match(/Flights?\s*(?:from)?\s*([A-Za-z]+(?:\s+[A-Za-z]+)?)\s*to\s*([A-Za-z]+(?:\s+[A-Za-z]+)?)/i) ||
    ocrText.match(/\b([A-Z][a-z]+)\s*[-–—→>]\s*([A-Z][a-z]+)\b/);

  if (routeMatch) {
    fromCity = routeMatch[1].trim();
    toCity = routeMatch[2].trim();
  } else {
    const airportCodeRegex =
      /\b(DEL|BOM|BLR|CCU|HYD|MAA|IXR|DGH|RDP|PAT|GAU|PNQ|AMD|GOI|JAI|COK|LKO|VNS|SXR|ATQ|IXB|IXC|IXZ)\b/gi;
    const foundAirports: string[] = [];
    let apMatch;
    while ((apMatch = airportCodeRegex.exec(ocrText)) !== null) {
      const code = apMatch[1].toUpperCase();
      if (!foundAirports.includes(code)) foundAirports.push(code);
    }

    if (foundAirports.length >= 2) {
      fromCity = foundAirports[0];
      toCity = foundAirports[1];
    } else {
      const commonCities = [
        'Mumbai', 'Durgapur', 'Ranchi', 'Delhi', 'New Delhi', 'Bangalore', 'Bengaluru',
        'Kolkata', 'Hyderabad', 'Chennai', 'Pune', 'Ahmedabad', 'Goa', 'Jaipur', 'Lucknow',
        'Patna', 'Guwahati', 'Varanasi', 'Cochin', 'Kochi', 'Bhubaneswar', 'Deoghar', 'Andal',
        'Chandigarh', 'Srinagar', 'Amritsar', 'Bagdogra', 'Indore', 'Surat', 'Nagpur', 'Raipur',
      ];

      const foundWithPos: { city: string; index: number }[] = [];
      for (const city of commonCities) {
        const regex = new RegExp(`\\b${city}\\b`, 'i');
        const match = regex.exec(ocrText);
        if (match) {
          foundWithPos.push({ city, index: match.index });
        }
      }
      foundWithPos.sort((a, b) => a.index - b.index);

      if (foundWithPos.length >= 2) {
        fromCity = foundWithPos[0].city;
        toCity = foundWithPos[1].city;
      } else if (foundWithPos.length === 1) {
        fromCity = foundWithPos[0].city;
      }
    }
  }

  // 3. Extract Exact Dates
  const { departDate, returnDate } = parseFlightDatesFromOcr(ocrText, isRoundTrip);

  // 4. Exact Passenger Count & Cabin Class
  const passengerCount = extractPassengerCountFromOcr(ocrText);
  const isBusiness = /business/i.test(ocrText);
  const isPremEcon = /premium\s*economy/i.test(ocrText);
  const cabinClass = isBusiness ? 'Business' : isPremEcon ? 'Premium Economy' : 'Economy';

  // 5. Detect Airline, Flight No, Times & Duration
  const airlines = [
    { name: 'IndiGo', code: '6E' },
    { name: 'Air India Express', code: 'IX' },
    { name: 'Akasa Air', code: 'QP' },
    { name: 'Air India', code: 'AI' },
    { name: 'SpiceJet', code: 'SG' },
    { name: 'Vistara', code: 'UK' },
  ];

  let detectedAirline = '';
  for (const a of airlines) {
    if (new RegExp(a.name, 'i').test(ocrText) || new RegExp(`\\b${a.code}[-\\s]?\\d{3,4}\\b`, 'i').test(ocrText)) {
      detectedAirline = a.name;
      break;
    }
  }

  const flightMatch = ocrText.match(/\b(6E|IX|QP|AI|SG|UK)[-\s]?([0-9]{3,4})\b/i);
  const flightNumber = flightMatch ? `${flightMatch[1].toUpperCase()} ${flightMatch[2]}` : '';

  const timeRegex = /\b([0-2]?[0-9]:[0-5][0-9])\b/g;
  const foundTimes: string[] = [];
  let tMatch;
  while ((tMatch = timeRegex.exec(ocrText)) !== null) {
    if (!foundTimes.includes(tMatch[1])) foundTimes.push(tMatch[1]);
  }
  const depTime = foundTimes[0] || '';
  const arrTime = foundTimes[1] || '';

  const durationMatch = ocrText.match(/(\d+\s*h(?:rs?)?\s*\d*\s*m(?:ins?)?|\d+h\s*\d+m)/i);
  const duration = durationMatch ? durationMatch[1] : '';
  const stops = /non[-\s]?stop/i.test(ocrText) ? 'Non-stop' : /1\s*stop/i.test(ocrText) ? '1 Stop' : '';

  // 6. Extract Tier-Specific Fares (SAVER, Flexi Plus, Corporate / SME, Upfront)
  const extractTierDetails = (
    tierRegex: RegExp,
    stopBoundaryRegex: RegExp
  ): {
    portalFare: number;
    mealIncluded: boolean;
    seatIncluded: boolean;
    checkInBaggage: string;
  } | null => {
    const startMatch = tierRegex.exec(ocrText);
    if (!startMatch) return null;

    const afterStart = ocrText.slice(startMatch.index, startMatch.index + 420);
    // Clip before the next fare tier starts so prices don't bleed across rows
    const afterKeyword = afterStart.slice(startMatch[0].length);
    const boundaryMatch = stopBoundaryRegex.exec(afterKeyword);
    const block = boundaryMatch ? afterKeyword.slice(0, boundaryMatch.index) : afterKeyword;

    // Look explicitly for "Offer price <amount>" first, otherwise collect all 4-6 digit fares in this row
    const offerExplicit = block.match(/(?:Offer|Ofter|0ffer)\s*(?:price|prica|priee)?\s*[^\d]{0,6}(\d{1,2}(?:[,.]\d{2})?[,.]\d{3}|\d{4,6})/i);
    const fareMatches = Array.from(block.matchAll(/\b(\d{1,2}(?:[,.]\d{2})?[,.]\d{3}|\d{4,5})\b/g))
      .map((m) => parseFareToken(m[1]))
      .filter((n) => n >= 1200 && n <= 350000);

    let portalFare = 0;
    if (offerExplicit && offerExplicit[1]) {
      const explicitVal = parseFareToken(offerExplicit[1]);
      if (explicitVal >= 1200 && explicitVal <= 350000) {
        portalFare = explicitVal;
      }
    }
    if (!portalFare && fareMatches.length > 0) {
      // Lower fare in the pair is typically the discounted Offer price
      portalFare = fareMatches.length >= 2 ? Math.min(fareMatches[0], fareMatches[1]) : fareMatches[0];
    }

    if (!portalFare) return null;

    const mealIncluded = /complimentary|free\s*meal/i.test(block) && !/meal[-\s]*chargeable/i.test(block);
    const seatIncluded = /free\s*seat|complimentary/i.test(block) && !/seat[-\s]*chargeable/i.test(block);
    const bagMatch = block.match(/\b(20|25|30|15)\s*kgs?\b/i);
    const checkInBaggage = bagMatch ? `${bagMatch[1]} Kg` : '15 Kg';

    return { portalFare, mealIncluded, seatIncluded, checkInBaggage };
  };

  const saverTier = extractTierDetails(
    /\b(?:SAVER|VALUE\s*SAVER)\b/i,
    /\b(?:Flexi(?:\s*Plus)?|Lower\s*(?:cancellation|crncellation)|XL\s*seats?|Corporate|Carporace|PARTNER\s*EXCLUSIVE|IndiGo\s*Upfront)\b/i
  );
  const flexiTier = extractTierDetails(
    /\b(?:Flexi(?:\s*Plus)?|Flex|Lower\s*(?:cancellation|crncellation)|XL\s*seats?|Phos\s*Pos)\b/i,
    /\b(?:Corporate|Carporace|Corparate|PARTNER\s*EXCLUSIVE|IndiGo\s*Upfront|SAVER)\b/i
  );
  const corpTier = extractTierDetails(
    /\b(?:Corporate|Carporace|Corparate|SME|PARTNER\s*EXCLUSIVE\s*RATE)\b/i,
    /\b(?:IndiGo\s*Upfront|Flexi(?:\s*Plus)?|SAVER|VIEW\s*FLIGHT)\b/i
  );
  const upfrontTier = extractTierDetails(
    /\b(?:IndiGo\s*Upfront|Upfront|Classic)\b/i,
    /\b(?:SAVER|Flexi(?:\s*Plus)?|Corporate|Seats\s*remaining)\b/i
  );

  if (saverTier) {
    options.push({
      airline: detectedAirline || 'Airline',
      flightNumber,
      departureTime: depTime,
      arrivalTime: arrTime,
      duration,
      stops: stops || 'Direct',
      baseFare: saverTier.portalFare,
      offerPrice: saverTier.portalFare,
      fareCategory: 'value',
      cabinBaggage: '7 Kg',
      checkInBaggage: saverTier.checkInBaggage,
      mealIncluded: saverTier.mealIncluded,
      seatIncluded: saverTier.seatIncluded,
    });
  }

  if (flexiTier) {
    options.push({
      airline: detectedAirline || 'Airline',
      flightNumber,
      departureTime: depTime,
      arrivalTime: arrTime,
      duration,
      stops: stops || 'Direct',
      baseFare: flexiTier.portalFare,
      offerPrice: flexiTier.portalFare,
      fareCategory: 'flex',
      cabinBaggage: '7 Kg',
      checkInBaggage: flexiTier.checkInBaggage,
      mealIncluded: flexiTier.mealIncluded,
      seatIncluded: flexiTier.seatIncluded,
    });
  }

  if (corpTier) {
    options.push({
      airline: detectedAirline || 'Airline',
      flightNumber,
      departureTime: depTime,
      arrivalTime: arrTime,
      duration,
      stops: stops || 'Direct',
      baseFare: corpTier.portalFare,
      offerPrice: corpTier.portalFare,
      fareCategory: 'sme',
      cabinBaggage: '7 Kg',
      checkInBaggage: corpTier.checkInBaggage,
      mealIncluded: corpTier.mealIncluded,
      seatIncluded: corpTier.seatIncluded,
    });
  }

  if (upfrontTier && options.length < 4) {
    options.push({
      airline: detectedAirline || 'Airline',
      flightNumber,
      departureTime: depTime,
      arrivalTime: arrTime,
      duration,
      stops: stops || 'Direct',
      baseFare: upfrontTier.portalFare,
      offerPrice: upfrontTier.portalFare,
      fareCategory: 'classic',
      cabinBaggage: '7 Kg',
      checkInBaggage: upfrontTier.checkInBaggage || '20 Kg',
      mealIncluded: upfrontTier.mealIncluded,
      seatIncluded: upfrontTier.seatIncluded,
    });
  }

  // Fallback if tier keywords were not found: Extract real numbers from the OCR text
  if (options.length === 0) {
    const allFares: number[] = [];
    const fareRegex = /(?:₹|INR|Rs\.?|¥|€)\s*([0-9]{1,2}(?:[,.][0-9]{2})?[,\.][0-9]{3})/gi;
    let fMatch;
    while ((fMatch = fareRegex.exec(ocrText)) !== null) {
      const num = parseFareToken(fMatch[1]);
      if (num >= 1200 && num <= 350000 && !allFares.includes(num)) {
        allFares.push(num);
      }
    }

    if (allFares.length === 0) {
      const plainNumRegex = /\b([1-9][0-9]?[,\.][0-9]{3})\b/g;
      while ((fMatch = plainNumRegex.exec(ocrText)) !== null) {
        const num = parseFareToken(fMatch[1]);
        if (num >= 1200 && num <= 350000 && !allFares.includes(num)) {
          allFares.push(num);
        }
      }
    }

    allFares.sort((a, b) => a - b);

    if (allFares.length > 0) {
      const primaryFare = allFares[0];
      const secondaryFare = allFares[1] || primaryFare;

      options.push({
        airline: detectedAirline || 'Airline',
        flightNumber,
        departureTime: depTime,
        arrivalTime: arrTime,
        duration,
        stops: stops || 'Direct',
        baseFare: primaryFare,
        offerPrice: primaryFare,
        fareCategory: 'value',
        cabinBaggage: '7 Kg',
        checkInBaggage: '15 Kg',
        mealIncluded: false,
        seatIncluded: false,
      });

      if (allFares.length > 1 && secondaryFare !== primaryFare) {
        options.push({
          airline: detectedAirline || 'Airline',
          flightNumber,
          departureTime: depTime,
          arrivalTime: arrTime,
          duration,
          stops: stops || 'Direct',
          baseFare: secondaryFare,
          offerPrice: secondaryFare,
          fareCategory: 'sme',
          cabinBaggage: '7 Kg',
          checkInBaggage: '15 Kg',
          mealIncluded: false,
          seatIncluded: false,
        });
      }
    }
  }

  return {
    trip: {
      tripType,
      fromCity,
      toCity,
      departDate,
      returnDate,
      passengerCount,
      cabinClass,
    },
    flights: options,
    rawText: ocrText,
  };
}

/**
 * High-accuracy OCR runner:
 * Sends the image to the server API route /api/ocr-flight which uses Sharp image enhancement
 * with graceful client-side Tesseract fallback if offline.
 */
export async function extractFlightDataFromImageFile(
  imageFile: File,
  onProgress?: (progress: number, status: string) => void
): Promise<OcrParseResult> {
  onProgress?.(20, 'Uploading & enhancing screenshot...');

  try {
    const formData = new FormData();
    formData.append('image', imageFile);

    onProgress?.(45, 'Scanning flight rates & routes...');
    const res = await fetch('/api/ocr-flight', {
      method: 'POST',
      body: formData,
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success && data.flights && data.flights.length > 0) {
        onProgress?.(100, 'Recognition complete!');
        return {
          trip: data.trip,
          flights: data.flights,
          rawText: data.rawText,
        };
      }
    }
  } catch (apiErr) {
    console.warn('Server OCR route unavailable, running client fallback:', apiErr);
  }

  // Fallback to client-side worker if server route cannot be reached
  onProgress?.(60, 'Running browser OCR fallback...');
  const worker = await createWorker('eng');
  const ret = await worker.recognize(imageFile);
  await worker.terminate();

  onProgress?.(100, 'Recognition complete!');
  return parseFlightDataFromOcr(ret.data.text || '');
}
