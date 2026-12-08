import { AlertCircle, Inbox } from 'lucide-react';
import { Button } from './Button';
import { useLanguage } from '../../context/LanguageContext';

export function EmptyState({ icon: Icon = Inbox, title, description, actionLabel, onAction }) {
  return (
    <div className="bg-white border border-[#E4EAF1] rounded-xl py-12 px-6 text-center flex flex-col items-center justify-center">
      <div className="w-11 h-11 rounded-xl bg-[#EAF3FB] text-[#1769AA] flex items-center justify-center mb-3">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-[#172B4D] font-display">{title}</h3>
      {description && <p className="text-sm text-[#667085] mt-1.5 max-w-md">{description}</p>}
      {actionLabel && onAction && (
        <Button variant="primary" size="sm" onClick={onAction} className="mt-5">
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  const { t } = useLanguage();
  return (
    <div className="bg-white border border-[#FECACA] rounded-xl py-10 px-6 text-center flex flex-col items-center justify-center">
      <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center mb-3">
        <AlertCircle className="w-5 h-5" aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-[#1D2939] max-w-md">{message || t('errors.generic')}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="bg-white border border-[#E4EAF1] rounded-xl overflow-hidden animate-pulse">
      <div className="h-11 bg-[#F5F8FC] border-b border-[#E4EAF1]" />
      <div className="divide-y divide-[#E4EAF1]">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center justify-between px-5 py-4 gap-4">
            <div className="h-4 bg-[#EAF3FB] rounded w-1/4" />
            <div className="h-4 bg-[#F5F8FC] rounded w-1/3" />
            <div className="h-4 bg-[#F5F8FC] rounded w-1/6" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardGridSkeleton({ count = 3 }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-white border border-[#E4EAF1] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#EAF3FB]" />
            <div className="space-y-2 flex-1">
              <div className="h-4 bg-[#EAF3FB] rounded w-2/3" />
              <div className="h-3 bg-[#F5F8FC] rounded w-1/2" />
            </div>
          </div>
          <div className="h-3 bg-[#F5F8FC] rounded w-full" />
          <div className="h-9 bg-[#EAF3FB] rounded-lg w-full" />
        </div>
      ))}
    </div>
  );
}
