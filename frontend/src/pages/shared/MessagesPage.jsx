import { useEffect, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { messagingService } from '../../services/messagingService';
import { getUserId } from '../../constants/roles';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { formatDateTime, getEntityId, getLocalizedField } from '../../utils/formatters';

function resolveOtherParticipant(conv, currentUserId) {
  if (!conv) return null;
  const patientId = getEntityId(conv.patient);
  const doctorUser = conv.doctor?.user;

  if (patientId || doctorUser) {
    if (patientId && patientId === currentUserId) {
      return doctorUser || conv.doctor;
    }
    return conv.patient || doctorUser || conv.doctor;
  }

  const participants = conv.participants || [];
  return (
    participants.find((p) => (p.userId || getEntityId(p)) !== currentUserId) ||
    participants[0] ||
    null
  );
}

export function MessagesPage() {
  const { lang, t } = useLanguage();
  const { user } = useAuth();
  const { showToast } = useToast();

  const currentUserId = getUserId(user);

  const { data: convData, loading, error, refetch } = useAsync(
    () => messagingService.listConversations(),
    []
  );
  const conversations = convData?.conversations || [];

  const [selectedId, setSelectedId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!selectedId && conversations.length > 0) {
      setSelectedId(getEntityId(conversations[0]));
    }
  }, [conversations, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    let mounted = true;
    setMsgsLoading(true);
    setHasMore(false);
    setNextCursor(null);

    messagingService
      .getMessages(selectedId)
      .then((res) => {
        if (!mounted) return;
        setMessages(res?.messages || []);
        setHasMore(Boolean(res?.hasMore));
        setNextCursor(res?.nextCursor || null);
        return messagingService.markRead(selectedId).catch(() => {});
      })
      .finally(() => {
        if (mounted) setMsgsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [selectedId]);

  const handleLoadOlder = async () => {
    if (!selectedId || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await messagingService.getMessages(selectedId, { before: nextCursor });
      const older = res?.messages || [];
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => getEntityId(m)));
        const filtered = older.filter((m) => !existingIds.has(getEntityId(m)));
        return [...filtered, ...prev];
      });
      setHasMore(Boolean(res?.hasMore));
      setNextCursor(res?.nextCursor || null);
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!draft.trim() || !selectedId) return;
    setSending(true);
    try {
      const res = await messagingService.sendMessage(selectedId, draft.trim());
      if (res?.message) {
        setMessages((prev) => [...prev, res.message]);
      }
      setDraft('');
      refetch();
    } catch (err) {
      showToast(err?.message || t('errors.generic'), 'error');
    } finally {
      setSending(false);
    }
  };

  if (loading) return <TableSkeleton rows={5} />;
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#172B4D] font-display">{t('messages.title')}</h1>
        <p className="text-sm text-[#667085] mt-1">{t('messages.subtitle')}</p>
      </div>

      {conversations.length === 0 ? (
        <EmptyState icon={MessageSquare} title={t('messages.noConversations')} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Conversation List */}
          <Card padding="p-2" className="lg:col-span-4 space-y-1 max-h-[540px] overflow-y-auto">
            {conversations.map((conv) => {
              const convId = getEntityId(conv);
              const other = resolveOtherParticipant(conv, currentUserId);
              const otherName =
                getLocalizedField(other, 'name', lang) ||
                getLocalizedField(conv, 'title', lang) ||
                '—';
              const previewText = conv.lastMessagePreview || conv.lastMessage || '—';
              const isSelected = convId === selectedId;
              return (
                <button
                  key={convId}
                  type="button"
                  onClick={() => setSelectedId(convId)}
                  className={`w-full text-start p-3 rounded-lg transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#EAF3FB]' : 'hover:bg-[#F5F8FC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#172B4D] truncate">
                      {otherName}
                    </span>
                    {conv.unreadCount > 0 && (
                      <span className="text-xs font-semibold text-[#1769AA] tabular-nums">
                        ({conv.unreadCount})
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#667085] truncate mt-1">{previewText}</p>
                </button>
              );
            })}
          </Card>

          {/* Message Thread */}
          <Card padding="p-0" className="lg:col-span-8 flex flex-col h-[540px] overflow-hidden">
            <div className="flex-1 p-5 overflow-y-auto space-y-3 bg-[#F5F8FC]/40">
              {hasMore && nextCursor && !msgsLoading && (
                <div className="flex justify-center pb-2">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={loadingOlder}
                    onClick={handleLoadOlder}
                  >
                    {t('messages.loadOlder')}
                  </Button>
                </div>
              )}

              {msgsLoading ? (
                <p className="text-sm text-[#667085]">{t('common.loading')}</p>
              ) : messages.length === 0 ? (
                <p className="text-sm text-[#667085] text-center py-12">
                  {t('messages.selectConversation')}
                </p>
              ) : (
                messages.map((msg) => {
                  const senderId =
                    getEntityId(msg.sender) ||
                    getEntityId(msg.senderId) ||
                    (typeof msg.senderId === 'string' ? msg.senderId : null);
                  const isMine = Boolean(currentUserId && senderId === currentUserId);
                  return (
                    <div
                      key={getEntityId(msg)}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[80%] px-4 py-2.5 rounded-xl text-sm ${
                          isMine
                            ? 'bg-[#1769AA] text-white'
                            : 'bg-white border border-[#E4EAF1] text-[#1D2939]'
                        }`}
                      >
                        <p className="leading-relaxed">{msg.body}</p>
                      </div>
                      <span className="text-[11px] text-[#667085] mt-1 tabular-nums">
                        {formatDateTime(msg.createdAt, lang)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="p-3.5 bg-white border-t border-[#E4EAF1] flex items-center gap-2.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={t('messages.typePlaceholder')}
                className="flex-1 min-h-[42px] px-3.5 text-sm bg-[#F5F8FC] border border-[#E4EAF1] rounded-lg focus:outline-none focus:border-[#1769AA]"
              />
              <Button type="submit" variant="primary" loading={sending} disabled={!draft.trim()}>
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{t('messages.sendBtn')}</span>
              </Button>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
