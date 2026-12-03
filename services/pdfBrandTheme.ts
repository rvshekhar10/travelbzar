import { PDFDocument, PDFImage, PDFPage, PDFFont, rgb } from 'pdf-lib';

/**
 * Official Travel BZAR PDF Palette derived from the Travel BZAR logo
 * (Royal Blue, Brand Green, Red/Orange highlight) and portal theme.
 */
export const TB_PDF_COLORS = {
  navyDark: rgb(6 / 255, 27 / 255, 51 / 255), // #061B33
  brandBlue: rgb(11 / 255, 78 / 255, 162 / 255), // #0B4EA2 (Logo "BZAR" Blue)
  softBlueBg: rgb(239 / 255, 246 / 255, 255 / 255), // #EFF6FF
  primaryGreen: rgb(7 / 255, 138 / 255, 50 / 255), // #078A32 (Logo "Travel" Green)
  brightGreen: rgb(66 / 255, 185 / 255, 0 / 255), // #42B900
  softGreenBg: rgb(236 / 255, 253 / 255, 245 / 255), // #ECFDF5
  brandRed: rgb(240 / 255, 68 / 255, 29 / 255), // #F0441D (Logo Plane / Highlight Red)
  softRedBg: rgb(254 / 255, 242 / 255, 242 / 255), // #FEF2F2
  slateDark: rgb(19 / 255, 34 / 255, 56 / 255), // #132238
  slateMuted: rgb(100 / 255, 116 / 255, 139 / 255),
  slateLightBorder: rgb(220 / 255, 227 / 255, 236 / 255),
  cardBg: rgb(247 / 255, 249 / 255, 252 / 255),
  pureWhite: rgb(1, 1, 1),
};

/**
 * Sanitizes text for WinAnsi StandardFonts used by pdf-lib.
 */
