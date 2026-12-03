import { PDFDocument, PDFName, rgb, StandardFonts } from 'pdf-lib';
import zlib from 'zlib';

export interface IrctcPassenger {
  name: string;
  age?: string;
  gender?: string;
  bookingStatus: string;
  currentStatus: string;
}

export interface IrctcTicketInsights {
  pnr: string;
  trainNo: string;
  trainName: string;
  fromStation: string;
  toStation: string;
  dateOfJourney: string;
  scheduledDeparture?: string;
  scheduledArrival?: string;
  travelClass: string;
  quota: string;
  totalFare: string;
  passengers: IrctcPassenger[];
  rawText?: string;
}

export interface AgencyBrandingConfig {
  principalAgent: string;
  corporateName: string;
  customerCareEmail: string;
  customerCareContact: string;
  rspId: string;
  rspName: string;
  rspAddress: string;
}

export const DEFAULT_AGENCY_BRANDING: AgencyBrandingConfig = {
  principalAgent: 'TRAVEL BZAR PRIVATE LIMITED',
  corporateName: 'TRAVEL BZAR CONCIERGE & TOURS',
  customerCareEmail: 'support@travelbzar.com',
  customerCareContact: '+91 9007210697',
  rspId: 'TBZAR09007',
  rspName: 'TRAVEL BZAR CONCIERGE',
  rspAddress: 'DHANBAD, JHARKHAND'
};

/**
 * Clean & Accurate IRCTC Electronic Reservation Slip (ERS) Branding:
 * 1. Zero out original agency XObject (e.g. /I2) directly in the PDF dictionary.
 * 2. Precision white mask over the middle branding zone centered on the ticket frame.
 * 3. Draw Travel BZAR ultra-wide branding horizontally centered and positioned below (ERS).
 * 4. Replace the bottom Agent Details box with Travel BZAR credentials.
 */
