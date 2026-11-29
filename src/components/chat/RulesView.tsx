import { ShieldCheck, HeartHandshake, MessageSquareOff, Lock, Compass, Scale } from 'lucide-react';
import logoUrl from '@/assets/logo.png';

const RULES = Array.of(
  {
    num: '01',
    title: 'Уважение к участникам сообщества',
    text: 'Запрещены оскорбления, травля, токсичное поведение, провокации, разжигание конфликтов и любая дискриминация.',
    icon: HeartHandshake,
    accent: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/30',
  },
  {
    num: '02',
    title: 'Никакого спама и навязчивой рекламы',
    text: 'Не засоряйте чаты однотипными сообщениями, флудом, массовыми упоминаниями и рекламой сторонних ресурсов без согласования.',
    icon: MessageSquareOff,
    accent: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
  },
  {
    num: '03',
    title: 'Безопасность и конфиденциальность',
    text: 'Строго запрещено распространять вредоносные файлы и ссылки, чужие личные данные (доксинг), а также шок-контент (NSFW).',
    icon: Lock,
    accent: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
  },
  {
    num: '04',
    title: 'Соблюдайте тематику каналов',
    text: 'В 📢・news и 🚀・update публикуются официальные анонсы. Для общения используйте 💭・chat, а идеи и баги отправляйте в 💡・offer.',
    icon: Compass,
    accent: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
  },
);

export function RulesView() {
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="relative overflow-hidden rounded-3xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/15 via-purple-500/10 to-slate-900/60 p-6">
          <div className="flex flex-wrap items-center gap-4">
            <img src={logoUrl} alt="KVoiceOfficial" className="h-16 w-16 rounded-2xl object-cover shadow-lg ring-2 ring-indigo-400/40" />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold text-white">KVoiceOfficial</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                  <ShieldCheck className="w-3.5 h-3.5" /> Официальное сообщество
                </span>
              </div>
              <p className="text-sm text-slate-300">
                Свод правил и навигация по официальному серверу мессенджера KVoice.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {RULES.map((rule) => {
            const Icon = rule.icon;
            return (
              <div key={rule.num} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 space-y-3 hover:border-white/20 transition">
                <div className="flex items-center justify-between">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${rule.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold tracking-wider text-slate-500">ПРАВИЛО {rule.num}</span>
                </div>
                <h3 className="font-semibold text-white">{rule.title}</h3>
                <p className="text-sm leading-relaxed text-slate-400">{rule.text}</p>
              </div>
            );
          })}
        </div>

        <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-400">
          <Scale className="h-5 w-5 shrink-0 text-indigo-400 mt-0.5" />
          <p className="leading-relaxed">
            Находясь на сервере <strong className="text-slate-200">KVoiceOfficial</strong>, вы соглашаетесь с данными правилами. Администрация оставляет за собой право ограничить доступ к чатам или заблокировать аккаунт при грубых нарушениях.
          </p>
        </div>
      </div>
    </div>
  );
}
