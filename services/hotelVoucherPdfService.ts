import { PDFDocument, PDFPage, PDFFont, StandardFonts } from 'pdf-lib';
import { HotelVoucherDetails, sanitizeSupplierBranding } from './hotelVoucherService';
import {
  TB_PDF_COLORS,
  cleanPdfText as clean,
  loadTravelBzarPdfLogo,
  drawTravelBzarPdfHeader,
  drawTravelBzarPdfFooter,
  drawTriColorAccentBar,
} from './pdfBrandTheme';

/**
 * Wraps text into exact-width lines using the given PDF font & size.
 */
function wrapTextLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = clean(text);
  if (!safe) return [];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    // Handle super long tokens (emails/URLs) gracefully
    if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
      if (current) {
        lines.push(current);
        current = '';
      }
      let chunk = '';
      for (const ch of word) {
        if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a rich, multi-page Travel BZAR Branded Hotel Confirmation Voucher PDF.
 * Automatically paginates all room details, guest lists, mandatory/optional fees,
 * check-in instructions, booking terms, and categorized hotel amenities with zero clipping.
 */
export async function generateTravelBzarHotelVoucherPdf(
  voucher: HotelVoucherDetails,
  agencyName: string = 'Travel BZAR',
  agencyPhone: string = '+91 9007210697',
  agencyAddress: string = 'Laxmi Kunj, Rani Bandh, Dhaiya, Dhanbad, Jharkhand 826004',
  agencyEmail: string = 'travelbzar@gmail.com'
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helveticaOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const logoImage = await loadTravelBzarPdfLogo(pdfDoc);

  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const LEFT = 36;
  const RIGHT = PAGE_W - 36;
  const CONTENT_W = RIGHT - LEFT;
  const SAFE_BOTTOM_Y = 92;

  const primaryConf =
    voucher.hotelConfirmationNo || voucher.confirmationNo || voucher.bookingId || 'CONFIRMED';

  let page: PDFPage = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let cursorY = PAGE_H - 32;

  const startContinuationPage = () => {
    page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    const topY = PAGE_H - 28;
    const hdrH = 38;
    page.drawRectangle({
      x: LEFT,
      y: topY - hdrH,
      width: CONTENT_W,
      height: hdrH,
      color: TB_PDF_COLORS.pureWhite,
      borderColor: TB_PDF_COLORS.slateLightBorder,
      borderWidth: 1,
    });
    drawTriColorAccentBar(page, LEFT, topY - 3, CONTENT_W, 3);

    if (logoImage) {
      const dims = logoImage.scaleToFit(110, 24);
      page.drawImage(logoImage, {
        x: LEFT + 10,
        y: topY - hdrH + (hdrH - 3 - dims.height) / 2,
        width: dims.width,
        height: dims.height,
      });
    } else {
      page.drawText(clean(agencyName.toUpperCase()), {
        x: LEFT + 12,
        y: topY - 24,
        size: 11,
        font: helveticaBold,
        color: TB_PDF_COLORS.brandBlue,
      });
    }

    const contTitle = clean(`${voucher.hotelName || 'HOTEL VOUCHER'} · CONF: ${primaryConf}`);
    const contW = helveticaBold.widthOfTextAtSize(contTitle, 8);
    page.drawText(contTitle, {
      x: RIGHT - contW - 12,
      y: topY - 23,
      size: 8,
      font: helveticaBold,
      color: TB_PDF_COLORS.navyDark,
    });

    cursorY = topY - hdrH - 16;
  };

  const ensureSpace = (neededHeight: number) => {
    if (cursorY - neededHeight < SAFE_BOTTOM_Y) {
      startContinuationPage();
    }
  };

  const drawSectionHeading = (title: string, color = TB_PDF_COLORS.brandBlue) => {
    ensureSpace(34);
    drawTriColorAccentBar(page, LEFT, cursorY + 4, 72, 2);
    page.drawText(clean(title), {
      x: LEFT,
      y: cursorY - 9,
      size: 9.5,
      font: helveticaBold,
      color,
    });
    cursorY -= 20;
  };

  const drawBulletSection = (
    title: string,
    items: string[],
    options: {
      headingColor?: typeof TB_PDF_COLORS.brandBlue;
      bulletColor?: typeof TB_PDF_COLORS.primaryGreen;
      boxBg?: typeof TB_PDF_COLORS.cardBg;
      boxBorder?: typeof TB_PDF_COLORS.slateLightBorder;
    } = {}
  ) => {
    const cleanedItems = items.map((i) => clean(sanitizeSupplierBranding(i))).filter(Boolean);
    if (cleanedItems.length === 0) return;

    drawSectionHeading(title, options.headingColor || TB_PDF_COLORS.brandBlue);

    const fontSize = 7.8;
    const lineHeight = 10.5;
    const innerPad = 12;
    const maxTextW = CONTENT_W - innerPad * 2 - 12;

    // Render items in chunks that fit comfortably across pages
    let idx = 0;
    while (idx < cleanedItems.length) {
      const wrappedGroup: string[][] = [];
      let groupHeight = 14; // top + bottom pad

      while (idx < cleanedItems.length) {
        const lines = wrapTextLines(cleanedItems[idx], helvetica, fontSize, maxTextW);
        const itemH = lines.length * lineHeight + 5;
        if (wrappedGroup.length > 0 && cursorY - (groupHeight + itemH) < SAFE_BOTTOM_Y) {
          break;
        }
        if (wrappedGroup.length === 0 && cursorY - (groupHeight + itemH) < SAFE_BOTTOM_Y) {
          startContinuationPage();
        }
        wrappedGroup.push(lines);
        groupHeight += itemH;
        idx++;
      }

      if (wrappedGroup.length > 0) {
        const boxTop = cursorY;
        const boxBottom = boxTop - groupHeight;

        page.drawRectangle({
          x: LEFT,
          y: boxBottom,
          width: CONTENT_W,
          height: groupHeight,
          color: options.boxBg || TB_PDF_COLORS.pureWhite,
          borderColor: options.boxBorder || TB_PDF_COLORS.slateLightBorder,
          borderWidth: 0.75,
        });

        let ty = boxTop - 11;
        for (const lines of wrappedGroup) {
          page.drawCircle({
            x: LEFT + innerPad,
            y: ty + 2.5,
            size: 2,
            color: options.bulletColor || TB_PDF_COLORS.primaryGreen,
          });
          for (const ln of lines) {
            page.drawText(ln, {
              x: LEFT + innerPad + 9,
              y: ty,
              size: fontSize,
              font: helvetica,
              color: TB_PDF_COLORS.slateDark,
            });
            ty -= lineHeight;
          }
          ty -= 5;
        }

        cursorY = boxBottom - 12;
      }
    }
  };

  // ==========================================================
  // PAGE 1 HEADER & CONFIRMATION BANNER
  // ==========================================================
  cursorY = drawTravelBzarPdfHeader({
    page,
    logoImage,
    fontBold: helveticaBold,
    fontRegular: helvetica,
    left: LEFT,
    right: RIGHT,
    topY: cursorY,
    documentTitle: 'CONFIRMED HOTEL VOUCHER',
    subtitleText: clean(`${agencyAddress} · Ph: ${agencyPhone}`),
    agencyName,
    rightBadgeLabel: voucher.hotelConfirmationNo ? 'HOTEL CONF #' : 'CONF #',
    rightBadgeValue: primaryConf,
  });

  cursorY -= 10;

  // Confirmation Numbers & Booking Meta Strip
  const metaStripH = 44;
  page.drawRectangle({
    x: LEFT,
    y: cursorY - metaStripH,
    width: CONTENT_W,
    height: metaStripH,
    color: TB_PDF_COLORS.softGreenBg,
    borderColor: TB_PDF_COLORS.primaryGreen,
    borderWidth: 0.75,
  });

  const metaCols = CONTENT_W / 4;
  page.drawText('BOOKING STATUS', { x: LEFT + 10, y: cursorY - 14, size: 6.8, font: helveticaBold, color: TB_PDF_COLORS.slateMuted });
  page.drawText(clean(voucher.bookingStatus || 'CONFIRMED'), {
    x: LEFT + 10,
    y: cursorY - 29,
    size: 10,
    font: helveticaBold,
    color: TB_PDF_COLORS.primaryGreen,
  });

  page.drawText('HOTEL CONF. NO', { x: LEFT + metaCols + 8, y: cursorY - 14, size: 6.8, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(voucher.hotelConfirmationNo || voucher.confirmationNo || '-'), {
    x: LEFT + metaCols + 8,
    y: cursorY - 29,
    size: 10,
    font: helveticaBold,
    color: TB_PDF_COLORS.navyDark,
  });

  page.drawText('BOOKING / REF ID', { x: LEFT + metaCols * 2 + 8, y: cursorY - 14, size: 6.8, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(voucher.bookingId || voucher.confirmationNo || '-'), {
    x: LEFT + metaCols * 2 + 8,
    y: cursorY - 29,
    size: 9.2,
    font: helveticaBold,
    color: TB_PDF_COLORS.slateDark,
  });

  page.drawText('BOOKING DATE', { x: LEFT + metaCols * 3 + 8, y: cursorY - 14, size: 6.8, font: helveticaBold, color: TB_PDF_COLORS.brandRed });
  page.drawText(clean(voucher.bookingDate || '-'), {
    x: LEFT + metaCols * 3 + 8,
    y: cursorY - 29,
    size: 9.2,
    font: helveticaBold,
    color: TB_PDF_COLORS.navyDark,
  });

  cursorY -= metaStripH + 12;

  // ==========================================================
  // HOTEL PROPERTY DETAILS CARD
  // ==========================================================
  const addrLines = voucher.hotelAddress || voucher.hotelCity
    ? wrapTextLines(voucher.hotelAddress || voucher.hotelCity, helvetica, 8, CONTENT_W - 28)
    : [];
  const contactStr = [
    voucher.hotelPhone ? `Tel: ${voucher.hotelPhone}` : '',
    voucher.hotelEmail ? `Email: ${voucher.hotelEmail}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  const contactLines = contactStr ? wrapTextLines(contactStr, helvetica, 7.5, CONTENT_W - 28) : [];
  const hotelCardH = 38 + addrLines.length * 10.5 + contactLines.length * 10 + 8;

  page.drawRectangle({
    x: LEFT,
    y: cursorY - hotelCardH,
    width: CONTENT_W,
    height: hotelCardH,
    color: TB_PDF_COLORS.softBlueBg,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: LEFT,
    y: cursorY - hotelCardH,
    width: 4,
    height: hotelCardH,
    color: TB_PDF_COLORS.brandBlue,
  });

  page.drawText(clean(voucher.hotelName || ''), {
    x: LEFT + 14,
    y: cursorY - 19,
    size: 13.5,
    font: helveticaBold,
    color: TB_PDF_COLORS.navyDark,
  });

  if (voucher.starRating) {
    const starText = clean(voucher.starRating.toUpperCase());
    const starW = helveticaBold.widthOfTextAtSize(starText, 7) + 12;
    page.drawRectangle({
      x: RIGHT - starW - 10,
      y: cursorY - 22,
      width: starW,
      height: 14,
      color: TB_PDF_COLORS.brandRed,
    });
    page.drawText(starText, {
      x: RIGHT - starW - 4,
      y: cursorY - 17.5,
      size: 7,
      font: helveticaBold,
      color: TB_PDF_COLORS.pureWhite,
    });
  }

  let hy = cursorY - 35;
  for (const al of addrLines) {
    page.drawText(al, { x: LEFT + 14, y: hy, size: 8, font: helvetica, color: TB_PDF_COLORS.slateDark });
    hy -= 10.5;
  }
  for (const cl of contactLines) {
    page.drawText(cl, { x: LEFT + 14, y: hy, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
    hy -= 10;
  }

  cursorY -= hotelCardH + 12;

  // ==========================================================
  // CHECK-IN / CHECK-OUT / LEAD GUEST BAR
  // ==========================================================
  const stayBarH = 56;
  page.drawRectangle({
    x: LEFT,
    y: cursorY - stayBarH,
    width: CONTENT_W,
    height: stayBarH,
    color: TB_PDF_COLORS.pureWhite,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  const sCol = CONTENT_W / 4;
  page.drawText('CHECK-IN', { x: LEFT + 12, y: cursorY - 15, size: 7, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(voucher.checkInDate || 'TBD'), { x: LEFT + 12, y: cursorY - 29, size: 9.5, font: helveticaBold, color: TB_PDF_COLORS.navyDark });
  page.drawText(
    clean(`${voucher.checkInTime || '02:00 PM'}${voucher.checkInWindowEnd ? ` - ${voucher.checkInWindowEnd}` : ''}`),
    { x: LEFT + 12, y: cursorY - 42, size: 7.5, font: helvetica, color: TB_PDF_COLORS.slateMuted }
  );

  page.drawText('CHECK-OUT', { x: LEFT + sCol + 8, y: cursorY - 15, size: 7, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
  page.drawText(clean(voucher.checkOutDate || 'TBD'), { x: LEFT + sCol + 8, y: cursorY - 29, size: 9.5, font: helveticaBold, color: TB_PDF_COLORS.navyDark });
  page.drawText(clean(voucher.checkOutTime || '12:00 PM'), { x: LEFT + sCol + 8, y: cursorY - 42, size: 7.5, font: helvetica, color: TB_PDF_COLORS.slateMuted });

  page.drawText('DURATION & ROOMS', { x: LEFT + sCol * 2 + 8, y: cursorY - 15, size: 7, font: helveticaBold, color: TB_PDF_COLORS.primaryGreen });
  page.drawText(
    clean(`${voucher.nights} Night${voucher.nights > 1 ? 's' : ''} · ${Math.max(1, voucher.rooms.length)} Room${voucher.rooms.length > 1 ? 's' : ''}`),
    { x: LEFT + sCol * 2 + 8, y: cursorY - 29, size: 10, font: helveticaBold, color: TB_PDF_COLORS.primaryGreen }
  );
  page.drawText(
    clean(`${voucher.totalAdults} Adult${voucher.totalAdults > 1 ? 's' : ''}, ${voucher.totalChildren} Child`),
    { x: LEFT + sCol * 2 + 8, y: cursorY - 42, size: 7.5, font: helveticaBold, color: TB_PDF_COLORS.slateDark }
  );

  page.drawText('LEAD / PRIMARY GUEST', { x: LEFT + sCol * 3 + 8, y: cursorY - 15, size: 7, font: helveticaBold, color: TB_PDF_COLORS.brandRed });
  const leadGuestDisplay = voucher.leadGuestName || voucher.rooms[0]?.adultNames?.[0] || '';
  const leadLines = leadGuestDisplay ? wrapTextLines(leadGuestDisplay, helveticaBold, 9, sCol - 14) : [];
  leadLines.slice(0, 2).forEach((ln, idx) => {
    page.drawText(ln, { x: LEFT + sCol * 3 + 8, y: cursorY - 29 - idx * 11, size: 9, font: helveticaBold, color: TB_PDF_COLORS.navyDark });
  });

  cursorY -= stayBarH + 14;

  // ==========================================================
  // ROOMS, GUEST LISTS & ROOM AMENITIES
  // ==========================================================
  if (voucher.rooms.length > 0) {
    drawSectionHeading('ROOM DETAILS, GUESTS & PACKAGE INCLUSIONS', TB_PDF_COLORS.brandBlue);

    for (const room of voucher.rooms) {
      const guestLineParts: string[] = [
        `${room.adultsCount} Adult(s), ${room.childrenCount} Child(ren)`,
      ];
      if (room.adultNames.length > 0) guestLineParts.push(`Adults: ${room.adultNames.join(', ')}`);
      if (room.childNames.length > 0) guestLineParts.push(`Children: ${room.childNames.join(', ')}`);
      if (room.roomSizeOrBed) guestLineParts.push(`Spec: ${room.roomSizeOrBed}`);

      const guestLines = guestLineParts.flatMap((g) => wrapTextLines(g, helvetica, 7.8, CONTENT_W - 28));
      const incLines = room.inclusions.flatMap((inc) =>
        wrapTextLines(`• ${inc}`, helvetica, 7.6, CONTENT_W - 28)
      );
      const amenitiesSummary =
        room.roomAmenities.length > 0 ? `Room Amenities: ${room.roomAmenities.join(', ')}` : '';
      const amenLines = amenitiesSummary
        ? wrapTextLines(amenitiesSummary, helveticaOblique, 7.2, CONTENT_W - 28)
        : [];

      const cardH =
        28 +
        guestLines.length * 10.5 +
        (incLines.length > 0 ? 12 + incLines.length * 10 : 0) +
        (amenLines.length > 0 ? 10 + amenLines.length * 9.5 : 0) +
        8;

      ensureSpace(Math.min(cardH, 240));

      const cardTop = cursorY;
      page.drawRectangle({
        x: LEFT,
        y: cardTop - cardH,
        width: CONTENT_W,
        height: cardH,
        color: TB_PDF_COLORS.pureWhite,
        borderColor: TB_PDF_COLORS.slateLightBorder,
        borderWidth: 1,
      });

      // Header strip inside room card
      page.drawRectangle({
        x: LEFT,
        y: cardTop - 22,
        width: CONTENT_W,
        height: 22,
        color: TB_PDF_COLORS.cardBg,
      });
      page.drawRectangle({
        x: LEFT,
        y: cardTop - 22,
        width: 4,
        height: 22,
        color: TB_PDF_COLORS.primaryGreen,
      });
      page.drawLine({
        start: { x: LEFT, y: cardTop - 22 },
        end: { x: RIGHT, y: cardTop - 22 },
        thickness: 0.75,
        color: TB_PDF_COLORS.slateLightBorder,
      });

      page.drawText(clean(`Room ${room.roomNumber}: ${room.roomType}`), {
        x: LEFT + 12,
        y: cardTop - 15,
        size: 9,
        font: helveticaBold,
        color: TB_PDF_COLORS.navyDark,
      });

      if (room.mealPlan) {
        const mealText = clean(`Meal: ${room.mealPlan}`);
        const mealW = helveticaBold.widthOfTextAtSize(mealText, 7.5) + 10;
        page.drawRectangle({
          x: RIGHT - mealW - 8,
          y: cardTop - 18,
          width: mealW,
          height: 14,
          color: TB_PDF_COLORS.softGreenBg,
        });
        page.drawText(mealText, {
          x: RIGHT - mealW - 3,
          y: cardTop - 13.5,
          size: 7.5,
          font: helveticaBold,
          color: TB_PDF_COLORS.primaryGreen,
        });
      }

      let ry = cardTop - 34;
      for (const gl of guestLines) {
        page.drawText(gl, { x: LEFT + 12, y: ry, size: 7.8, font: helveticaBold, color: TB_PDF_COLORS.slateDark });
        ry -= 10.5;
      }

      if (incLines.length > 0) {
        ry -= 3;
        page.drawText('PACKAGE INCLUSIONS:', { x: LEFT + 12, y: ry, size: 7.2, font: helveticaBold, color: TB_PDF_COLORS.brandBlue });
        ry -= 10;
        for (const il of incLines) {
          page.drawText(il, { x: LEFT + 14, y: ry, size: 7.6, font: helvetica, color: TB_PDF_COLORS.slateDark });
          ry -= 10;
        }
      }

      if (amenLines.length > 0) {
        ry -= 3;
        for (const al of amenLines) {
          page.drawText(al, { x: LEFT + 12, y: ry, size: 7.2, font: helveticaOblique, color: TB_PDF_COLORS.slateMuted });
          ry -= 9.5;
        }
      }

      cursorY = cardTop - cardH - 12;
    }
  }

  // ==========================================================
  // SPECIAL REQUESTS & REMARKS
  // ==========================================================
  const remarksAndReq = [
    ...(voucher.specialServiceRequest ? [`Special Service Request: ${voucher.specialServiceRequest}`] : []),
    ...voucher.remarks,
  ];
  drawBulletSection('SPECIAL REQUESTS & BOOKING REMARKS', remarksAndReq, {
    headingColor: TB_PDF_COLORS.brandBlue,
    bulletColor: TB_PDF_COLORS.brandBlue,
    boxBg: TB_PDF_COLORS.cardBg,
  });

  // ==========================================================
  // MANDATORY & OPTIONAL PROPERTY FEES (RED HIGHLIGHT)
  // ==========================================================
  drawBulletSection('MANDATORY PROPERTY CHARGES (PAYABLE AT HOTEL)', voucher.mandatoryFees, {
    headingColor: TB_PDF_COLORS.brandRed,
    bulletColor: TB_PDF_COLORS.brandRed,
    boxBg: TB_PDF_COLORS.softRedBg,
    boxBorder: TB_PDF_COLORS.brandRed,
  });

  drawBulletSection('OPTIONAL CHARGES & EXTRA SERVICES', voucher.optionalFees, {
    headingColor: TB_PDF_COLORS.brandBlue,
    bulletColor: TB_PDF_COLORS.brandRed,
    boxBg: TB_PDF_COLORS.cardBg,
  });

  // ==========================================================
  // ID PROOF, GUEST PROFILE, PETS & CHECK-IN INSTRUCTIONS
  // ==========================================================
  const guestAndIdItems = [
    ...voucher.idProofPolicy,
    ...voucher.guestProfilePolicy,
    ...voucher.petsPolicy,
    ...(voucher.cardsAccepted ? [`Cards / Payments Accepted at Property: ${voucher.cardsAccepted}`] : []),
  ];
  drawBulletSection('ID PROOF, GUEST PROFILE & PROPERTY POLICIES', guestAndIdItems, {
    headingColor: TB_PDF_COLORS.brandBlue,
    bulletColor: TB_PDF_COLORS.primaryGreen,
  });

  drawBulletSection('CHECK-IN & SPECIAL PROPERTY INSTRUCTIONS', [...voucher.checkInInstructions, ...voucher.specialInstructions], {
    headingColor: TB_PDF_COLORS.brandBlue,
    bulletColor: TB_PDF_COLORS.brandBlue,
  });

  drawBulletSection('HOTEL POLICIES & BOOKING TERMS & CONDITIONS', [...voucher.hotelPolicies, ...voucher.bookingTermsAndConditions], {
    headingColor: TB_PDF_COLORS.navyDark,
    bulletColor: TB_PDF_COLORS.slateMuted,
  });

  // ==========================================================
  // CATEGORIZED HOTEL AMENITIES
  // ==========================================================
  if (voucher.hotelAmenities.length > 0) {
    const amenItems = voucher.hotelAmenities.map((a) => `${a.category}: ${a.items}`);
    drawBulletSection('HOTEL FACILITIES & AMENITIES', amenItems, {
      headingColor: TB_PDF_COLORS.primaryGreen,
      bulletColor: TB_PDF_COLORS.primaryGreen,
      boxBg: TB_PDF_COLORS.softBlueBg,
    });
  }

  // ==========================================================
  // STAMP UNIFIED FOOTER + PAGE NUMBERS ON EVERY PAGE
  // ==========================================================
  const allPages = pdfDoc.getPages();
  const totalPages = allPages.length;
  allPages.forEach((p, idx) => {
    drawTravelBzarPdfFooter({
      page: p,
      fontBold: helveticaBold,
      fontRegular: helvetica,
      left: LEFT,
      right: RIGHT,
      bottomY: 28,
      agencyName,
      agencyPhone,
      agencyLocation: `${agencyEmail} · Page ${idx + 1} of ${totalPages}`,
      tagline: 'VERIFIED HOTEL CONCIERGE',
      ctaText: 'CONFIRMED VOUCHER',
    });
  });

  return await pdfDoc.save();
}
