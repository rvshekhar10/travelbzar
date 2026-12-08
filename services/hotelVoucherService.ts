import zlib from 'zlib';

export interface HotelVoucherRoom {
  roomNumber: number;
  roomType: string;
  adultsCount: number;
  childrenCount: number;
  adultNames: string[];
  childNames: string[];
  mealPlan: string;
  inclusions: string[];
  roomSizeOrBed?: string;
  roomAmenities: string[];
}

export interface HotelAmenityCategory {
  category: string;
  items: string;
}

export interface HotelVoucherDetails {
  // Booking Identifiers
  bookingStatus: string;
  bookingId: string;
  confirmationNo: string;
  hotelConfirmationNo: string;
  bookingDate: string;

  // Hotel Info
  hotelName: string;
  starRating: string;
  hotelAddress: string;
  hotelCity: string;
  hotelPhone: string;
  hotelEmail: string;

  // Stay Summary
  leadGuestName: string;
  checkInDate: string;
  checkInTime: string;
  checkInWindowEnd: string;
  checkOutDate: string;
  checkOutTime: string;
  nights: number;
  totalAdults: number;
  totalChildren: number;

  // Rooms & Guests
  rooms: HotelVoucherRoom[];

  // Requests & Remarks
  specialServiceRequest: string;
  remarks: string[];

  // Detailed Policies, Instructions, Fees & Amenities
  idProofPolicy: string[];
  guestProfilePolicy: string[];
  petsPolicy: string[];
  cardsAccepted: string;
  checkInInstructions: string[];
  specialInstructions: string[];
  mandatoryFees: string[];
  optionalFees: string[];
  hotelPolicies: string[];
  bookingTermsAndConditions: string[];
  hotelAmenities: HotelAmenityCategory[];
}

export function createEmptyHotelVoucher(): HotelVoucherDetails {
  return {
    bookingStatus: 'CONFIRMED',
    bookingId: '',
    confirmationNo: '',
    hotelConfirmationNo: '',
    bookingDate: '',
    hotelName: '',
    starRating: '',
    hotelAddress: '',
    hotelCity: '',
    hotelPhone: '',
    hotelEmail: '',
    leadGuestName: '',
    checkInDate: '',
    checkInTime: '',
    checkInWindowEnd: '',
    checkOutDate: '',
    checkOutTime: '',
    nights: 1,
    totalAdults: 1,
    totalChildren: 0,
    rooms: [],
    specialServiceRequest: '',
    remarks: [],
    idProofPolicy: [],
    guestProfilePolicy: [],
    petsPolicy: [],
    cardsAccepted: '',
    checkInInstructions: [],
    specialInstructions: [],
    mandatoryFees: [],
    optionalFees: [],
    hotelPolicies: [],
    bookingTermsAndConditions: [],
    hotelAmenities: [],
  };
}

/**
 * Strips competitor/supplier digital signatures, portal URLs, and raw supplier names
 * so the rebranded Travel BZAR voucher never leaks third-party portal links.
 */
export function sanitizeSupplierBranding(text: string): string {
  return text
    .replace(/https?:\/\/[^\s]*mytravelagent\.online[^\s]*/gi, '')
    .replace(/Please\s+refer\s+to\s+the\s+following\s+Terms\s+of\s+Use\s*[-:]*\s*/gi, '')
    .replace(/Digitally\s+signed\s+by[\s\S]*?(?:TBO\s+Tek\s+Limited|travelboutiqueonline\.com[^\n]*)/gi, '')
    .replace(/\b(?:travelboutiqueonline\.com|TBO\s+Tek\s+Limited|mytravelagent\.online)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanRawPdfToken(token: string): string {
  return token
    .replace(/\\r/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\u00A0/g, ' ')
    .replace(/\u00AD/g, '-')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ');
}

function decodeHexToUnicode(hex: string): string {
  const cleanHex = hex.replace(/[^0-9A-Fa-f]/g, '');
  if (!cleanHex) return '';
  try {
    const buf = Buffer.from(cleanHex.length % 2 === 1 ? cleanHex + '0' : cleanHex, 'hex');
    if (buf.length >= 2 && (buf[0] === 0xfe && buf[1] === 0xff || buf.length % 2 === 0)) {
      let out = '';
      const start = buf[0] === 0xfe && buf[1] === 0xff ? 2 : 0;
      for (let i = start; i + 1 < buf.length; i += 2) {
        const code = (buf[i] << 8) | buf[i + 1];
        if (code === 0x00a0) out += ' ';
        else if (code === 0x00ad) out += '-';
        else if (code >= 32) out += String.fromCharCode(code);
      }
      if (out) return out;
    }
    return buf.toString('utf8');
  } catch {
    return '';
  }
}

/**
 * Parses a single PDF `/ToUnicode` CMap stream (`beginbfchar` / `beginbfrange`).
 */
function parseCMapStream(s: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!s.includes('beginbfchar') && !s.includes('beginbfrange')) return map;

  for (const blk of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of blk[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const dst = decodeHexToUnicode(p[2]);
      if (dst) map.set(p[1].toUpperCase(), dst);
    }
  }

  for (const blk of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const line of blk[1].split(/\r?\n/)) {
      const arrMatch = line.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/);
      if (arrMatch) {
        const startCode = parseInt(arrMatch[1], 16);
        const hexLen = arrMatch[1].length;
        const dstItems = Array.from(arrMatch[3].matchAll(/<([0-9A-Fa-f]+)>/g));
        dstItems.forEach((d, offset) => {
          const key = (startCode + offset).toString(16).toUpperCase().padStart(hexLen, '0');
          const val = decodeHexToUnicode(d[1]);
          if (val) map.set(key, val);
        });
        continue;
      }
      const seqMatch = line.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/);
      if (seqMatch) {
        const startCode = parseInt(seqMatch[1], 16);
        const endCode = parseInt(seqMatch[2], 16);
        const dstStart = parseInt(seqMatch[3], 16);
        const hexLen = seqMatch[1].length;
        const count = Math.min(512, endCode - startCode + 1);
        for (let offset = 0; offset < count; offset++) {
          const key = (startCode + offset).toString(16).toUpperCase().padStart(hexLen, '0');
          const cp = dstStart + offset;
          const ch = cp === 0x00a0 ? ' ' : cp === 0x00ad ? '-' : cp >= 32 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
          if (ch) map.set(key, ch);
        }
      }
    }
  }
  return map;
}

