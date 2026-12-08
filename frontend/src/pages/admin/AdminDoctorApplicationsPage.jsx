import { useEffect, useState } from 'react';
import { Eye, FileCheck2, FileText } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { useConfirm } from '../../hooks/useConfirm';
import { adminService } from '../../services/adminService';
import {
  DOCTOR_APPLICATION_STATUSES,
  DOCUMENT_REVIEW_STATUSES,
} from '../../constants/statuses';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormFields';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import {
  formatCurrency,
  formatDate,
  formatFileSize,
  getEntityId,
  getLocalizedField,
} from '../../utils/formatters';

export function AdminDoctorApplicationsPage() {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedAppId, setSelectedAppId] = useState('');
  const { confirmState, askConfirm, closeConfirm } = useConfirm();

  const [docs, setDocs] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docNote, setDocNote] = useState('');
  const [reviewingDocId, setReviewingDocId] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [previewLoadingId, setPreviewLoadingId] = useState(null);

  const { data, loading, error, refetch } = useAsync(
    () =>
      adminService.listDoctorApplications(
        statusFilter !== 'all' ? { status: statusFilter } : {}
      ),
    [statusFilter]
  );

  const applications = data?.applications || [];

  useEffect(() => {
    if (applications.length === 0) {
      setSelectedAppId('');
      return;
    }
    const exists = applications.some((a) => getEntityId(a) === selectedAppId);
    if (!exists) {
      setSelectedAppId(getEntityId(applications[0]));
    }
  }, [applications, selectedAppId]);

  const selectedApp =
    applications.find((a) => getEntityId(a) === selectedAppId) || applications[0] || null;
  const selectedDoctorId =
    getEntityId(selectedApp?.doctorId) || getEntityId(selectedApp?.doctor);

  useEffect(() => {
    let active = true;
    setDocNote('');
    if (!selectedApp) {
      setDocs([]);
      return () => {};
    }
    if (!selectedDoctorId) {
      setDocs(selectedApp.documents || []);
      return () => {};
    }
    setDocsLoading(true);
    adminService
      .listDoctorDocuments(selectedDoctorId)
      .then((res) => {
        if (active) setDocs(res?.documents || selectedApp.documents || []);
      })
      .catch(() => {
        if (active) setDocs(selectedApp.documents || []);
      })
      .finally(() => {
        if (active) setDocsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedAppId, selectedDoctorId, selectedApp]);

  useEffect(() => {
    return () => {
      if (previewDoc?.url) {
        URL.revokeObjectURL(previewDoc.url);
      }
    };
  }, [previewDoc]);

  const closePreview = () => {
    if (previewDoc?.url) {
      URL.revokeObjectURL(previewDoc.url);
    }
    setPreviewDoc(null);
  };

  const handleMarkUnderReview = async (app) => {
    const appId = getEntityId(app);
    try {
      await adminService.reviewDoctorApplication(appId, {
        action: DOCTOR_APPLICATION_STATUSES.UNDER_REVIEW,
      });
      showToast(t('statuses.under_review'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const handleDecision = (app, action) => {
    const appId = getEntityId(app);
    const isApprove = action === DOCTOR_APPLICATION_STATUSES.APPROVED;
    askConfirm({
      title: isApprove ? t('admin.approveBtn') : t('admin.rejectBtn'),
      message: isApprove ? t('admin.approveConfirm') : t('admin.rejectConfirm'),
      variant: isApprove ? 'primary' : 'danger',
      requireReason: !isApprove,
      reasonRequired: !isApprove,
      reasonLabel: t('admin.rejectionReasonLabel'),
      onConfirm: async (rejectionReason) => {
        try {
          await adminService.reviewDoctorApplication(appId, {
            action,
            rejectionReason: !isApprove ? rejectionReason : undefined,
          });
          showToast(t(`statuses.${action}`), 'success');
          refetch();
        } catch (err) {
          showToast(err?.message || t('errors.generic'), 'error');
        }
      },
    });
  };

  const handleReviewDoc = async (doc, status) => {
    const docId = getEntityId(doc);
    if (!selectedDoctorId || !docId) {
      showToast(t('common.unavailableFeature'), 'error');
      return;
    }
    setReviewingDocId(docId);
    try {
      await adminService.reviewDoctorDocument(selectedDoctorId, docId, {
        status,
        reviewNote: docNote.trim() || undefined,
      });
      showToast(t(`statuses.${status}`), 'success');
      const res = await adminService.listDoctorDocuments(selectedDoctorId);
      setDocs(res?.documents || []);
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setReviewingDocId(null);
    }
  };

  const handlePreviewDoc = async (doc) => {
    const docId = getEntityId(doc);
    if (!selectedDoctorId || !docId) return;
    setPreviewLoadingId(docId);
    try {
      const blob = await adminService.fetchDoctorDocumentBlob(selectedDoctorId, docId);
      if (!blob) {
        showToast(t('admin.docPreviewError'), 'error');
        return;
      }
      const mimeType = doc.mimeType || blob.type || 'application/octet-stream';
      const url = URL.createObjectURL(blob);
      setPreviewDoc({
        title: doc.originalName || doc.filename || t('admin.docPreviewTitle'),
        mimeType,
        url,
      });
    } catch (err) {
      showToast(err?.message || t('admin.docPreviewError'), 'error');
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const getApplicantName = (app) =>
    getLocalizedField(app?.applicant, 'name', lang) ||
    getLocalizedField(app, 'applicantName', lang) ||
    app?.applicant?.email ||
    app?.email ||
    t('common.noData');

  const getSpecialtyLabel = (app) =>
    app?.specialtyName ||
    (typeof app?.specialty === 'object'
      ? getLocalizedField(app.specialty, 'name', lang)
      : app?.specialty) ||
    '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">
          {t('admin.applicationsTitle')}
        </h1>
        <p className="text-sm text-[#667085] mt-1">{t('admin.applicationsSubtitle')}</p>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E4EAF1] rounded-lg w-fit">
        {[
          { id: 'all', label: t('common.all') },
          { id: DOCTOR_APPLICATION_STATUSES.PENDING, label: t('statuses.pending') },
          { id: DOCTOR_APPLICATION_STATUSES.UNDER_REVIEW, label: t('statuses.under_review') },
          { id: DOCTOR_APPLICATION_STATUSES.APPROVED, label: t('statuses.approved') },
          { id: DOCTOR_APPLICATION_STATUSES.REJECTED, label: t('statuses.rejected') },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === tab.id
                ? 'bg-[#EAF3FB] text-[#1769AA]'
                : 'text-[#667085] hover:text-[#1D2939]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : applications.length === 0 ? (
        <EmptyState icon={FileCheck2} title={t('common.noData')} />
      ) : (
        /* Concept A Split-Pane Dossier Workbench */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Queue */}
          <Card padding="p-0" className="lg:col-span-5 overflow-hidden">
            <div className="divide-y divide-[#E4EAF1] max-h-[75vh] overflow-y-auto">
              {applications.map((app) => {
                const appId = getEntityId(app);
                const isSelected = appId === getEntityId(selectedApp);
                return (
                  <button
                    key={appId}
                    type="button"
                    onClick={() => setSelectedAppId(appId)}
                    className={`w-full text-start px-4 py-3.5 transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#EAF3FB]' : 'bg-white hover:bg-[#F5F8FC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#172B4D] truncate">
                        {getApplicantName(app)}
                      </p>
                      <p className="text-xs text-[#667085] truncate mt-0.5">
                        {getSpecialtyLabel(app) || '—'} ·{' '}
                        <span className="tabular-nums">
                          {formatDate(app.submittedAt || app.createdAt, lang)}
                        </span>
                      </p>
                    </div>
                    <StatusText status={app.status} />
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Right Dossier Inspector */}
          <Card className="lg:col-span-7 space-y-5 lg:sticky lg:top-24">
            {!selectedApp ? (
              <p className="text-sm text-[#667085] py-6 text-center">{t('admin.selectRecordHint')}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#172B4D] font-display">
                      {getApplicantName(selectedApp)}
                    </h2>
                    <p className="text-xs text-[#667085] mt-0.5">
                      {getSpecialtyLabel(selectedApp)}
                      {getSpecialtyLabel(selectedApp) && (selectedApp.applicant?.email || selectedApp.email)
                        ? ' · '
                        : ''}
                      {selectedApp.applicant?.email || selectedApp.email || ''}
                    </p>
                  </div>
                  <StatusText status={selectedApp.status} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-[#667085] bg-[#F5F8FC] p-3.5 rounded-lg border border-[#E4EAF1]">
                  <div>
                    <span>{t('doctor.yearsExperience')}: </span>
                    <strong className="text-[#1D2939] tabular-nums">
                      {selectedApp.experienceYears ?? 0}
                    </strong>
                  </div>
                  <div>
                    <span>{t('common.consultationFee')}: </span>
                    <strong className="text-[#1D2939] tabular-nums">
                      {formatCurrency(selectedApp.consultationFee, 'EGP', lang)}
                    </strong>
                  </div>
                  <div>
                    <span>{t('admin.emailVerifiedStatus')}: </span>
                    <strong className="text-[#1D2939]">
                      {selectedApp.applicant?.emailVerified
                        ? t('auth.emailVerifiedBadge')
                        : t('auth.emailUnverifiedBadge')}
                    </strong>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <span>{t('doctor.clinicAddress')}: </span>
                    <strong className="text-[#1D2939]">
                      {[
                        selectedApp.clinicAddress,
                        selectedApp.area,
                        selectedApp.city,
                        selectedApp.governorate,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </strong>
                  </div>
                </div>

                {selectedApp.bio && (
                  <div className="text-sm text-[#1D2939] leading-relaxed">
                    <p className="text-xs font-semibold text-[#667085] mb-1">
                      {t('doctor.bioLabel')}
                    </p>
                    <p>{selectedApp.bio}</p>
                  </div>
                )}

                {selectedApp.rejectionReason && (
                  <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3">
                    {selectedApp.rejectionReason}
                  </p>
                )}

                {/* Inline Verification Documents Inspector */}
                <div className="space-y-3 pt-4 border-t border-[#E4EAF1]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#172B4D]">
                      {t('doctor.documentsTitle')}
                    </h3>
                  </div>

                  {selectedDoctorId && docs.length > 0 && (
                    <Input
                      label={t('admin.docReviewNote')}
                      value={docNote}
                      onChange={(e) => setDocNote(e.target.value)}
                    />
                  )}

                  {docsLoading ? (
                    <p className="text-xs text-[#667085]">{t('common.loading')}</p>
                  ) : docs.length === 0 ? (
                    <p className="text-xs text-[#667085]">{t('common.noData')}</p>
                  ) : (
                    <div className="divide-y divide-[#E4EAF1] border border-[#E4EAF1] rounded-xl px-4">
                      {docs.map((doc) => {
                        const docId = getEntityId(doc);
                        const docSize = doc.sizeBytes ?? doc.size;
                        return (
                          <div
                            key={docId}
                            className="py-3 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <FileText
                                  className="w-4 h-4 text-[#1769AA] shrink-0"
                                  aria-hidden="true"
                                />
                                <p className="text-sm font-medium text-[#172B4D] truncate">
                                  {doc.originalName || doc.filename}
                                </p>
                              </div>
                              <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
                                {t(`doctor.docTypes.${doc.documentType}`)} · {formatFileSize(docSize)}
                              </p>
                              {doc.reviewNote && (
                                <p className="text-xs text-[#667085] mt-0.5">{doc.reviewNote}</p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {doc.status && <StatusText status={doc.status} />}
                              {selectedDoctorId && docId && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    loading={previewLoadingId === docId}
                                    onClick={() => handlePreviewDoc(doc)}
                                    className="whitespace-nowrap shrink-0"
                                  >
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{t('admin.docPreviewBtn')}</span>
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    loading={reviewingDocId === docId}
                                    onClick={() =>
                                      handleReviewDoc(doc, DOCUMENT_REVIEW_STATUSES.APPROVED)
                                    }
                                    className="whitespace-nowrap shrink-0"
                                  >
                                    {t('admin.docApprove')}
                                  </Button>
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    loading={reviewingDocId === docId}
                                    onClick={() =>
                                      handleReviewDoc(doc, DOCUMENT_REVIEW_STATUSES.REJECTED)
                                    }
                                    className="whitespace-nowrap shrink-0"
                                  >
                                    {t('admin.docReject')}
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Application Decision Actions */}
                {(selectedApp.status === DOCTOR_APPLICATION_STATUSES.PENDING ||
                  selectedApp.status === DOCTOR_APPLICATION_STATUSES.UNDER_REVIEW) && (
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-[#E4EAF1]">
                    {selectedApp.status === DOCTOR_APPLICATION_STATUSES.PENDING && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleMarkUnderReview(selectedApp)}
                      >
                        {t('admin.underReviewBtn')}
                      </Button>
                    )}
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() =>
                        handleDecision(selectedApp, DOCTOR_APPLICATION_STATUSES.REJECTED)
                      }
                    >
                      {t('admin.rejectBtn')}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        handleDecision(selectedApp, DOCTOR_APPLICATION_STATUSES.APPROVED)
                      }
                    >
                      {t('admin.approveBtn')}
                    </Button>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      {/* Authenticated Blob Document Preview Modal */}
      <Modal
        isOpen={Boolean(previewDoc)}
        onClose={closePreview}
        title={previewDoc?.title || t('admin.docPreviewTitle')}
        maxWidth="max-w-3xl"
      >
        {previewDoc && (
          <div className="space-y-4">
            {previewDoc.mimeType.startsWith('image/') ? (
              <div className="bg-[#F5F8FC] border border-[#E4EAF1] rounded-lg p-3 flex justify-center">
                <img
                  src={previewDoc.url}
                  alt={previewDoc.title}
                  className="max-h-[70vh] w-auto object-contain rounded"
                />
              </div>
            ) : (
              <iframe
                src={previewDoc.url}
                title={previewDoc.title}
                className="w-full h-[70vh] rounded-lg border border-[#E4EAF1]"
              />
            )}
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={closePreview}>
                {t('common.close')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        onClose={closeConfirm}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        message={confirmState.message}
        variant={confirmState.variant}
        requireReason={confirmState.requireReason}
        reasonRequired={confirmState.reasonRequired}
        reasonLabel={confirmState.reasonLabel}
      />
    </div>
  );
}
