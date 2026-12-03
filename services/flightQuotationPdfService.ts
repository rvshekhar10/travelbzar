import { PDFDocument, StandardFonts } from 'pdf-lib';
import { TripHeaderDetails, ExtractedFlightOption, MarkupSettings, calculateQuotedFare, getCancellationFee } from './flightQuoteService';
import {
  TB_PDF_COLORS,
  cleanPdfText as clean,
  loadTravelBzarPdfLogo,
  drawTravelBzarPdfHeader,
  drawTravelBzarPdfFooter,
  drawTriColorAccentBar,
} from './pdfBrandTheme';

/**
 * Generates an official, high-resolution Travel BZAR Flight Quotation PDF document.
 * Styled with the Travel BZAR tri-color palette (Blue, Green, Red) and actual logo.
 */
export async function generateTravelBzarQuotationPdf(
  trip: TripHeaderDetails,
  flights: ExtractedFlightOption[],
  settings: MarkupSettings
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  // Standard A4 Size: 595.28 x 841.89 points
  const page = pdfDoc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const logoImage = await loadTravelBzarPdfLogo(pdfDoc);

  const left = 36;
  const right = width - 36;
  const contentWidth = right - left;
  let cursorY = height - 32;

  const refDateStr = new Date()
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
    documentTitle: 'FLIGHT QUOTATION',
    subtitleText: 'PREMIUM AIRLINE & MOBILITY CONCIERGE',
    agencyName: settings.agencyName,
    rightBadgeLabel: 'DATE',
    rightBadgeValue: refDateStr,
  });

  cursorY -= 14;

  // 2. TRIP DETAILS SUMMARY STRIP
  const tripBoxHeight = 56;
  page.drawRectangle({
    x: left,
    y: cursorY - tripBoxHeight,
    width: contentWidth,
    height: tripBoxHeight,
    color: TB_PDF_COLORS.softBlueBg,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  // Blue left accent bar
  page.drawRectangle({
    x: left,
    y: cursorY - tripBoxHeight,
    width: 4,
    height: tripBoxHeight,
    color: TB_PDF_COLORS.brandBlue,
  });

  const colWidth = contentWidth / 5;

  // Col 1: Trip Type & Customer
  page.drawText(trip.customerName ? clean(`For: ${trip.customerName}`) : 'Flight Enquiry', {
    x: left + 14,
    y: cursorY - 17,
    size: 9,
    font: helveticaBold,
    color: TB_PDF_COLORS.navyDark,
  });
  page.drawText(clean(`${trip.tripType === 'return' ? 'ROUND TRIP' : 'ONE WAY'} · ${trip.cabinClass}`), {
    x: left + 14,
    y: cursorY - 30,
    size: 7.5,
    font: helvetica,
    color: TB_PDF_COLORS.slateMuted,
  });
  page.drawText('VERIFIED LIVE RATES', {
    x: left + 14,
    y: cursorY - 44,
    size: 7.2,
    font: helveticaBold,
    color: TB_PDF_COLORS.primaryGreen,
  });

  // Col 2: FROM
  page.drawText('FROM', { x: left + colWidth + 8, y: cursorY - 17, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(trip.fromCity || 'TBD'), { x: left + colWidth + 8, y: cursorY - 34, size: 11, font: helveticaBold, color: TB_PDF_COLORS.navyDark });

  // Col 3: TO
  page.drawText('TO', { x: left + colWidth * 2 + 8, y: cursorY - 17, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(trip.toCity || 'TBD'), { x: left + colWidth * 2 + 8, y: cursorY - 34, size: 11, font: helveticaBold, color: TB_PDF_COLORS.navyDark });

  // Col 4: DATES
  page.drawText('TRAVEL DATE(S)', { x: left + colWidth * 3 + 8, y: cursorY - 17, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  const dateStr = trip.tripType === 'return' && trip.returnDate
    ? `${clean(trip.departDate)} - ${clean(trip.returnDate)}`
    : clean(trip.departDate || 'TBD');
  page.drawText(dateStr, { x: left + colWidth * 3 + 8, y: cursorY - 34, size: 9, font: helveticaBold, color: TB_PDF_COLORS.slateDark });

  // Col 5: PASSENGERS (with Red highlight)
  page.drawText('PASSENGERS', { x: left + colWidth * 4 + 8, y: cursorY - 17, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandRed });
  page.drawText(`${trip.passengerCount} Pax`, { x: left + colWidth * 4 + 8, y: cursorY - 34, size: 11, font: helveticaBold, color: TB_PDF_COLORS.navyDark });

  cursorY -= tripBoxHeight + 16;

  // 3. AVAILABLE FLIGHT OPTIONS HEADER
  page.drawText('RECOMMENDED FLIGHT OPTIONS', {
    x: left,
    y: cursorY,
    size: 10,
    font: helveticaBold,
    color: TB_PDF_COLORS.brandBlue,
  });

  const liveTag = 'LIVE QUOTE · SUBJECT TO SEAT AVAILABILITY';
  const liveTagW = helveticaBold.widthOfTextAtSize(liveTag, 7);
  page.drawText(liveTag, {
    x: right - liveTagW,
    y: cursorY + 1,
    size: 7,
    font: helveticaBold,
    color: TB_PDF_COLORS.brandRed,
  });

  cursorY -= 10;

  const paxCount = Math.max(1, trip.passengerCount || 1);

  flights.slice(0, 5).forEach((opt, idx) => {
    const { finalFare } = calculateQuotedFare(opt.baseFare, opt.fareCategory, settings, paxCount);
    const totalOfferPrice = opt.offerPrice && opt.offerPrice > 0 ? opt.offerPrice : finalFare;
    const perPaxOfferPrice = Math.round(totalOfferPrice / paxCount);
    const cancel = getCancellationFee(opt.airline, opt.fareCategory, settings);

    const cardHeight = 90;
    page.drawRectangle({
      x: left,
      y: cursorY - cardHeight,
      width: contentWidth,
      height: cardHeight,
      color: TB_PDF_COLORS.pureWhite,
      borderColor: TB_PDF_COLORS.slateLightBorder,
      borderWidth: 1,
    });

    // Option Header Strip inside card (Navy/Blue tinted)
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

    // Airline & Flight No
    page.drawText(clean(`Option ${idx + 1}: ${opt.airline} (${opt.flightNumber || 'Direct'})`), {
      x: left + 12,
      y: cursorY - 16,
      size: 9.5,
      font: helveticaBold,
      color: TB_PDF_COLORS.navyDark,
    });

    // Fare Category Badge Pill (Red for non-refundable, Green/Blue for standard/flex)
    const isSpecial = opt.fareCategory === 'special_non_refundable';
    const catName =
      opt.fareCategory === 'sme'
        ? 'SME CORPORATE'
        : isSpecial
        ? 'SPECIAL NON-REFUNDABLE'
        : opt.fareCategory === 'flex'
        ? 'FLEXI PLUS'
        : opt.fareCategory === 'classic'
        ? 'CLASSIC FARE'
        : 'VALUE SAVER';

    const catTextW = helveticaBold.widthOfTextAtSize(catName, 7);
    const catPillW = catTextW + 12;
    page.drawRectangle({
      x: right - catPillW - 10,
      y: cursorY - 19,
      width: catPillW,
      height: 14,
      color: isSpecial ? TB_PDF_COLORS.softRedBg : opt.fareCategory === 'sme' ? TB_PDF_COLORS.softBlueBg : TB_PDF_COLORS.softGreenBg,
    });
    page.drawText(catName, {
      x: right - catPillW - 4,
      y: cursorY - 14.5,
      size: 7,
      font: helveticaBold,
      color: isSpecial ? TB_PDF_COLORS.brandRed : opt.fareCategory === 'sme' ? TB_PDF_COLORS.brandBlue : TB_PDF_COLORS.primaryGreen,
    });

    // Departure & Arrival times
    const timeY = cursorY - 45;
    page.drawText(clean(opt.departureTime || '--:--'), {
      x: left + 14,
      y: timeY,
      size: 15,
      font: helveticaBold,
      color: TB_PDF_COLORS.navyDark,
    });
    page.drawText(clean(trip.fromCity || 'Origin'), {
      x: left + 14,
      y: timeY - 14,
      size: 8,
      font: helvetica,
      color: TB_PDF_COLORS.slateMuted,
    });

    // Flight route duration with Blue/Green/Red visual connector
    const midX = left + 175;
    page.drawText(clean(opt.duration || '2h 10m'), {
      x: midX - 20,
      y: timeY + 6,
      size: 7.5,
      font: helveticaBold,
      color: TB_PDF_COLORS.brandBlue,
    });
    page.drawLine({
      start: { x: midX - 38, y: timeY - 2 },
      end: { x: midX + 38, y: timeY - 2 },
      thickness: 1.5,
      color: TB_PDF_COLORS.brandBlue,
    });
    page.drawCircle({ x: midX - 38, y: timeY - 2, size: 2.5, color: TB_PDF_COLORS.primaryGreen });
    page.drawCircle({ x: midX, y: timeY - 2, size: 3, color: TB_PDF_COLORS.brandRed });
    page.drawCircle({ x: midX + 38, y: timeY - 2, size: 2.5, color: TB_PDF_COLORS.primaryGreen });
    page.drawText(clean(opt.stops || 'Non-stop'), {
      x: midX - 18,
      y: timeY - 13,
      size: 7.5,
      font: helveticaBold,
      color: TB_PDF_COLORS.primaryGreen,
    });

    // Arrival time
    page.drawText(clean(opt.arrivalTime || '--:--'), {
      x: left + 245,
      y: timeY,
      size: 15,
      font: helveticaBold,
      color: TB_PDF_COLORS.navyDark,
    });
    page.drawText(clean(trip.toCity || 'Destination'), {
      x: left + 245,
      y: timeY - 14,
      size: 8,
      font: helvetica,
      color: TB_PDF_COLORS.slateMuted,
    });

    // Soft-Green Highlighted Offer Price Panel on the right
    const priceBoxX = right - 170;
    page.drawRectangle({
      x: priceBoxX - 8,
      y: cursorY - 68,
      width: 170,
      height: 40,
      color: TB_PDF_COLORS.softGreenBg,
      borderColor: TB_PDF_COLORS.primaryGreen,
      borderWidth: 0.75,
    });

    page.drawText(paxCount > 1 ? `TOTAL (${paxCount} PAX)` : 'OFFER PRICE', {
      x: priceBoxX,
      y: timeY + 5,
      size: 7,
      font: helveticaBold,
      color: TB_PDF_COLORS.brandBlue,
    });

    const priceText = `INR ${totalOfferPrice.toLocaleString('en-IN')}`;
    page.drawText(priceText, {
      x: priceBoxX,
      y: timeY - 9,
      size: 13.5,
      font: helveticaBold,
      color: TB_PDF_COLORS.primaryGreen,
    });

    const paxTotalText = paxCount > 1
      ? `All ${paxCount} Pax (~INR ${perPaxOfferPrice.toLocaleString('en-IN')}/pax)`
      : 'Per Adult / All Inclusive';
    page.drawText(clean(paxTotalText), {
      x: priceBoxX,
      y: timeY - 20,
      size: 6.8,
      font: helveticaBold,
      color: TB_PDF_COLORS.slateMuted,
    });

    // Inclusions & Cancellation footer strip inside the card
    const inclY = cursorY - 80;
    const inclLeft = clean(`Baggage: Cabin ${opt.cabinBaggage || '7 Kg'} · Check-in ${opt.checkInBaggage || '15 Kg'}${opt.mealIncluded ? ' · Meal' : ''}${opt.seatIncluded ? ' · Seat' : ''}`);
    page.drawText(inclLeft, {
      x: left + 12,
      y: inclY,
      size: 7,
      font: helvetica,
      color: TB_PDF_COLORS.slateDark,
    });

    const cancelText = clean(`Cancel: ${cancel.note}`);
    const cancelW = helveticaBold.widthOfTextAtSize(cancelText, 7);
    page.drawText(cancelText, {
      x: right - cancelW - 10,
      y: inclY,
      size: 7,
      font: helveticaBold,
      color: TB_PDF_COLORS.brandRed,
    });

    cursorY -= cardHeight + 9;
  });

  // 4. IMPORTANT TERMS & BOOKING INSTRUCTIONS (render only if space permits cleanly above footer)
  if (cursorY > 140) {
    cursorY -= 4;
    drawTriColorAccentBar(page, left, cursorY + 8, 90, 2);
    page.drawText('IMPORTANT BOOKING NOTES', {
      x: left,
      y: cursorY - 4,
      size: 9,
      font: helveticaBold,
      color: TB_PDF_COLORS.brandBlue,
    });

    cursorY -= 16;

    const notes = [
      'Airfares and seat inventory are live and subject to airline availability at the time of final ticketing.',
      'Instant booking confirmation & verified e-ticket delivered directly to your WhatsApp.',
      'Cancellation, reschedule and date change penalties are governed by individual airline fare rules.',
      'Government photo ID is mandatory for airport entry and check-in for all passengers.',
    ];

    notes.forEach((note, i) => {
      if (cursorY < 95) return;
      const dotColor = i === 0 ? TB_PDF_COLORS.brandRed : i % 2 === 1 ? TB_PDF_COLORS.primaryGreen : TB_PDF_COLORS.brandBlue;
      page.drawCircle({ x: left + 5, y: cursorY + 2.5, size: 2, color: dotColor });
      page.drawText(note, {
        x: left + 14,
        y: cursorY,
        size: 7.4,
        font: helvetica,
        color: TB_PDF_COLORS.slateMuted,
      });
      cursorY -= 12.5;
    });
  }

  // 5. BOTTOM BRAND CONCIERGE BANNER
  drawTravelBzarPdfFooter({
    page,
    fontBold: helveticaBold,
    fontRegular: helvetica,
    left,
    right,
    bottomY: 32,
    agencyName: settings.agencyName,
    agencyPhone: settings.agencyPhone,
    agencyLocation: settings.agencyLocation,
    tagline: 'FLIGHT & AIRPORT CONCIERGE',
    ctaText: 'REPLY TO CONFIRM',
  });

  return await pdfDoc.save();
}
