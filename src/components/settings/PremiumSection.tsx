import { useEffect, useState } from 'react';
import { Crown, Sparkles, Type, Image as ImageIcon, MonitorUp, ExternalLink, Check, X, Gift } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/stores/auth';
import { useProfile, useProfiles } from '@/stores/profiles';
import { toast } from '@/stores/ui';
import { ANIMATED_BANNERS, DONATIONALERTS_URL, hasPremium, NICK_FONTS } from '@/lib/premium';

const OFFICIAL_SERVER_ID = '11111111-1111-1111-1111-111111111111';

interface PremiumOrder {
  id: string;
  user_id: string;
  code: string;
  amount_rub: number;
  status: string;
  created_at: string;
}

export function PremiumSection() {
  const userId = useAuth((s) => s.userId)!;
  const profile = useProfile(userId);
  const profiles = useProfiles((s) => s.byId);
  const isPrem = hasPremium(profile);

  const [isOwner, setIsOwner] = useState(false);
  const [myOrder, setMyOrder] = useState<PremiumOrder | null>(null);
  const [pendingOrders, setPendingOrders] = useState<Array<PremiumOrder>>(new Array());
  const [busy, setBusy] = useState(false);

  const [nickFont, setNickFont] = useState(profile?.nick_font || 'default');
  const [bannerPreset, setBannerPreset] = useState(profile?.banner_preset || '');

  const [grantUser, setGrantUser] = useState('');
  const [grantDays, setGrantDays] = useState(30);
  const refreshProfile = async () => {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    if (data) {
      useProfiles.setState((s) => ({ byId: { ...s.byId, [userId]: data } }));
    }
  };

  const loadOrders = async (ownerFlag: boolean) => {
    const { data: own } = await supabase
      .from('premium_orders')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1);
    const firstOrder = Array.isArray(own) && own.length > 0 ? (own.at(0) as PremiumOrder) : null;
    setMyOrder(firstOrder);

    if (ownerFlag) {
      const { data: allPending } = await supabase
        .from('premium_orders')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      setPendingOrders((allPending as Array<PremiumOrder>) ?? new Array());
    }
  };

  useEffect(() => {
    if (profile) {
      setNickFont(profile.nick_font || 'default');
      setBannerPreset(profile.banner_preset || '');
    }
  }, [profile?.nick_font, profile?.banner_preset]);

  useEffect(() => {
    void supabase
      .from('server_members')
      .select('role')
      .eq('server_id', OFFICIAL_SERVER_ID)
      .eq('user_id', userId)
      .single()
      .then(({ data }) => {
        const owner = data?.role === 'owner';
        setIsOwner(owner);
        void loadOrders(owner);
      });
  }, [userId]);

  const createOrder = async () => {
    setBusy(true);
    const code = 'KV-' + Math.floor(100000 + Math.random() * 900000);
    const { data, error } = await supabase
      .from('premium_orders')
      .insert({ user_id: userId, code, amount_rub: 250 })
      .select('*')
      .single();
    setBusy(false);
    if (error) {
      toast.error('Ошибка создания заявки', error.message);
      return;
    }
    setMyOrder(data as PremiumOrder);
    window.open(DONATIONALERTS_URL, '_blank');
  };

  const saveCustomization = async () => {
    if (!isPrem) return;
    setBusy(true);
    const { error } = await supabase
      .from('profiles')
      .update({ nick_font: nickFont, banner_preset: bannerPreset || null })
      .eq('id', userId);
    setBusy(false);
    if (error) {
      toast.error('Ошибка сохранения', error.message);
      return;
    }
    await refreshProfile();
    toast.info('Оформление KVoice Premium сохранено');
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantUser.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_grant_premium', {
      p_username: grantUser.trim(),
      p_days: grantDays,
    });
    setBusy(false);
    if (error) {
      toast.error('Ошибка выдачи Premium', error.message);
      return;
    }
    toast.info(grantDays <= 0 ? `Premium отозван у ${grantUser}` : `KVoice Premium выдан пользователю ${grantUser}`);
    setGrantUser('');
    await refreshProfile();
  };

  const handleApproveOrder = async (orderId: string, approve: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc('admin_approve_order', { p_order_id: orderId, p_approve: approve });
    setBusy(false);
    if (error) {
      toast.error('Ошибка', error.message);
      return;
    }
    toast.info(approve ? 'Оплата подтверждена, Premium активирован на 30 дней' : 'Заявка отклонена');
    void loadOrders(isOwner);
  };
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/15 via-indigo-500/15 to-purple-600/15 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40">
              <Crown className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                KVoice Premium
                {isPrem && (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                    Активен
                  </span>
                )}
              </h2>
              <p className="text-sm text-slate-300">
                {isPrem
                  ? profile?.premium_until && new Date(profile.premium_until).getFullYear() > 2050
                    ? 'Бессрочный доступ (Администрация / Подарок)'
                    : `Действует до ${new Date(profile!.premium_until!).toLocaleDateString('ru-RU')}`
                  : 'Откройте кастомизацию профиля, анимированные баннеры и стрим экрана в 1440p 60 к/с'}
              </p>
            </div>
          </div>

          {!isPrem && (
            <button
              onClick={() => void createOrder()}
              disabled={busy}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition"
            >
              <Sparkles className="h-4 w-4" /> Оформить — 250 ₽ / мес
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3 pt-2">
          <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <Type className="h-4 w-4" /> Шрифт и стиль ника
            </div>
            <p className="text-xs text-slate-400">Уникальные шрифты и градиенты вашего имени в чатах и списке участников.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
              <ImageIcon className="h-4 w-4" /> Анимированный баннер
            </div>
            <p className="text-xs text-slate-400">Живой переливающийся фон в вашем профиле и карточке участника.</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <MonitorUp className="h-4 w-4" /> Стрим экрана 1440p 60fps
            </div>
            <p className="text-xs text-slate-400">Максимальная чёткость и плавность демонстрации экрана без ограничений.</p>
          </div>
        </div>

        {myOrder && !isPrem && (
          <div className="rounded-xl border border-amber-400/30 bg-black/40 p-4 space-y-2">
            <div className="text-sm font-semibold text-amber-300">Ожидается оплата через DonationAlerts (250 ₽)</div>
            <p className="text-xs text-slate-300">
              Отправьте донат на сумму <strong>250 ₽</strong> по ссылке ниже и обязательно укажите в сообщении код:{' '}
              <span className="rounded bg-amber-400/20 px-2 py-0.5 font-mono font-bold text-amber-200 select-all">{myOrder.code}</span>
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <a
                href={DONATIONALERTS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                Перейти к оплате на DonationAlerts <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <span className="text-xs text-slate-400">После перевода администратор активирует подписку по вашему коду.</span>
            </div>
          </div>
        )}
      </div>
      <div className={`rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-5 ${!isPrem ? 'opacity-60 pointer-events-none' : ''}`}>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-white">Персонализация KVoice Premium</h3>
          {!isPrem && <span className="text-xs text-amber-400">Доступно с подпиской Premium</span>}
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-slate-400">Шрифт и стиль отображаемого имени</label>
          <div className="grid gap-2 sm:grid-cols-2">
            {NICK_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setNickFont(f.id)}
                className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-left transition ${
                  nickFont === f.id ? 'border-indigo-500 bg-indigo-500/15' : 'border-white/10 bg-black/20 hover:border-white/20'
                }`}
              >
                <span className={`text-sm ${f.className || 'text-white'}`}>{profile?.display_name || 'Ваш ник'}</span>
                <span className="text-[11px] text-slate-500">{f.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-slate-400">Анимированный баннер в списке участников и профиле</label>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setBannerPreset('')}
              className={`h-14 rounded-xl border px-3 text-xs font-medium text-slate-300 transition ${
                !bannerPreset ? 'border-indigo-500 ring-2 ring-indigo-500/40' : 'border-white/10 bg-white/5'
              }`}
            >
              Без анимации
            </button>
            {ANIMATED_BANNERS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBannerPreset(b.id)}
                className={`h-14 rounded-xl border px-3 text-xs font-bold text-white shadow-inner transition ${b.className} ${
                  bannerPreset === b.id ? 'border-white ring-2 ring-white/60' : 'border-white/10'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void saveCustomization()}
            disabled={busy}
            className="rounded-xl bg-indigo-500 hover:bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition"
          >
            Сохранить стиль
          </button>
        </div>
      </div>
      {isOwner && (
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5 space-y-5">
          <div className="flex items-center gap-2 text-base font-bold text-white">
            <Gift className="h-5 w-5 text-indigo-400" /> Управление подписками (Панель владельца)
          </div>

          <form onSubmit={handleGrant} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[180px] space-y-1">
              <label className="text-xs text-slate-300">Логин пользователя (@username)</label>
              <input
                type="text"
                placeholder="например: say или test"
                value={grantUser}
                onChange={(e) => setGrantUser(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-slate-300">Срок действия</label>
              <select
                value={grantDays}
                onChange={(e) => setGrantDays(Number(e.target.value))}
                className="rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2 text-sm text-white"
              >
                <option value={30}>Выдать на 30 дней</option>
                <option value={365}>Выдать на 1 год</option>
                <option value={99999}>Выдать навсегда</option>
                <option value={0}>Отозвать Premium</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy || !grantUser.trim()}
              className="rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white"
            >
              Применить
            </button>
          </form>

          {pendingOrders.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="text-xs font-semibold text-slate-300">Заявки на оплату DonationAlerts (ожидают проверки):</div>
              {pendingOrders.map((ord) => {
                const p = profiles[ord.user_id];
                return (
                  <div key={ord.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/30 px-4 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-white">{p?.display_name || ord.user_id}</span>{' '}
                      <span className="text-slate-400">(@{p?.username || '—'})</span> · Код:{' '}
                      <span className="font-mono font-bold text-amber-300">{ord.code}</span> · {ord.amount_rub} ₽
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleApproveOrder(ord.id, true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 px-2.5 py-1 font-medium"
                      >
                        <Check className="h-3.5 w-3.5" /> Подтвердить (30 дн.)
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApproveOrder(ord.id, false)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 px-2.5 py-1 font-medium"
                      >
                        <X className="h-3.5 w-3.5" /> Отклонить
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
