import { useState } from 'react';
import { FolderKanban, Pencil, Plus } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { specialtyService } from '../../services/specialtyService';
import { Button } from '../../components/ui/Button';
import { DataTable } from '../../components/ui/DataTable';
import { Input, Textarea } from '../../components/ui/FormFields';
import { Modal } from '../../components/ui/Modal';
import { StatusText } from '../../components/ui/StatusText';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { getEntityId, getLocalizedField } from '../../utils/formatters';

export function AdminSpecialtiesPage() {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();

  const { data, loading, error, refetch } = useAsync(() => specialtyService.list(), []);
  const specialties = data?.specialties || [];

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', description: '' });
  const [saving, setSaving] = useState(false);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({ name: '', description: '' });
    setModalOpen(true);
  };

  const openEditModal = (spec) => {
    setEditingId(getEntityId(spec));
    setForm({
      name: spec.name || getLocalizedField(spec, 'name', lang) || '',
      description: spec.description || getLocalizedField(spec, 'description', lang) || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        await specialtyService.update(editingId, {
          name: form.name.trim(),
          description: form.description.trim(),
        });
      } else {
        await specialtyService.create({
          name: form.name.trim(),
          description: form.description.trim(),
        });
      }
      showToast(t('common.save'), 'success');
      setModalOpen(false);
      setEditingId(null);
      setForm({ name: '', description: '' });
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (spec) => {
    const specId = getEntityId(spec);
    try {
      await specialtyService.updateStatus(specId, !spec.isActive);
      showToast(t('common.save'), 'success');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    }
  };

  const columns = [
    {
      key: 'name',
      label: t('admin.specialtyName'),
      render: (row) => (
        <span className="font-medium text-[#172B4D]">{getLocalizedField(row, 'name', lang)}</span>
      ),
    },
    {
      key: 'description',
      label: t('admin.specialtyDesc'),
      render: (row) => (
        <span className="text-xs text-[#667085] line-clamp-2">
          {getLocalizedField(row, 'description', lang) || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      label: t('common.status'),
      render: (row) => <StatusText status={row.isActive ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      label: t('common.actions'),
      align: 'end',
      render: (row) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => openEditModal(row)} aria-label={t('common.edit')}>
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleToggle(row)}>
            {row.isActive ? t('statuses.inactive') : t('statuses.active')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#172B4D] font-display">
            {t('admin.specialtiesTitle')}
          </h1>
          <p className="text-sm text-[#667085] mt-1">{t('admin.specialtiesSubtitle')}</p>
        </div>
        <Button variant="primary" size="sm" onClick={openCreateModal}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{t('admin.addSpecialtyBtn')}</span>
        </Button>
      </div>

      {loading ? (
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={specialties}
          emptyComponent={<EmptyState icon={FolderKanban} title={t('common.noData')} />}
        />
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? t('common.edit') : t('admin.addSpecialtyBtn')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label={t('admin.specialtyName')}
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            required
          />
          <Textarea
            label={t('admin.specialtyDesc')}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            rows={3}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {editingId ? t('common.save') : t('common.create')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
