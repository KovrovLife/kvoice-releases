import { create } from 'zustand';
import {
  Room,
  RoomEvent,
  Track,
  ConnectionState,
  ConnectionQuality,
  DisconnectReason,
  LocalAudioTrack,
  LocalVideoTrack,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Participant,
} from 'livekit-client';
import { supabase } from '@/lib/supabase';
import { VoiceGate } from '@/lib/voiceGate';
import { sounds } from '@/lib/sounds';
import { ConnectionGeneration, StaleConnectionError } from '@/lib/reconnectPolicy';
import type { LiveParticipant } from '@/lib/voiceRoster';
import { AudioOut } from '@/lib/sfu/audioOut';
import type { CallTransport } from '@/lib/sfu/call';
import type { Quality, Source } from '@/lib/sfu/protocol';
import { useSettings } from './settings';
import { usePresence } from './presence';
import { useMessages } from './messages';
import { toast } from './ui';

export type { Quality } from '@/lib/sfu/protocol';

export type VoiceTarget =
  | { kind: 'channel'; serverId: string; channelId: string; name: string }
  | { kind: 'dm'; dmId: string; peerId: string; name: string };

export interface ParticipantView {
  identity: string;
  name: string;
  isLocal: boolean;
  speaking: boolean;
  micMuted: boolean;
  quality: Quality;
  camera: MediaStreamTrack | null;
  screen: MediaStreamTrack | null;
  hasScreenAudio: boolean;
  joinedAt: number | null;
}

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'lost' | 'error';

interface VoiceState {
  status: VoiceStatus;
  target: VoiceTarget | null;
  error: string | null;
  notice: string | null;
  canSpeak: boolean;
  participants: ParticipantView[];
  muted: boolean;
  deafened: boolean;
  camera: boolean;
  screen: boolean;
  transmitting: boolean;
  level: number;
  quality: Quality;
  pttPressed: boolean;
  connectedAt: number | null;
  reconnectAttempt: number;
  transport: CallTransport | null;
  join: (target: VoiceTarget) => Promise<void>;
  leave: () => Promise<void>;
  retry: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  toggleCamera: () => Promise<void>;
  startScreen: (sourceId: string, withAudio: boolean) => Promise<void>;
  stopScreen: () => Promise<void>;
  setPtt: (pressed: boolean) => void;
  applyPrefs: () => Promise<void>;
  applyVolumes: () => void;
  onConnectivityRestored: () => void;
}

let room: Room | null = null;
let myId: string | null = null;
let gate: VoiceGate | null = null;
let micRaw: MediaStreamTrack | null = null;
let micPubTrack: LocalAudioTrack | null = null;
let cameraTrack: MediaStreamTrack | null = null;
let cameraPubTrack: LocalVideoTrack | null = null;
let screenStream: MediaStream | null = null;
let screenVideoPub: LocalVideoTrack | null = null;
let screenAudioPub: LocalAudioTrack | null = null;
let audioCtx: AudioContext | null = null;
let out: AudioOut | null = null;
let lastLevelPush = 0;
let speaking = new Set<string>();
const remoteJoinedAt = new Map<string, number>();
const generation = new ConnectionGeneration();
function mapQuality(q: ConnectionQuality): Quality {
  switch (q) {
    case ConnectionQuality.Excellent:
      return 'excellent';
    case ConnectionQuality.Good:
      return 'good';
    case ConnectionQuality.Poor:
    case ConnectionQuality.Lost:
      return 'poor';
    default:
      return 'unknown';
  }
}

function micConstraints(deviceId?: string): MediaTrackConstraints {
  const p = useSettings.getState().prefs;
  const id = deviceId ?? p.inputDeviceId;
  return {
    deviceId: id && id !== 'default' ? { exact: id } : undefined,
    echoCancellation: p.echoCancellation,
    noiseSuppression: p.noiseSuppression,
    autoGainControl: p.autoGainControl,
    channelCount: 1,
  };
}

function gateConfig() {
  const p = useSettings.getState().prefs;
  return {
    mode: p.voiceMode,
    thresholdDb: p.vadThreshold,
    inputGain: p.inputVolume / 100,
    pttReleaseMs: p.pttReleaseDelay,
  } as const;
}

