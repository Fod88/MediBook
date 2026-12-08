import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  RotateCcw,
  EyeOff,
  Eye,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

const STATUS_STYLE_MAP = {
  confirmed: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  completed: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  paid: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  succeeded: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  approved: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  active: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  visible: { color: 'text-[#15803D]', Icon: Eye },
  converted: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  claimed: { color: 'text-[#15803D]', Icon: CheckCircle2 },
  resolved: { color: 'text-[#15803D]', Icon: CheckCircle2 },

  pending: { color: 'text-[#B45309]', Icon: Clock },
  pending_payment: { color: 'text-[#B45309]', Icon: AlertTriangle },
  processing: { color: 'text-[#1769AA]', Icon: Clock },
  under_review: { color: 'text-[#1769AA]', Icon: Clock },
  waiting: { color: 'text-[#B45309]', Icon: Clock },
  offered: { color: 'text-[#1769AA]', Icon: CheckCircle2 },
  notified: { color: 'text-[#1769AA]', Icon: CheckCircle2 },
  draft: { color: 'text-[#667085]', Icon: Clock },
  refund_pending: { color: 'text-[#B45309]', Icon: RotateCcw },
  refund_required: { color: 'text-[#B91C1C]', Icon: AlertTriangle },

  cancelled: { color: 'text-[#667085]', Icon: XCircle },
  expired: { color: 'text-[#667085]', Icon: XCircle },
  inactive: { color: 'text-[#667085]', Icon: XCircle },
  hidden: { color: 'text-[#667085]', Icon: EyeOff },

  failed: { color: 'text-[#B91C1C]', Icon: XCircle },
  rejected: { color: 'text-[#B91C1C]', Icon: XCircle },
  no_show: { color: 'text-[#B91C1C]', Icon: AlertTriangle },
  suspended: { color: 'text-[#B91C1C]', Icon: XCircle },
  partially_refunded: { color: 'text-[#1769AA]', Icon: RotateCcw },
  refunded: { color: 'text-[#1769AA]', Icon: RotateCcw },
};

export function StatusText({ status, customLabel }) {
  const { t } = useLanguage();
  const normalized = String(status || 'unknown').toLowerCase();
  const config = STATUS_STYLE_MAP[normalized] || { color: 'text-[#667085]', Icon: Clock };
  const Icon = config.Icon;
  const label = customLabel || t(`statuses.${normalized}`);

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${config.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
