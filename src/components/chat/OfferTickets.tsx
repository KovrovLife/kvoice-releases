import { useEffect, useState } from 'react';
import { Lightbulb, Bug, Plus, CheckCircle2, Clock, Wrench, XCircle, Sparkles, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/stores/auth';
import { useProfiles } from '@/stores/profiles';
import { toast } from '@/stores/ui';

type TicketKind = 'feature' | 'bug';
type TicketStatus = 'pending' | 'in_progress' | 'accepted' | 'done' | 'rejected';

interface Ticket {
  id: string;
  author_id: string;
  kind: TicketKind;
  title: string;
  description: string;
  status: TicketStatus;
  admin_comment: string;
  created_at: string;
}

const OFFICIAL_SERVER_ID = '11111111-1111-1111-1111-111111111111';

const STATUS_META: Record<TicketStatus, { label: string; color: string; bg: string; icon: typeof Clock }> = {
  pending: { label: 'На рассмотрении', color: 'text-amber-400', bg: 'bg-amber-500/15 border-amber-500/30', icon: Clock },
  in_progress: { label: 'В работе', color: 'text-sky-400', bg: 'bg-sky-500/15 border-sky-500/30', icon: Wrench },
  accepted: { label: 'Принято', color: 'text-indigo-400', bg: 'bg-indigo-500/15 border-indigo-500/30', icon: Sparkles },
  done: { label: 'Сделано', color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30', icon: CheckCircle2 },
  rejected: { label: 'Отклонено', color: 'text-rose-400', bg: 'bg-rose-500/15 border-rose-500/30', icon: XCircle },
};

export function OfferTickets() {
  const userId = useAuth((s) => s.userId);
  const profiles = useProfiles((s) => s.byId);
  const [tickets, setTickets] = useState<Array<Ticket>>(new Array());
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [filter, setFilter] = useState<'all' | TicketStatus>('all');
  const [creating, setCreating] = useState(false);

  const [kind, setKind] = useState<TicketKind>('feature');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<TicketStatus>('pending');
  const [adminComment, setAdminComment] = useState('');

  const loadTickets = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('feedback_tickets')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      toast.error('Ошибка загрузки заявок', error.message);
    } else if (data) {
      setTickets(data as Array<Ticket>);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadTickets();
    if (!userId) return;
    void supabase
      .from('server_members')
      .select('role')
      .eq('server_id', OFFICIAL_SERVER_ID)
      .eq('user_id', userId)
      .single()
      .then(({ data }) => {
        setIsAdmin(data?.role === 'admin' || data?.role === 'owner');
      });
  }, [userId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) {
      toast.error('Ошибка', 'Вы не авторизованы');
      return;
    }
    if (title.trim().length < 3 || description.trim().length < 5) {
      toast.error('Заполните поля', 'Заголовок от 3 символов, описание от 5 символов');
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.from('feedback_tickets').insert({
      author_id: userId,
      kind,
      title: title.trim(),
      description: description.trim(),
    });
    setSubmitting(false);
    if (error) {
      toast.error('Не удалось создать заявку', error.message);
      return;
    }
    toast.info('Заявка отправлена на рассмотрение');
    setTitle('');
    setDescription('');
    setCreating(false);
    void loadTickets();
  };

  const handleAdminSave = async (ticketId: string) => {
    if (!userId) return;
    const { error } = await supabase
      .from('feedback_tickets')
      .update({
        status: adminStatus,
        admin_comment: adminComment.trim(),
        reviewed_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', ticketId);

    if (error) {
      toast.error('Ошибка обновления', error.message);
      return;
    }
    toast.info('Статус заявки обновлён');
    setEditingId(null);
    void loadTickets();
  };

  const filtered = filter === 'all' ? tickets : tickets.filter((t) => t.status === filter);
  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">💡 Предложения и баг-репорты</h2>
          <p className="text-sm text-zinc-400 mt-1">
            Предложите новую функцию для KVoice или сообщите об ошибке — команда рассмотрит заявку и обновит её статус.
          </p>
        </div>
        <button
          onClick={() => setCreating((v) => !v)}
          className="flex items-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Закрыть форму' : 'Создать заявку'}
        </button>
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setKind('feature')}
              className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition ${
                kind === 'feature' ? 'border-indigo-500 bg-indigo-500/20 text-indigo-300' : 'border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Lightbulb className="w-4 h-4" /> Предложить улучшение
            </button>
            <button
              type="button"
              onClick={() => setKind('bug')}
              className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition ${
                kind === 'bug' ? 'border-rose-500 bg-rose-500/20 text-rose-300' : 'border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Bug className="w-4 h-4" /> Сообщить о баге
            </button>
          </div>

          <input
            type="text"
            placeholder="Краткий заголовок (минимум 3 символа)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
          />

          <textarea
            placeholder="Подробно опишите идею или шаги воспроизведения бага (минимум 5 символов)..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            maxLength={2000}
            className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 px-5 py-2 text-sm font-medium text-white transition"
            >
              <Send className="w-4 h-4" /> {submitting ? 'Отправка...' : 'Отправить заявку'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        {Array.of(
          { id: 'all', label: 'Все заявки' },
          { id: 'pending', label: 'На рассмотрении' },
          { id: 'in_progress', label: 'В работе' },
          { id: 'accepted', label: 'Принято' },
          { id: 'done', label: 'Сделано' },
          { id: 'rejected', label: 'Отклонено' },
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id as 'all' | TicketStatus)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              filter === tab.id ? 'bg-white/15 text-white' : 'bg-white/5 text-zinc-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center text-sm text-zinc-400 py-10">Загрузка заявок...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center text-sm text-zinc-500 py-10">Заявок в этой категории пока нет.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((t) => {
            const meta = STATUS_META[t.status];
            const Icon = meta.icon;
            const authorName = profiles[t.author_id]?.display_name || 'Участник KVoice';
            return (
              <div key={t.id} className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      {t.kind === 'bug' ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 px-2 py-0.5 text-xs font-medium text-rose-300">
                          <Bug className="w-3 h-3" /> Баг
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/20 px-2 py-0.5 text-xs font-medium text-indigo-300">
                          <Lightbulb className="w-3 h-3" /> Идея
                        </span>
                      )}
                      <h3 className="font-semibold text-white">{t.title}</h3>
                    </div>
                    <p className="text-xs text-zinc-400">
                      Автор: <span className="text-zinc-300">{authorName}</span> · {new Date(t.created_at).toLocaleDateString('ru-RU')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${meta.bg} ${meta.color}`}>
                      <Icon className="w-3.5 h-3.5" /> {meta.label}
                    </span>
                    {isAdmin && editingId !== t.id && (
                      <button
                        onClick={() => {
                          setEditingId(t.id);
                          setAdminStatus(t.status);
                          setAdminComment(t.admin_comment || '');
                        }}
                        className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-xs text-zinc-200 transition"
                      >
                        Изменить статус
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-zinc-300 whitespace-pre-wrap">{t.description}</p>

                {t.admin_comment && editingId !== t.id && (
                  <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/10 p-3 text-xs text-indigo-200">
                    <span className="font-semibold">Ответ администрации: </span>
                    {t.admin_comment}
                  </div>
                )}

                {isAdmin && editingId === t.id && (
                  <div className="rounded-xl border border-white/15 bg-black/30 p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs text-zinc-400">Новый статус:</span>
                      <select
                        value={adminStatus}
                        onChange={(e) => setAdminStatus(e.target.value as TicketStatus)}
                        className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                      >
                        <option value="pending">На рассмотрении</option>
                        <option value="in_progress">В работе</option>
                        <option value="accepted">Принято</option>
                        <option value="done">Сделано</option>
                        <option value="rejected">Отклонено</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      placeholder="Комментарий администратора (необязательно)"
                      value={adminComment}
                      onChange={(e) => setAdminComment(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAdminSave(t.id)}
                        className="rounded-lg bg-emerald-500 hover:bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Сохранить
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
