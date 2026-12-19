import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { useUIStore } from '../../store/ui';
import { cn } from '../../lib/utils';

export function Toaster() {
  const toasts = useUIStore((state) => state.toasts);
  const dismiss = useUIStore((state) => state.dismissToast);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-height)+var(--safe-bottom)+18px)] z-[60] flex flex-col items-center gap-2 px-4"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.button
            key={toast.id}
            type="button"
            onClick={() => dismiss(toast.id)}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className={cn(
              'pointer-events-auto flex max-w-[420px] items-center gap-2 rounded-full border border-[var(--separator)] px-4 py-2.5 text-[13px] font-medium shadow-lg backdrop-blur-xl',
              'bg-[var(--surface-glass)] text-label',
            )}
          >
            {toast.tone === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-green" />}
            {toast.tone === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-red" />}
            {toast.tone === 'default' && <Info className="h-4 w-4 shrink-0 text-accent" />}
            <span>{toast.message}</span>
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}