export async function patchIrctcTrainTicketPdf(
  inputPdfBuffer: ArrayBuffer,
  logoBytes?: Uint8Array | null,
  agencyConfig: AgencyBrandingConfig = DEFAULT_AGENCY_BRANDING
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(inputPdfBuffer);
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    throw new Error('PDF has no pages.');
  }

  const page1 = pages[0];
  const { width: pageWidth } = page1.getSize();
  // Ticket outer border in IRCTC ERS spans x: 11.84..586.77 (center ~299.3),
  // matching the central arrow (/I4 at ~298.9). Slightly offset from pageWidth/2 (297.6) for visual symmetry.
  const centerX = pageWidth / 2 + 1.5;

  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // 1. In-place zeroing out of third-party image streams in XObject dictionary
  try {
    const resources = page1.node.Resources();
    if (resources) {
      const xObject = resources.lookup(PDFName.of('XObject')) as any;
      if (xObject && xObject.dict) {
        if (xObject.get(PDFName.of('I2'))) {
          const i2Ref = xObject.get(PDFName.of('I2'));
          const i2Stream = pdfDoc.context.lookup(i2Ref) as any;
          if (i2Stream && i2Stream.dict) {
            const blankPixel = zlib.deflateSync(Buffer.from([255, 255, 255]));
            i2Stream.dict.set(PDFName.of('Width'), pdfDoc.context.obj(1));
            i2Stream.dict.set(PDFName.of('Height'), pdfDoc.context.obj(1));
            i2Stream.dict.delete(PDFName.of('SMask'));
            i2Stream.dict.delete(PDFName.of('DecodeParms'));
            i2Stream.dict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
            i2Stream.dict.set(PDFName.of('Length'), pdfDoc.context.obj(blankPixel.length));
            i2Stream.contents = blankPixel;
          }
        }
      }
    }
  } catch (err) {
    console.warn('Could not blank image XObject in dictionary:', err);
  }

  // 2. Precision white mask over the middle branding zone
  // Sits cleanly below "Electronic Reservation Slip (ERS)" (y ~822.5) and above the arrow (y ~748.2)
  const maskWidth = 170;
  const maskX = centerX - maskWidth / 2;
  const maskY = 758;
  const maskHeight = 61;

  page1.drawRectangle({
    x: maskX,
    y: maskY,
    width: maskWidth,
    height: maskHeight,
    color: rgb(1, 1, 1),
  });

  // 3. Draw Travel BZAR logo in perfect horizontal center, lowered comfortably below (ERS)
  const drawTextFallback = () => {
    const titleText = 'TRAVEL BZAR';
    const subText = 'Premium Rail & Travel Concierge';
    const titleWidth = helveticaBold.widthOfTextAtSize(titleText, 14);
    const subWidth = helvetica.widthOfTextAtSize(subText, 7.5);
    page1.drawText(titleText, {
      x: centerX - titleWidth / 2,
      y: 782,
      size: 14,
      font: helveticaBold,
      color: rgb(0.04, 0.44, 0.22),
    });
    page1.drawText(subText, {
      x: centerX - subWidth / 2,
      y: 770,
      size: 7.5,
      font: helvetica,
      color: rgb(0.2, 0.2, 0.2),
    });
  };

  let logoDrawn = false;
  if (logoBytes && logoBytes.length > 0) {
    try {
      const embeddedLogo = await pdfDoc.embedPng(logoBytes);
      const dims = embeddedLogo.scaleToFit(145, 34);
      page1.drawImage(embeddedLogo, {
        x: centerX - dims.width / 2,
        y: 762,
        width: dims.width,
        height: dims.height,
      });
      logoDrawn = true;
    } catch {
      logoDrawn = false;
    }
  }

  if (!logoDrawn) {
    drawTextFallback();
  }

  // 4. Precision Patch Agent Details Box at Bottom of Page 1
  page1.drawRectangle({
    x: 11.84,
    y: 65,
    width: 571.5,
    height: 75,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.7, 0.7, 0.7),
    borderWidth: 0.5,
  });

  // Top header bar of Agent Details
  page1.drawRectangle({
    x: 11.84,
    y: 126,
    width: 571.5,
    height: 14,
    color: rgb(0.94, 0.94, 0.94),
  });

  page1.drawText('AGENT DETAILS :', {
    x: 16,
    y: 130,
    size: 7.5,
    font: helveticaBold,
    color: rgb(0, 0, 0),
  });

  // Center vertical divider
  page1.drawLine({
    start: { x: 295, y: 65 },
    end: { x: 295, y: 126 },
    thickness: 0.5,
    color: rgb(0.8, 0.8, 0.8),
  });

  const leftX = 16;
  const rightX = 302;
  const labelColor = rgb(0.2, 0.2, 0.2);
  const valColor = rgb(0, 0, 0);

  // Left column details
  let curY = 114;
  page1.drawText('Principal Agent :', { x: leftX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText(agencyConfig.principalAgent, { x: leftX + 80, y: curY, size: 6.8, font: helveticaBold, color: valColor });

  curY -= 13;
  page1.drawText('Corporate Name :', { x: leftX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText(agencyConfig.corporateName, { x: leftX + 80, y: curY, size: 6.8, font: helvetica, color: valColor });

  curY -= 13;
  page1.drawText('Customer Care Email :', { x: leftX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText(agencyConfig.customerCareEmail, { x: leftX + 80, y: curY, size: 6.8, font: helvetica, color: valColor });

  curY -= 13;
  page1.drawText('Customer Care Contact :', { x: leftX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText(agencyConfig.customerCareContact, { x: leftX + 80, y: curY, size: 6.8, font: helveticaBold, color: rgb(0.04, 0.44, 0.22) });

  // Right column details
  curY = 114;
  page1.drawText('RSP Id :', { x: rightX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText(agencyConfig.rspId, { x: rightX + 60, y: curY, size: 6.8, font: helveticaBold, color: valColor });

  curY -= 13;
  page1.drawText('RSP Name :', { x: rightX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText(agencyConfig.rspName, { x: rightX + 60, y: curY, size: 6.8, font: helvetica, color: valColor });

  curY -= 13;
  page1.drawText('RSP Address :', { x: rightX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText(agencyConfig.rspAddress, { x: rightX + 60, y: curY, size: 6.8, font: helvetica, color: valColor });

  curY -= 13;
  page1.drawText('Authorized Support :', { x: rightX, y: curY, size: 6.8, font: helveticaBold, color: labelColor });
  page1.drawText('24x7 Priority Support Active', { x: rightX + 60, y: curY, size: 6.8, font: helvetica, color: rgb(0.1, 0.5, 0.1) });

  return await pdfDoc.save();
}

/**
 * Extracts decoded text tokens from IRCTC PDF content streams in order of occurrence
 */
export function extractIrctcTextTokens(pdfBuffer: ArrayBuffer): string[] {
  const bytes = new Uint8Array(pdfBuffer);
  let idx = 0;
  const tokens: string[] = [];

  while ((idx = indexOfSubarray(bytes, [0x73, 0x74, 0x72, 0x65, 0x61, 0x6d], idx)) !== -1) {
    let start = idx + 6;
    if (bytes[start] === 0x0d && bytes[start + 1] === 0x0a) start += 2;
    else if (bytes[start] === 0x0a) start += 1;

    const end = indexOfSubarray(bytes, [0x65, 0x6e, 0x64, 0x73, 0x74, 0x72, 0x65, 0x61, 0x6d], start);
    if (end !== -1) {
      const slice = bytes.slice(start, end);
      try {
        let text = '';
        try {
          text = zlib.inflateSync(slice).toString('latin1');
        } catch {
          text = Buffer.from(slice).toString('latin1');
        }

        const matches = text.matchAll(/\[?\((.*?)\)\]?\s*TJ?/gi);
        for (const m of matches) {
          const clean = m[1]
            .split('\\(').join('(')
            .split('\\)').join(')')
            .replace(/\s+/g, ' ')
            .trim();
          if (clean.length > 0) {
            tokens.push(clean);
          }
        }
      } catch {}
      idx = end + 9;
    } else {
      break;
    }
  }

  return tokens;
}

function indexOfSubarray(arr: Uint8Array, sub: number[], start = 0): number {
  outer: for (let i = start; i <= arr.length - sub.length; i++) {
    for (let j = 0; j < sub.length; j++) {
      if (arr[i + j] !== sub[j]) continue outer;
    }
    return i;
  }
  return -1;
}

/**
 * Extracts and normalizes a monetary fare value from strings containing currency symbols,
 * Indian/international commas, and decimals (e.g., "Rs. 6,241.80" -> "6241.80", "6,105.00" -> "6105").
 */
export function normalizeTrainFare(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw).trim();
  if (!str) return '';

  // Match comma-grouped or plain digits with optional 1-2 decimal places
  const match = str.match(/\d[\d,]*(?:\.\d{1,2})?/);
  if (!match) return '';

  const numericStr = match[0].replace(/,/g, '');
  const parsed = Number.parseFloat(numericStr);
  if (!Number.isFinite(parsed) || parsed < 0) return '';

  return Number.isInteger(parsed) ? String(parsed) : parsed.toFixed(2);
}

/**
 * Formats a normalized or user-edited fare string into INR display (e.g., "₹6,241.80").
 */
export function formatTrainFareINR(raw: string | number | null | undefined): string {
  const normalized = normalizeTrainFare(raw);
  if (!normalized) return 'Confirmed on Ticket';
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return 'Confirmed on Ticket';

  return (
    '₹' +
    parsed.toLocaleString('en-IN', {
      minimumFractionDigits: Number.isInteger(parsed) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

/**
 * Accurately parses IRCTC ticket data and complete passenger list dynamically from PDF tokens
 */
export async function parseIrctcTrainTicketInsights(pdfBuffer: ArrayBuffer): Promise<IrctcTicketInsights> {
  const tokens = extractIrctcTextTokens(pdfBuffer);

  const insights: IrctcTicketInsights = {
    pnr: '',
    trainNo: '',
    trainName: '',
    fromStation: '',
    toStation: '',
    dateOfJourney: '',
    scheduledDeparture: '',
    scheduledArrival: '',
    travelClass: '',
    quota: 'General (GN)',
    totalFare: '',
    passengers: [],
    rawText: tokens.join('\n'),
  };

  let ticketFareFallback = '';
  let hasExplicitTotalFare = false;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];

    // 1. PNR No
    if ((t === 'PNR No' || t === 'PNR') && tokens[i + 1]) {
      const next = tokens[i + 1].trim();
      if (/^[2-9]\d{9}$/.test(next)) {
        insights.pnr = next;
      }
    }

    // 2. Train No. & Name: e.g. "22824/BBS TEJAS RAJ"
    if (t.includes('Train No. & Name:') && tokens[i + 1]) {
      const val = tokens[i + 1].trim();
      const parts = val.split('/');
      if (parts.length > 1) {
        insights.trainNo = parts[0].trim();
        insights.trainName = parts.slice(1).join('/').trim();
      } else {
        insights.trainName = val;
      }
    }

    // 3. Boarding From & Station Code
    if (t === 'Boarding From' && tokens[i + 1]) {
      insights.fromStation = tokens[i + 1].trim();
    }

    // 4. Departure* Date and Time: e.g. "03-Dec-2026 07:30"
    if (t.startsWith('Departure*') && tokens[i + 1]) {
      const dep = tokens[i + 1].trim();
      const parts = dep.split(' ');
      insights.dateOfJourney = parts[0] || '';
      insights.scheduledDeparture = parts[1] || '';
    }

    // 5. Destination To
    if (t === 'To' && tokens[i + 1]) {
      insights.toStation = tokens[i + 1].trim();
    }

    // 6. Arrival* Time: e.g. "03-Dec-2026 17:30"
    if (t.startsWith('Arrival*') && tokens[i + 1]) {
      const arr = tokens[i + 1].trim();
      const parts = arr.split(' ');
      insights.scheduledArrival = parts[1] || '';
    }

    // 7. Quota:
    if (t === 'Quota:' && tokens[i + 1]) {
      insights.quota = tokens[i + 1].trim();
    }

    // 8. Class:
    if (t === 'Class:' && tokens[i + 1]) {
      insights.travelClass = tokens[i + 1].trim();
    }

    // 9. Total Fare (prioritize all-inclusive "Total Fare" over base "Ticket Fare **")
    if (/^Total\s*Fare\b/i.test(t)) {
      const sameTokenRemainder = t.replace(/^Total\s*Fare(?:\s*\([^\)]*\))?\s*[:\-]?\s*/i, '');
      const candidates = [sameTokenRemainder, tokens[i + 1], tokens[i + 2]];
      for (const cand of candidates) {
        const normalized = normalizeTrainFare(cand);
        if (normalized) {
          insights.totalFare = normalized;
          hasExplicitTotalFare = true;
          break;
        }
      }
    } else if (/^Ticket\s*Fare\b/i.test(t) && !hasExplicitTotalFare && !ticketFareFallback) {
      const sameTokenRemainder = t.replace(/^Ticket\s*Fare(?:\s*\([^\)]*\))?\s*[\*\s:\-]*/i, '');
      const candidates = [sameTokenRemainder, tokens[i + 1], tokens[i + 2]];
      for (const cand of candidates) {
        const normalized = normalizeTrainFare(cand);
        if (normalized) {
          ticketFareFallback = normalized;
          break;
        }
      }
    }

    // 10. Complete Passenger Table Detection
    if (t === 'PASSENGER DETAILS') {
      let j = i + 1;
      // Seek to the first row starting with "1"
      while (j < tokens.length && tokens[j] !== '1') {
        j++;
      }

      let curPaxNum = 1;
      while (j < tokens.length) {
        if (tokens[j] === String(curPaxNum)) {
          // Passenger row found
          const name = tokens[j + 1] || '';
          const age = tokens[j + 2] || '';
          const gender = tokens[j + 3] || '';
          const bookingStatus = tokens[j + 4] || '';
          const currentStatus = tokens[j + 5] || bookingStatus;

          // Prevent capturing next sections as passenger
          if (!name.includes('Acronyms') && !name.includes('Passenger Contact') && !name.includes('Transaction ID')) {
            insights.passengers.push({
              name,
              age,
              gender,
              bookingStatus,
              currentStatus,
            });
          }

          curPaxNum++;
          j += 6;
        } else if (
          tokens[j].startsWith('Acronyms') ||
          tokens[j].startsWith('Passenger Contact') ||
          tokens[j].startsWith('Transaction ID') ||
          tokens[j].startsWith('Payment Details')
        ) {
          break;
        } else {
          j++;
        }
      }
    }
  }

  // Fallback regex if stream tokens didn't catch PNR or Total Fare
  const rawAll = tokens.join(' ');
  if (!insights.pnr) {
    const pnrMatch = rawAll.match(/\b([2-9]\d{9})\b/);
    if (pnrMatch) insights.pnr = pnrMatch[1];
  }

  if (!insights.totalFare) {
    const totalFareMatch = rawAll.match(
      /Total\s*Fare(?:\s*\([^\)]*\))?\s*[:\-]?\s*(?:Rs\.?|INR|₹)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i
    );
    if (totalFareMatch) {
      insights.totalFare = normalizeTrainFare(totalFareMatch[1]);
    } else if (ticketFareFallback) {
      insights.totalFare = ticketFareFallback;
    }
  }

  return insights;
}

/**
 * Format WhatsApp ticket confirmation message
 */
export function generateTrainWhatsAppSummary(
  insights: IrctcTicketInsights,
  agencyConfig: AgencyBrandingConfig = DEFAULT_AGENCY_BRANDING
): string {
  const paxCount = insights.passengers.length > 0 ? insights.passengers.length : 1;
  const paxLines = insights.passengers.length > 0
    ? insights.passengers.map((p, idx) => `  ${idx + 1}. *${p.name}* (${p.bookingStatus})`).join('\n')
    : '  1. Confirmed Passenger(s)';

  return `🚆 *TRAIN TICKET CONFIRMATION - TRAVEL BZAR* 🚆\n` +
    `Hello! Your IRCTC train booking has been confirmed via *${agencyConfig.principalAgent}*.\n\n` +
    `📋 *JOURNEY DETAILS:*\n` +
    `• *PNR Number:* ${insights.pnr || 'See Attached Ticket'}\n` +
    `• *Train:* ${insights.trainNo ? insights.trainNo + ' - ' : ''}${insights.trainName || 'Express'}\n` +
    `• *Route:* ${insights.fromStation || 'Origin'} ➔ ${insights.toStation || 'Destination'}\n` +
    `• *Date of Journey:* ${insights.dateOfJourney || 'Scheduled Date'}${insights.scheduledDeparture ? ' at ' + insights.scheduledDeparture : ''}\n` +
    `• *Class:* ${insights.travelClass || 'Reserved'} | *Quota:* ${insights.quota || 'General'}\n` +
    `• *Total Passengers:* ${paxCount}\n\n` +
    `👥 *PASSENGERS & STATUS:*\n` +
    `${paxLines}\n\n` +
    `💰 *TOTAL FARE:* ${formatTrainFareINR(insights.totalFare)}\n\n` +
    `📄 *OFFICIAL E-TICKET:* Attached is your official branded Electronic Reservation Slip (ERS). Please carry a valid original Gov Photo ID during travel.\n\n` +
    `📞 *24x7 Rail Concierge Support:* ${agencyConfig.customerCareContact} | ${agencyConfig.customerCareEmail}\n` +
    `_Thank you for choosing Travel BZAR. Wish you a happy and comfortable journey!_`;
}
