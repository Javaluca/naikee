import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-8 right-3 z-[60] flex flex-col gap-1.5 w-80 max-w-[calc(100vw-1.5rem)] pointer-events-none">
      {toasts.map((toast) => {
        const icon =
          toast.type === 'success' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
          ) : toast.type === 'warning' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
          ) : toast.type === 'error' ? (
            <XCircle className="w-3.5 h-3.5 text-danger shrink-0 mt-0.5" />
          ) : (
            <Info className="w-3.5 h-3.5 text-accent shrink-0 mt-0.5" />
          );

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2 p-2.5 rounded-md border border-border-strong bg-bg-input shadow-md text-[12px]"
          >
            {icon}
            <div className="flex-1 min-w-0">
              <div className="font-medium text-text-primary leading-snug">{toast.title}</div>
              {toast.description && (
                <div className="text-[11px] text-text-muted mt-0.5 break-words">{toast.description}</div>
              )}
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    dismissToast(toast.id);
                  }}
                  className="mt-1 text-[11px] font-medium text-accent hover:text-accent-hover underline"
                >
                  {toast.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="text-text-muted hover:text-text-primary p-0.5 rounded"
              aria-label="Dismiss"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