export function cleanPdfText(str: string | undefined | null): string {
  return (str || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2192\u2794]/g, '->')
    .replace(/\u20B9/g, 'INR ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Loads the actual Travel BZAR logo PNG (/logo-ultrawide.png, falling back to /logo-wide.png).
 */
export async function loadTravelBzarPdfLogo(pdfDoc: PDFDocument): Promise<PDFImage | null> {
  if (typeof window === 'undefined') return null;

  for (const path of ['/logo-ultrawide.png', '/logo-wide.png']) {
    try {
      const resp = await fetch(path);
      if (resp.ok) {
        const buf = await resp.arrayBuffer();
        return await pdfDoc.embedPng(buf);
      }
    } catch {
      // Try next logo candidate
    }
  }
  return null;
}

/**
 * Draws the 3-color Travel BZAR brand accent bar (Blue -> Green -> Red).
 */
export function drawTriColorAccentBar(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number = 3
): void {
  const blueW = width * 0.42;
  const greenW = width * 0.42;
  const redW = width - blueW - greenW;

  page.drawRectangle({ x, y, width: blueW, height, color: TB_PDF_COLORS.brandBlue });
  page.drawRectangle({ x: x + blueW, y, width: greenW, height, color: TB_PDF_COLORS.primaryGreen });
  page.drawRectangle({ x: x + blueW + greenW, y, width: redW, height, color: TB_PDF_COLORS.brandRed });
}

interface BrandedHeaderOptions {
  page: PDFPage;
  logoImage: PDFImage | null;
  fontBold: PDFFont;
  fontRegular: PDFFont;
  left: number;
  right: number;
  topY: number;
  documentTitle: string;
  subtitleText: string;
  agencyName?: string;
  rightBadgeLabel?: string;
  rightBadgeValue?: string;
}

/**
 * Renders the Travel BZAR branded document header:
 * - Deep navy/white crisp layout with the actual Travel BZAR PNG logo on a white surface
 * - Tri-color Blue / Green / Red accent ribbon across the bottom of the header
 * - Document type pill & PNR / date badge on the right
 */
export function drawTravelBzarPdfHeader({
  page,
  logoImage,
  fontBold,
  fontRegular,
  left,
  right,
  topY,
  documentTitle,
  subtitleText,
  agencyName = 'Travel BZAR',
  rightBadgeLabel,
  rightBadgeValue,
}: BrandedHeaderOptions): number {
  const contentWidth = right - left;
  const headerHeight = 62;
  const headerBottomY = topY - headerHeight;

  // Clean white header card framed with crisp border
  page.drawRectangle({
    x: left,
    y: headerBottomY,
    width: contentWidth,
    height: headerHeight,
    color: TB_PDF_COLORS.pureWhite,
    borderColor: TB_PDF_COLORS.slateLightBorder,
    borderWidth: 1,
  });

  // Top tri-color Blue / Green / Red brand stripe
  drawTriColorAccentBar(page, left, topY - 4, contentWidth, 4);

  // Left: Actual Travel BZAR logo on white surface (with tri-color wordmark fallback)
  if (logoImage) {
    const logoDims = logoImage.scaleToFit(158, 36);
    page.drawImage(logoImage, {
      x: left + 12,
      y: headerBottomY + (headerHeight - 4 - logoDims.height) / 2 + 4,
      width: logoDims.width,
      height: logoDims.height,
    });
    page.drawText(cleanPdfText(subtitleText), {
      x: left + 14,
      y: headerBottomY + 6,
      size: 6.5,
      font: fontBold,
      color: TB_PDF_COLORS.brandBlue,
    });
  } else {
    page.drawText(cleanPdfText(agencyName.toUpperCase()), {
      x: left + 14,
      y: topY - 28,
      size: 17,
      font: fontBold,
      color: TB_PDF_COLORS.brandBlue,
    });
    page.drawText(cleanPdfText(subtitleText), {
      x: left + 14,
      y: headerBottomY + 11,
      size: 7,
      font: fontBold,
      color: TB_PDF_COLORS.primaryGreen,
    });
  }

  // Right: Document Title Pill (Blue) + Date / PNR Value (Green / Red highlight)
  const cleanTitle = cleanPdfText(documentTitle);
  const titleW = fontBold.widthOfTextAtSize(cleanTitle, 10);
  const pillW = titleW + 18;
  page.drawRectangle({
    x: right - pillW - 12,
    y: topY - 30,
    width: pillW,
    height: 18,
    color: TB_PDF_COLORS.brandBlue,
  });
  page.drawText(cleanTitle, {
    x: right - pillW - 3,
    y: topY - 24,
    size: 10,
    font: fontBold,
    color: TB_PDF_COLORS.pureWhite,
  });

  if (rightBadgeValue) {
    const labelStr = rightBadgeLabel ? `${cleanPdfText(rightBadgeLabel)}: ` : '';
    const valStr = cleanPdfText(rightBadgeValue);
    const valW = fontBold.widthOfTextAtSize(valStr, 9);
    const lblW = labelStr ? fontRegular.widthOfTextAtSize(labelStr, 8) : 0;

    if (labelStr) {
      page.drawText(labelStr, {
        x: right - 12 - valW - lblW,
        y: headerBottomY + 13,
        size: 8,
        font: fontRegular,
        color: TB_PDF_COLORS.slateMuted,
      });
    }
    page.drawText(valStr, {
      x: right - 12 - valW,
      y: headerBottomY + 13,
      size: 9,
      font: fontBold,
      color: TB_PDF_COLORS.brandRed,
    });
  }

  return headerBottomY;
}

interface BrandedFooterOptions {
  page: PDFPage;
  fontBold: PDFFont;
  fontRegular: PDFFont;
  left: number;
  right: number;
  bottomY: number;
  agencyName: string;
  agencyPhone: string;
  agencyLocation: string;
  tagline: string;
  ctaText: string;
}

/**
 * Renders the unified Travel BZAR navy footer capped with the tri-color Blue/Green/Red accent ribbon.
 */
export function drawTravelBzarPdfFooter({
  page,
  fontBold,
  fontRegular,
  left,
  right,
  bottomY,
  agencyName,
  agencyPhone,
  agencyLocation,
  tagline,
  ctaText,
}: BrandedFooterOptions): void {
  const contentWidth = right - left;
  const footerHeight = 46;

  page.drawRectangle({
    x: left,
    y: bottomY,
    width: contentWidth,
    height: footerHeight,
    color: TB_PDF_COLORS.navyDark,
  });

  // Tri-color Blue / Green / Red highlight ribbon across top of footer
  drawTriColorAccentBar(page, left, bottomY + footerHeight - 3, contentWidth, 3);

  page.drawText(cleanPdfText(`${agencyName.toUpperCase()} · ${tagline}`), {
    x: left + 14,
    y: bottomY + 26,
    size: 8,
    font: fontBold,
    color: TB_PDF_COLORS.pureWhite,
  });

  page.drawText(cleanPdfText(`24x7 Helpline: ${agencyPhone} | ${agencyLocation}`), {
    x: left + 14,
    y: bottomY + 12,
    size: 7.5,
    font: fontRegular,
    color: rgb(203 / 255, 213 / 255, 225 / 255),
  });

  // Right CTA Pill in Bright Green / Brand Red highlight border
  const cleanCta = cleanPdfText(ctaText);
  const ctaW = fontBold.widthOfTextAtSize(cleanCta, 7.5) + 16;
  page.drawRectangle({
    x: right - ctaW - 12,
    y: bottomY + 12,
    width: ctaW,
    height: 18,
    color: TB_PDF_COLORS.primaryGreen,
  });
  page.drawText(cleanCta, {
    x: right - ctaW - 4,
    y: bottomY + 18,
    size: 7.5,
    font: fontBold,
    color: TB_PDF_COLORS.pureWhite,
  });
}
