import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import zlib from 'zlib';
import {
  TB_PDF_COLORS,
  cleanPdfText,
  loadTravelBzarPdfLogo,
  drawTravelBzarPdfHeader,
  drawTravelBzarPdfFooter,
  drawTriColorAccentBar,
} from './pdfBrandTheme';

export interface PassengerDetail {
  name: string;
  type: string; // e.g. "Adult (F)", "Adult (M)", "Child (M)", "Infant (F)"
  pnr: string;
  ticketNo: string;
  seat: string;
  ffNo: string;
}

export interface TicketSummaryInsight {
  bookingDate: string; // e.g. "20 Aug 2026"
  tripType: string; // "ONE WAY · DOMESTIC"
  status: string; // "CONFIRMED"
  pnr: string;
  sector: string; // "IXR → DEL"
  travelDate: string; // "25 Aug 2026"
  travellerCountSummary: string; // "2 ADT + 1 INF"

  // Flight segment details
  airline: string; // "IndiGo"
  flightNumber: string; // "6E – 5207"
  fareTypeAndBaggage: string; // "ECONOMY · PER ADULT : CHECK-IN 15 KG · CABIN 7 KG"

  // Departure
  originCode: string; // "IXR"
  departureTime: string; // "14:50"
  departureDateFormatted: string; // "Tue, 25 Aug 2026"
  originAirportName: string; // "Birsa Munda Airport"
  originCity: string; // "Ranchi, India"

  // Arrival
  destCode: string; // "DEL"
  arrivalTime: string; // "16:45"
  arrivalDateFormatted: string; // "Tue, 25 Aug 2026"
  destAirportName: string; // "Indira Gandhi International Airport"
  destTerminalCity: string; // "Terminal 3, New Delhi, India"
  duration: string; // "1 h 55 m"
  stops: string; // "NON STOP"

  // Passenger Table
  passengers: PassengerDetail[];

  // Important Info
  importantInfoNotes: string[];

  // Fare Summary
  airlineFareAndTaxes: string; // "INR 18,900.00"
  platformServiceFees: string; // "INR 0.00"
  totalFare: string; // "INR 18,900.00"
  fareCurrencyNote: string; // "Inclusive of all taxes and service charges. Amount in Indian Rupees."
}

/**
 * Extracts all decoded text streams (FlateDecode compressed or uncompressed) from an uploaded PDF.
 * Works natively in Node.js / Next.js without requiring external heavy binary PDF rendering engines.
 */
export function extractTextFromPdfStreamBuffer(pdfBuffer: ArrayBuffer | Uint8Array | Buffer): string {
  const buffer = Buffer.isBuffer(pdfBuffer)
    ? pdfBuffer
    : Buffer.from(pdfBuffer as ArrayBuffer);

  const textChunks: string[] = [];

  // Scan for stream ... endstream blocks
  let pos = 0;
  while ((pos = buffer.indexOf('stream', pos)) !== -1) {
    let start = pos + 6;
    if (buffer[start] === 0x0d && buffer[start + 1] === 0x0a) start += 2;
    else if (buffer[start] === 0x0a || buffer[start] === 0x0d) start += 1;

    const end = buffer.indexOf('endstream', start);
    if (end === -1) break;

    const streamData = buffer.slice(start, end);
    let decompressed: Buffer | null = null;
    try {
      decompressed = zlib.inflateSync(streamData);
    } catch {
      try {
        decompressed = zlib.inflateRawSync(streamData);
      } catch {
        decompressed = streamData;
      }
    }

    if (decompressed) {
      const content = decompressed.toString('latin1');

      // 1. Literal strings in parentheses: (Text) Tj or (Text) ' or (Text) "
      const parenMatches = content.match(/\(([^)]+)\)\s*(?:Tj|'|")/g);
      if (parenMatches) {
        for (const m of parenMatches) {
          const inner = m.match(/\(([^)]+)\)/);
          if (inner && inner[1]) textChunks.push(inner[1]);
        }
      }

      // 2. Hex strings: <48656C6C6F> Tj
      const hexMatches = content.match(/<([0-9A-Fa-f]+)>\s*(?:Tj|'|")/g);
      if (hexMatches) {
        for (const m of hexMatches) {
          const inner = m.match(/<([0-9A-Fa-f]+)>/);
          if (inner && inner[1]) {
            try {
              textChunks.push(Buffer.from(inner[1], 'hex').toString('utf8'));
            } catch {
              // ignore
            }
          }
        }
      }

      // 3. TJ array expressions: [(Hello) 20 (World)] TJ or [<hex> 10 <hex>] TJ
      const tjMatches = content.match(/\[([^\]]+)\]\s*TJ/g);
      if (tjMatches) {
        for (const m of tjMatches) {
          const subParens = m.match(/\(([^)]+)\)/g);
          if (subParens) {
            textChunks.push(subParens.map((p) => p.slice(1, -1)).join(' '));
          }
          const subHex = m.match(/<([0-9A-Fa-f]+)>/g);
          if (subHex) {
            textChunks.push(
              subHex
                .map((h) => {
                  try {
                    return Buffer.from(h.slice(1, -1), 'hex').toString('utf8');
                  } catch {
                    return '';
                  }
                })
                .join(' ')
            );
          }
        }
      }
    }

    pos = end + 9;
  }

  // Also include raw uncompressed ASCII strings in the PDF dictionary outside streams
  const decoder = new TextDecoder('latin1');
  const rawAscii = decoder.decode(buffer);

  return `${textChunks.join('\n')}\n${rawAscii}`;
}

