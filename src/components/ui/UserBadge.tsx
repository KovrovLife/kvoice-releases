import { useProfile } from '@/stores/profiles';
import { hasPremium } from '@/lib/premium';

export function UserBadge({ userId }: { userId: string | null | undefined }) {
  const profile = useProfile(userId);
  const badge = profile?.badge;
  const isPrem = hasPremium(profile);

  if (!badge && !isPrem) return null;

  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {badge === 'owner' && (
        <span
          title="Владелец платформы"
          className="inline-flex select-none items-center rounded border border-violet-400/35 bg-violet-500/20 px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider text-violet-200"
        >
          Owner
        </span>
      )}
      {badge === 'tester' && (
        <span
          title="Участник закрытого бета-теста"
          className="inline-flex select-none items-center rounded border border-amber-400/35 bg-amber-500/15 px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider text-amber-200"
        >
          TESTER
        </span>
      )}
      {isPrem && (
        <span
          title="KVoice Premium"
          className="inline-flex select-none items-center rounded border border-amber-400/40 bg-gradient-to-r from-amber-500/25 to-orange-500/25 px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider text-amber-300"
        >
          PREMIUM
        </span>
      )}
    </span>
  );
}
