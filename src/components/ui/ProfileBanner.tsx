import { supabase } from '@/lib/supabase';
import { ANIMATED_BANNERS, hasPremium } from '@/lib/premium';
import type { Profile } from '@/lib/types';

export function ProfileBanner({ profile, className = 'h-24' }: { profile: Profile | null | undefined; className?: string }) {
  const path = profile?.banner_path ?? null;
  const isPrem = hasPremium(profile);
  const animClass =
    isPrem && profile?.banner_preset
      ? ANIMATED_BANNERS.find((b) => b.id === profile.banner_preset)?.className ?? ''
      : '';

  const url = path ? supabase.storage.from('banners').getPublicUrl(path).data.publicUrl : null;
  const accent = profile?.accent_color || '#6366f1';

  return (
    <div
      className={`relative w-full overflow-hidden ${animClass} ${className}`}
      style={animClass ? undefined : { background: `linear-gradient(135deg, ${accent}55, #1e1b4b)` }}
    >
      {!animClass && url && <img src={url} alt="" className="h-full w-full object-cover" />}
    </div>
  );
}