/**
 * Extracts real textual insights from an uploaded flight ticket PDF.
 * Uses real stream decompression + regex to capture exact PNR, dates, route, passengers, and fare.
 */
export async function parsePdfTicketInsights(pdfBuffer: ArrayBuffer): Promise<TicketSummaryInsight> {
  const rawText = extractTextFromPdfStreamBuffer(pdfBuffer);

  // 1. PNR extraction: e.g. "PNR: ABC123" or "Booking Ref: ABC123" or 6-character alphanumeric
  const pnrExplicit =
    rawText.match(/(?:PNR|Booking\s*(?:Ref|Reference|ID|Code)|AIRLINE\s*PNR)[\s:–-]*\b([A-Z0-9]{6})\b/i) ||
    rawText.match(/\b([A-Z][A-Z0-9]{5})\b/);
  const pnr = pnrExplicit ? pnrExplicit[1].toUpperCase() : '';

  // 2. Booking Date & Travel Date
  const dateMatches = [
    ...rawText.matchAll(
      /\b((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s*)?(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(?:\d{4}|\d{2}))\b/gi
    ),
  ].map((m) => m[0].trim());

  const travelDate = dateMatches[0] || '';
  const bookingDate = dateMatches[1] || dateMatches[0] || '';

  // 3. Airline & Flight
  let airline = '';
  if (/Air India Express/i.test(rawText)) airline = 'Air India Express';
  else if (/Akasa/i.test(rawText)) airline = 'Akasa Air';
  else if (/Air India/i.test(rawText)) airline = 'Air India';
  else if (/SpiceJet/i.test(rawText)) airline = 'SpiceJet';
  else if (/Vistara/i.test(rawText)) airline = 'Vistara';
  else if (/IndiGo|6E/i.test(rawText)) airline = 'IndiGo';

  const flightMatch = rawText.match(/\b(6E|IX|QP|AI|SG|UK)[-\s]?([0-9]{3,4})\b/i);
  const flightNumber = flightMatch ? `${flightMatch[1].toUpperCase()} – ${flightMatch[2]}` : '';

  // 4. Sector & Airports
  const airportCodes = rawText.match(/\b(DEL|BOM|BLR|CCU|HYD|MAA|IXR|DGH|RDP|PAT|GAU|PNQ|AMD|GOI|JAI|COK|LKO|VNS|SXR|ATQ|IXB|IXC|IXZ)\b/g) || [];
  const uniqueAirports: string[] = [];
  for (const code of airportCodes) {
    if (!uniqueAirports.includes(code.toUpperCase())) {
      uniqueAirports.push(code.toUpperCase());
    }
  }

  const originCode = uniqueAirports[0] || '';
  const destCode = uniqueAirports[1] || '';
  const sector = originCode && destCode ? `${originCode} → ${destCode}` : originCode || '';

  const airportCityMap: Record<string, { airport: string; city: string; terminal?: string }> = {
    IXR: { airport: 'Birsa Munda Airport', city: 'Ranchi, India' },
    DEL: { airport: 'Indira Gandhi International Airport', city: 'New Delhi, India', terminal: 'Terminal 3' },
    BOM: { airport: 'Chhatrapati Shivaji Maharaj International Airport', city: 'Mumbai, India', terminal: 'Terminal 2' },
    BLR: { airport: 'Kempegowda International Airport', city: 'Bengaluru, India', terminal: 'Terminal 1' },
    CCU: { airport: 'Netaji Subhash Chandra Bose Airport', city: 'Kolkata, India' },
    HYD: { airport: 'Rajiv Gandhi International Airport', city: 'Hyderabad, India' },
    MAA: { airport: 'Chennai International Airport', city: 'Chennai, India' },
    DGH: { airport: 'Deoghar International Airport', city: 'Deoghar, India' },
    RDP: { airport: 'Kazi Nazrul Islam Airport', city: 'Durgapur, India' },
    PAT: { airport: 'Jay Prakash Narayan Airport', city: 'Patna, India' },
  };

  const originAirportName = airportCityMap[originCode]?.airport || (originCode ? `${originCode} Airport` : '');
  const originCity = airportCityMap[originCode]?.city || (originCode ? `${originCode}, India` : '');

  const destAirportName = airportCityMap[destCode]?.airport || (destCode ? `${destCode} Airport` : '');
  const destTerminalCity = airportCityMap[destCode]
    ? `${airportCityMap[destCode].terminal ? `${airportCityMap[destCode].terminal}, ` : ''}${airportCityMap[destCode].city}`
    : destCode ? `${destCode}, India` : '';

  // Times
  const timeRegex = /\b([0-2]?[0-9]:[0-5][0-9])\b/g;
  const foundTimes: string[] = [];
  let tMatch;
  while ((tMatch = timeRegex.exec(rawText)) !== null) {
    if (!foundTimes.includes(tMatch[1])) foundTimes.push(tMatch[1]);
  }
  const departureTime = foundTimes[0] || '';
  const arrivalTime = foundTimes[1] || '';

  const durationMatch = rawText.match(/(\d+\s*h(?:rs?)?\s*\d*\s*m(?:ins?)?|\d+h\s*\d+m)/i);
  const duration = durationMatch ? durationMatch[1] : '';
  const stops = /non[-\s]?stop/i.test(rawText) ? 'NON STOP' : /1\s*stop/i.test(rawText) ? '1 STOP' : 'NON STOP';

  // 5. Passengers parsing
  const passengers: PassengerDetail[] = [];

  // Pattern 1: e.g. "Mr. Rahul Sharma Adult (M)" or "John Doe Adult (M)"
  const knownPassengersRegex = /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\s+(Adult|Child|Infant)\s*\(([MF])\)/gi;
  let pMatch;
  while ((pMatch = knownPassengersRegex.exec(rawText)) !== null) {
    passengers.push({
      name: pMatch[1].trim(),
      type: `${pMatch[2]} (${pMatch[3]})`,
      pnr: pnr,
      ticketNo: pnr,
      seat: '–',
      ffNo: '–',
    });
  }

  // Pattern 2: e.g. "1. Rahul Sharma" or "Passenger: Rahul Sharma"
  if (passengers.length === 0) {
    const nameListRegex = /(?:(?:Mr|Mrs|Ms|Dr)\.?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)|(?:Passenger|Name)[\s:–-]*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+))/gi;
    let nMatch;
    while ((nMatch = nameListRegex.exec(rawText)) !== null) {
      const name = (nMatch[1] || nMatch[2] || '').trim();
      if (name && !passengers.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        passengers.push({
          name,
          type: 'Adult',
          pnr: pnr,
          ticketNo: pnr,
          seat: '–',
          ffNo: '–',
        });
      }
    }
  }

  // Count summary
  const adtCount = passengers.filter((p) => /Adult/i.test(p.type)).length;
  const infCount = passengers.filter((p) => /Infant/i.test(p.type)).length;
  const chdCount = passengers.filter((p) => /Child/i.test(p.type)).length;
  const countsArr: string[] = [];
  if (adtCount > 0) countsArr.push(`${adtCount} ADT`);
  if (chdCount > 0) countsArr.push(`${chdCount} CHD`);
  if (infCount > 0) countsArr.push(`${infCount} INF`);
  const travellerCountSummary = countsArr.length > 0 ? countsArr.join(' + ') : `${passengers.length || 1} ADT`;

  // 6. Precise Total Fare Extraction
  let totalFare = '';
  let airlineFareAndTaxes = '';

  // Strategy A: Explicit Total / Grand Total / Net Amount / Total Paid
  const explicitTotalRegex =
    /(?:TOTAL\s*(?:FARE|AMOUNT)?|GRAND\s*TOTAL|NET\s*AMOUNT|TOTAL\s*PAID|AMOUNT\s*PAID|INVOICE\s*VALUE)[\s:–-]*(?:INR|Rs\.?|₹)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{2})?)/i;
  const explicitMatch = rawText.match(explicitTotalRegex);

  if (explicitMatch && explicitMatch[1]) {
    totalFare = `INR ${explicitMatch[1].trim()}`;
    airlineFareAndTaxes = totalFare;
  } else {
    // Strategy B: Find all currency amounts and identify the final ticket fare
    const allCurrencyMatches = [
      ...rawText.matchAll(/(?:INR|Rs\.?|₹)\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{2})?)/gi),
    ];
    if (allCurrencyMatches.length > 0) {
      const parsedAmounts = allCurrencyMatches
        .map((m) => ({
          raw: m[1].trim(),
          val: parseFloat(m[1].replace(/,/g, '')),
        }))
        .filter((x) => !isNaN(x.val) && x.val >= 500);

      if (parsedAmounts.length > 0) {
        const maxFare = parsedAmounts.reduce((prev, current) => (prev.val >= current.val ? prev : current));
        totalFare = `INR ${maxFare.raw}`;
        airlineFareAndTaxes = totalFare;
      }
    }
  }

  return {
    bookingDate,
    tripType: 'ONE WAY · DOMESTIC',
    status: 'CONFIRMED',
    pnr,
    sector,
    travelDate,
    travellerCountSummary,
    airline: airline || 'IndiGo',
    flightNumber,
    fareTypeAndBaggage: 'ECONOMY · PER ADULT : CHECK-IN 15 KG · CABIN 7 KG',
    originCode,
    departureTime,
    departureDateFormatted: travelDate,
    originAirportName,
    originCity,
    destCode,
    arrivalTime,
    arrivalDateFormatted: travelDate,
    destAirportName,
    destTerminalCity,
    duration,
    stops,
    passengers,
    importantInfoNotes: [
      'Web check-in opens 48 hours prior to domestic flight departure.',
      'A valid government-issued photo ID is mandatory at airport security and boarding gates.',
      'Check-in baggage allowance: 15 Kg per adult passenger (Cabin: 7 Kg).',
      'Boarding gates close strictly 25 minutes before scheduled flight departure.',
    ],
    airlineFareAndTaxes: airlineFareAndTaxes || totalFare,
    platformServiceFees: 'INR 0.00',
    totalFare: totalFare || 'INR 0.00',
    fareCurrencyNote: 'Inclusive of all taxes and service charges. Amount in Indian Rupees.',
  };
}

