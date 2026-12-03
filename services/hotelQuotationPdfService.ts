import { PDFDocument, StandardFonts } from 'pdf-lib';
import { HotelBookingDetails, HotelPricingQuote } from './hotelQuoteService';
import {
  TB_PDF_COLORS,
  cleanPdfText as clean,
  loadTravelBzarPdfLogo,
  drawTravelBzarPdfHeader,
  drawTravelBzarPdfFooter,
  drawTriColorAccentBar,
} from './pdfBrandTheme';

/**
 * Generates an official, high-resolution Travel BZAR Branded Hotel Quotation PDF.
 * Styled with the Travel BZAR tri-color palette (Blue, Green, Red) and actual logo.
 */
export async function generateTravelBzarHotelQuotationPdf(
  hotel: HotelBookingDetails,
  quote: HotelPricingQuote,
  agencyName: string = 'Travel BZAR',
  agencyPhone: string = '+91 9007210697',
  agencyLocation: string = 'Dhanbad, Jharkhand'
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  // Standard A4 Size: 595.28 x 841.89 points
  const page = pdfDoc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helveticaOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const logoImage = await loadTravelBzarPdfLogo(pdfDoc);

  const left = 36;
  const right = width - 36;
  const contentWidth = right - left;
  let cursorY = height - 32;

  const refDateText = new Date()
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    .toUpperCase();

  // 1. TOP BRAND HEADER WITH ACTUAL LOGO & TRI-COLOR RIBBON
  cursorY = drawTravelBzarPdfHeader({
    page,
    logoImage,
    fontBold: helveticaBold,
    fontRegular: helvetica,
    left,
    right,
    topY: cursorY,
    documentTitle: 'HOTEL STAY QUOTATION',
    subtitleText: 'PREMIUM HOTEL & RESORT CONCIERGE',
    agencyName,
    rightBadgeLabel: 'DATE',
    rightBadgeValue: refDateStrFallback(refDateText),
  });

  cursorY -= 14;

  // 2. HOTEL OVERVIEW HERO CARD
  const heroCardHeight = 68;
  page.drawRectangle({
    x: left,
    y: cursorY - heroCardHeight,
    width: contentWidth,
    height: heroCardHeight,
    color: TB_PDF_COLORS.softBlueBg,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  // Left brand stripe (Blue)
  page.drawRectangle({
    x: left,
    y: cursorY - heroCardHeight,
    width: 4,
    height: heroCardHeight,
    color: TB_PDF_COLORS.brandBlue,
  });

  page.drawText(clean(hotel.hotelName || 'Selected Hotel Property'), {
    x: left + 14,
    y: cursorY - 20,
    size: 13,
    font: helveticaBold,
    color: TB_PDF_COLORS.navyDark,
  });

  page.drawText(clean(`Location: ${hotel.location || 'Prime Location'}${hotel.starRating ? ` · ${hotel.starRating}` : ''}`), {
    x: left + 14,
    y: cursorY - 36,
    size: 8.5,
    font: helvetica,
    color: TB_PDF_COLORS.slateMuted,
  });

  // Bottom badges inside Hero Card: Green verified badge + Red urgency highlight pill
  page.drawText('EXCLUSIVE NEGOTIATED CORPORATE RATE', {
    x: left + 14,
    y: cursorY - 54,
    size: 7.5,
    font: helveticaBold,
    color: TB_PDF_COLORS.primaryGreen,
  });

  const hotDealText = 'SPECIAL PARTNER PRIVILEGE';
  const hotDealW = helveticaBold.widthOfTextAtSize(hotDealText, 7) + 12;
  page.drawRectangle({
    x: right - hotDealW - 12,
    y: cursorY - 58,
    width: hotDealW,
    height: 14,
    color: TB_PDF_COLORS.brandRed,
  });
  page.drawText(hotDealText, {
    x: right - hotDealW - 6,
    y: cursorY - 53.5,
    size: 7,
    font: helveticaBold,
    color: TB_PDF_COLORS.pureWhite,
  });

  cursorY -= heroCardHeight + 14;

  // 3. STAY DURATION & GUEST SUMMARY STRIP
  const metaBoxHeight = 54;
  page.drawRectangle({
    x: left,
    y: cursorY - metaBoxHeight,
    width: contentWidth,
    height: metaBoxHeight,
    color: TB_PDF_COLORS.pureWhite,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  const colWidth = contentWidth / 4;

  // Col 1: CHECK-IN
  page.drawText('CHECK-IN', { x: left + 14, y: cursorY - 16, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(hotel.checkInDate || 'TBD'), { x: left + 14, y: cursorY - 30, size: 9.5, font: helveticaBold, color: TB_PDF_COLORS.slateDark });
  page.drawText(clean(hotel.checkInTime), { x: left + 14, y: cursorY - 43, size: 7.5, font: helvetica, color: TB_PDF_COLORS.slateMuted });

  // Col 2: CHECK-OUT
  page.drawText('CHECK-OUT', { x: left + colWidth + 8, y: cursorY - 16, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(hotel.checkOutDate || 'TBD'), { x: left + colWidth + 8, y: cursorY - 30, size: 9.5, font: helveticaBold, color: TB_PDF_COLORS.slateDark });
  page.drawText(clean(hotel.checkOutTime), { x: left + colWidth + 8, y: cursorY - 43, size: 7.5, font: helvetica, color: TB_PDF_COLORS.slateMuted });

  // Col 3: DURATION (Green highlight)
  page.drawText('STAY DURATION', { x: left + colWidth * 2 + 8, y: cursorY - 16, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.primaryGreen });
  page.drawText(`${hotel.nights} Night${hotel.nights > 1 ? 's' : ''}`, { x: left + colWidth * 2 + 8, y: cursorY - 33, size: 11.5, font: helveticaBold, color: TB_PDF_COLORS.primaryGreen });

  // Col 4: GUESTS & ROOMS (Red highlight label)
  page.drawText('GUESTS & ROOMS', { x: left + colWidth * 3 + 8, y: cursorY - 16, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandRed });
  page.drawText(clean(hotel.guestSummary || `${hotel.adultsCount} Adults, ${hotel.roomsCount} Room`), {
    x: left + colWidth * 3 + 8,
    y: cursorY - 33,
    size: 9.5,
    font: helveticaBold,
    color: TB_PDF_COLORS.slateDark,
  });

  cursorY -= metaBoxHeight + 16;

  // 4. ROOM DETAILS & SPECIAL INCLUSIONS
  page.drawText('ROOM CATEGORY & PACKAGE INCLUSIONS', {
    x: left,
    y: cursorY,
    size: 9.5,
    font: helveticaBold,
    color: TB_PDF_COLORS.brandBlue,
  });

  cursorY -= 10;

  const roomBoxHeight = 105;
  page.drawRectangle({
    x: left,
    y: cursorY - roomBoxHeight,
    width: contentWidth,
    height: roomBoxHeight,
    color: TB_PDF_COLORS.pureWhite,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  page.drawRectangle({
    x: left,
    y: cursorY - 24,
    width: contentWidth,
    height: 24,
    color: TB_PDF_COLORS.cardBg,
  });
  page.drawRectangle({
    x: left,
    y: cursorY - 24,
    width: 4,
    height: 24,
    color: TB_PDF_COLORS.primaryGreen,
  });
  page.drawLine({
    start: { x: left, y: cursorY - 24 },
    end: { x: right, y: cursorY - 24 },
    thickness: 1,
    color: TB_PDF_COLORS.slateLightBorder,
  });

  page.drawText(clean(`Room Type: ${hotel.roomType || 'Standard Deluxe Room'}`), {
    x: left + 14,
    y: cursorY - 16,
    size: 9.5,
    font: helveticaBold,
    color: TB_PDF_COLORS.navyDark,
  });

  const mealLabel = clean(`Meal Plan: ${hotel.mealPlan || 'Included'}`);
  const mealW = helveticaBold.widthOfTextAtSize(mealLabel, 8.5);
  page.drawText(mealLabel, {
    x: right - mealW - 14,
    y: cursorY - 16,
    size: 8.5,
    font: helveticaBold,
    color: TB_PDF_COLORS.primaryGreen,
  });

  let incY = cursorY - 42;
  const incList = hotel.inclusions.length > 0
    ? hotel.inclusions
    : ['Room with Complimentary Breakfast', '20% Special Privilege on Spa & Wellness', '20% Privilege on Food & Beverage Services'];

  incList.slice(0, 4).forEach((inc, i) => {
    page.drawCircle({
      x: left + 18,
      y: incY + 2.5,
      size: 2.2,
      color: i % 2 === 0 ? TB_PDF_COLORS.primaryGreen : TB_PDF_COLORS.brandBlue,
    });
    page.drawText(clean(inc), {
      x: left + 28,
      y: incY,
      size: 8,
      font: helvetica,
      color: TB_PDF_COLORS.slateDark,
    });
    incY -= 15;
  });

  cursorY -= roomBoxHeight + 16;

  // 5. EXCLUSIVE PRICING & SAVINGS BREAKDOWN (Red / Blue / Green 3-column comparison)
  page.drawText('PRICING & EXCLUSIVE CLIENT SAVINGS', {
    x: left,
    y: cursorY,
    size: 9.5,
    font: helveticaBold,
    color: TB_PDF_COLORS.brandBlue,
  });

  cursorY -= 10;

  const priceCardHeight = 92;
  page.drawRectangle({
    x: left,
    y: cursorY - priceCardHeight,
    width: contentWidth,
    height: priceCardHeight,
    color: TB_PDF_COLORS.cardBg,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  const pColWidth = contentWidth / 3;

  // Col 1: Public Rate (Red comparison accent)
  page.drawText('STANDARD PUBLIC RATE', { x: left + 16, y: cursorY - 22, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandRed });
  page.drawText(`INR ${quote.customerAppPrice.toLocaleString('en-IN')}`, { x: left + 16, y: cursorY - 44, size: 14, font: helveticaBold, color: TB_PDF_COLORS.slateMuted });
  page.drawText('Online Hotel Portal Price', { x: left + 16, y: cursorY - 60, size: 7, font: helvetica, color: TB_PDF_COLORS.slateMuted });

  // Col 2: Privilege Discount (Blue & Red/Green savings)
  page.drawText('TRAVEL BZAR PRIVILEGE', { x: left + pColWidth + 14, y: cursorY - 22, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  const discText = quote.customerDiscountAmount > 0
    ? `- INR ${quote.customerDiscountAmount.toLocaleString('en-IN')} (${quote.customerDiscountPercent}% OFF)`
    : 'Best Guaranteed Rate';
  page.drawText(discText, { x: left + pColWidth + 14, y: cursorY - 44, size: 11.5, font: helveticaBold, color: TB_PDF_COLORS.brandRed });
  page.drawText('Direct Negotiated Savings', { x: left + pColWidth + 14, y: cursorY - 60, size: 7, font: helvetica, color: TB_PDF_COLORS.slateMuted });

  // Col 3: Final Quoted Price (Soft Green Box with Green Highlight)
  page.drawRectangle({
    x: left + pColWidth * 2 + 4,
    y: cursorY - priceCardHeight + 6,
    width: pColWidth - 10,
    height: priceCardHeight - 12,
    color: TB_PDF_COLORS.softGreenBg,
    borderColor: TB_PDF_COLORS.primaryGreen,
    borderWidth: 1,
  });
  page.drawText('EXCLUSIVE QUOTED PRICE', { x: left + pColWidth * 2 + 14, y: cursorY - 22, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.navyDark });
  page.drawText(`INR ${quote.quotedPrice.toLocaleString('en-IN')}`, { x: left + pColWidth * 2 + 14, y: cursorY - 46, size: 17, font: helveticaBold, color: TB_PDF_COLORS.primaryGreen });
  page.drawText('Inclusive of all taxes & fees', { x: left + pColWidth * 2 + 14, y: cursorY - 62, size: 7, font: helveticaOblique, color: TB_PDF_COLORS.slateMuted });

  cursorY -= priceCardHeight + 16;

  // 6. BOOKING ADVISORY NOTES
  drawTriColorAccentBar(page, left, cursorY + 8, 90, 2);
  page.drawText('RESERVATION NOTES & POLICIES', {
    x: left,
    y: cursorY - 4,
    size: 9,
    font: helveticaBold,
    color: TB_PDF_COLORS.brandBlue,
  });

  cursorY -= 16;

  const notes = [
    'Room reservation and special corporate rate are live and subject to hotel availability at final booking.',
    'Official hotel confirmation voucher with booking reference is issued immediately upon confirmation.',
    'Standard hotel check-in requires a valid government-issued photo ID for all adult occupants.',
    'Early check-in and late check-out are subject to hotel availability and policies.',
  ];

  notes.forEach((n, i) => {
    const dotColor = i === 0 ? TB_PDF_COLORS.brandRed : i % 2 === 1 ? TB_PDF_COLORS.primaryGreen : TB_PDF_COLORS.brandBlue;
    page.drawCircle({ x: left + 5, y: cursorY + 2.5, size: 2, color: dotColor });
    page.drawText(n, { x: left + 14, y: cursorY, size: 7.5, font: helvetica, color: TB_PDF_COLORS.slateMuted });
    cursorY -= 13;
  });

  // 7. BOTTOM BRAND CONCIERGE FOOTER
  drawTravelBzarPdfFooter({
    page,
    fontBold: helveticaBold,
    fontRegular: helvetica,
    left,
    right,
    bottomY: 32,
    agencyName,
    agencyPhone,
    agencyLocation,
    tagline: 'HOSPITALITY & STAY CONCIERGE',
    ctaText: 'BOOK VIA WHATSAPP',
  });

  return await pdfDoc.save();
}

function refDateStrFallback(v: string): string {
  return v || 'TODAY';
}
