import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './Button';
import { Textarea } from './FormFields';
import { useLanguage } from '../../context/LanguageContext';

export function Modal({ isOpen, onClose, title, children, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#172B4D]/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="medibook-modal-title"
    >
      <div className={`w-full ${maxWidth} bg-white border border-[#E4EAF1] rounded-xl shadow-lg overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E4EAF1]">
          <h3 id="medibook-modal-title" className="text-base font-semibold text-[#172B4D] font-display">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#667085] hover:text-[#1D2939] hover:bg-[#F5F8FC]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  variant = 'danger',
  requireReason = false,
  reasonRequired = false,
  reasonLabel = '',
}) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setReason('');
      setSubmitting(false);
    }
  }, [isOpen]);

  const handleConfirm = async () => {
    if (!onConfirm) return;
    if (requireReason && reasonRequired && !reason.trim()) return;
    setSubmitting(true);
    try {
      await onConfirm(reason.trim());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-[#667085] leading-relaxed">{message}</p>
        {requireReason && (
          <Textarea
            label={reasonLabel || t('common.notes')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required={reasonRequired}
            rows={3}
          />
        )}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            {t('common.cancel')}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            onClick={handleConfirm}
            loading={submitting}
            disabled={requireReason && reasonRequired && !reason.trim()}
          >
            {t('common.confirm')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
