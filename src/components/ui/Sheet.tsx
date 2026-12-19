import { useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { t } from '../../lib/i18n';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Wider sheets on desktop; still mobile-first. */
  size?: 'default' | 'tall';
  hideClose?: boolean;
}

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'default',
  hideClose = false,
}: SheetProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="presentation">
          <motion.button
            type="button"
            aria-label={t('common.close')}
            className="absolute inset-0 bg-[var(--overlay)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            className={cn(
              'relative flex w-full max-w-[560px] flex-col overflow-hidden rounded-t-[26px] border border-b-0 border-[var(--separator)] bg-[var(--bg-elevated)]',
              size === 'tall' ? 'max-h-[92dvh]' : 'max-h-[88dvh]',
            )}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 650) onClose();
            }}
          >
            <div className="flex cursor-grab touch-none justify-center pb-1 pt-2.5 active:cursor-grabbing">
              <div className="h-1.5 w-10 rounded-full bg-[var(--surface-3)]" aria-hidden />
            </div>

            {(title || !hideClose) && (
              <div className="flex items-start gap-3 px-5 pb-3 pt-1">
                <div className="min-w-0 flex-1">
                  {title && (
                    <h2 id={titleId} className="text-[20px] font-bold tracking-[-0.02em]">
                      {title}
                    </h2>
                  )}
                  {description && (
                    <p className="mt-1 text-[13px] leading-5 text-[var(--secondary-label)]">
                      {description}
                    </p>
                  )}
                </div>
                {!hideClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={t('common.close')}
                    className="pressable -me-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--fill)] text-[var(--secondary-label)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
              {children}
            </div>

            {footer && (
              <div className="border-t border-[var(--separator)] bg-[var(--bg-elevated)] px-5 pb-[calc(var(--safe-bottom)+16px)] pt-3">
                {footer}
              </div>
            )}
            {!footer && <div className="pb-[calc(var(--safe-bottom)+8px)]" />}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