function unescapePdfLiteralBytes(content: string, startIdx: number): { bytes: number[]; nextIdx: number } {
  let depth = 1;
  let j = startIdx + 1;
  const len = content.length;
  const bytes: number[] = [];

  while (j < len && depth > 0) {
    const c = content[j];
    if (c === '\\' && j + 1 < len) {
      const nxt = content[j + 1];
      if (nxt === '\r' && content[j + 2] === '\n') {
        j += 3;
        continue;
      }
      if (nxt === '\n' || nxt === '\r') {
        j += 2;
        continue;
      }
      if (nxt === 'n') { bytes.push(0x0a); j += 2; continue; }
      if (nxt === 'r') { bytes.push(0x0d); j += 2; continue; }
      if (nxt === 't') { bytes.push(0x09); j += 2; continue; }
      if (nxt === 'b') { bytes.push(0x08); j += 2; continue; }
      if (nxt === 'f') { bytes.push(0x0c); j += 2; continue; }
      if (/[0-7]/.test(nxt)) {
        const oct = content.slice(j + 1, j + 4).match(/^[0-7]{1,3}/)?.[0] || nxt;
        bytes.push(parseInt(oct, 8) & 0xff);
        j += 1 + oct.length;
        continue;
      }
      bytes.push(nxt.charCodeAt(0) & 0xff);
      j += 2;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) break;
    }
    bytes.push(c.charCodeAt(0) & 0xff);
    j++;
  }
  return { bytes, nextIdx: j + 1 };
}

function decodeBytesWithCMap(bytes: number[], cidMap?: Map<string, string>): string {
  if (bytes.length === 0) return '';

  // Many modern Chromium / Skia / iText / TBO PDFs write 2-byte big-endian Identity-H CIDs
  // inside parenthesized literal strings `( \x00+\x00R\x00W... ) Tj` backed by a ToUnicode CMap.
  if (cidMap && cidMap.size > 0 && bytes.length >= 2 && bytes.length % 2 === 0) {
    let out = '';
    let hits = 0;
    for (let k = 0; k < bytes.length; k += 2) {
      const hex = ((bytes[k] << 8) | bytes[k + 1]).toString(16).toUpperCase().padStart(4, '0');
      const mapped = cidMap.get(hex);
      if (mapped !== undefined) {
        out += mapped;
        hits++;
      } else if (bytes[k] === 0 && bytes[k + 1] >= 32 && bytes[k + 1] <= 126) {
        out += String.fromCharCode(bytes[k + 1]);
      }
    }
    if (hits > 0) return out;
  }

  return Buffer.from(bytes)
    .toString('latin1')
    .replace(/\u00A0/g, ' ')
    .replace(/\u00AD/g, '-')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

function decodePdfHexWithCMap(hex: string, cidMap?: Map<string, string>): string {
  const cleanHex = hex.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  if (!cleanHex) return '';

  if (cidMap && cidMap.size > 0) {
    if (cleanHex.length % 4 === 0) {
      let decoded = '';
      let hits = 0;
      for (let i = 0; i < cleanHex.length; i += 4) {
        const mapped = cidMap.get(cleanHex.slice(i, i + 4));
        if (mapped !== undefined) {
          decoded += mapped;
          hits++;
        }
      }
      if (hits > 0 && hits >= cleanHex.length / 8) return decoded;
    }
    if (cleanHex.length % 2 === 0) {
      let decoded = '';
      let hits = 0;
      for (let i = 0; i < cleanHex.length; i += 2) {
        const mapped = cidMap.get(cleanHex.slice(i, i + 2));
        if (mapped !== undefined) {
          decoded += mapped;
          hits++;
        }
      }
      if (hits > 0 && hits >= cleanHex.length / 4) return decoded;
    }
  }

  return decodeHexToUnicode(cleanHex);
}

/**
 * Extracts coherent text lines from a PDF content stream:
 * - Only processes `BT ... ET` text objects
 * - Tracks `/FontName ... Tf` to pick the exact per-font `/ToUnicode` CMap (or WinAnsi)
 * - Decodes both 2-byte Identity-H parenthesized literal strings and `<hex>` strings
 * - Preserves `[...] TJ` kerned characters on the same line without shredding letters
 */
function extractLinesFromContentStream(
  content: string,
  fontNameToCMap: Map<string, Map<string, string>>
): string[] {
  const lines: string[] = [];
  let activeFont = '';
  const btRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let btMatch: RegExpExecArray | null;

  while ((btMatch = btRegex.exec(content)) !== null) {
    const block = btMatch[1];
    const len = block.length;
    let currentLine = '';
    let lastY: number | null = null;
    let i = 0;

    const flushLine = () => {
      const t = currentLine.replace(/\s+/g, ' ').trim();
      if (t) lines.push(t);
      currentLine = '';
    };

    const getCMap = () => (activeFont ? fontNameToCMap.get(activeFont) : undefined);
    const getHexCMap = () => getCMap() ?? fontNameToCMap.get('__merged__');

    while (i < len) {
      const ch = block[i];

      if (ch === '/') {
        const fm = block.slice(i).match(/^\/([^\s\/<>[\]()]+)\s+[\d.]+\s+Tf\b/);
        if (fm) {
          activeFont = fm[1];
          i += fm[0].length;
          continue;
        }
      }

      if (ch === '[') {
        let j = i + 1;
        let tjText = '';
        while (j < len && block[j] !== ']') {
          if (block[j] === '(') {
            const res = unescapePdfLiteralBytes(block, j);
            tjText += decodeBytesWithCMap(res.bytes, getCMap());
            j = res.nextIdx;
          } else if (block[j] === '<' && block[j + 1] !== '<') {
            const end = block.indexOf('>', j + 1);
            if (end !== -1) {
              tjText += cleanRawPdfToken(decodePdfHexWithCMap(block.slice(j + 1, end), getHexCMap()));
              j = end + 1;
            } else {
              j++;
            }
          } else if (/[-0-9.]/.test(block[j])) {
            let numStr = '';
            while (j < len && /[-0-9.]/.test(block[j])) {
              numStr += block[j];
              j++;
            }
            const kern = parseFloat(numStr);
            if (Number.isFinite(kern) && kern < -120 && !tjText.endsWith(' ')) {
              tjText += ' ';
            }
          } else {
            j++;
          }
        }
        if (tjText) {
          currentLine += (currentLine && !currentLine.endsWith(' ') && !tjText.startsWith(' ') ? ' ' : '') + tjText;
        }
        i = j + 1;
        continue;
      }

      if (ch === '(') {
        const res = unescapePdfLiteralBytes(block, i);
        const decoded = decodeBytesWithCMap(res.bytes, getCMap());
        if (decoded) {
          currentLine += (currentLine && !currentLine.endsWith(' ') && !decoded.startsWith(' ') ? ' ' : '') + decoded;
        }
        i = res.nextIdx;
        continue;
      }

      if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1);
        if (end !== -1 && end - i < 4096) {
          const hexInner = block.slice(i + 1, end);
          if (/^[0-9A-Fa-f\s]+$/.test(hexInner)) {
            const decoded = cleanRawPdfToken(decodePdfHexWithCMap(hexInner, getHexCMap()));
            if (decoded) {
              currentLine += (currentLine && !currentLine.endsWith(' ') && !decoded.startsWith(' ') ? ' ' : '') + decoded;
            }
          }
          i = end + 1;
          continue;
        }
      }

      if (ch === 'T' && block[i + 1] === '*') {
        flushLine();
        i += 2;
        continue;
      }

      if (ch === 'T' && (block[i + 1] === 'd' || block[i + 1] === 'D' || block[i + 1] === 'm')) {
        const lookback = block.slice(Math.max(0, i - 60), i).trim();
        const nums = lookback.match(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/);
        if (nums) {
          const yVal = parseFloat(nums[2]);
          if (block[i + 1] === 'm') {
            if (lastY !== null && Math.abs(yVal - lastY) > 2) flushLine();
            lastY = yVal;
          } else if (Math.abs(yVal) > 1.5) {
            flushLine();
          }
        }
        i += 2;
        continue;
      }

      i++;
    }

    flushLine();
  }

  return lines;
}

