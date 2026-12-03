/**
 * Synchronous textarea-based copy fallback so clipboard write completes
 * without awaiting a microtask (preserving transient user activation for `navigator.share`).
 */
function copyTextSyncFallback(text: string): boolean {
  if (typeof document === 'undefined' || !text) return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    textarea.style.fontSize = '16px'; // Prevents iOS viewport zoom on focus
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Copies text to the clipboard using the Clipboard API with a synchronous fallback.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === 'undefined' || !text) return false;

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  return copyTextSyncFallback(text);
}

export interface SharePdfWithCaptionOptions {
  pdfBlob: Blob | null;
  pdfUrl: string | null;
  fileName: string;
  title: string;
  captionText: string;
  phone?: string;
  onCopied?: () => void;
  onToast?: (message: string) => void;
}

// Synchronous lock to prevent double-tap / duplicate native share sheet invocations
let isShareActive = false;

/**
 * Workaround for WhatsApp mobile ignoring `text` when sharing `files` via `navigator.share()`:
 * 1. Guards with a synchronous single-flight lock so rapid double-taps cannot send the PDF twice.
 * 2. Copies `captionText` to the clipboard before opening the share sheet (synchronously
 *    preserving user activation so iOS Safari / Android Chrome never block `navigator.share()`).
 * 3. Displays a quick toast notification instructing the user to tap Paste in WhatsApp's
 *    "Add a caption..." input box.
 * 4. Calls `navigator.share({ files: [file] })` ONLY (no redundant `title`/`text` payload that
 *    causes duplicate items in mobile share targets), or falls back to PDF download + `wa.me`.
 */
export async function sharePdfWithAutoCopyCaption({
  pdfBlob,
  pdfUrl,
  fileName,
  captionText,
  phone,
  onCopied,
  onToast,
}: SharePdfWithCaptionOptions): Promise<void> {
  if (isShareActive) return;
  isShareActive = true;

  // Step 1: Copy caption synchronously & dispatch modern Clipboard API without blocking gesture
  const syncCopied = copyTextSyncFallback(captionText);
  let asyncClipboardPromise: Promise<void> | null = null;
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    asyncClipboardPromise = navigator.clipboard.writeText(captionText).catch(() => {});
  }

  const hasCaption = Boolean(captionText?.trim());
  if (hasCaption) {
    onCopied?.();
    onToast?.('Caption copied! Tap "Paste" in WhatsApp\'s caption box & hit Send.');
  }

  const triggerDownload = () => {
    if (!pdfUrl) return;
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const openWhatsAppWebFallback = () => {
    const cleanPhone = (phone || '').replace(/\D/g, '');
    const encoded = encodeURIComponent(captionText);
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone.startsWith('91') ? cleanPhone : '91' + cleanPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(waUrl, '_blank');
  };

  try {
    if (pdfBlob && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
      const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const file = new File([pdfBlob], safeFileName, { type: 'application/pdf' });
      if (navigator.canShare({ files: [file] })) {
        // Share ONLY the single PDF file (text is already copied to clipboard)
        // to prevent mobile share sheets / WhatsApp from duplicating payloads
        await navigator.share({
          files: [file],
        });
        await asyncClipboardPromise;
        return;
      }
    }

    if (!syncCopied && asyncClipboardPromise) {
      await asyncClipboardPromise;
    }

    // Desktop / unsupported browser fallback: download PDF + open WhatsApp Web with text
    triggerDownload();
    if (hasCaption) {
      onToast?.('PDF downloaded & caption copied! Attach the PDF in WhatsApp.');
    }
    openWhatsAppWebFallback();
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      if (!syncCopied && asyncClipboardPromise) {
        await asyncClipboardPromise;
      }
      triggerDownload();
      openWhatsAppWebFallback();
    }
  } finally {
    setTimeout(() => {
      isShareActive = false;
    }, 800);
  }
}
