'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Hotel,
  Upload,
  Sparkles,
  Download,
  Share2,
  Copy,
  Check,
  Eye,
  RefreshCw,
  Bot,
  Sliders,
  Plus,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  FileText,
  Users,
} from 'lucide-react';
import {
  HotelVoucherDetails,
  HotelVoucherRoom,
  createEmptyHotelVoucher,
  generateHotelVoucherWhatsAppSummary,
} from '@/services/hotelVoucherService';
import { generateTravelBzarHotelVoucherPdf } from '@/services/hotelVoucherPdfService';
import { extractHotelVoucherWithAI } from '@/services/aiOcrClientService';
import { getStoredAISettings } from '@/services/aiSettingsService';
import { getStoredMarkupSettings, MarkupSettings, DEFAULT_MARKUP_SETTINGS } from '@/services/flightQuoteService';
import { copyTextToClipboard, sharePdfWithAutoCopyCaption } from '@/lib/utils/whatsappShare';
import { buildBrandedPdfFileName } from '@/lib/utils/pdfFileName';
import { ShareToast } from '@/components/common/ShareToast';
import { useShareToast } from '@/hooks/useShareToast';

export default function HotelVoucherBrandingPage() {
  const [settings, setSettings] = useState<MarkupSettings>(DEFAULT_MARKUP_SETTINGS);
  const [voucher, setVoucher] = useState<HotelVoucherDetails>(createEmptyHotelVoucher());
  const [hasLoadedVoucher, setHasLoadedVoucher] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [useAIPower, setUseAIPower] = useState(true);
  const [aiModelLabel, setAiModelLabel] = useState('GPT-4o Mini');
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusText, setStatusText] = useState('');

  const [voucherPdfUrl, setVoucherPdfUrl] = useState<string | null>(null);
  const [voucherPdfBlob, setVoucherPdfBlob] = useState<Blob | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [sharing, setSharing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevPdfUrlRef = useRef<string | null>(null);
  const { toastMessage, showToast, dismissToast } = useShareToast();

  useEffect(() => {
    async function init() {
      const [s, ai] = await Promise.all([getStoredMarkupSettings(), getStoredAISettings()]);
      setSettings(s);
      setUseAIPower(ai.enabled);
      if (ai.model) {
        setAiModelLabel(ai.model.split('/')[1] || ai.model);
      }
    }
    init();
  }, []);

  // Live rebuild of multi-page Travel BZAR Branded Hotel Voucher PDF
  useEffect(() => {
    async function buildPdf() {
      if (!hasLoadedVoucher && !voucher.hotelName && !voucher.confirmationNo && !voucher.bookingId) {
        setVoucherPdfBlob(null);
        setVoucherPdfUrl(null);
        return;
      }

      try {
        const bytes = await generateTravelBzarHotelVoucherPdf(
          voucher,
          settings.agencyName,
          settings.agencyPhone,
          'Laxmi Kunj, Rani Bandh, Dhaiya, Dhanbad, Jharkhand 826004',
          'travelbzar@gmail.com'
        );
        const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);

        if (prevPdfUrlRef.current) {
          URL.revokeObjectURL(prevPdfUrlRef.current);
        }
        prevPdfUrlRef.current = url;

        setVoucherPdfBlob(blob);
        setVoucherPdfUrl(url);
      } catch (err) {
        console.warn('Hotel Voucher PDF build error:', err);
      }
    }
    buildPdf();
  }, [voucher, settings, hasLoadedVoucher]);

  useEffect(() => {
    return () => {
      if (prevPdfUrlRef.current) {
        URL.revokeObjectURL(prevPdfUrlRef.current);
      }
    };
  }, []);

  const handleVoucherUpload = async (file: File) => {
    setUploadedFileName(file.name);
    setIsProcessing(true);
    setStatusText(useAIPower ? 'Starting AI Voucher Extraction...' : 'Reading PDF Voucher Streams...');

    try {
      const { voucher: extracted } = await extractHotelVoucherWithAI(file, useAIPower, (msg) => {
        setStatusText(msg);
      });
      setVoucher(extracted);
      setHasLoadedVoucher(true);
    } catch (err: any) {
      console.error('Hotel Voucher extraction error:', err);
      alert('Could not read all fields from the uploaded voucher. You can fill or edit details manually below.');
      setHasLoadedVoucher(true);
    } finally {
      setIsProcessing(false);
      setStatusText('');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleVoucherUpload(f);
  };

  const handleUpdateRoom = (idx: number, patch: Partial<HotelVoucherRoom>) => {
    setVoucher((prev) => {
      const nextRooms = [...prev.rooms];
      nextRooms[idx] = { ...nextRooms[idx], ...patch };
      return { ...prev, rooms: nextRooms };
    });
  };

  const handleAddRoom = () => {
    setHasLoadedVoucher(true);
    setVoucher((prev) => ({
      ...prev,
      rooms: [
        ...prev.rooms,
        {
          roomNumber: prev.rooms.length + 1,
          roomType: 'Deluxe Room',
          adultsCount: 2,
          childrenCount: 0,
          adultNames: [],
          childNames: [],
          mealPlan: 'Breakfast Included',
          inclusions: ['Complimentary Wi-Fi', 'Breakfast Included'],
          roomSizeOrBed: '',
          roomAmenities: [],
        },
      ],
    }));
  };

  const handleRemoveRoom = (idx: number) => {
    setVoucher((prev) => ({
      ...prev,
      rooms: prev.rooms
        .filter((_, i) => i !== idx)
        .map((r, i) => ({ ...r, roomNumber: i + 1 })),
    }));
  };

  const totalPax = Math.max(1, (voucher.totalAdults || 0) + (voucher.totalChildren || 0));
  const confPnr = voucher.hotelConfirmationNo || voucher.confirmationNo || voucher.bookingId || undefined;
  const brandedVoucherFileName = buildBrandedPdfFileName({
    category: 'H',
    pnr: confPnr,
    passengerCount: totalPax,
    travelDate: voucher.checkInDate,
  });

  const whatsappSummary = generateHotelVoucherWhatsAppSummary(
    voucher,
    settings.agencyName,
    settings.agencyPhone,
    settings.agencyLocation
  );

  const handleShareAll = async () => {
    if (!hasLoadedVoucher && !voucher.hotelName) return;
    setSharing(true);

    try {
      await sharePdfWithAutoCopyCaption({
        pdfBlob: voucherPdfBlob,
        pdfUrl: voucherPdfUrl,
        fileName: brandedVoucherFileName,
        title: `Travel BZAR Hotel Voucher - ${voucher.hotelName || confPnr || 'Confirmed'}`,
        captionText: whatsappSummary,
        onCopied: () => {
          setCopiedSummary(true);
          setTimeout(() => setCopiedSummary(false), 3000);
        },
        onToast: showToast,
      });
    } finally {
      setSharing(false);
    }
  };

  const handleCopyTextOnly = async () => {
    await copyTextToClipboard(whatsappSummary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
  };

  const linesToText = (arr: string[]) => arr.join('\n');
  const textToLines = (val: string) =>
    val
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  return (
    <div className="py-6 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-6">
      <ShareToast message={toastMessage} onDismiss={dismissToast} />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-[#078A32] text-xs font-black uppercase tracking-wider mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Owner Commercial Tool #5</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#061B33]">
            Hotel Voucher Re-Branding Studio
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload any hotel voucher PDF (MMT, TBO, supplier portal). Extracts every confirmation ID, guest, room inclusion, fee &amp; policy into a clean multi-page Travel BZAR PDF voucher.
          </p>
        </div>

        {/* AI Power Toggle */}
        <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-300 shadow-xs self-start sm:self-center">
          <button
            type="button"
            onClick={() => setUseAIPower(!useAIPower)}
            className={`flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
              useAIPower
                ? 'bg-[#078A32] text-white shadow-xs'
                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>AI Power: {useAIPower ? `ON (${aiModelLabel})` : 'OFF (JS Parser)'}</span>
          </button>
          <Link
            href="/owner/tools/ai-settings"
            title="Configure AI API & Models"
            className="text-slate-400 hover:text-[#078A32] p-1"
          >
            <Sliders className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Upload & Comprehensive Editable Voucher Data */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Upload Zone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleVoucherUpload(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-emerald-400 hover:border-[#078A32] bg-emerald-50/50 hover:bg-emerald-50 p-6 rounded-3xl text-center cursor-pointer transition-all space-y-2.5 relative overflow-hidden"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf,image/*"
              className="hidden"
              onChange={handleFileChange}
            />
            <div className="w-12 h-12 rounded-2xl bg-white text-[#078A32] flex items-center justify-center mx-auto shadow-sm">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                {uploadedFileName ? `Loaded: ${uploadedFileName}` : 'Upload Supplier Hotel Voucher PDF or Screenshot'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 max-w-md mx-auto">
                Supports multi-page MMT, TBO, MyTravelAgent &amp; supplier vouchers. Captures all room amenities, mandatory gala fees, check-in rules &amp; hotel policies cleanly.
              </p>
            </div>

            {isProcessing && (
              <div className="absolute inset-0 bg-white/95 flex flex-col items-center justify-center p-4 space-y-2 z-10">
                <RefreshCw className="w-6 h-6 text-[#078A32] animate-spin" />
                <span className="text-xs font-black text-slate-800">{statusText || 'Extracting hotel voucher...'}</span>
              </div>
            )}
          </div>

          {/* 2. Confirmation Numbers & Booking Meta */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#078A32]" />
                Booking &amp; Confirmation Identifiers
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-[#078A32]">
                {voucher.bookingStatus || 'CONFIRMED'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Hotel Conf. No</label>
                <input
                  type="text"
                  value={voucher.hotelConfirmationNo}
                  onChange={(e) => {
                    setHasLoadedVoucher(true);
                    setVoucher({ ...voucher, hotelConfirmationNo: e.target.value });
                  }}
                  placeholder="e.g. 0188275927"
                  className="w-full font-black text-[#078A32] px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Confirmation No</label>
                <input
                  type="text"
                  value={voucher.confirmationNo}
                  onChange={(e) => {
                    setHasLoadedVoucher(true);
                    setVoucher({ ...voucher, confirmationNo: e.target.value });
                  }}
                  placeholder="e.g. TBZDRY2HNK"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Booking / Ref ID</label>
                <input
                  type="text"
                  value={voucher.bookingId}
                  onChange={(e) => {
                    setHasLoadedVoucher(true);
                    setVoucher({ ...voucher, bookingId: e.target.value });
                  }}
                  placeholder="e.g. TPS/8896618"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Booking Date</label>
                <input
                  type="text"
                  value={voucher.bookingDate}
                  onChange={(e) => {
                    setHasLoadedVoucher(true);
                    setVoucher({ ...voucher, bookingDate: e.target.value });
                  }}
                  placeholder="e.g. Sep 24, 2026"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* 3. Hotel Property & Stay Dates */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-1.5">
                <Hotel className="w-4 h-4 text-[#0B4EA2]" />
                Hotel Property &amp; Stay Duration
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Hotel Name</label>
                <input
                  type="text"
                  value={voucher.hotelName}
                  onChange={(e) => {
                    setHasLoadedVoucher(true);
                    setVoucher({ ...voucher, hotelName: e.target.value });
                  }}
                  placeholder="e.g. Fairmont Jaipur"
                  className="w-full font-bold px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Star Rating</label>
                <input
                  type="text"
                  value={voucher.starRating}
                  onChange={(e) => setVoucher({ ...voucher, starRating: e.target.value })}
                  placeholder="e.g. 5 Star"
                  className="w-full font-bold px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Hotel Address</label>
                <input
                  type="text"
                  value={voucher.hotelAddress}
                  onChange={(e) => setVoucher({ ...voucher, hotelAddress: e.target.value })}
                  placeholder="Full street address, city, pin code"
                  className="w-full font-medium px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Hotel Phone</label>
                <input
                  type="text"
                  value={voucher.hotelPhone}
                  onChange={(e) => setVoucher({ ...voucher, hotelPhone: e.target.value })}
                  placeholder="Property phone"
                  className="w-full font-medium px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Hotel Email(s)</label>
                <input
                  type="text"
                  value={voucher.hotelEmail}
                  onChange={(e) => setVoucher({ ...voucher, hotelEmail: e.target.value })}
                  placeholder="Property desk emails"
                  className="w-full font-medium px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Check-In Date</label>
                <input
                  type="text"
                  value={voucher.checkInDate}
                  onChange={(e) => setVoucher({ ...voucher, checkInDate: e.target.value })}
                  placeholder="16-Oct-2026"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Check-In Time</label>
                <input
                  type="text"
                  value={voucher.checkInTime}
                  onChange={(e) => setVoucher({ ...voucher, checkInTime: e.target.value })}
                  placeholder="02:00 PM"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Nights</label>
                <input
                  type="number"
                  min={1}
                  value={voucher.nights}
                  onChange={(e) => setVoucher({ ...voucher, nights: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Check-Out Date</label>
                <input
                  type="text"
                  value={voucher.checkOutDate}
                  onChange={(e) => setVoucher({ ...voucher, checkOutDate: e.target.value })}
                  placeholder="19-Oct-2026"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Check-Out Time</label>
                <input
                  type="text"
                  value={voucher.checkOutTime}
                  onChange={(e) => setVoucher({ ...voucher, checkOutTime: e.target.value })}
                  placeholder="12:00 PM"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Lead Guest Name</label>
                <input
                  type="text"
                  value={voucher.leadGuestName}
                  onChange={(e) => setVoucher({ ...voucher, leadGuestName: e.target.value })}
                  placeholder="Leave blank if not on voucher"
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Total Adults</label>
                <input
                  type="number"
                  min={1}
                  value={voucher.totalAdults}
                  onChange={(e) => setVoucher({ ...voucher, totalAdults: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Total Children</label>
                <input
                  type="number"
                  min={0}
                  value={voucher.totalChildren}
                  onChange={(e) => setVoucher({ ...voucher, totalChildren: Math.max(0, parseInt(e.target.value, 10) || 0) })}
                  className="w-full font-bold px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* 4. Rooms, Guests & Inclusions */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#078A32]" />
                Rooms &amp; Guests ({voucher.rooms.length})
              </span>
              <button
                type="button"
                onClick={handleAddRoom}
                className="text-xs font-bold text-[#078A32] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Room</span>
              </button>
            </div>

            {voucher.rooms.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">
                Upload a hotel voucher PDF above or click <strong>Add Room</strong> to populate room details.
              </p>
            ) : (
              voucher.rooms.map((room, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-[#061B33]">Room {room.roomNumber}</span>
                    {voucher.rooms.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRoom(idx)}
                        className="text-rose-500 hover:bg-rose-50 p-1 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Room Type / Category</label>
                      <input
                        type="text"
                        value={room.roomType}
                        onChange={(e) => handleUpdateRoom(idx, { roomType: e.target.value })}
                        className="w-full font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Meal Plan</label>
                      <input
                        type="text"
                        value={room.mealPlan}
                        onChange={(e) => handleUpdateRoom(idx, { mealPlan: e.target.value })}
                        className="w-full font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Adult Guest Names (comma-sep)</label>
                      <input
                        type="text"
                        value={room.adultNames.join(', ')}
                        onChange={(e) =>
                          handleUpdateRoom(idx, {
                            adultNames: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        className="w-full font-medium px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Child Names (comma-sep)</label>
                      <input
                        type="text"
                        value={room.childNames.join(', ')}
                        onChange={(e) =>
                          handleUpdateRoom(idx, {
                            childNames: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        className="w-full font-medium px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Room Inclusions (one per line)</label>
                    <textarea
                      rows={2}
                      value={linesToText(room.inclusions)}
                      onChange={(e) => handleUpdateRoom(idx, { inclusions: textToLines(e.target.value) })}
                      className="w-full font-medium px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Room Amenities (comma-sep)</label>
                    <textarea
                      rows={2}
                      value={room.roomAmenities.join(', ')}
                      onChange={(e) =>
                        handleUpdateRoom(idx, {
                          roomAmenities: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                        })
                      }
                      className="w-full font-medium px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 5. Mandatory Fees, Optional Fees, Policies & Terms */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#F0441D]" />
                Hotel Fees, Instructions &amp; Complete Policies
              </span>
              <span className="text-[10px] text-slate-500 font-medium">
                {voucher.hotelAmenities.length} Amenity Groups Captured
              </span>
            </div>

            <div>
              <label className="text-[10px] text-[#F0441D] font-black block uppercase mb-1">
                Mandatory Fees (Payable at Property — e.g. Gala Dinners)
              </label>
              <textarea
                rows={2}
                value={linesToText(voucher.mandatoryFees)}
                onChange={(e) => setVoucher({ ...voucher, mandatoryFees: textToLines(e.target.value) })}
                placeholder="One fee policy per line..."
                className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/30 font-medium"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-500 font-bold block uppercase mb-1">
                Optional Fees (Buffet Breakfast, Airport Shuttle, Rollaway Bed, etc.)
              </label>
              <textarea
                rows={2}
                value={linesToText(voucher.optionalFees)}
                onChange={(e) => setVoucher({ ...voucher, optionalFees: textToLines(e.target.value) })}
                placeholder="One optional fee per line..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-500 font-bold block uppercase mb-1">
                Check-In &amp; Special Instructions
              </label>
              <textarea
                rows={3}
                value={linesToText([...voucher.checkInInstructions, ...voucher.specialInstructions])}
                onChange={(e) =>
                  setVoucher({
                    ...voucher,
                    checkInInstructions: textToLines(e.target.value),
                    specialInstructions: [],
                  })
                }
                placeholder="Check-in requirements, ID rules, transfer instructions..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-500 font-bold block uppercase mb-1">
                ID Proof, Couple/Guest Profile &amp; Pet Policies
              </label>
              <textarea
                rows={2}
                value={linesToText([...voucher.idProofPolicy, ...voucher.guestProfilePolicy, ...voucher.petsPolicy])}
                onChange={(e) =>
                  setVoucher({
                    ...voucher,
                    idProofPolicy: textToLines(e.target.value),
                    guestProfilePolicy: [],
                    petsPolicy: [],
                  })
                }
                placeholder="Accepted IDs, minimum age, couple/pet rules..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
              />
            </div>

            <div>
              <label className="text-[10px] text-slate-500 font-bold block uppercase mb-1">
                Booking Terms &amp; Additional Hotel Policies
              </label>
              <textarea
                rows={3}
                value={linesToText([...voucher.hotelPolicies, ...voucher.bookingTermsAndConditions])}
                onChange={(e) =>
                  setVoucher({
                    ...voucher,
                    hotelPolicies: textToLines(e.target.value),
                    bookingTermsAndConditions: [],
                  })
                }
                placeholder="Property policies & booking terms..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
              />
            </div>
          </div>

          {/* 6. Download & Preview Branded PDF Bar */}
          {voucherPdfUrl && (
            <div className="p-4 bg-white rounded-3xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-black text-slate-900 block">
                  Branded PDF Ready: <span className="font-mono text-[#078A32]">{brandedVoucherFileName}</span>
                </span>
                <span className="text-[11px] text-slate-500">
                  Multi-page Travel BZAR PDF with complete hotel policies &amp; zero supplier branding.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={voucherPdfUrl}
                  download={brandedVoucherFileName}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </a>
                <a
                  href={voucherPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview PDF</span>
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Branded PDF Preview + WhatsApp Share */}
        <div className="lg:col-span-5 space-y-4 sticky top-6">
          {voucherPdfUrl && (
            <div className="bg-white p-3 rounded-3xl border border-slate-200 shadow-sm space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-black text-[#061B33] flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#078A32]" />
                  Live Branded Voucher Preview
                </span>
                <span className="text-[10px] font-mono text-slate-500">{brandedVoucherFileName}</span>
              </div>
              <div className="w-full h-[360px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <iframe
                  src={`${voucherPdfUrl}#toolbar=0&navpanes=0&view=FitH`}
                  className="w-full h-full"
                  title="Branded Hotel Voucher Preview"
                />
              </div>
            </div>
          )}

          <div className="bg-gradient-to-br from-[#061B33] to-[#0E2A4D] text-white p-6 rounded-3xl shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#42B900] animate-pulse" />
                <span className="text-xs font-black uppercase tracking-wider text-[#42B900]">
                  WhatsApp Voucher Summary
                </span>
              </div>
              <span className="text-[10px] font-bold text-slate-300 bg-white/10 px-2 py-0.5 rounded-md">
                Travel BZAR Format
              </span>
            </div>

            <textarea
              readOnly
              value={whatsappSummary}
              rows={13}
              className="w-full font-mono text-xs bg-slate-950/70 text-slate-200 p-4 rounded-2xl border border-slate-700 focus:outline-hidden leading-relaxed resize-none shadow-inner select-all"
            />

            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleShareAll}
                disabled={(!hasLoadedVoucher && !voucher.hotelName) || sharing}
                className="w-full flex items-center justify-center gap-2.5 bg-[#25D366] hover:bg-[#20BA5A] active:scale-95 text-white disabled:opacity-50 text-sm sm:text-base font-black py-4 px-4 rounded-2xl shadow-xl transition-all cursor-pointer border-2 border-emerald-300/40"
              >
                {sharing ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Preparing WhatsApp Share...</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-5 h-5 shrink-0" />
                    <span>Share on WhatsApp (PDF + Text)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyTextOnly}
                disabled={!hasLoadedVoucher && !voucher.hotelName}
                className="w-full py-3 px-4 bg-white/10 hover:bg-white/20 active:scale-95 text-slate-200 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors border border-white/15 disabled:opacity-50 cursor-pointer"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-4 h-4 text-[#42B900]" />
                    <span className="text-[#42B900]">Voucher Text Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-slate-300" />
                    <span>Emergency: Copy Text Only</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-[11px] text-slate-400 text-center pt-1">
              📱 Optimized for mobile: Tapping <strong>Share on WhatsApp</strong> attaches the branded PDF and auto-copies the summary—just tap <strong>Paste</strong> in WhatsApp&apos;s caption box.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