/**
 * Extracts multi-page readable text from any Hotel Voucher PDF (compressed or uncompressed):
 * - Skips binary image (`/Subtype /Image`), embedded font (`/Length1`), and XML metadata streams
 * - Resolves per-font `/ToUnicode` CMaps so Identity-H literal-string and hex-string PDFs decode cleanly
 */
export function extractHotelVoucherRawText(pdfBuffer: ArrayBuffer | Uint8Array | Buffer): string {
  const buffer = Buffer.isBuffer(pdfBuffer) ? pdfBuffer : Buffer.from(pdfBuffer as ArrayBuffer);
  const raw = buffer.toString('latin1');

  interface PdfObjectEntry {
    id: string;
    dict: string;
    streamText: string | null;
  }

  const objects = new Map<string, PdfObjectEntry>();
  const objRegex = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g;
  let match: RegExpExecArray | null;

  while ((match = objRegex.exec(raw)) !== null) {
    const id = match[1];
    const body = match[2];
    const streamKw = body.indexOf('stream');
    let dict = body;
    let streamText: string | null = null;

    if (streamKw !== -1) {
      dict = body.slice(0, streamKw);
      if (!/\/Subtype\s*\/Image|\/Length1\b|\/Type\s*\/Metadata|\/Filter\s*\/DCTDecode|\/Filter\s*\/JPXDecode/i.test(dict)) {
        let sStart = streamKw + 6;
        if (body[sStart] === '\r' && body[sStart + 1] === '\n') sStart += 2;
        else if (body[sStart] === '\n' || body[sStart] === '\r') sStart += 1;

        const sEnd = body.lastIndexOf('endstream');
        if (sEnd > sStart) {
          const slice = buffer.subarray(
            match.index + match[0].indexOf(body) + sStart,
            match.index + match[0].indexOf(body) + sEnd
          );
          if (/\/FlateDecode/.test(dict)) {
            try {
              streamText = zlib.inflateSync(slice).toString('latin1');
            } catch {
              try {
                streamText = zlib.inflateRawSync(slice).toString('latin1');
              } catch {
                streamText = null;
              }
            }
          } else {
            streamText = slice.toString('latin1');
          }
        }
      }
    }

    objects.set(id, { id, dict, streamText });
  }

  // Fallback for minimal synthetic/linear PDFs where object wrappers aren't standard
  if (objects.size === 0) {
    const fallbackStreams: string[] = [];
    let pos = 0;
    while ((pos = buffer.indexOf('stream', pos)) !== -1) {
      let start = pos + 6;
      if (buffer[start] === 0x0d && buffer[start + 1] === 0x0a) start += 2;
      else if (buffer[start] === 0x0a || buffer[start] === 0x0d) start += 1;
      const end = buffer.indexOf('endstream', start);
      if (end === -1) break;
      const chunk = buffer.subarray(start, end);
      let s: string | null = null;
      try { s = zlib.inflateSync(chunk).toString('latin1'); } catch {
        try { s = zlib.inflateRawSync(chunk).toString('latin1'); } catch { s = chunk.toString('latin1'); }
      }
      if (s) fallbackStreams.push(s);
      pos = end + 9;
    }
    const mergedCMap = new Map<string, string>();
    for (const s of fallbackStreams) {
      parseCMapStream(s).forEach((v, k) => mergedCMap.set(k, v));
    }
    const fallbackMap = new Map<string, Map<string, string>>();
    if (mergedCMap.size > 0) fallbackMap.set('__default__', mergedCMap);
    const lines: string[] = [];
    for (const s of fallbackStreams) {
      if (/\bBT\b/.test(s)) {
        const sWithDefault = mergedCMap.size > 0 ? s.replace(/\/([^\s\/<>[\]()]+)\s+([\d.]+\s+Tf)/g, '/__default__ $2') : s;
        lines.push(...extractLinesFromContentStream(sWithDefault, fallbackMap));
      }
    }
    if (lines.length > 0) {
      return lines.join('\n').replace(/\u00A0/g, ' ').replace(/\u00AD/g, '-').trim();
    }
  }

  const cmapByObjId = new Map<string, Map<string, string>>();
  for (const obj of objects.values()) {
    if (!obj.streamText) continue;
    const parsed = parseCMapStream(obj.streamText);
    if (parsed.size > 0) cmapByObjId.set(obj.id, parsed);
  }

  const fontNameToCMap = new Map<string, Map<string, string>>();
  const fontObjToCMap = new Map<string, Map<string, string>>();
  for (const obj of objects.values()) {
    const tu = obj.dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (tu && cmapByObjId.has(tu[1])) {
      const cmap = cmapByObjId.get(tu[1])!;
      fontObjToCMap.set(obj.id, cmap);
      const nm = obj.dict.match(/\/(?:Name|BaseFont)\s*\/([^\s\/<>[\]()]+)/);
      if (nm) fontNameToCMap.set(nm[1], cmap);
    }
  }
  for (const obj of objects.values()) {
    for (const refPair of obj.dict.matchAll(/\/([^\s\/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
      const cmap = fontObjToCMap.get(refPair[2]);
      if (cmap && !fontNameToCMap.has(refPair[1])) {
        fontNameToCMap.set(refPair[1], cmap);
      }
    }
  }
  if (cmapByObjId.size > 0) {
    const mergedCMap = new Map<string, string>();
    cmapByObjId.forEach((m) => m.forEach((v, k) => mergedCMap.set(k, v)));
    fontNameToCMap.set('__merged__', mergedCMap);
  }

  const allLines: string[] = [];
  for (const obj of objects.values()) {
    if (!obj.streamText || !/\bBT\b/.test(obj.streamText) || obj.streamText.includes('% DSUnknown')) continue;
    // Build per-stream font resource map if the XObject/Page specifies its own /Font mapping
    const localFontMap = new Map(fontNameToCMap);
    for (const refPair of obj.dict.matchAll(/\/([^\s\/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
      const cmap = fontObjToCMap.get(refPair[2]);
      if (cmap) localFontMap.set(refPair[1], cmap);
    }
    const lines = extractLinesFromContentStream(obj.streamText, localFontMap);
    if (lines.length > 0) {
      allLines.push(...lines);
    }
  }

  return allLines
    .join('\n')
    .replace(/\u00A0/g, ' ')
    .replace(/\u00AD/g, '-')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function uniqueNonEmpty(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = sanitizeSupplierBranding(raw).replace(/^[•●▪○◦\-\*]+\s*/, '').trim();
    if (!cleaned || cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

function isAgencyOrNoiseLine(line: string): boolean {
  const s = line.trim();
  if (!s) return true;
  return (
    /^(?:Agency\s*Address\s*Details|Hotel\s*Address\s*Details|View\s*Map|Get\s*Directions|BOOKING\s*CONFIRMED|Hotel\s*Voucher)$/i.test(s) ||
    /^(?:TRAVEL\s*BZAR|LAXMI\s*KUNJ|DHANBAD|City\s*:\s*Dhanbad|9007210697|travelbzar@gmail\.com)/i.test(s) ||
    /^\d+\s*Nights?$/i.test(s) ||
    /^[★☆\|\-\s]+$/.test(s)
  );
}

function isValidPersonName(candidate: string): boolean {
  const s = candidate.trim();
  if (!s || s.length < 2 || s.length > 60) return false;
  if (/\d|@|:|\//.test(s)) return false;
  if (/^(?:no|none|nil|n\/a|na|tbd|confirmed|guest|primary\s*guest|adults?|child(?:ren)?|inclusions?|remarks?|check\s*in|check\s*out|room\s*\d*)$/i.test(s)) {
    return false;
  }
  return /[A-Za-z]{2,}/.test(s);
}

function extractSection(text: string, startRegex: RegExp, stopRegex: RegExp): string {
  const startMatch = startRegex.exec(text);
  if (!startMatch) return '';
  const tail = text.slice(startMatch.index + startMatch[0].length);
  const stopMatch = stopRegex.exec(tail);
  return (stopMatch ? tail.slice(0, stopMatch.index) : tail).trim();
}

function splitBulletsOrPipes(sectionText: string): string[] {
  if (!sectionText) return [];
  const rawParts = sectionText
    .split(/\s*\|\s*|\n\s*[•●▪○◦\*]\s*|\n+/)
    .map((s) => s.replace(/^[•●▪○◦\-\*]+\s*/, '').trim())
    .filter((s) => s.length >= 3);

  const merged: string[] = [];
  for (const part of rawParts) {
    if (
      merged.length > 0 &&
      /^[a-z,.)\]]/.test(part) &&
      !/^(?:http|www|no\b|yes\b)/i.test(part)
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`.replace(/\s+/g, ' ');
    } else {
      merged.push(part);
    }
  }
  return uniqueNonEmpty(merged);
}

/**
 * Deterministic multi-format parser supporting MMT/Goibibo (`hotel3.pdf`),
 * TBO/TravelBoutique/MyTravelAgent (`hotel1.pdf`, `hotel2.pdf`), and generic hotel vouchers.
 * Strictly reads ONLY from the uploaded PDF text—never injects random or stored guest/hotel names.
 */
export function parseHotelVoucherFromText(rawText: string): HotelVoucherDetails {
  const voucher = createEmptyHotelVoucher();
  const text = rawText.replace(/\u00A0/g, ' ').replace(/\u00AD/g, '-');

  // 1. Booking Identifiers
  const isLabelToken = (v: string) =>
    /^(?:no|number|confirmation|hotel|date|details|id|booking|reference|voucher)$/i.test(v.trim());

  const bookingIdM = text.match(/(?:Booking\s*ID|Reference\s*No)\s*[:\-\n]\s*([A-Z0-9\/-]{6,25})/i);
  if (bookingIdM && !isLabelToken(bookingIdM[1])) {
    voucher.bookingId = bookingIdM[1].trim();
  }
  if (!voucher.bookingId) {
    const tpsM = text.match(/\b(TPS\/[A-Z0-9-]{4,20})\b/i) || text.match(/\b(NH\d{10,20})\b/i);
    if (tpsM) voucher.bookingId = tpsM[1].trim();
  }

  const confNoM = text.match(/(?:^|\n)\s*Confirmation\s*No\s*[:\-\n]\s*([A-Z0-9-]{5,25})/i);
  if (confNoM && !/Hotel\s*Confirmation/i.test(confNoM[0]) && !isLabelToken(confNoM[1])) {
    voucher.confirmationNo = confNoM[1].trim();
  }
  if (!voucher.confirmationNo) {
    // Columnar TBO headers (`Reference No\nConfirmation No\nHotel Confirmation No\nTPS/...\nTBM...`)
    const tboColM = text.match(/TPS\/[A-Z0-9-]+\s*\n\s*([A-Z0-9]{6,16})\b/);
    if (tboColM) voucher.confirmationNo = tboColM[1].trim();
  }

  const hotelConfM = text.match(/Hotel\s*Confirmation\s*(?:Number|No)\s*[:\-\n]\s*([A-Z0-9-]{4,25})/i);
  if (hotelConfM && !isLabelToken(hotelConfM[1])) {
    voucher.hotelConfirmationNo = hotelConfM[1].trim();
  } else if (voucher.confirmationNo) {
    const col3M = text.match(new RegExp(`${voucher.confirmationNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n\\s*([A-Z0-9]{5,20})\\b`));
    if (col3M && !/Hotel\s*Address|Agency\s*Address/i.test(col3M[1])) {
      voucher.hotelConfirmationNo = col3M[1].trim();
    }
  }

  const bookingDateM = text.match(/Booking\s*Date\s*[:\-\n]\s*([A-Za-z0-9,\s\-]{6,22})/i);
  if (bookingDateM) {
    const line = bookingDateM[1].split('\n')[0].trim();
    if (/\d/.test(line)) voucher.bookingDate = line;
  }

  if (/BOOKING\s*CONFIRMED|confirmed\s+and\s+is\s+guaranteed/i.test(text)) {
    voucher.bookingStatus = 'CONFIRMED';
  }

  // 2. Hotel Name & Address (Strictly extracted from PDF, skipping Travel BZAR agency lines)
  // Strategy A: TBO / Supplier "Hotel Address Details" block (handles 2-column interleaved rows!)
  const tboHotelBlock = extractSection(
    text,
    /Hotel\s*Address\s*Details\b/i,
    /\n\s*(?:Agency\s*Address\s*Details|Lead\s*Passenger|Check[-\s]*In(?:\s*Date)?|Check[-\s]*Out(?:\s*Date)?|S\.?\s*No\b|Room\s*Type)/i
  );
  if (tboHotelBlock) {
    // Strip inline Agency column fragments per line so interleaved 2-column PDF rows preserve the left Hotel column
    const candidateLines = tboHotelBlock
      .split('\n')
      .map((rawLine) =>
        rawLine
          .replace(/\bAgency\s*Address\s*Details\b/gi, '')
          .replace(/\bTRAVEL\s*BZAR\b.*$/i, '')
          .replace(/\bLAXMI\s*KUNJ\b.*$/i, '')
          .replace(/\bDHANBAD\b.*$/i, '')
          .replace(/(?:Phone\s*:\s*)?9007210697.*$/i, '')
          .replace(/(?:Email\s*:\s*)?travelbzar@gmail\.com.*$/i, '')
          .trim()
      )
      .filter((l) => !isAgencyOrNoiseLine(l) && !/^(?:Phone|Email|City)\s*:/i.test(l));

    if (candidateLines.length > 0) {
      voucher.hotelName = candidateLines[0].replace(/[★☆\*]+/g, '').trim();
    }
    if (candidateLines.length > 1) {
      voucher.hotelAddress = candidateLines
        .slice(1)
        .filter((l) => !/^View\s*Map$/i.test(l))
        .join(', ')
        .replace(/,\s*,/g, ',')
        .trim();
    }
  }

  // Strategy B: MMT / Goibibo "Hotel in <City>" block
  if (!voucher.hotelName) {
    const mmtBlock = extractSection(
      text,
      /Hotel\s+in\s+/i,
      /\n\s*(?:Contact\s*Number|Email\s*ID|Check[-\s]*In|Check[-\s]*Out|Reservation\s*for|Room\s*1\b|Guest\s*Details)/i
    );
    if (mmtBlock) {
      const mmtLines = mmtBlock.split('\n').map((l) => l.trim()).filter(Boolean);
      // First line is typically "<City> | 3 Nights" or "<City>"
      if (mmtLines[0]) {
        const cityOnly = mmtLines[0].split('|')[0].replace(/Get\s*Directions|\d+\s*Nights?/gi, '').trim();
        if (cityOnly && !/travel\s*bzar/i.test(cityOnly)) voucher.hotelCity = cityOnly;
      }

      const contentLines = mmtLines
        .slice(1)
        .filter(
          (l) =>
            !isAgencyOrNoiseLine(l) &&
            !/^(?:Contact\s*Number|Email\s*ID)\s*[-–:]/i.test(l) &&
            !/@/.test(l)
        );

      if (contentLines.length > 0) {
        voucher.hotelName = contentLines[0].replace(/[★☆\*]+/g, '').trim();
      }
      if (contentLines.length > 1) {
        voucher.hotelAddress = contentLines.slice(1).join(', ').trim();
      }
    }
  }

  // Strategy C: Explicit labels fallback (`Hotel Name : ...`, `Hotel Address : ...`)
  if (!voucher.hotelName) {
    const explicitHotelM = text.match(/(?:Hotel|Property)\s*Name\s*[:\-]\s*([^\n]{3,80})/i);
    if (explicitHotelM && !isAgencyOrNoiseLine(explicitHotelM[1])) {
      voucher.hotelName = explicitHotelM[1].replace(/[★☆\*]+/g, '').trim();
    }
  }
  if (!voucher.hotelAddress) {
    const explicitAddrM = text.match(/(?:Hotel|Property)\s*Address\s*[:\-]\s*([^\n]{5,140})/i);
    if (explicitAddrM && !isAgencyOrNoiseLine(explicitAddrM[1])) {
      voucher.hotelAddress = explicitAddrM[1].trim();
    }
  }

  // Extract Star Rating if stars or "5 Star" appear
  const starMatch = text.match(/\b([1-5])\s*Star\b/i) || text.match(/(★{1,5})/);
  if (starMatch) {
    voucher.starRating = starMatch[1].startsWith('★') ? `${starMatch[1].length} Star` : `${starMatch[1]} Star`;
  }

  // Hotel Phone & Email (strictly excluding Travel BZAR phone 9007210697 & email travelbzar@gmail.com)
  const phoneMatches = Array.from(text.matchAll(/(?:Contact\s*Number|Phone|Tel)\s*[:\-]?\s*([+\d\s\-()]{7,18})/gi));
  for (const pm of phoneMatches) {
    const p = pm[1].trim();
    if (!p.includes('9007210697') && /\d{6,}/.test(p.replace(/\D/g, ''))) {
      voucher.hotelPhone = p;
      break;
    }
  }

  const emailMatches = Array.from(text.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g));
  const hotelEmails = uniqueNonEmpty(
    emailMatches
      .map((m) => m[0])
      .filter((e) => !/travelbzar|travelboutiqueonline|mytravelagent/i.test(e))
  );
  if (hotelEmails.length > 0) {
    voucher.hotelEmail = hotelEmails.slice(0, 3).join(', ');
  }

  // 3. Lead Guest (ONLY when explicitly present; leave blank if missing!)
  const leadExplicitM =
    text.match(/Lead\s*(?:Passenger|Guest)\s*Name\s*[:\-][ \t]*([^\n]{2,60})/i) ||
    text.match(/Primary\s*Guest\s*[:\-][ \t]*([^\n]{2,60})/i) ||
    text.match(/([A-Za-z][A-Za-z.\s]{1,50})\s*\(Primary\s*Guest\)/i);
  if (leadExplicitM) {
    const candidate = leadExplicitM[1].trim();
    if (isValidPersonName(candidate)) {
      voucher.leadGuestName = candidate;
    }
  }
  if (!voucher.leadGuestName) {
    // Handle vertical multi-line name under `Lead Passenger Name:` (e.g. "Mr.\nVikash\nAgarwal")
    const verticalLeadM = text.match(/Lead\s*(?:Passenger|Guest)\s*Name\s*[:\-]\s*\n([\s\S]{1,80})/i);
    if (verticalLeadM) {
      const nameParts: string[] = [];
      for (const rawL of verticalLeadM[1].split('\n').slice(0, 4)) {
        const l = rawL.trim();
        if (!l || /[:\d@\/]/.test(l)) break;
        if (/^(?:Check\s*In|Check\s*Out|No\s*of|Room|S\.?\s*No|Hotel|Agency|Booking|Confirmation|Guest\s*Details)/i.test(l)) {
          break;
        }
        if (/^(?:Mr\.?|Mrs\.?|Ms\.?|Dr\.?|Prof\.?|Master|Miss|[A-Za-z.'-]{1,25})$/i.test(l)) {
          nameParts.push(l);
        } else {
          break;
        }
      }
      const combinedName = nameParts.join(' ').replace(/\s+/g, ' ').trim();
      if (isValidPersonName(combinedName)) {
        voucher.leadGuestName = combinedName;
      }
    }
  }

  // Dates & Times
  const checkInDateM =
    text.match(/Check\s*In\s*Date\s*[:\-]?\s*([0-9]{1,2}[\s\-][A-Za-z]{3,9}[\s\-][0-9]{2,4})/i) ||
    text.match(/Check\s*In\s*[\s\S]{0,40}?\b((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s*[0-9]{1,2}\s+[A-Za-z]{3,9}\s+[0-9]{4})/i);
  if (checkInDateM) voucher.checkInDate = checkInDateM[1].trim();

  const checkOutDateM =
    text.match(/Check\s*Out\s*Date\s*[:\-]?\s*([0-9]{1,2}[\s\-][A-Za-z]{3,9}[\s\-][0-9]{2,4})/i) ||
    text.match(/Check\s*Out\s*[\s\S]{0,40}?\b((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s*[0-9]{1,2}\s+[A-Za-z]{3,9}\s+[0-9]{4})/i);
  if (checkOutDateM) voucher.checkOutDate = checkOutDateM[1].trim();

  const checkInTimeM =
    text.match(/CheckIn\s*Time[-\s]*Begin\s*[:\-]?\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i) ||
    text.match(/Check\s*In\s*\n\s*(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
  if (checkInTimeM) voucher.checkInTime = checkInTimeM[1].trim();

  const checkInEndM = text.match(/CheckIn\s*Time[-\s]*End\s*[:\-]?\s*([^\n]{3,20})/i);
  if (checkInEndM) voucher.checkInWindowEnd = checkInEndM[1].trim();

  const checkOutTimeM =
    text.match(/CheckOut\s*Time\s*[:\-]?\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i) ||
    text.match(/Check\s*Out\s*\n\s*(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
  if (checkOutTimeM) voucher.checkOutTime = checkOutTimeM[1].trim();

  const nightsM = text.match(/No\s*of\s*Nights\s*[:\-]?\s*(\d{1,2})/i) || text.match(/(\d{1,2})\s*Nights?\b/i);
  if (nightsM) voucher.nights = parseInt(nightsM[1], 10) || 1;

  // 4. Guests & Rooms
  const paxCountM =
    text.match(/(\d+)\s*Adult\(s\)\s*,?\s*(\d+)\s*Child(?:ren|\(ren\))?/i) ||
    text.match(/(\d+)\s*Adults?,?\s*(\d+)\s*Children/i);
  if (paxCountM) {
    voucher.totalAdults = parseInt(paxCountM[1], 10) || 1;
    voucher.totalChildren = parseInt(paxCountM[2], 10) || 0;
  }

  const adultsNamesM = text.match(/Adults?\s*:\s*([^\n]+)/i);
  const adultNames = adultsNamesM
    ? uniqueNonEmpty(adultsNamesM[1].split(',').map((n) => n.trim())).filter(isValidPersonName)
    : voucher.leadGuestName
    ? [voucher.leadGuestName]
    : [];

  const childNamesM = text.match(/Child\(ren\)\s*:\s*([^\n]+)/i);
  const childNames = childNamesM
    ? uniqueNonEmpty(childNamesM[1].split(',').map((n) => n.trim())).filter(isValidPersonName)
    : [];

  // Room Type & Meal Plan & Inclusions
  let roomType = '';
  const mmtRoomM = text.match(/Room\s*1\s*[-–:]\s*([^\n]+)/i);
  if (mmtRoomM) {
    roomType = mmtRoomM[1].trim();
  } else {
    const tboRoomBlock = extractSection(
      text,
      /S\.?\s*No[\s\n]*Room\s*Type[\s\S]{0,30}?(?:\n1\b|\b1\n)/i,
      /\n\s*(?:Incl\s*:|Room\s*Description|Inclusions|\d+\s*Adult)/i
    );
    if (tboRoomBlock) {
      roomType = tboRoomBlock.split('\n')[0].trim();
    }
  }

  let mealPlan = '';
  const mealM = text.match(/Meal\s*Plan\s*[-–:]\s*([^\n]+)/i);
  if (mealM) mealPlan = mealM[1].trim();
  else if (/\bRoom\s*Only\b/i.test(text)) mealPlan = 'Room Only';
  else if (/Free\s*breakfast|Breakfast\s*included/i.test(text)) mealPlan = 'Breakfast Included';

  const inclBlock =
    extractSection(text, /Inclusions\s*[-–:]?\s*/i, /\n\s*(?:Room\s*Type\s*and\s*Amenities|Remarks|Booking\s*Terms)/i) ||
    extractSection(text, /Incl\s*:\s*/i, /\n\s*(?:Book\s*now|Room\s*Description|2\s*Adult|3\s*Adult)/i);
  const inclusions = splitBulletsOrPipes(inclBlock);

  let roomSizeOrBed = '';
  const sizeM = text.match(/(\d{3,4}\s*sq\s*(?:feet|ft))/i);
  if (sizeM) roomSizeOrBed = sizeM[1];

  const roomDescBlock = extractSection(
    text,
    /(?:Room\s*Description\s*:|Room\s*Type\s*and\s*Amenities\s*)/i,
    /\n\s*(?:Guest\s*Details|Package\s*Details|Special\s*Service|Remarks|2\s*Adult|3\s*Adult)/i
  );
  const roomAmenities = uniqueNonEmpty(
    roomDescBlock
      .split(/\n|,(?![^()]*\))/)
      .map((s) => s.trim())
      .filter((s) => s.length > 2 && !/^(?:Deluxe Room|Breakfast|1 Adult|549 sq feet)$/i.test(s))
  ).slice(0, 30);

  if (roomType || mealPlan || inclusions.length > 0 || adultNames.length > 0) {
    voucher.rooms.push({
      roomNumber: 1,
      roomType: roomType || '',
      adultsCount: voucher.totalAdults,
      childrenCount: voucher.totalChildren,
      adultNames,
      childNames,
      mealPlan: mealPlan || inclusions[0] || '',
      inclusions,
      roomSizeOrBed,
      roomAmenities,
    });
  }

  // 5. Special Service Request & Remarks
  const reqM = text.match(/Special\s*Service\s*Request\s*[:\-\n]?\s*([^\n]+)/i);
  if (reqM && !/^(?:no|none|nil)$/i.test(reqM[1].trim())) {
    voucher.specialServiceRequest = reqM[1].trim();
  }

  const remarksBlock = extractSection(
    text,
    /\n\s*Remarks\s*/i,
    /\n\s*(?:Agent\s*Remarks|Booking\s*Terms\s*&\s*Conditions|Hotel\s*Policies)/i
  );
  voucher.remarks = splitBulletsOrPipes(remarksBlock);

  // 6. Important Policies, Instructions & Fees
  const idSection = extractSection(
    text,
    /ID\s*Proof\s*Related\s*/i,
    /\n\s*(?:Must\s*read|Guest\s*Profile|Pet\(s\)|Hotel\s*Amenities)/i
  );
  voucher.idProofPolicy = splitBulletsOrPipes(idSection);

  const guestProfileSection = extractSection(
    text,
    /Guest\s*Profile\s*/i,
    /\n\s*(?:Pet\(s\)\s*Related|Hotel\s*Amenities|Hotel\s*Policies)/i
  );
  voucher.guestProfilePolicy = splitBulletsOrPipes(guestProfileSection);

  const petsSection = extractSection(
    text,
    /Pet\(s\)\s*Related\s*/i,
    /\n\s*(?:Hotel\s*Amenities|Booking\s*Terms)/i
  );
  voucher.petsPolicy = splitBulletsOrPipes(petsSection);

  const checkInInstrSection =
    extractSection(text, /CheckIn\s*Instructions\s*:\s*/i, /\n\s*(?:Special\s*Instructions|Minimum\s*CheckIn|Mandatory\s*Fees)/i) ||
    extractSection(text, /Must\s*read\s*/i, /\n\s*(?:Optional\s*:|Guest\s*Profile|Pet\(s\)|Hotel\s*Amenities)/i);
  voucher.checkInInstructions = splitBulletsOrPipes(checkInInstrSection);

  const specialInstrSection = extractSection(
    text,
    /Special\s*Instructions\s*:\s*/i,
    /\n\s*(?:Minimum\s*CheckIn|Mandatory\s*Fees|Optional\s*Fees)/i
  );
  voucher.specialInstructions = splitBulletsOrPipes(specialInstrSection);

  const minAgeM = text.match(/Minimum\s*CheckIn\s*Age\s*:\s*(\d+)/i);
  if (minAgeM) {
    voucher.guestProfilePolicy = uniqueNonEmpty([
      `Minimum Check-in Age: ${minAgeM[1]} years`,
      ...voucher.guestProfilePolicy,
    ]);
  }

  const mandatorySection = extractSection(
    text,
    /Mandatory\s*Fees\s*:\s*/i,
    /\n\s*(?:Optional\s*Fees|Cards\s*Accepted|Contact\s*Details)/i
  );
  voucher.mandatoryFees = splitBulletsOrPipes(mandatorySection).filter(
    (l) => !/we have included all charges|you'll be asked to pay/i.test(l)
  );

  const optionalSection =
    extractSection(text, /Optional\s*Fees\s*:\s*/i, /\n\s*(?:The\s*above\s*list|Cards\s*Accepted|Reservations\s*are\s*required)/i) ||
    extractSection(text, /Optional\s*:\s*/i, /\n\s*(?:Guest\s*Profile|Pet\(s\)|Hotel\s*Amenities)/i);
  voucher.optionalFees = splitBulletsOrPipes(optionalSection).filter(
    (l) => !/^the above list may not be comprehensive/i.test(l)
  );

  const cardsM = text.match(/Cards\s*Accepted\s*:\s*([^\n]+)/i);
  if (cardsM) voucher.cardsAccepted = cardsM[1].trim();

  const termsSection = extractSection(
    text,
    /Booking\s*Terms\s*&\s*Conditions\s*/i,
    /\n\s*(?:Hotel\s*Policies|Contact\s*Details)/i
  );
  voucher.bookingTermsAndConditions = splitBulletsOrPipes(termsSection);

  const policiesTail = extractSection(
    text,
    /Hotel\s*Policies\s*/i,
    /\n\s*(?:CheckIn\s*Time|CheckIn\s*Instructions|Contact\s*Details)/i
  );
  const extraAfterCards = extractSection(
    text,
    /Cards\s*Accepted\s*:[^\n]+\n/i,
    /\n\s*(?:Extra\s*person\s*charges|Contact\s*Details)/i
  );
  voucher.hotelPolicies = uniqueNonEmpty([
    ...splitBulletsOrPipes(policiesTail),
    ...splitBulletsOrPipes(extraAfterCards),
  ]).filter((p) => !/^(?:CheckIn|CheckOut)\s*Time/i.test(p) && !/mytravelagent\.online/i.test(p));

  // 7. Categorized Hotel Amenities
  const amenityCats = [
    'Common Area',
    'Entertainment',
    'Business Center and Conferences',
    'Basic Facilities',
    'Media and technology',
    'Food and Drinks',
    'Room Amenities',
    'Beauty and Spa',
    'Other Facilities',
    'Payment Services',
    'Outdoor Activities and Sports',
    'General Services',
    'Safety and Security',
    'Transfers',
    'Health and wellness',
    'Shopping',
    'Family and kids',
  ];
  const amenitiesBlock = extractSection(
    text,
    /Hotel\s*Amenities\s*/i,
    /\n\s*(?:Please\s*think\s*twice|Contact\s*Details|$)/i
  );
  if (amenitiesBlock) {
    for (const cat of amenityCats) {
      const catReg = new RegExp(
        `(?:^|\\n)\\s*[•●\\s]*${cat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n([\\s\\S]*?)(?=\\n\\s*[•●\\s]*(?:${amenityCats.join('|')}|Please think)|$)`,
        'i'
      );
      const m = catReg.exec(amenitiesBlock);
      if (m && m[1]) {
        const cleanedItems = m[1].replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleanedItems) {
          voucher.hotelAmenities.push({ category: cat, items: cleanedItems });
        }
      }
    }
  }

  return voucher;
}

/**
 * Generates a formatted WhatsApp confirmation summary for the confirmed hotel voucher.
 * Never fabricates guest names if omitted from the uploaded voucher.
 */
export function generateHotelVoucherWhatsAppSummary(
  voucher: HotelVoucherDetails,
  agencyName: string = 'Travel BZAR',
  agencyPhone: string = '+91 9007210697',
  agencyLocation: string = 'Dhanbad, Jharkhand'
): string {
  const confRef = voucher.hotelConfirmationNo || voucher.confirmationNo || voucher.bookingId || '';
  const paxSummary = `${voucher.totalAdults} Adult${voucher.totalAdults > 1 ? 's' : ''}${
    voucher.totalChildren > 0 ? `, ${voucher.totalChildren} Child${voucher.totalChildren > 1 ? 'ren' : ''}` : ''
  }`;
  const primaryRoom = voucher.rooms[0];
  const guestName = voucher.leadGuestName || primaryRoom?.adultNames?.[0] || '';

  let text = `🏨 *CONFIRMED HOTEL VOUCHER — ${agencyName.toUpperCase()}*\n`;
  text += `✅ *Status:* ${voucher.bookingStatus || 'CONFIRMED'}\n`;
  if (confRef) {
    text += `📌 *Hotel Confirmation No:* *${confRef}*\n`;
  }
  if (voucher.bookingId && voucher.bookingId !== confRef) {
    text += `🆔 *Booking Reference:* ${voucher.bookingId}\n`;
  }
  text += `───────────────────────\n\n`;

  if (voucher.hotelName) {
    text += `🏢 *${voucher.hotelName}*${voucher.starRating ? ` (${voucher.starRating})` : ''}\n`;
  }
  if (voucher.hotelAddress) text += `📍 ${voucher.hotelAddress}\n`;
  if (voucher.hotelPhone) text += `📞 Hotel Desk: ${voucher.hotelPhone}\n`;
  text += `\n`;

  if (guestName) {
    text += `👤 *Lead Guest:* ${guestName}\n`;
  }
  text += `📅 *Check-In:* *${voucher.checkInDate || 'As per voucher'}*${voucher.checkInTime ? ` (${voucher.checkInTime})` : ''}\n`;
  text += `📅 *Check-Out:* *${voucher.checkOutDate || 'As per voucher'}*${voucher.checkOutTime ? ` (${voucher.checkOutTime})` : ''}\n`;
  text += `🌙 *Duration:* ${voucher.nights} Night${voucher.nights > 1 ? 's' : ''} | 👥 ${paxSummary}\n\n`;

  if (voucher.rooms.length > 0) {
    text += `🛏️ *ROOM & INCLUSIONS:*\n`;
    voucher.rooms.forEach((r) => {
      text += `• *Room ${r.roomNumber}:* ${r.roomType}${r.mealPlan ? ` (${r.mealPlan})` : ''}\n`;
      if (r.inclusions.length > 0) {
        text += `  ✓ ${r.inclusions.slice(0, 3).join(' • ')}\n`;
      }
    });
    text += `\n`;
  }

  if (voucher.mandatoryFees.length > 0) {
    text += `⚠️ *Important Property Charges:*\n`;
    voucher.mandatoryFees.slice(0, 3).forEach((f) => {
      text += `• ${f}\n`;
    });
    text += `\n`;
  }

  text += `📌 *Check-In Reminder:*\n`;
  text += `• Please carry original Govt Photo ID (Passport & Visa for foreign nationals).\n`;
  text += `• Branded PDF voucher with complete hotel policies & amenities is attached.\n\n`;

  text += `📞 *24x7 Travel BZAR Concierge:* ${agencyPhone}\n`;
  text += `📍 ${agencyLocation}`;

  return text;
}
