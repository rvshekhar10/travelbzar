'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { 
  FileText, Upload, Sparkles, CheckCircle2, Copy, Send, Download, 
  ArrowLeft, RefreshCw, Train, UserCheck, ShieldCheck, MapPin, 
  Calendar, CreditCard, ChevronRight, AlertCircle, Building2, Eye
} from 'lucide-react';
import { 
  patchIrctcTrainTicketPdf, 
  parseIrctcTrainTicketInsights, 
  generateTrainWhatsAppSummary,
  DEFAULT_AGENCY_BRANDING, 
  AgencyBrandingConfig, 
  IrctcTicketInsights, 
  IrctcPassenger 
} from '@/services/trainTicketService';
import { extractTrainTicketInsightsWithAI } from '@/services/aiOcrClientService';
import { getStoredAISettings } from '@/services/aiSettingsService';
import { Bot, Sliders, Share2 } from 'lucide-react';
import { copyTextToClipboard, sharePdfWithAutoCopyCaption } from '@/lib/utils/whatsappShare';
import { buildBrandedPdfFileName } from '@/lib/utils/pdfFileName';
import { ShareToast } from '@/components/common/ShareToast';
import { useShareToast } from '@/hooks/useShareToast';

export default function TrainTicketBrandingPage() {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [brandedPdfUrl, setBrandedPdfUrl] = useState<string | null>(null);
  const [brandedPdfBlob, setBrandedPdfBlob] = useState<Blob | null>(null);
  const [brandedPdfBytes, setBrandedPdfBytes] = useState<Uint8Array | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { toastMessage, showToast, dismissToast } = useShareToast();
  const [clientPhone, setClientPhone] = useState('');
  const [showAgencyEdit, setShowAgencyEdit] = useState(false);
  const [agencyConfig, setAgencyConfig] = useState<AgencyBrandingConfig>(DEFAULT_AGENCY_BRANDING);
  const [useAIPower, setUseAIPower] = useState(true);
  const [aiModelName, setAiModelName] = useState('Nemotron / OpenRouter');
  const [ocrStatus, setOcrStatus] = useState<string>('');
  
  // Ticket insights
  const [insights, setInsights] = useState<IrctcTicketInsights>({
    pnr: '',
    trainNo: '',
    trainName: '',
    fromStation: '',
    toStation: '',
    dateOfJourney: '',
    travelClass: '',
    quota: 'General (GN)',
    totalFare: '',
    passengers: [],
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load custom agency settings & AI settings if stored locally
  useEffect(() => {
    try {
      const saved = localStorage.getItem('tb_train_agency_branding');
      if (saved) {
        setAgencyConfig(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Failed to load agency branding:', e);
    }

    async function loadAI() {
      try {
        const ai = await getStoredAISettings();
        setUseAIPower(ai.enabled);
        if (ai.model) {
          setAiModelName(ai.model.split('/')[1] || ai.model);
        }
      } catch (e) {
        console.warn('AI settings load error:', e);
      }
    }
    loadAI();
  }, []);

  const saveAgencyConfig = (updated: AgencyBrandingConfig) => {
    setAgencyConfig(updated);
    try {
      localStorage.setItem('tb_train_agency_branding', JSON.stringify(updated));
    } catch (e) {
      console.error('Failed to save agency branding:', e);
    }
  };

  const handleFileUpload = async (uploadedFile: File) => {
    if (!uploadedFile.name.toLowerCase().endsWith('.pdf')) {
      alert('Please upload an IRCTC Electronic Reservation Slip (ERS) PDF file.');
      return;
    }

    setFile(uploadedFile);
    setIsProcessing(true);
    setBrandedPdfUrl(null);
    setBrandedPdfBlob(null);
    setBrandedPdfBytes(null);

    try {
      const buffer = await uploadedFile.arrayBuffer();

      // Fetch Travel BZAR ultra-wide logo from public directory
      let logoBytes: Uint8Array | null = null;
      try {
        const logoResp = await fetch('/logo-ultrawide.png');
        if (logoResp.ok) {
          const arrBuf = await logoResp.arrayBuffer();
          logoBytes = new Uint8Array(arrBuf);
        }
      } catch (err) {
        console.warn('Could not fetch /logo-ultrawide.png, using standard text fallback:', err);
      }

      // 1. Patch the PDF: replace middle logo & agent details box
      const patchedBytes = await patchIrctcTrainTicketPdf(buffer, logoBytes, agencyConfig);
      setBrandedPdfBytes(patchedBytes);

      // Create blob URL for in-browser preview & download
      const blob = new Blob([patchedBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      setBrandedPdfBlob(blob);
      setBrandedPdfUrl(url);

      // 2. Parse details for WhatsApp message summary (AI Powered or Fast JS Stream)
      setOcrStatus(useAIPower ? 'Running AI Vision extraction...' : 'Extracting via JS regex stream...');
      const extracted = await extractTrainTicketInsightsWithAI(buffer, useAIPower, (status) => {
        setOcrStatus(status);
      });
      setInsights(extracted);
      setOcrStatus('');

    } catch (err: any) {
      console.error('Error processing IRCTC PDF:', err);
      alert('Error processing IRCTC PDF: ' + (err.message || 'Unknown error'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const brandedTrainFileName = buildBrandedPdfFileName({
    category: 'T',
    pnr: insights.pnr,
    passengerCount: insights.passengers.length || 1,
    travelDate: insights.dateOfJourney,
  });

  const handleDownload = () => {
    if (!brandedPdfUrl) return;
    const a = document.createElement('a');
    a.href = brandedPdfUrl;
    a.download = brandedTrainFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const whatsappText = generateTrainWhatsAppSummary(insights, agencyConfig);

  const handleCopyText = async () => {
    await copyTextToClipboard(whatsappText);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2500);
  };

  const handleSendWhatsApp = async () => {
    setSharing(true);

    try {
      await sharePdfWithAutoCopyCaption({
        pdfBlob: brandedPdfBlob,
        pdfUrl: brandedPdfUrl,
        fileName: brandedTrainFileName,
        title: `Travel BZAR Train Ticket - ${insights.pnr || 'ERS'}`,
        captionText: whatsappText,
        phone: clientPhone,
        onCopied: () => {
          setCopySuccess(true);
          setTimeout(() => setCopySuccess(false), 3000);
        },
        onToast: showToast,
      });
    } finally {
      setSharing(false);
    }
  };

  const updatePassenger = (index: number, field: keyof IrctcPassenger, val: string) => {
    setInsights(prev => {
      const nextPax = [...prev.passengers];
      if (nextPax[index]) {
        nextPax[index] = { ...nextPax[index], [field]: val };
      }
      return { ...prev, passengers: nextPax };
    });
  };

  const addPassenger = () => {
    setInsights(prev => ({
      ...prev,
      passengers: [
        ...prev.passengers,
        {
          name: `Passenger ${prev.passengers.length + 1}`,
          bookingStatus: 'CNF',
          currentStatus: 'CNF',
        }
      ]
    }));
  };

  const removePassenger = (index: number) => {
    setInsights(prev => ({
      ...prev,
      passengers: prev.passengers.filter((_, i) => i !== index)
    }));
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-28">
      <ShareToast message={toastMessage} onDismiss={dismissToast} />
      {/* Top Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link 
              href="/owner/tools/flight-quote" 
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 uppercase tracking-wider">
                  COMMERCIAL TOOL #4
                </span>
                <span className="text-xs text-slate-500 font-medium hidden sm:inline">Instant IRCTC Re-Branding</span>
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
                <Train className="w-5 h-5 text-emerald-600" />
                IRCTC Train Ticket Branding Tool
              </h1>
            </div>
          </div>

          <button
            onClick={() => setShowAgencyEdit(!showAgencyEdit)}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            {showAgencyEdit ? 'Close Agency Setup' : 'Agency Details'}
          </button>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        
        {/* AI OCR & Agency Settings Banner */}
        <div className="bg-gradient-to-r from-emerald-900 to-slate-900 rounded-2xl p-4 sm:p-5 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-md">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold ${
              useAIPower ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30' : 'bg-slate-800 text-slate-400'
            }`}>
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold tracking-wide uppercase text-emerald-400">
                  {useAIPower ? 'AI Multimodal OCR Active' : 'Standard JS Stream Parser'}
                </span>
                <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded border border-slate-700">
                  {aiModelName}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {useAIPower 
                  ? 'OpenRouter & Nemotron AI will decode passenger names, berth/coach numbers, and journey details for WhatsApp.'
                  : 'Fast built-in JavaScript stream regex parsing without external AI API calls.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            <button
              onClick={() => setUseAIPower(!useAIPower)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                useAIPower 
                  ? 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-sm' 
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI OCR: {useAIPower ? 'ON' : 'OFF'}
            </button>
            <Link
              href="/owner/tools/ai-settings"
              className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
              title="Configure AI Models & OpenRouter API"
            >
              <Sliders className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {ocrStatus && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 animate-pulse">
            <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
            <span className="font-semibold">{ocrStatus}</span>
          </div>
        )}
        
        {/* Agency Config Panel (Collapsible) */}
        {showAgencyEdit && (
          <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm transition-all animate-fadeIn">
            <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                IRCTC Agent Details Patch Configuration
              </h3>
              <button 
                onClick={() => saveAgencyConfig(DEFAULT_AGENCY_BRANDING)}
                className="text-xs text-emerald-600 hover:underline flex items-center gap-1 font-medium"
              >
                <RefreshCw className="w-3 h-3" /> Reset to Travel BZAR Defaults
              </button>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Principal Agent Name</label>
                <input 
                  type="text" 
                  value={agencyConfig.principalAgent}
                  onChange={(e) => saveAgencyConfig({ ...agencyConfig, principalAgent: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 font-semibold"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Corporate Name</label>
                <input 
                  type="text" 
                  value={agencyConfig.corporateName}
                  onChange={(e) => saveAgencyConfig({ ...agencyConfig, corporateName: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Customer Care Contact</label>
                <input 
                  type="text" 
                  value={agencyConfig.customerCareContact}
                  onChange={(e) => saveAgencyConfig({ ...agencyConfig, customerCareContact: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 font-semibold text-emerald-700"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Customer Care Email</label>
                <input 
                  type="text" 
                  value={agencyConfig.customerCareEmail}
                  onChange={(e) => saveAgencyConfig({ ...agencyConfig, customerCareEmail: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">RSP Id / Code</label>
                <input 
                  type="text" 
                  value={agencyConfig.rspId}
                  onChange={(e) => saveAgencyConfig({ ...agencyConfig, rspId: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">RSP Name / Location</label>
                <input 
                  type="text" 
                  value={agencyConfig.rspName}
                  onChange={(e) => saveAgencyConfig({ ...agencyConfig, rspName: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
            <p className="mt-3 text-[11px] text-slate-500 italic">
              * These details are permanently patched onto the "AGENT DETAILS" box at the bottom of page 1 of the IRCTC PDF slip.
            </p>
          </div>
        )}

        {/* Upload Dropzone */}
        <div 
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
            file 
              ? 'border-emerald-500 bg-emerald-50/50' 
              : 'border-slate-300 hover:border-emerald-400 bg-white hover:bg-slate-50'
          }`}
        >
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])}
            accept=".pdf,application/pdf" 
            className="hidden" 
          />

          <div className="flex flex-col items-center justify-center space-y-3">
            <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-sm ${
              file ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-600'
            }`}>
              {isProcessing ? (
                <RefreshCw className="w-7 h-7 animate-spin text-emerald-600" />
              ) : file ? (
                <CheckCircle2 className="w-7 h-7" />
              ) : (
                <Upload className="w-7 h-7" />
              )}
            </div>

            <div>
              <p className="text-base font-bold text-slate-800">
                {file ? file.name : 'Upload Booked IRCTC Ticket PDF (ERS)'}
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {file 
                  ? `${(file.size / 1024).toFixed(1)} KB • Click or drop a different PDF to re-brand`
                  : 'Drag & drop or click to upload the booked IRCTC railway ticket. 100% of original passenger & QR data will be preserved.'}
              </p>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-50 border border-amber-200 text-amber-800 rounded-full text-[11px] font-medium">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              Replaces third-party agency logo with Travel BZAR branding seamlessly
            </div>
          </div>
        </div>

        {/* Main Work Area: Extracted Data + Live PDF Preview */}
        {file && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* Left Column: Editable Ticket Journey & Passenger Details */}
            <div className="lg:col-span-6 space-y-5">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Train className="w-4 h-4 text-emerald-600" />
                    <h2 className="text-sm font-bold text-slate-900">Journey & Train Details</h2>
                  </div>
                  <span className="text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-semibold">
                    Editable for WhatsApp
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-slate-500 font-medium block mb-1">PNR Number (10 Digits)</label>
                    <input 
                      type="text" 
                      value={insights.pnr} 
                      onChange={(e) => setInsights({ ...insights, pnr: e.target.value })}
                      placeholder="e.g. 2100399633"
                      className="w-full px-3 py-2 border rounded-lg font-bold text-slate-800 tracking-wider focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-medium block mb-1">Train No & Name</label>
                    <input 
                      type="text" 
                      value={insights.trainName ? `${insights.trainNo ? insights.trainNo + ' / ' : ''}${insights.trainName}` : insights.trainNo} 
                      onChange={(e) => setInsights({ ...insights, trainName: e.target.value })}
                      placeholder="e.g. 22824 / TEJAS RAJ EXP"
                      className="w-full px-3 py-2 border rounded-lg font-semibold text-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-medium block mb-1">Boarding From (Station)</label>
                    <input 
                      type="text" 
                      value={insights.fromStation} 
                      onChange={(e) => setInsights({ ...insights, fromStation: e.target.value })}
                      placeholder="e.g. BOKARO STEEL CITY (BKSC)"
                      className="w-full px-3 py-2 border rounded-lg text-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-medium block mb-1">Destination To (Station)</label>
                    <input 
                      type="text" 
                      value={insights.toStation} 
                      onChange={(e) => setInsights({ ...insights, toStation: e.target.value })}
                      placeholder="e.g. BHUBANESWAR (BBS)"
                      className="w-full px-3 py-2 border rounded-lg text-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-medium block mb-1">Date of Journey</label>
                    <input 
                      type="text" 
                      value={insights.dateOfJourney} 
                      onChange={(e) => setInsights({ ...insights, dateOfJourney: e.target.value })}
                      placeholder="e.g. 21-Nov-2026"
                      className="w-full px-3 py-2 border rounded-lg text-slate-800 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-slate-500 font-medium block mb-1">Class & Quota</label>
                    <div className="flex gap-2">
                      <input 
                        type="text" 
                        value={insights.travelClass} 
                        onChange={(e) => setInsights({ ...insights, travelClass: e.target.value })}
                        placeholder="e.g. 3A"
                        className="w-20 px-3 py-2 border rounded-lg font-bold text-center focus:ring-2 focus:ring-emerald-500"
                      />
                      <input 
                        type="text" 
                        value={insights.quota} 
                        onChange={(e) => setInsights({ ...insights, quota: e.target.value })}
                        placeholder="GN"
                        className="flex-1 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="col-span-2">
                    <label className="text-slate-500 font-medium block mb-1">Total Ticket Fare (₹)</label>
                    <input 
                      type="text" 
                      value={insights.totalFare} 
                      onChange={(e) => setInsights({ ...insights, totalFare: e.target.value })}
                      placeholder="e.g. 4500"
                      className="w-full px-3 py-2 border rounded-lg font-bold text-emerald-700 text-sm focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Passengers List Card */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-emerald-600" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Passengers ({insights.passengers.length})
                    </h2>
                  </div>
                  <button 
                    onClick={addPassenger}
                    className="text-xs text-emerald-600 font-semibold hover:underline"
                  >
                    + Add Passenger
                  </button>
                </div>

                <div className="space-y-3">
                  {insights.passengers.length === 0 ? (
                    <div className="text-center py-4 bg-slate-50 rounded-lg text-xs text-slate-500">
                      No passenger details auto-detected. Click "+ Add Passenger" or the PDF carries full table.
                    </div>
                  ) : (
                    insights.passengers.map((p, idx) => (
                      <div key={idx} className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200 text-xs">
                        <span className="font-bold text-slate-500 w-5">{idx + 1}.</span>
                        <input 
                          type="text"
                          value={p.name}
                          onChange={(e) => updatePassenger(idx, 'name', e.target.value)}
                          placeholder="Passenger Name"
                          className="flex-1 px-2.5 py-1.5 border rounded bg-white font-medium"
                        />
                        <input 
                          type="text"
                          value={p.bookingStatus}
                          onChange={(e) => updatePassenger(idx, 'bookingStatus', e.target.value)}
                          placeholder="CNF / B2 / 34"
                          className="w-32 px-2.5 py-1.5 border rounded bg-white text-center font-bold text-emerald-700"
                        />
                        <button 
                          onClick={() => removePassenger(idx)}
                          className="text-slate-400 hover:text-red-500 px-1 font-bold text-base"
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* WhatsApp Message Preview Box */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h3 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-emerald-600" />
                    WhatsApp Summary Message Preview
                  </h3>
                  <button
                    onClick={handleCopyText}
                    className="text-xs text-emerald-600 hover:underline flex items-center gap-1 font-medium"
                  >
                    {copySuccess ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copySuccess ? 'Copied!' : 'Copy Text'}
                  </button>
                </div>
                
                <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs font-mono text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                  {whatsappText}
                </div>
              </div>
            </div>

            {/* Right Column: Branded PDF Preview & Live Action */}
            <div className="lg:col-span-6 space-y-4 sticky top-20">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Eye className="w-4 h-4 text-emerald-600" />
                    Branded PDF Preview (Page 1)
                  </h2>
                  <button
                    onClick={handleDownload}
                    disabled={!brandedPdfUrl}
                    className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                </div>

                {brandedPdfUrl ? (
                  <div className="w-full h-[620px] rounded-lg overflow-hidden border border-slate-300 bg-slate-100 shadow-inner">
                    <iframe 
                      src={`${brandedPdfUrl}#toolbar=0&navpanes=0&scrollbar=1&view=FitH`} 
                      className="w-full h-full"
                      title="IRCTC Branded PDF Preview"
                    />
                  </div>
                ) : (
                  <div className="h-[400px] flex flex-col items-center justify-center text-slate-400 bg-slate-50 rounded-lg">
                    <RefreshCw className="w-8 h-8 animate-spin text-emerald-600 mb-2" />
                    <p className="text-xs">Applying Travel BZAR branding patch...</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Floating Bottom WhatsApp Action Bar */}
      {file && (
        <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 p-3 sm:p-4 z-40 shadow-lg">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <input 
                type="text" 
                placeholder="Client WhatsApp No. (e.g. 9876543210)"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                className="px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 w-full sm:w-64 font-medium"
              />
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              <button
                onClick={handleCopyText}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-xs transition-colors"
              >
                {copySuccess ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copySuccess ? 'Text Copied!' : 'Copy Text Only'}
              </button>

              <button
                onClick={handleSendWhatsApp}
                disabled={sharing || !brandedPdfUrl}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#20BA5A] disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all hover:scale-[1.02] cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                {sharing ? 'Preparing Share...' : 'Share on WhatsApp (PDF + Text)'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
