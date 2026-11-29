import { useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  Crown,
  Download,
  Info,
  Lock,
  LogOut,
  Mic,
  Monitor,
  Shield,
  ShieldCheck,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useUi } from '@/stores/ui';
import { ProfileSection, AccountSection, PrivacySection } from './AccountSections';
import { PremiumSection } from './PremiumSection';
import { VoiceSection } from './VoiceSection';
import { SecuritySection } from './SecuritySection';
import { NetworkSection } from './NetworkSection';
import { NotificationsSection, WindowsSection, AboutSection } from './AppSections';
import { UpdatesSection } from './UpdatesSection';

const ITEMS: Array<{ id: string; label: string; icon: typeof User }> = Array.of(
  { id: 'profile', label: 'Профиль', icon: User },
  { id: 'account', label: 'Учётная запись', icon: Shield },
  { id: 'premium', label: 'KVoice Premium', icon: Crown },
  { id: 'voice', label: 'Голос и видео', icon: Mic },
  { id: 'security', label: 'Шифрование', icon: ShieldCheck },
  { id: 'privacy', label: 'Приватность', icon: Lock },
  { id: 'network', label: 'Сеть', icon: Wifi },
  { id: 'notifications', label: 'Уведомления', icon: Bell },
  { id: 'windows', label: 'Приложение', icon: Monitor },
  { id: 'updates', label: 'Обновления', icon: Download },
  { id: 'about', label: 'О программе', icon: Info },
);

export function SettingsView() {
  const open = useUi((s) => s.settingsOpen);
  const section = useUi((s) => s.settingsSection);
  const close = () => useUi.getState().closeSettings();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex bg-[#0e1017] pt-8"
    >
      <div className="flex flex-1 justify-end border-r border-white/10 bg-[#12151f]">
        <div className="w-56 px-3 py-8">
          <div className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Настройки пользователя
          </div>
          <nav className="space-y-0.5">
            {ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => useUi.getState().openSettings(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                    active ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="my-3 h-px bg-white/10" />
          <button
            onClick={() => {
              close();
              void useAuth.getState().signOut();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-rose-400 hover:bg-rose-500/10"
          >
            <LogOut className="h-4 w-4 shrink-0" /> Выйти из аккаунта
          </button>
        </div>
      </div>

      <div className="flex min-w-0 flex-[1.6] overflow-y-auto bg-[#0e1017]">
        <div className="w-full max-w-2xl px-10 py-8">
          {section === 'profile' && <ProfileSection />}
          {section === 'account' && <AccountSection />}
          {section === 'premium' && <PremiumSection />}
          {section === 'voice' && <VoiceSection />}
          {section === 'security' && <SecuritySection />}
          {section === 'privacy' && <PrivacySection />}
          {section === 'network' && <NetworkSection />}
          {section === 'notifications' && <NotificationsSection />}
          {section === 'windows' && <WindowsSection />}
          {section === 'updates' && <UpdatesSection />}
          {section === 'about' && <AboutSection />}
        </div>
        <div className="w-24 shrink-0 pt-8">
          <button
            onClick={close}
            className="flex flex-col items-center gap-1 text-xs text-slate-400 hover:text-white"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-current">
              <X className="h-4 w-4" />
            </span>
            ESC
          </button>
        </div>
      </div>
    </motion.div>
  );
}
