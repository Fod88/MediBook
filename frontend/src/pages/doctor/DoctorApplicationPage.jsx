import { useEffect, useState } from 'react';
import { FileText, Image as ImageIcon, MailCheck, Stethoscope, Upload } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { doctorApplicationService } from '../../services/doctorApplicationService';
import { doctorService } from '../../services/doctorService';
import { specialtyService } from '../../services/specialtyService';
import { authService } from '../../services/authService';
import { DOCUMENT_TYPES } from '../../constants/statuses';
import { hasRole, USER_ROLES } from '../../constants/roles';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select, Textarea } from '../../components/ui/FormFields';
import { StatusText } from '../../components/ui/StatusText';
import { ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatFileSize, getEntityId, getLocalizedField } from '../../utils/formatters';
import {
  validateProfileImageFile,
  validateVerificationFile,
} from '../../utils/validators';

export function DoctorApplicationPage() {
  const { lang, t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();

  const isDoctor = hasRole(user, USER_ROLES.DOCTOR);
  const isEmailVerified = Boolean(user?.isEmailVerified || user?.emailVerified);

  const { data: appData, loading, error, refetch } = useAsync(async () => {
    try {
      return await doctorApplicationService.getMyApplication();
    } catch (err) {
      if (err?.status === 404) return { application: null };
      throw err;
    }
  }, []);
  const { data: specData } = useAsync(() => specialtyService.list({ activeOnly: true }), []);

  const [form, setForm] = useState({
    specialty: '',
    experienceYears: '',
    consultationFee: '',
    clinicAddress: '',
    governorate: '',
    city: '',
    area: '',
    bio: '',
  });
  const [saving, setSaving] = useState(false);

  // Live Doctor Profile state (only available once user has doctor role)
  const [clinicForm, setClinicForm] = useState({
    bio: '',
    experienceYears: '',
    consultationFee: '',
    clinicAddress: '',
    isAcceptingAppointments: true,
  });
  const [myDocs, setMyDocs] = useState([]);
  const [savingClinic, setSavingClinic] = useState(false);

  const [docType, setDocType] = useState(DOCUMENT_TYPES[0]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [selectedImage, setSelectedImage] = useState(null);
  const [uploadingImg, setUploadingImg] = useState(false);

  const [sendingVerify, setSendingVerify] = useState(false);

  const application = appData?.application;
  const specialties = specData?.specialties || [];

  const loadDoctorWorkspace = async () => {
    if (!isDoctor) return;
    try {
      const [profileRes, docsRes] = await Promise.all([
        doctorService.getMyProfile().catch(() => ({ doctor: null })),
        doctorApplicationService.listMyVerificationDocuments().catch(() => ({ documents: [] })),
      ]);
      if (profileRes?.doctor) {
        const d = profileRes.doctor;
        setClinicForm({
          bio: d.bio || '',
          experienceYears: String(d.experienceYears ?? ''),
          consultationFee: String(d.consultationFee ?? ''),
          clinicAddress: d.clinicAddress || '',
          isAcceptingAppointments: d.isAcceptingAppointments !== false,
        });
      }
      setMyDocs(docsRes?.documents || []);
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    loadDoctorWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDoctor]);

  useEffect(() => {
    if (application) {
      let resolvedSpecialtyId =
        getEntityId(application.specialty) || getEntityId(application.specialtyId);

      // If legacy/existing data has a specialty name instead of an ID, map it to its ObjectId
      if (resolvedSpecialtyId && specialties.length > 0) {
        const matchedById = specialties.find((s) => getEntityId(s) === resolvedSpecialtyId);
        if (!matchedById) {
          const matchedByName = specialties.find(
            (s) =>
              s.name === resolvedSpecialtyId ||
              s.nameEn === resolvedSpecialtyId ||
              s.nameAr === resolvedSpecialtyId
          );
          if (matchedByName) {
            resolvedSpecialtyId = getEntityId(matchedByName);
          }
        }
      }

      if (!resolvedSpecialtyId && specialties.length > 0) {
        resolvedSpecialtyId = getEntityId(specialties[0]);
      }

      setForm({
        specialty: resolvedSpecialtyId || '',
        experienceYears: String(application.experienceYears ?? ''),
        consultationFee: String(application.consultationFee ?? ''),
        clinicAddress: application.clinicAddress || '',
        governorate: application.governorate || '',
        city: application.city || '',
        area: application.area || '',
        bio: application.bio || '',
      });
    } else if (specialties.length > 0 && !form.specialty) {
      setForm((prev) => ({ ...prev, specialty: getEntityId(specialties[0]) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [application, specialties]);

  const handleRequestVerification = async () => {
    setSendingVerify(true);
    try {
      await authService.requestEmailVerification();
      showToast(t('auth.resendSuccess'), 'success');
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSendingVerify(false);
    }
  };

  const handleSubmitApplication = async (e) => {
    e.preventDefault();
    if (!isEmailVerified) {
      showToast(t('auth.emailVerifyRequiredNotice'), 'error');
      return;
    }
    if (!form.specialty) {
      showToast(t('common.required'), 'error');
      return;
    }
    setSaving(true);
    try {
      await doctorApplicationService.submitApplication({
        specialty: form.specialty,
        bio: form.bio,
        experienceYears: Number(form.experienceYears),
        consultationFee: Number(form.consultationFee),
        clinicAddress: form.clinicAddress,
        governorate: form.governorate.trim() || undefined,
        city: form.city.trim() || undefined,
        area: form.area.trim() || undefined,
      });
      showToast(t('common.save'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClinicProfile = async (e) => {
    e.preventDefault();
    setSavingClinic(true);
    try {
      await doctorService.updateMyProfile({
        bio: clinicForm.bio.trim(),
        experienceYears: Number(clinicForm.experienceYears),
        consultationFee: Number(clinicForm.consultationFee),
        clinicAddress: clinicForm.clinicAddress.trim(),
        isAcceptingAppointments: Boolean(clinicForm.isAcceptingAppointments),
      });
      showToast(t('common.save'), 'success');
      await loadDoctorWorkspace();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSavingClinic(false);
    }
  };

  const handleUploadDoc = async (e) => {
    e.preventDefault();
    const validationKey = validateVerificationFile(selectedFile);
    if (validationKey) {
      showToast(t(`errors.validation.${validationKey}`), 'error');
      return;
    }
    setUploadingDoc(true);
    try {
      await doctorApplicationService.uploadVerificationDocument({
        file: selectedFile,
        documentType: docType,
        filename: selectedFile.name,
      });
      showToast(t('doctor.uploadDocBtn'), 'success');
      setSelectedFile(null);
      await loadDoctorWorkspace();
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleUploadImage = async (e) => {
    e.preventDefault();
    const validationKey = validateProfileImageFile(selectedImage);
    if (validationKey) {
      showToast(t(`errors.validation.${validationKey}`), 'error');
      return;
    }
    setUploadingImg(true);
    try {
      await doctorApplicationService.uploadProfileImage(selectedImage);
      showToast(t('doctor.uploadImageBtn'), 'success');
      setSelectedImage(null);
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setUploadingImg(false);
    }
  };

  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  const displayedDocs = myDocs.length > 0 ? myDocs : application?.documents || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#172B4D] font-display">
            {t('doctor.applicationTitle')}
          </h1>
          <p className="text-sm text-[#667085] mt-1">{t('doctor.applicationSubtitle')}</p>
        </div>
        {application?.status && <StatusText status={application.status} />}
      </div>

      {!isEmailVerified && (
        <Card className="border-[#FDE68A] bg-[#FFFBEB] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[#92400E]">
            <MailCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('auth.emailVerifyRequiredNotice')}</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            loading={sendingVerify}
            onClick={handleRequestVerification}
          >
            {t('auth.requestVerifyBtn')}
          </Button>
        </Card>
      )}

      {application?.rejectionReason && (
        <Card className="border-[#FECACA] bg-[#FEF2F2] text-sm text-[#B91C1C]">
          <span className="font-semibold">{t('admin.rejectionReasonLabel')}: </span>
          {application.rejectionReason}
        </Card>
      )}

      {/* Live Clinic Profile Editor (Approved Doctors only) */}
      {isDoctor && (
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-[#1769AA]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('doctor.clinicProfileTitle')}
            </h2>
          </div>

          <form onSubmit={handleSaveClinicProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                type="number"
                min="0"
                max="80"
                label={t('doctor.yearsExperience')}
                value={clinicForm.experienceYears}
                onChange={(e) =>
                  setClinicForm((p) => ({ ...p, experienceYears: e.target.value }))
                }
                required
              />
              <Input
                type="number"
                min="1"
                label={t('common.consultationFee')}
                value={clinicForm.consultationFee}
                onChange={(e) =>
                  setClinicForm((p) => ({ ...p, consultationFee: e.target.value }))
                }
                required
              />
            </div>

            <Input
              label={t('doctor.clinicAddress')}
              value={clinicForm.clinicAddress}
              onChange={(e) =>
                setClinicForm((p) => ({ ...p, clinicAddress: e.target.value }))
              }
              required
            />

            <Textarea
              label={t('doctor.bioLabel')}
              value={clinicForm.bio}
              onChange={(e) => setClinicForm((p) => ({ ...p, bio: e.target.value }))}
              rows={3}
              required
            />

            <label className="flex items-center gap-3 text-sm text-[#1D2939] cursor-pointer">
              <input
                type="checkbox"
                checked={clinicForm.isAcceptingAppointments}
                onChange={(e) =>
                  setClinicForm((p) => ({
                    ...p,
                    isAcceptingAppointments: e.target.checked,
                  }))
                }
                className="rounded border-[#CBD5E1] text-[#1769AA] focus:ring-[#1769AA]"
              />
              <span>{t('doctor.acceptingAppointments')}</span>
            </label>

            <Button type="submit" variant="primary" loading={savingClinic}>
              {t('common.save')}
            </Button>
          </form>
        </Card>
      )}

      {/* Physician Onboarding Application Form */}
      {!isDoctor && (
        <Card>
          <form onSubmit={handleSubmitApplication} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label={t('doctor.specialtyLabel')}
                value={form.specialty}
                onChange={(e) => setForm((p) => ({ ...p, specialty: e.target.value }))}
                required
              >
                {specialties.map((s) => {
                  const specId = getEntityId(s);
                  return (
                    <option key={specId} value={specId}>
                      {getLocalizedField(s, 'name', lang)}
                    </option>
                  );
                })}
              </Select>
              <Input
                type="number"
                min="0"
                label={t('doctor.yearsExperience')}
                value={form.experienceYears}
                onChange={(e) => setForm((p) => ({ ...p, experienceYears: e.target.value }))}
                required
              />
              <Input
                type="number"
                min="0"
                label={t('common.consultationFee')}
                value={form.consultationFee}
                onChange={(e) => setForm((p) => ({ ...p, consultationFee: e.target.value }))}
                required
              />
            </div>

            <Input
              label={t('doctor.clinicAddress')}
              value={form.clinicAddress}
              onChange={(e) => setForm((p) => ({ ...p, clinicAddress: e.target.value }))}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label={t('doctor.governorateLabel')}
                value={form.governorate}
                onChange={(e) => setForm((p) => ({ ...p, governorate: e.target.value }))}
              />
              <Input
                label={t('doctor.cityLabel')}
                value={form.city}
                onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
              />
              <Input
                label={t('doctor.areaLabel')}
                value={form.area}
                onChange={(e) => setForm((p) => ({ ...p, area: e.target.value }))}
              />
            </div>

            <Textarea
              label={t('doctor.bioLabel')}
              value={form.bio}
              onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
              rows={3}
              required
            />

            <Button type="submit" variant="primary" loading={saving} disabled={!isEmailVerified}>
              {t('doctor.submitApplicationBtn')}
            </Button>
          </form>
        </Card>
      )}

      {/* Profile Image Upload (Doctor role required by backend) */}
      {isDoctor && (
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#172B4D] font-display">
              {t('doctor.profileImageTitle')}
            </h2>
            <p className="text-xs text-[#667085] mt-1">{t('doctor.profileImageSubtitle')}</p>
          </div>
          <form onSubmit={handleUploadImage} className="flex flex-wrap items-end gap-4">
            <input
              type="file"
              accept=".jpg,.jpeg,.png"
              onChange={(e) => setSelectedImage(e.target.files?.[0] || null)}
              className="text-xs text-[#667085] file:me-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#E4EAF1] file:bg-[#F5F8FC] file:text-xs file:font-medium file:text-[#172B4D]"
            />
            <Button type="submit" variant="secondary" size="sm" loading={uploadingImg}>
              <ImageIcon className="w-4 h-4" aria-hidden="true" />
              <span>{t('doctor.uploadImageBtn')}</span>
            </Button>
          </form>
        </Card>
      )}

      {/* Verification Documents Upload & Listing */}
      <Card className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#172B4D] font-display">
            {t('doctor.documentsTitle')}
          </h2>
          <p className="text-xs text-[#667085] mt-1">{t('doctor.documentsSubtitle')}</p>
        </div>

        {!isDoctor ? (
          <p className="text-xs text-[#667085] bg-[#F5F8FC] border border-[#E4EAF1] rounded-lg p-3.5">
            {t('doctor.uploadAfterApprovalNote')}
          </p>
        ) : (
          <form
            onSubmit={handleUploadDoc}
            className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
          >
            <Select
              label={t('doctor.docTypeLabel')}
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            >
              {DOCUMENT_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {t(`doctor.docTypes.${dt}`)}
                </option>
              ))}
            </Select>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-[#1D2939]">
                {t('doctor.documentsTitle')}
              </label>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="text-xs text-[#667085] file:me-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#E4EAF1] file:bg-[#F5F8FC] file:text-xs file:font-medium file:text-[#172B4D]"
              />
            </div>

            <Button type="submit" variant="secondary" loading={uploadingDoc}>
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{t('doctor.uploadDocBtn')}</span>
            </Button>
          </form>
        )}

        {displayedDocs.length > 0 && (
          <div className="divide-y divide-[#E4EAF1] border-t border-[#E4EAF1]">
            {displayedDocs.map((doc) => (
              <div key={getEntityId(doc)} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-4 h-4 text-[#1769AA] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#172B4D] truncate">
                      {doc.originalName || doc.filename}
                    </p>
                    <p className="text-xs text-[#667085] tabular-nums">
                      {t(`doctor.docTypes.${doc.documentType}`)} ·{' '}
                      {formatFileSize(doc.sizeBytes ?? doc.size)}
                    </p>
                    {doc.reviewNote && (
                      <p className="text-xs text-[#667085] mt-0.5">{doc.reviewNote}</p>
                    )}
                  </div>
                </div>
                {doc.status && <StatusText status={doc.status} />}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