function cameraPreset() {
  const q = useSettings.getState().prefs.cameraQuality;
  return q === '1080p'
    ? { width: 1920, height: 1080, fps: 30, bitrate: 3_000_000 }
    : q === '480p'
      ? { width: 960, height: 540, fps: 25, bitrate: 800_000 }
      : { width: 1280, height: 720, fps: 30, bitrate: 1_700_000 };
}

function screenPreset() {
  const q = useSettings.getState().prefs.screenQuality;
  if (q === '1440p60') return { width: 2560, height: 1440, fps: 60, bitrate: 12_000_000 };
  return q === '1080p60'
    ? { width: 1920, height: 1080, fps: 30, bitrate: 5_000_000 }
    : q === '720p'
      ? { width: 1280, height: 720, fps: 30, bitrate: 2_000_000 }
      : { width: 1920, height: 1080, fps: 15, bitrate: 2_500_000 };
}

function mediaErrorMessage(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'Нет доступа к микрофону или камере. Разрешите доступ в настройках Windows → Конфиденциальность.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Устройство не найдено. Выберите другое в настройках голоса.';
  if (name === 'NotReadableError') return 'Устройство занято другим приложением.';
  return (e as Error)?.message || 'Ошибка устройства';
}

function sameTarget(a: VoiceTarget | null, b: VoiceTarget | null): boolean {
  if (!a || !b) return false;
  if (a.kind === 'channel' && b.kind === 'channel') return a.channelId === b.channelId;
  if (a.kind === 'dm' && b.kind === 'dm') return a.dmId === b.dmId;
  return false;
}

export function liveParticipants(list: ParticipantView[]): LiveParticipant[] {
  return list.map((p) => ({
    identity: p.identity,
    micMuted: p.micMuted,
    camera: !!p.camera,
    screen: !!p.screen,
    joinedAt: p.joinedAt,
  }));
}