/**
 * Generates an updated Travel BZAR branded e-ticket PDF using pdf-lib.
 * Includes the actual Travel BZAR logo on a crisp white surface and Blue / Green / Red brand highlights.
 */
export async function generateTravelBzarBrandedPdf(
  originalPdfBuffer: ArrayBuffer,
  ticket: TicketSummaryInsight,
  agencyName: string = 'TRAVEL BZAR',
  agencyPhone: string = '+91 9007210697',
  agencyLocation: string = 'Dhanbad, Jharkhand'
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 Portrait
  const { width, height } = page.getSize();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const logoImage = await loadTravelBzarPdfLogo(doc);
  const left = 36;
  const right = width - 36;
  const contentWidth = right - left;

  const clean = (s: string | undefined): string => cleanPdfText(s);

  // 1. Branded Header with actual Travel BZAR logo on white surface & Blue/Green/Red accent ribbon
  let y = drawTravelBzarPdfHeader({
    page,
    logoImage,
    fontBold,
    fontRegular,
    left,
    right,
    topY: height - 32,
    documentTitle: 'CONFIRMED E-TICKET',
    subtitleText: 'OFFICIAL E-TICKET & TRAVEL ITINERARY',
    agencyName,
    rightBadgeLabel: ticket.pnr ? 'PNR' : 'STATUS',
    rightBadgeValue: ticket.pnr || ticket.status || 'CONFIRMED',
  });

  y -= 16;

  // 2. Flight Segment Card (Blue accent bar, Green Confirmed badge, Red route dot/highlight)
  const segHeight = 96;
  page.drawRectangle({
    x: left,
    y: y - segHeight,
    width: contentWidth,
    height: segHeight,
    color: TB_PDF_COLORS.softBlueBg,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  page.drawRectangle({
    x: left,
    y: y - segHeight,
    width: 4,
    height: segHeight,
    color: TB_PDF_COLORS.brandBlue,
  });

  page.drawText(clean(`${ticket.airline} ${ticket.flightNumber}`.trim() || 'CONFIRMED FLIGHT'), {
    x: left + 16,
    y: y - 22,
    size: 12,
    font: fontBold,
    color: TB_PDF_COLORS.navyDark,
  });

  if (ticket.travelDate) {
    page.drawText(clean(ticket.travelDate), {
      x: left + 16,
      y: y - 34,
      size: 8,
      font: fontBold,
      color: TB_PDF_COLORS.brandBlue,
    });
  }

  // Confirmed Pill (Green)
  const statusStr = clean(ticket.status || 'CONFIRMED');
  const statusW = fontBold.widthOfTextAtSize(statusStr, 8) + 14;
  page.drawRectangle({
    x: right - statusW - 14,
    y: y - 26,
    width: statusW,
    height: 15,
    color: TB_PDF_COLORS.primaryGreen,
  });
  page.drawText(statusStr, {
    x: right - statusW - 7,
    y: y - 21.5,
    size: 8,
    font: fontBold,
    color: TB_PDF_COLORS.pureWhite,
  });

  // Departure & Arrival
  page.drawText(clean(ticket.originCode || 'DEP'), {
    x: left + 16,
    y: y - 56,
    size: 17,
    font: fontBold,
    color: TB_PDF_COLORS.navyDark,
  });
  if (ticket.departureTime) {
    page.drawText(clean(ticket.departureTime), {
      x: left + 16,
      y: y - 70,
      size: 10,
      font: fontBold,
      color: TB_PDF_COLORS.brandBlue,
    });
  }
  if (ticket.originCity) {
    page.drawText(clean(ticket.originCity), {
      x: left + 16,
      y: y - 83,
      size: 8,
      font: fontRegular,
      color: TB_PDF_COLORS.slateMuted,
    });
  }

  // Center Route Connector (Blue line + Green endpoints + Red flight midpoint)
  const midX = left + contentWidth / 2;
  page.drawLine({
    start: { x: midX - 55, y: y - 53 },
    end: { x: midX + 55, y: y - 53 },
    thickness: 1.5,
    color: TB_PDF_COLORS.brandBlue,
  });
  page.drawCircle({ x: midX - 55, y: y - 53, size: 2.8, color: TB_PDF_COLORS.primaryGreen });
  page.drawCircle({ x: midX, y: y - 53, size: 3.5, color: TB_PDF_COLORS.brandRed });
  page.drawCircle({ x: midX + 55, y: y - 53, size: 2.8, color: TB_PDF_COLORS.primaryGreen });

  const stopLabel = clean(ticket.stops || 'NON STOP');
  const stopW = fontBold.widthOfTextAtSize(stopLabel, 7.5);
  page.drawText(stopLabel, {
    x: midX - stopW / 2,
    y: y - 45,
    size: 7.5,
    font: fontBold,
    color: TB_PDF_COLORS.brandRed,
  });

  if (ticket.duration) {
    const durStr = clean(ticket.duration);
    const durW = fontBold.widthOfTextAtSize(durStr, 8);
    page.drawText(durStr, {
      x: midX - durW / 2,
      y: y - 67,
      size: 8,
      font: fontBold,
      color: TB_PDF_COLORS.primaryGreen,
    });
  }

  page.drawText(clean(ticket.destCode || 'ARR'), {
    x: right - 125,
    y: y - 56,
    size: 17,
    font: fontBold,
    color: TB_PDF_COLORS.navyDark,
  });
  if (ticket.arrivalTime) {
    page.drawText(clean(ticket.arrivalTime), {
      x: right - 125,
      y: y - 70,
      size: 10,
      font: fontBold,
      color: TB_PDF_COLORS.brandBlue,
    });
  }
  if (ticket.destTerminalCity) {
    page.drawText(clean(ticket.destTerminalCity), {
      x: right - 125,
      y: y - 83,
      size: 8,
      font: fontRegular,
      color: TB_PDF_COLORS.slateMuted,
    });
  }

  y -= segHeight + 20;

  // 3. Passenger Table (Brand Blue Header)
  page.drawText('PASSENGER DETAILS', {
    x: left,
    y: y,
    size: 9.5,
    font: fontBold,
    color: TB_PDF_COLORS.brandBlue,
  });
  y -= 12;

  page.drawRectangle({
    x: left,
    y: y - 20,
    width: contentWidth,
    height: 20,
    color: TB_PDF_COLORS.brandBlue,
  });
  page.drawText('Name', { x: left + 10, y: y - 13, size: 8, font: fontBold, color: TB_PDF_COLORS.pureWhite });
  page.drawText('Category', { x: 250, y: y - 13, size: 8, font: fontBold, color: TB_PDF_COLORS.pureWhite });
  page.drawText('Seat', { x: 370, y: y - 13, size: 8, font: fontBold, color: TB_PDF_COLORS.pureWhite });
  page.drawText('PNR', { x: 470, y: y - 13, size: 8, font: fontBold, color: TB_PDF_COLORS.pureWhite });
  y -= 21;

  for (let i = 0; i < ticket.passengers.length; i++) {
    const pax = ticket.passengers[i];
    page.drawRectangle({
      x: left,
      y: y - 19,
      width: contentWidth,
      height: 19,
      color: i % 2 === 0 ? TB_PDF_COLORS.pureWhite : TB_PDF_COLORS.cardBg,
      borderColor: TB_PDF_COLORS.slateLightBorder,
      borderWidth: 0.5,
    });
    page.drawText(clean(pax.name), { x: left + 10, y: y - 13, size: 8, font: fontBold, color: TB_PDF_COLORS.slateDark });
    page.drawText(clean(pax.type), { x: 250, y: y - 13, size: 8, font: fontRegular, color: TB_PDF_COLORS.slateMuted });
    page.drawText(clean(pax.seat), { x: 370, y: y - 13, size: 8, font: fontBold, color: TB_PDF_COLORS.primaryGreen });
    page.drawText(clean(pax.pnr), { x: 470, y: y - 13, size: 8, font: fontBold, color: TB_PDF_COLORS.brandBlue });
    y -= 20;
  }

  y -= 18;

  // 4. Fare Details (Soft Green Highlight Card)
  page.drawText('FARE BREAKDOWN', {
    x: left,
    y: y,
    size: 9.5,
    font: fontBold,
    color: TB_PDF_COLORS.brandBlue,
  });
  y -= 12;

  page.drawRectangle({
    x: left,
    y: y - 48,
    width: contentWidth,
    height: 48,
    color: TB_PDF_COLORS.softGreenBg,
    borderColor: TB_PDF_COLORS.primaryGreen,
    borderWidth: 1,
  });
  page.drawText('Total Paid Fare:', { x: left + 14, y: y - 24, size: 10, font: fontBold, color: TB_PDF_COLORS.navyDark });
  const fareStr = clean(ticket.totalFare || 'CONFIRMED');
  const fareW = fontBold.widthOfTextAtSize(fareStr, 13);
  page.drawText(fareStr, { x: right - fareW - 14, y: y - 24, size: 13, font: fontBold, color: TB_PDF_COLORS.primaryGreen });
  page.drawText(clean(ticket.fareCurrencyNote || 'Inclusive of all airline taxes & fees'), {
    x: left + 14,
    y: y - 39,
    size: 7.5,
    font: fontRegular,
    color: TB_PDF_COLORS.slateMuted,
  });

  y -= 66;

  // 5. Important Airport Advisory (Red highlight box)
  if (y > 120) {
    drawTriColorAccentBar(page, left, y + 4, 90, 2);
    page.drawText('BOARDING & TRAVEL ADVISORY', {
      x: left,
      y: y - 8,
      size: 8.5,
      font: fontBold,
      color: TB_PDF_COLORS.brandRed,
    });
    y -= 20;
    const notes = ticket.importantInfoNotes?.slice(0, 3) || [
      'Carry a valid original Government-issued photo ID for airport security & boarding.',
      'Web check-in opens 48 hours prior to departure; boarding gates close 25 mins prior.',
    ];
    notes.forEach((n, idx) => {
      if (y < 92) return;
      page.drawCircle({
        x: left + 5,
        y: y + 2.5,
        size: 2,
        color: idx === 0 ? TB_PDF_COLORS.brandRed : TB_PDF_COLORS.primaryGreen,
      });
      page.drawText(clean(n), {
        x: left + 14,
        y,
        size: 7.5,
        font: fontRegular,
        color: TB_PDF_COLORS.slateMuted,
      });
      y -= 13;
    });
  }

  // 6. Footer Banner with Tri-Color Brand Accent
  drawTravelBzarPdfFooter({
    page,
    fontBold,
    fontRegular,
    left,
    right,
    bottomY: 32,
    agencyName,
    agencyPhone,
    agencyLocation,
    tagline: 'AIRLINE TICKETING & CONCIERGE',
    ctaText: '24x7 FLIGHT SUPPORT',
  });

  return await doc.save();
}

/**
 * Generates WhatsApp summary text for flight tickets.
 */
export function generateTicketWhatsAppSummary(
  ticket: TicketSummaryInsight,
  agencyName: string = 'Travel BZAR',
  agencyPhone: string = '+91 9007210697',
  agencyLocation: string = 'Dhanbad, Jharkhand'
): string {
  let text = `✈️ *CONFIRMED FLIGHT E-TICKET — ${agencyName.toUpperCase()}*\n`;
  if (ticket.pnr) {
    text += `📌 *PNR:* *${ticket.pnr}*\n`;
  }
  text += `───────────────────────\n`;
  if (ticket.airline || ticket.flightNumber) {
    text += `🛫 *Flight:* *${ticket.airline} ${ticket.flightNumber}*\n`;
  }
  if (ticket.sector) {
    text += `📍 *Sector:* *${ticket.sector}*\n`;
  }
  if (ticket.travelDate) {
    text += `📅 *Date:* ${ticket.travelDate}\n`;
  }
  if (ticket.departureTime || ticket.arrivalTime) {
    text += `⏰ *Dep:* ${ticket.departureTime || 'TBD'} | *Arr:* ${ticket.arrivalTime || 'TBD'}\n`;
  }
  if (ticket.travellerCountSummary) {
    text += `👥 *Passengers:* ${ticket.travellerCountSummary}\n`;
  }

  if (ticket.passengers && ticket.passengers.length > 0) {
    text += `\n*Traveller List:*\n`;
    ticket.passengers.forEach((p, i) => {
      text += `  ${i + 1}. *${p.name}* (${p.type})\n`;
    });
  }

  text += `───────────────────────\n`;
  if (ticket.totalFare && ticket.totalFare !== 'INR 0.00') {
    text += `💰 *Total Fare:* *${ticket.totalFare}*\n`;
    text += `_(All taxes, airport fees & seat charges included)_\n`;
    text += `───────────────────────\n\n`;
  }

  text += `📌 *Travel Notes:*\n`;
  text += `• Complete web check-in prior to arrival.\n`;
  text += `• Keep valid government photo ID handy.\n\n`;

  text += `📞 *Concierge Support:* ${agencyPhone}\n`;
  text += `📍 ${agencyLocation}`;

  return text;
}
