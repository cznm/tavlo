import { AlertCircle, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function AuthErrorBanner() {
  const { authBannerError, dismissAuthBanner, openAuthModal } = useAuth();

  if (!authBannerError) return null;

  return (
    <div className="border-b border-red-900/50 bg-red-950/30 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <div>
            <p>{authBannerError}</p>
            <button
              type="button"
              onClick={() => {
                dismissAuthBanner();
                openAuthModal('forgot');
              }}
              className="mt-1 font-medium text-red-100 underline underline-offset-2 hover:text-white"
            >
              Request a new reset link
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismissAuthBanner}
          aria-label="Dismiss error"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-red-300/80 transition hover:bg-red-900/40 hover:text-red-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
