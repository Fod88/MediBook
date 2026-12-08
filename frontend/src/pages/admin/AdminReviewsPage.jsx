import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { doctorService } from '../../services/doctorService';
import { reviewService } from '../../services/reviewService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DataTable } from '../../components/ui/DataTable';
import { Select } from '../../components/ui/FormFields';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatDate, getEntityId, getLocalizedField } from '../../utils/formatters';

export function AdminReviewsPage() {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [selectedDoctorId, setSelectedDoctorId] = useState('');

  const { data: docsData, loading: docsLoading, error: docsError, refetch: refetchDocs } = useAsync(
    () => doctorService.list({ limit: 100 }),
    []
  );
  const doctors = docsData?.doctors || [];

  useEffect(() => {
    if (!selectedDoctorId && doctors.length > 0) {
      setSelectedDoctorId(getEntityId(doctors[0]));
    }
  }, [doctors, selectedDoctorId]);

  const {
    data: revData,
    loading: revLoading,
    error: revError,
    refetch: refetchReviews,
  } = useAsync(
    () =>
      selectedDoctorId
        ? reviewService.listByDoctor(selectedDoctorId)
        : Promise.resolve({ reviews: [] }),
    [selectedDoctorId]
  );

  const reviews = revData?.reviews || [];

  const handleToggle = async (rev) => {
    const currentlyVisible = rev.isVisible !== undefined ? rev.isVisible : !rev.isHidden;
    const nextVisible = !currentlyVisible;
    try {
      await reviewService.setVisibility(getEntityId(rev), nextVisible);
      showToast(t('common.save'), 'success');
      refetchReviews();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const columns = [
    {
      key: 'patient',
      label: t('roles.patient'),
      render: (row) => (
        <p className="font-medium text-[#172B4D]">
          {getLocalizedField(row, 'patientName', lang) ||
            getLocalizedField(row.patient, 'name', lang)}
        </p>
      ),
    },
    {
      key: 'rating',
      label: t('patient.ratingLabel'),
      render: (row) => (
        <span className="inline-flex items-center gap-1 font-medium tabular-nums">
          <Star className="w-3.5 h-3.5 text-[#D97706] fill-[#D97706]" aria-hidden="true" />
          {row.rating}.0
        </span>
      ),
    },
    {
      key: 'comment',
      label: t('patient.commentLabel'),
      render: (row) => <p className="text-xs text-[#667085] max-w-md">{row.comment || '—'}</p>,
    },
    {
      key: 'date',
      label: t('common.date'),
      render: (row) => <span className="text-xs tabular-nums">{formatDate(row.createdAt, lang)}</span>,
    },
    {
      key: 'status',
      label: t('common.status'),
      render: (row) => {
        const isVisible = row.isVisible !== undefined ? row.isVisible : !row.isHidden;
        return <StatusText status={isVisible ? 'visible' : 'hidden'} />;
      },
    },
    {
      key: 'actions',
      label: t('common.actions'),
      align: 'end',
      render: (row) => {
        const isVisible = row.isVisible !== undefined ? row.isVisible : !row.isHidden;
        return (
          <Button variant="outline" size="sm" onClick={() => handleToggle(row)}>
            {isVisible ? t('admin.hideReview') : t('admin.restoreReview')}
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('admin.reviewsTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">{t('admin.reviewsSubtitle')}</p>
      </div>

      <Card className="bg-[#EAF3FB]/50 border-[#B8D7F4] text-xs text-[#172B4D]">
        {t('admin.adminReviewsBulkNotice')}
      </Card>

      {docsLoading ? (
        <TableSkeleton rows={2} />
      ) : docsError ? (
        <ErrorState message={docsError.message} onRetry={refetchDocs} />
      ) : (
        <Card className="max-w-md">
          <Select
            label={t('admin.selectDoctorPrompt')}
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
          >
            {doctors.map((d) => (
              <option key={getEntityId(d)} value={getEntityId(d)}>
                {getLocalizedField(d, 'name', lang)} ({getLocalizedField(d, 'specialty', lang)})
              </option>
            ))}
          </Select>
        </Card>
      )}

      {revLoading ? (
        <TableSkeleton rows={4} />
      ) : revError ? (
        <ErrorState message={revError.message} onRetry={refetchReviews} />
      ) : (
        <DataTable
          columns={columns}
          data={reviews}
          emptyComponent={<EmptyState icon={Star} title={t('common.noData')} />}
        />
      )}
    </div>
  );
}
