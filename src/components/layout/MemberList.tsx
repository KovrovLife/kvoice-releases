import { Crown, Shield, ShieldCheck } from 'lucide-react';
import type { Member, ServerRole } from '@/lib/types';
import { ROLE_LABEL } from '@/lib/types';
import { useServers } from '@/stores/servers';
import { useProfile } from '@/stores/profiles';
import { useUi } from '@/stores/ui';
import { Avatar } from '@/components/ui/Avatar';
import { UserBadge } from '@/components/ui/UserBadge';
import { ANIMATED_BANNERS, hasPremium, nickFontClass } from '@/lib/premium';

export const ROLE_ICON: Record<ServerRole, typeof Crown | null> = {
  owner: Crown,
  admin: ShieldCheck,
  moderator: Shield,
  member: null,
};

const EMPTY_MEMBERS: Member[] = new Array();

const GROUPS: Array<{ role: ServerRole; title: string }> = Array.of(
  { role: 'owner', title: 'Владелец' },
  { role: 'admin', title: 'Администраторы' },
  { role: 'moderator', title: 'Модераторы' },
  { role: 'member', title: 'Участники' },
);

function MemberRow({ member }: { member: Member }) {
  const profile = useProfile(member.user_id);
  const name = member.nickname || profile?.display_name || '…';
  const isPrem = hasPremium(profile);
  const fontClass = nickFontClass(profile?.nick_font, isPrem);
  const animBanner =
    isPrem && profile?.banner_preset
      ? ANIMATED_BANNERS.find((b) => b.id === profile.banner_preset)?.className ?? ''
      : '';
  const Icon = ROLE_ICON[member.role];

  return (
    <button
      onClick={() => useUi.getState().openModal({ type: 'profile', userId: member.user_id })}
      className={`group relative flex w-full items-center gap-2.5 overflow-hidden rounded-xl px-2 py-1.5 text-left transition ${
        animBanner ? 'my-1 border border-white/15 shadow-sm' : 'hover:bg-white/5'
      }`}
    >
      {animBanner && <div className={`pointer-events-none absolute inset-0 opacity-35 ${animBanner}`} />}
      <div className="relative z-10">
        <Avatar userId={member.user_id} size={32} showStatus />
      </div>
      <div className="relative z-10 min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className={`truncate text-sm font-medium ${fontClass || 'text-slate-200 group-hover:text-white'}`}>
            {name}
          </span>
          {Icon && (
            <span title={ROLE_LABEL[member.role]}>
              <Icon className="h-3.5 w-3.5 text-amber-400" />
            </span>
          )}
          <UserBadge userId={member.user_id} />
        </div>
        {profile?.custom_status && (
          <div className="truncate text-[11px] text-slate-300/80">{profile.custom_status}</div>
        )}
      </div>
    </button>
  );
}

export function MemberList({ serverId }: { serverId: string }) {
  const members = useServers((s) => s.members[serverId] ?? EMPTY_MEMBERS);
  const loaded = useServers((s) => s.membersLoaded[serverId]);

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-l border-white/5 bg-bg-sidebar/60">
      <div className="h-12 shrink-0 border-b border-white/5 px-4 flex items-center text-xs font-semibold uppercase tracking-wider text-slate-400">
        Участники — {members.length}
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {!loaded && <div className="px-2 text-xs text-slate-500">Загрузка…</div>}
        {GROUPS.map((g) => {
          const list = members.filter((m) => m.role === g.role);
          if (list.length === 0) return null;
          return (
            <div key={g.role}>
              <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {g.title} — {list.length}
              </div>
              {list.map((m) => (
                <MemberRow key={m.user_id} member={m} />
              ))}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
