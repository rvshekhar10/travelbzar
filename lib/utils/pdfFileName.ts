export type TravelDocCategory = 'T' | 'F' | 'H';

const SHORT_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const;

const MONTH_NAME_MAP: Record<string, string> = {
  jan: 'jan', january: 'jan',
  feb: 'feb', february: 'feb',
  mar: 'mar', march: 'mar',
  apr: 'apr', april: 'apr',
  may: 'may',
  jun: 'jun', june: 'jun',
  jul: 'jul', july: 'jul',
  aug: 'aug', august: 'aug',
  sep: 'sep', sept: 'sep', september: 'sep',
  oct: 'oct', october: 'oct',
  nov: 'nov', november: 'nov',
  dec: 'dec', december: 'dec',
};

/**
 * Formats diverse travel date strings into compact lowercase `dmmmyyyy` (e.g. `15nov2026`, `3dec2026`).
 * Falls back to today's date if empty or unparseable.
 */
export function formatTravelDateForFileName(rawDate?: string | null): string {
  const cleaned = (rawDate || '').trim();
  const now = new Date();
  const currentYear = now.getFullYear();

  if (cleaned) {
    // Pattern 1: Day-Month-Year (e.g. "03-Dec-2026", "15 Nov 2026", "11 Nov 2026, Wed", "3 July")
    const dmy = cleaned.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-\/,]+([A-Za-z]{3,9})(?:[\s\-\/,]+(\d{2,4}))?/i);
    if (dmy) {
      const day = parseInt(dmy[1], 10);
      const mon = MONTH_NAME_MAP[dmy[2].toLowerCase()];
      const yr = dmy[3] ? (dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]) : String(currentYear);
      if (mon && day >= 1 && day <= 31) {
        return `${day}${mon}${yr}`;
      }
    }

    // Pattern 2: Month-Day-Year (e.g. "Fri, Feb 5, 2027", "Nov 15 2026")
    const mdy = cleaned.match(/\b([A-Za-z]{3,9})\.?[\s\-]+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,]+(\d{2,4}))?/i);
    if (mdy) {
      const mon = MONTH_NAME_MAP[mdy[1].toLowerCase()];
      const day = parseInt(mdy[2], 10);
      const yr = mdy[3] ? (mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3]) : String(currentYear);
      if (mon && day >= 1 && day <= 31) {
        return `${day}${mon}${yr}`;
      }
    }

    // Pattern 3: ISO YYYY-MM-DD
    const iso = cleaned.match(/\b(20\d{2})[\/\-](\d{1,2})[\/\-](\d{1,2})\b/);
    if (iso) {
      const mon = SHORT_MONTHS[parseInt(iso[2], 10) - 1];
      const day = parseInt(iso[3], 10);
      if (mon && day >= 1 && day <= 31) {
        return `${day}${mon}${iso[1]}`;
      }
    }

    // Pattern 4: Numeric DD/MM/YYYY or DD-MM-YYYY
    const numDmy = cleaned.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
    if (numDmy) {
      const day = parseInt(numDmy[1], 10);
      const mon = SHORT_MONTHS[parseInt(numDmy[2], 10) - 1];
      const yr = numDmy[3].length === 2 ? `20${numDmy[3]}` : numDmy[3];
      if (mon && day >= 1 && day <= 31) {
        return `${day}${mon}${yr}`;
      }
    }

    // Sanitized alphanumeric fallback if an unusual date string is provided
    const alphaNum = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (alphaNum) return alphaNum.slice(0, 16);
  }

  return `${now.getDate()}${SHORT_MONTHS[now.getMonth()]}${currentYear}`;
}

export interface BrandedPdfFileNameOptions {
  category: TravelDocCategory; // 'T' (Train) | 'F' (Flight) | 'H' (Hotel)
  pnr?: string | null;
  passengerCount?: number | null;
  travelDate?: string | null;
}

/**
 * Generates standardized Travel BZAR PDF file names:
 * - With PNR: `TB-{T|F|H}-{PNR}-{PAX}-{date}.pdf` (e.g. `TB-T-2100399633-3-3dec2026.pdf`)
 * - Without PNR: `TB-{T|F|H}-{PAX}-{date}.pdf` (e.g. `TB-F-2-15nov2026.pdf`, `TB-H-3-9dec2026.pdf`)
 */
export function buildBrandedPdfFileName({
  category,
  pnr,
  passengerCount,
  travelDate,
}: BrandedPdfFileNameOptions): string {
  const parts: string[] = ['TB', category];

  const cleanPnr = (pnr || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleanPnr) {
    parts.push(cleanPnr);
  }

  const pax = Math.max(1, Math.round(passengerCount || 1));
  parts.push(String(pax));

  parts.push(formatTravelDateForFileName(travelDate));

  return `${parts.join('-')}.pdf`;
}

/**
 * Parses total guest/passenger count from free-text summaries like "2 Adults, 1 Child" or "2 ADT + 1 INF".
 */
export function parsePaxCountFromSummary(summary?: string | null, fallback = 1): number {
  const text = (summary || '').trim();
  if (!text) return Math.max(1, fallback);

  // Sum Adults + Children + Infants if itemized (ignoring Room count)
  const adultM = text.match(/(\d+)\s*(?:Adults?|ADT)/i);
  const childM = text.match(/(\d+)\s*(?:Child(?:ren)?|CHD)/i);
  const infM = text.match(/(\d+)\s*(?:Infants?|INF)/i);
  const itemizedSum =
    (adultM ? parseInt(adultM[1], 10) : 0) +
    (childM ? parseInt(childM[1], 10) : 0) +
    (infM ? parseInt(infM[1], 10) : 0);
  if (itemizedSum > 0) return itemizedSum;

  const firstNum = text.match(/^(\d+)/);
  if (firstNum) {
    const n = parseInt(firstNum[1], 10);
    if (n > 0) return n;
  }

  return Math.max(1, fallback);
}
