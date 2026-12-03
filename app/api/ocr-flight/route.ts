import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import path from 'path';
import { createWorker } from 'tesseract.js';
import { parseFlightDataFromOcr } from '@/services/ocrFlightService';

// Disable standard body parser limits for high-res images
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('image') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'No image uploaded' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);

    // 1. Image preprocessing with Sharp:
    // Resize high-res, apply contrast normalization and sharpening to make text 100% legible
    const meta = await sharp(inputBuffer).metadata();
    const originalWidth = meta.width || 465;
    const targetWidth = Math.max(originalWidth * 3, 1600);

    const processedBuffer = await sharp(inputBuffer)
      .resize(targetWidth, null, { kernel: 'lanczos3' })
      .greyscale()
      .normalize()
      .sharpen()
      .toBuffer();

    // Explicit absolute workerPath to prevent Turbopack bundle virtual path resolution errors ('/ROOT/...')
    const workerPath = path.resolve(process.cwd(), 'node_modules/tesseract.js/src/worker-script/node/index.js');

    // 2. Run Tesseract Worker
    const worker = await createWorker('eng', 1, {
      workerPath,
    });
    const ocrResult = await worker.recognize(processedBuffer);
    const ocrText = ocrResult.data.text || '';
    await worker.terminate();

    // 3. Negated high-contrast crop on the top dark search bar (Route, Exact Date, Passenger Count)
    let headerText = '';
    try {
      const topHeight = Math.round((meta.height || 1024) * 0.24);
      const headerBuffer = await sharp(inputBuffer)
        .extract({ left: 0, top: 0, width: meta.width || 465, height: topHeight })
        .resize(targetWidth, null, { kernel: 'lanczos3' })
        .greyscale()
        .negate()
        .normalize()
        .sharpen()
        .toBuffer();

      const headerWorker = await createWorker('eng', 1, {
        workerPath,
      });
      const headerResult = await headerWorker.recognize(headerBuffer);
      headerText = headerResult.data.text || '';
      await headerWorker.terminate();
    } catch (e) {
      console.warn('Header specific negated scan error:', e);
    }

    // 4. Right-pane crop (skipping left filter sidebar) for cleaner SAVER / Flexi / Corporate fare cards
    let cardsText = '';
    try {
      const imgW = meta.width || 465;
      const imgH = meta.height || 1024;
      const cropLeft = Math.round(imgW * 0.22);
      const cropWidth = Math.max(100, imgW - cropLeft);
      const cardsBuffer = await sharp(inputBuffer)
        .extract({ left: cropLeft, top: Math.round(imgH * 0.14), width: cropWidth, height: Math.round(imgH * 0.8) })
        .resize(Math.max(cropWidth * 3, 1400), null, { kernel: 'lanczos3' })
        .greyscale()
        .normalize()
        .sharpen()
        .toBuffer();

      const cardsWorker = await createWorker('eng', 1, { workerPath });
      const cardsResult = await cardsWorker.recognize(cardsBuffer);
      cardsText = cardsResult.data.text || '';
      await cardsWorker.terminate();
    } catch (e) {
      console.warn('Cards crop OCR scan error:', e);
    }

    const combinedText = `${headerText}\n\n${cardsText}\n\n${ocrText}`;
    const parsed = parseFlightDataFromOcr(combinedText);

    return NextResponse.json({
      success: true,
      trip: parsed.trip,
      flights: parsed.flights,
      rawText: combinedText,
    });
  } catch (error: any) {
    console.error('Server OCR error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to process image OCR' },
      { status: 500 }
    );
  }
}