async function getMicTrack(): Promise<MediaStreamTrack> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() });
    const track = s.getAudioTracks()[0];
    if (!track) throw new Error('Микрофон не передаёт аудиопоток');
    return track;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if ((name === 'OverconstrainedError' || name === 'NotFoundError') && useSettings.getState().prefs.inputDeviceId !== 'default') {
      const s = await navigator.mediaDevices.getUserMedia({ audio: micConstraints('default') });
      const track = s.getAudioTracks()[0];
      if (!track) throw new Error('Микрофон по умолчанию не найден');
      return track;
    }
    throw e;
  }
}
export const useVoice = create<VoiceState>((set, get) => {
  const sync = () => {
    const r = room;
    if (!r || !myId) {
      set({ participants: new Array() });
      return;
    }
    const s = get();
    const screenVideo = screenStream?.getVideoTracks() ?? null;
    const views: ParticipantView[] = Array.of({
      identity: myId,
      name: r.localParticipant.name || myId,
      isLocal: true,
      speaking: s.transmitting && !s.muted,
      micMuted: s.muted || !s.canSpeak,
      quality: mapQuality(r.localParticipant.connectionQuality),
      camera: s.camera ? cameraTrack : null,
      screen: s.screen ? screenVideo : null,
      hasScreenAudio: !!screenStream?.getAudioTracks().length,
      joinedAt: s.connectedAt,
    });

    for (const p of r.remoteParticipants.values()) {
      const micPub = p.getTrackPublication(Track.Source.Microphone);
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const scrPub = p.getTrackPublication(Track.Source.ScreenShare);
      const scrAudioPub = p.getTrackPublication(Track.Source.ScreenShareAudio);

      const camTrack = camPub && !camPub.isMuted && camPub.track ? camPub.track.mediaStreamTrack : null;
      const scrTrack = scrPub && !scrPub.isMuted && scrPub.track ? scrPub.track.mediaStreamTrack : null;

      views.push({
        identity: p.identity,
        name: p.name || p.identity,
        isLocal: false,
        speaking: speaking.has(p.identity) || p.isSpeaking,
        micMuted: !micPub || micPub.isMuted || !micPub.isSubscribed,
        quality: mapQuality(p.connectionQuality),
        camera: camTrack,
        screen: scrTrack,
        hasScreenAudio: !!(scrAudioPub && !scrAudioPub.isMuted && scrAudioPub.track),
        joinedAt: remoteJoinedAt.get(p.identity) ?? null,
      });
    }
    set({ participants: views });
  };

  const pushPresence = () => {
    const s = get();
    if (s.target?.kind === 'channel' && (s.status === 'connected' || s.status === 'reconnecting')) {
      usePresence.getState().trackVoice(s.target.serverId, {
        channel_id: s.target.channelId,
        muted: s.muted || !s.canSpeak,
        deafened: s.deafened,
        camera: s.camera,
        screen: s.screen,
      });
    } else {
      usePresence.getState().trackVoice(null, null);
    }
  };

  const volumeOf = (userId: string, source: Source) => {
    const prefs = useSettings.getState().prefs;
    if (get().deafened) return 0;
    if (source === 'mic') return ((prefs.userVolumes[userId] ?? 100) / 100) * (prefs.outputVolume / 100);
    return prefs.outputVolume / 100;
  };

  const updatePtt = () => {
    const prefs = useSettings.getState().prefs;
    const active = !!room && prefs.voiceMode === 'ptt';
    if (active) void useSettings.getState().setApp({ ptt: prefs.pttBinding });
    window.rv?.ptt.setActive(active);
  };

  const stopMic = () => {
    void gate?.destroy();
    gate = null;
    micRaw?.stop();
    micRaw = null;
    micPubTrack = null;
  };
  const startMic = async (r: Room): Promise<MediaStreamTrack | null> => {
    if (!audioCtx) return null;
    const raw = await getMicTrack();
    const g = new VoiceGate(gateConfig());
    g.onLevel = (db, open) => {
      if (gate !== g) return;
      const now = performance.now();
      if (open !== get().transmitting) {
        set({ transmitting: open });
        sync();
      }
      if (now - lastLevelPush > 100) {
        lastLevelPush = now;
        set({ level: db });
      }
    };
    await g.init({ track: raw, audioContext: audioCtx });
    if (room !== r) {
      void g.destroy();
      raw.stop();
      return null;
    }
    stopMic();
    micRaw = raw;
    gate = g;
    if (g.processedTrack) g.processedTrack.enabled = !get().muted;
    return g.processedTrack ?? null;
  };

   const ensureMicPublished = async (r: Room) => {
    if (!get().canSpeak || room !== r) return;
    if (micPubTrack && r.localParticipant.getTrackPublication(Track.Source.Microphone)) {
      if (get().muted) await micPubTrack.mute();
      else await micPubTrack.unmute();
      return;
    }

    // Запускаем VoiceGate для индикатора уровня речи, но в LiveKit публикуем прямой аппаратный трек micRaw
    await startMic(r).catch(() => undefined);
    const trackToPublish = micRaw ?? (await getMicTrack());
    if (!trackToPublish || room !== r) return;
    micRaw = trackToPublish;

    for (let attempt = 1; attempt <= 3; attempt++) {
      if (room !== r) return;
      try {
        const lkTrack = new LocalAudioTrack(trackToPublish, undefined, false);
        micPubTrack = lkTrack;
        await r.localParticipant.publishTrack(lkTrack, {
          source: Track.Source.Microphone,
          dtx: false,
          red: true,
        });
        if (get().muted) await lkTrack.mute();
        toast.info('Микрофон подключён к каналу');
        return;
      } catch (err) {
        micPubTrack = null;
        if (attempt === 3) throw err;
        await new Promise((res) => setTimeout(res, 1200));
      }
    }
  };


  const stopCamera = () => {
    cameraTrack?.stop();
    cameraTrack = null;
    cameraPubTrack = null;
  };

  const stopScreenMedia = () => {
    screenStream?.getTracks().forEach((t) => t.stop());
    screenStream = null;
    screenVideoPub = null;
    screenAudioPub = null;
  };

  const teardown = async () => {
    const r = room;
    room = null;
    set({ transport: null });
    remoteJoinedAt.clear();
    speaking = new Set();
    out?.clear();
    stopMic();
    stopCamera();
    stopScreenMedia();
    window.rv?.ptt.setActive(false);
    if (r) {
      await r.disconnect(true).catch(() => undefined);
    }
  };
  const endExternally = async (notice: string) => {
    generation.invalidate();
    await teardown();
    set({
      status: 'idle',
      target: null,
      participants: new Array(),
      connectedAt: null,
      camera: false,
      screen: false,
      transmitting: false,
      notice,
      reconnectAttempt: 0,
    });
    pushPresence();
    toast.info(notice);
  };

  const giveUp = () => {
    generation.invalidate();
    void teardown();
    set({
      status: 'lost',
      error: 'Соединение с голосовым сервером потеряно. Проверьте интернет и нажмите «Переподключиться».',
      participants: new Array(),
      connectedAt: null,
      camera: false,
      screen: false,
      transmitting: false,
      reconnectAttempt: 0,
    });
    pushPresence();
  };

  const attachRemoteAudio = (track: RemoteTrack, pub: RemoteTrackPublication, participant: RemoteParticipant) => {
    if (track.kind !== Track.Kind.Audio || !out) return;
    const source: Source = pub.source === Track.Source.ScreenShareAudio ? 'screenAudio' : 'mic';
    const key = `${participant.identity}:${source}`;
    out.add(key, participant.identity, source, track.mediaStreamTrack);
  };

  const detachRemoteAudio = (pub: RemoteTrackPublication, participant: RemoteParticipant) => {
    if (pub.kind !== Track.Kind.Audio || !out) return;
    const source: Source = pub.source === Track.Source.ScreenShareAudio ? 'screenAudio' : 'mic';
    out.remove(`${participant.identity}:${source}`);
  };

  const connect = async (target: VoiceTarget, gen: number) => {
    const ensureCurrent = () => {
      if (!generation.isCurrent(gen)) throw new StaleConnectionError();
    };

    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) throw new Error('Требуется вход в аккаунт');
    ensureCurrent();
    myId = userId;

    const body = target.kind === 'channel' ? { channel_id: target.channelId } : { dm_id: target.dmId };
    const { data: fnData, error: fnErr } = await supabase.functions.invoke('livekit-token', { body });
    ensureCurrent();

    if (fnErr) throw new Error(fnErr.message || 'Не удалось получить токен голосового сервера');
    if (fnData?.error) throw new Error(fnData.message || fnData.error);

    const lkUrl: string = fnData?.url;
    const lkToken: string = fnData?.token;
    const canSpeak: boolean = fnData?.can_speak !== false;
    if (!lkUrl || !lkToken) throw new Error('Сервер вернул некорректные параметры подключения LiveKit');

    audioCtx ??= new AudioContext({ latencyHint: 'interactive' });
    if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => undefined);
    out ??= new AudioOut(audioCtx);
    out.setVolumes(volumeOf);
    void out.setSink(useSettings.getState().prefs.outputDeviceId).catch(() => undefined);

    const r = new Room({
      adaptiveStream: false,
      dynacast: false,
      singlePeerConnection: false,
      stopLocalTrackOnUnpublish: false,
      publishDefaults: {
        audioPreset: { maxBitrate: 48_000 },
        dtx: false,
        red: true,
      },
      reconnectPolicy: {
        nextRetryDelayInMs: (ctx) => {
          if (ctx.retryCount > 20) return null;
          return Math.min(500 * Math.pow(1.3, ctx.retryCount), 5000);
        },
      },
    });
    room = r;

    r.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
      if (room !== r) return;
      remoteJoinedAt.set(p.identity, Date.now());
      if (get().status === 'connected') sounds.join();
      sync();
    });

    r.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
      if (room !== r) return;
      remoteJoinedAt.delete(p.identity);
      out?.remove(`${p.identity}:mic`);
      out?.remove(`${p.identity}:screenAudio`);
      if (get().status === 'connected') sounds.leave();
      sync();
    });

    r.on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
      if (room !== r) return;
      attachRemoteAudio(track, pub, participant);
      sync();
    });

    r.on(RoomEvent.TrackUnsubscribed, (_track, pub, participant) => {
      if (room !== r) return;
      detachRemoteAudio(pub, participant);
      sync();
    });

    r.on(RoomEvent.TrackMuted, () => {
      if (room === r) sync();
    });

    r.on(RoomEvent.TrackUnmuted, () => {
      if (room === r) sync();
    });

    r.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
      if (room !== r) return;
      speaking = new Set(speakers.map((sp) => sp.identity));
      sync();
    });

    r.on(RoomEvent.ConnectionQualityChanged, (q, participant) => {
      if (room !== r) return;
      if (participant.isLocal) set({ quality: mapQuality(q) });
      sync();
    });

    r.on(RoomEvent.Reconnecting, () => {
      if (room !== r) return;
      set((st) => ({ status: 'reconnecting', reconnectAttempt: st.reconnectAttempt + 1 }));
      pushPresence();
    });

    r.on(RoomEvent.Reconnected, () => {
      if (room !== r) return;
      set({ status: 'connected', reconnectAttempt: 0, transport: 'sfu' });
      void ensureMicPublished(r).catch(() => undefined);
      sync();
      pushPresence();
    });

    r.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      if (room !== r) return;
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        void endExternally('Вы подключились к голосовой связи с другого устройства — здесь соединение закрыто');
      } else if (reason !== DisconnectReason.CLIENT_INITIATED) {
        giveUp();
      }
    });

    await r.connect(lkUrl, lkToken, {
      autoSubscribe: true,
      rtcConfig: { iceTransportPolicy: 'relay' },
    });

    if (room !== r || !generation.isCurrent(gen)) {
      if (room === r) room = null;
      await r.disconnect(true).catch(() => undefined);
      throw new StaleConnectionError();
    }

    for (const p of r.remoteParticipants.values()) {
      remoteJoinedAt.set(p.identity, Date.now());
      for (const pub of p.trackPublications.values()) {
        if (pub.track && pub.isSubscribed) {
          attachRemoteAudio(pub.track as RemoteTrack, pub as RemoteTrackPublication, p);
        }
      }
    }

    set({ canSpeak, quality: mapQuality(r.localParticipant.connectionQuality), transport: 'sfu' });

    if (canSpeak) {
      setTimeout(() => {
        if (room !== r) return;
        void ensureMicPublished(r).catch((e) => {
          toast.error('Микрофон недоступен', mediaErrorMessage(e));
          set({ muted: true });
          sync();
        });
      }, 400);
    }

    get().applyVolumes();
    sync();
  };
  return {
    status: 'idle',
    target: null,
    error: null,
    notice: null,
    canSpeak: true,
    participants: new Array(),
    muted: false,
    deafened: false,
    camera: false,
    screen: false,
    transmitting: false,
    level: -100,
    quality: 'unknown',
    pttPressed: false,
    connectedAt: null,
    reconnectAttempt: 0,
    transport: null,

    join: async (target) => {
      const s = get();
      if (sameTarget(s.target, target) && (s.status === 'connected' || s.status === 'connecting' || s.status === 'reconnecting')) return;
      if (room || s.target) await get().leave();
      const gen = generation.next();
      set({
        status: 'connecting',
        target,
        error: null,
        notice: null,
        camera: false,
        screen: false,
        transmitting: false,
        connectedAt: null,
        reconnectAttempt: 0,
      });
      pushPresence();
      try {
        await connect(target, gen);
        if (!generation.isCurrent(gen)) return;
        set({ status: 'connected', connectedAt: Date.now() });
        sync();
        sounds.join();
        updatePtt();
        pushPresence();
        if (target.kind === 'dm' && room && room.remoteParticipants.size === 0) {
          void useMessages.getState().send({ kind: 'dm', id: target.dmId }, '', new Array(), null, 'call').catch(() => undefined);
        }
      } catch (e) {
        if (e instanceof StaleConnectionError || !generation.isCurrent(gen)) return;
        const msg = e instanceof Error ? e.message : String(e); console.error('VOICE_JOIN_ERR:', msg, e);
        generation.invalidate();
        await teardown();
        set({ status: 'error', error: msg, participants: new Array(), connectedAt: null });
        pushPresence();
      }
    },

    leave: async () => {
      generation.invalidate();
      const wasConnected = !!room && (get().status === 'connected' || get().status === 'reconnecting');
      const pending = teardown();
      set({
        status: 'idle',
        target: null,
        participants: new Array(),
        camera: false,
        screen: false,
        transmitting: false,
        error: null,
        connectedAt: null,
        reconnectAttempt: 0,
      });
      pushPresence();
      if (wasConnected) sounds.leave();
      await pending;
    },

    retry: async () => {
      const t = get().target;
      if (!t) return;
      generation.invalidate();
      await teardown();
      set({ status: 'idle' });
      await get().join(t);
    },

    toggleMute: () => {
      const muted = !get().muted;
      set({ muted, deafened: muted ? get().deafened : false });
      if (!muted) get().applyVolumes();
      muted ? sounds.mute() : sounds.unmute();

      if (gate?.processedTrack) gate.processedTrack.enabled = !muted;
      if (micPubTrack && room?.localParticipant.getTrackPublication(Track.Source.Microphone)) {
        if (muted) void micPubTrack.mute();
        else void micPubTrack.unmute();
      } else if (!muted && room && get().canSpeak) {
        const r = room;
        void ensureMicPublished(r).catch((e) => {
          toast.error('Микрофон недоступен', mediaErrorMessage(e));
          set({ muted: true });
          sync();
        });
      }
      sync();
      pushPresence();
    },

    toggleDeafen: () => {
      const deafened = !get().deafened;
      set({ deafened, muted: deafened ? true : get().muted });
      deafened ? sounds.mute() : sounds.unmute();
      if (deafened) {
        if (gate?.processedTrack) gate.processedTrack.enabled = false;
        if (micPubTrack) void micPubTrack.mute();
      }
      get().applyVolumes();
      sync();
      pushPresence();
    },

    toggleCamera: async () => {
      const r = room;
      if (!r) return;
      const on = !get().camera;
      try {
        if (on) {
          if (!get().canSpeak) throw new Error('В этом канале у вас режим слушателя');
          const preset = cameraPreset();
          const deviceId = useSettings.getState().prefs.videoDeviceId || undefined;
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: deviceId ? { exact: deviceId } : undefined,
              width: { ideal: preset.width },
              height: { ideal: preset.height },
              frameRate: { ideal: preset.fps },
            },
          });
          const track = stream.getVideoTracks()[0];
          if (!track || room !== r) {
            track?.stop();
            return;
          }
          if (cameraPubTrack) {
            await r.localParticipant.unpublishTrack(cameraPubTrack, false).catch(() => undefined);
          }
          stopCamera();
          cameraTrack = track;
          track.addEventListener('ended', () => {
            if (cameraTrack === track && get().camera) void get().toggleCamera();
          });
          const lkVideo = new LocalVideoTrack(track, undefined, false);
          cameraPubTrack = lkVideo;
          await r.localParticipant.publishTrack(lkVideo, {
            source: Track.Source.Camera,
            videoEncoding: { maxBitrate: preset.bitrate, maxFramerate: preset.fps },
          });
          set({ camera: true });
        } else {
          set({ camera: false });
          if (cameraPubTrack) {
            await r.localParticipant.unpublishTrack(cameraPubTrack, false).catch(() => undefined);
          }
          stopCamera();
        }
      } catch (e) {
        toast.error('Камера недоступна', mediaErrorMessage(e));
        if (cameraPubTrack) {
          await r.localParticipant.unpublishTrack(cameraPubTrack, false).catch(() => undefined);
        }
        stopCamera();
        set({ camera: false });
      }
      sync();
      pushPresence();
    },
    startScreen: async (sourceId, withAudio) => {
      const r = room;
      if (!r) return;
      try {
        if (!get().canSpeak) throw new Error('В этом канале у вас режим слушателя');
        await window.rv?.screen.select(sourceId, withAudio);
        const preset = screenPreset();
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: preset.width }, height: { ideal: preset.height }, frameRate: { ideal: preset.fps, max: preset.fps } },
          audio: withAudio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
        });
        if (room !== r) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (screenStream) {
          if (screenVideoPub) await r.localParticipant.unpublishTrack(screenVideoPub, false).catch(() => undefined);
          if (screenAudioPub) await r.localParticipant.unpublishTrack(screenAudioPub, false).catch(() => undefined);
          stopScreenMedia();
        }
        screenStream = stream;
        const video = stream.getVideoTracks();
        if (!video) throw new Error('Не удалось захватить видеопоток экрана');
        const audio = stream.getAudioTracks();
        video.contentHint = preset.fps >= 60 ? 'motion' : 'detail';
        video.addEventListener('ended', () => {
          if (screenStream === stream) void get().stopScreen();
        });

        const lkScreenVideo = new LocalVideoTrack(video, undefined, false);
        screenVideoPub = lkScreenVideo;
        await r.localParticipant.publishTrack(lkScreenVideo, {
          source: Track.Source.ScreenShare,
          videoEncoding: { maxBitrate: preset.bitrate, maxFramerate: preset.fps },
        });

        if (audio) {
          const lkScreenAudio = new LocalAudioTrack(audio, undefined, false);
          screenAudioPub = lkScreenAudio;
          await r.localParticipant.publishTrack(lkScreenAudio, {
            source: Track.Source.ScreenShareAudio,
          });
        }
        set({ screen: true });
      } catch (e) {
        if ((e as { name?: string })?.name !== 'AbortError' && (e as { name?: string })?.name !== 'NotAllowedError') {
          toast.error('Демонстрация экрана недоступна', mediaErrorMessage(e));
        }
        if (screenVideoPub) await r.localParticipant.unpublishTrack(screenVideoPub, false).catch(() => undefined);
        if (screenAudioPub) await r.localParticipant.unpublishTrack(screenAudioPub, false).catch(() => undefined);
        stopScreenMedia();
        set({ screen: false });
      }
      sync();
      pushPresence();
    },

    stopScreen: async () => {
      const r = room;
      set({ screen: false });
      if (r) {
        if (screenVideoPub) await r.localParticipant.unpublishTrack(screenVideoPub, false).catch(() => undefined);
        if (screenAudioPub) await r.localParticipant.unpublishTrack(screenAudioPub, false).catch(() => undefined);
      }
      stopScreenMedia();
      sync();
      pushPresence();
    },

    setPtt: (pressed) => {
      if (get().pttPressed === pressed) return;
      set({ pttPressed: pressed });
      gate?.setPtt(pressed);
    },

    applyPrefs: async () => {
      const prefs = useSettings.getState().prefs;
      gate?.setConfig(gateConfig());
      updatePtt();
      if (!room) return;
      get().applyVolumes();
      try {
        await out?.setSink(prefs.outputDeviceId || 'default');
      } catch {
        /* ignore */
      }
      if (gate && micRaw && audioCtx) {
        const want = micConstraints();
        const cur = micRaw.getSettings();
        const wantId = (want.deviceId as { exact?: string } | undefined)?.exact ?? 'default';
        const needsRestart =
          (wantId !== 'default' && wantId !== cur.deviceId) ||
          cur.echoCancellation !== want.echoCancellation ||
          cur.noiseSuppression !== want.noiseSuppression ||
          cur.autoGainControl !== want.autoGainControl;
        if (needsRestart) {
          try {
            const raw = await getMicTrack();
            const old = micRaw;
            await gate.restart({ track: raw, audioContext: audioCtx });
            micRaw = raw;
            old?.stop();
          } catch (e) {
            toast.error('Микрофон', mediaErrorMessage(e));
          }
        }
      }
    },

    applyVolumes: () => {
      out?.setVolumes(volumeOf);
    },

    onConnectivityRestored: () => {
      const s = get();
      if (!s.target || !room) return;
      if (s.status === 'connected' && room.state === ConnectionState.Disconnected) {
        void get().retry();
      }
    },
  };
});

export function voiceTargetMatches(t: VoiceTarget | null, channelId: string): boolean {
  return !!t && t.kind === 'channel' && t.channelId === channelId;
}
