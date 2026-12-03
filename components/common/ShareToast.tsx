'use client';

import React from 'react';
import { CheckCircle2, ClipboardCheck, X } from 'lucide-react';

interface ShareToastProps {
  message: string | null;
  onDismiss: () => void;
}

/**
 * Floating toast notification displayed when WhatsApp share auto-copies caption text.
 */
export const ShareToast: React.FC<ShareToastProps> = ({ message, onDismiss }) => {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-[100] w-[92%] max-w-md pointer-events-auto"
    >
      <div className="bg-[#061B33] text-white border border-emerald-400/50 rounded-2xl px-4 py-3.5 shadow-2xl flex items-start gap-3">
        <div className="w-8 h-8 rounded-xl bg-[#25D366]/20 border border-[#25D366]/40 flex items-center justify-center shrink-0 mt-0.5">
          <ClipboardCheck className="w-4 h-4 text-[#25D366]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-black text-[#42B900] uppercase tracking-wider">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Ready to Paste in WhatsApp</span>
          </div>
          <p className="text-xs text-slate-100 mt-0.5 leading-snug">{message}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
