import React from 'react';
import {RefreshCw, X} from 'lucide-react';

interface PWAUpdateBannerProps {
  visible: boolean;
  isUpdating: boolean;
  onApplyUpdate: () => Promise<void>;
  onDismiss: () => void;
}

export const PWAUpdateBanner: React.FC<PWAUpdateBannerProps> = ({
  visible,
  isUpdating,
  onApplyUpdate,
  onDismiss,
}) => {
  if (!visible) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print bg-teal-800 text-white border-b border-teal-900/40"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm font-medium">
          <RefreshCw className={`w-4 h-4 shrink-0 text-teal-200 ${isUpdating ? 'animate-spin' : ''}`} />
          <p className="truncate">
            <span className="font-semibold">Pembaruan aplikasi tersedia</span>
            <span className="hidden sm:inline text-teal-100"> — klik Perbarui untuk memuat versi terbaru.</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => void onApplyUpdate()}
            className="min-h-[36px] rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-teal-900 hover:bg-teal-50 disabled:opacity-70 transition-colors whitespace-nowrap"
          >
            {isUpdating ? 'Memperbarui...' : 'Perbarui'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-teal-100 hover:bg-teal-700 hover:text-white transition-colors"
            aria-label="Tutup notifikasi pembaruan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
