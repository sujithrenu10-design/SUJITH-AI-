import React, { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Mic, MicOff, Volume2, VolumeX, X } from 'lucide-react';
import { SujithBadgeLogo } from './BrandLogo';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface LiveVoiceModalProps {
  open: boolean;
  speechLang: string;
  onClose: () => void;
  onVoiceTurn: (transcript: string) => Promise<string | { text: string; audioUrl?: string }>;
}

const WAVE_PROFILE = [
  0.14, 0.22, 0.34, 0.28, 0.48, 0.68, 0.52, 0.84, 0.96, 0.72,
  1.0,
  0.76, 0.94, 0.68, 0.82, 0.48, 0.62, 0.32, 0.38, 0.22, 0.14,
];

const WAVE_BAR_COLORS = [
  '#22D3EE', '#22D3EE', '#1CD8E8', '#06B6D4', '#0EA5E9', '#2563EB', '#3B82F6',
  '#4F46E5', '#6366F1', '#7C3AED', '#8B5CF6', '#9333EA', '#A855F7', '#B44BF2',
  '#C026D3', '#D946EF', '#E83BE6', '#EC4899', '#E142A8', '#D946EF', '#C026D3',
];

const TICK_COUNT = 64;

export function LiveVoiceModal({ open, speechLang, onClose, onVoiceTurn }: LiveVoiceModalProps) {
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [replyText, setReplyText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const activeRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const stopAudioMeter = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  };

  const startAudioMeter = async () => {
    stopAudioMeter();
    if (!activeRef.current || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activeRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!activeRef.current) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const avg = sum / (data.length * 255);
        setAudioLevel(Math.min(1, avg * 2.4));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Gracefully fall back to CSS animation if mic stream meter is unavailable
    }
  };

  const stopAudioPlayback = () => {
    if (audioPlayerRef.current) {
      try {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.src = '';
      } catch {
        // ignore
      }
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const stopAll = () => {
    activeRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    recognitionRef.current = null;
    stopAudioMeter();
    stopAudioPlayback();
    setListening(false);
    setSpeaking(false);
  };

  const startListening = () => {
    if (!activeRef.current) return;
    setMicMuted(false);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Live speech recognition is not supported in this browser.');
      return;
    }

    setError(null);
    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = speechLang || 'en-US';
    recognitionRef.current = rec;

    let finalUtterance = '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const text = res[0]?.transcript || '';
        if (res.isFinal) {
          finalUtterance += text + ' ';
        } else {
          interim += text;
        }
      }
      setTranscript((finalUtterance + interim).trim());
    };

    rec.onerror = (ev) => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') {
        setListening(false);
        return;
      }
      setError(`Microphone error: ${ev.error}`);
      setListening(false);
    };

    rec.onend = async () => {
      setListening(false);
      const clean = finalUtterance.trim();
      if (!activeRef.current || !clean) return;

      setThinking(true);
      try {
        const turnResult = await onVoiceTurn(clean);
        if (!activeRef.current) return;
        const answer = typeof turnResult === 'string' ? turnResult : turnResult.text;
        const audioUrl = typeof turnResult === 'string' ? undefined : turnResult.audioUrl;

        setReplyText(answer);
        setThinking(false);

        if (!answer) {
          setError('SUJITH API key required or voice turn failed. Check Settings > SUJITH API Keys.');
          return;
        }

        if (!muted) {
          stopAudioPlayback();
          const fallbackSpeak = () => {
            if (!('speechSynthesis' in window) || !activeRef.current) return;
            const plainText = answer.replace(/```[\s\S]*?```/g, 'Code block omitted.').replace(/[*#_`]/g, '');
            const utterance = new SpeechSynthesisUtterance(plainText.slice(0, 1400));
            utterance.lang = speechLang || 'en-US';
            utterance.onstart = () => setSpeaking(true);
            utterance.onend = () => {
              setSpeaking(false);
              if (activeRef.current) {
                startListening();
              }
            };
            window.speechSynthesis.speak(utterance);
          };

          if (audioUrl) {
            try {
              const player = new Audio(audioUrl);
              audioPlayerRef.current = player;
              player.onplay = () => setSpeaking(true);
              player.onended = () => {
                setSpeaking(false);
                audioPlayerRef.current = null;
                if (activeRef.current) startListening();
              };
              player.onerror = () => {
                audioPlayerRef.current = null;
                fallbackSpeak();
              };
              await player.play();
            } catch {
              fallbackSpeak();
            }
          } else {
            fallbackSpeak();
          }
        }
      } catch (err: unknown) {
        setThinking(false);
        setError(err instanceof Error ? err.message : 'Voice response failed.');
      }
    };

    try {
      rec.start();
      setListening(true);
      void startAudioMeter();
    } catch {
      setError('Could not start microphone.');
    }
  };

  const pauseListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    stopAudioMeter();
    setListening(false);
    setMicMuted(true);
  };

  useEffect(() => {
    if (open) {
      activeRef.current = true;
      setMicMuted(false);
      setTranscript('');
      setReplyText('');
      setError(null);
      startListening();
    } else {
      stopAll();
    }
    return () => {
      stopAll();
    };
  }, [open]);

  if (!open) return null;

  const statusText = thinking
    ? 'Thinking through your request'
    : speaking
    ? 'Speaking response'
    : micMuted
    ? 'Microphone muted'
    : listening
    ? 'Listening to your voice'
    : 'Tap microphone to speak';

  const isActiveWave = !micMuted && (listening || speaking || thinking);
  const dynamicScale = isActiveWave ? 1 + audioLevel * 0.08 : 1;

  const closeSession = () => {
    stopAll();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#02040C] text-white">
      {/* Directional left-cyan & right-magenta studio ambient glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[28%] top-[41%] h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-75 blur-[72px] sm:h-[360px] sm:w-[360px]"
        style={{
          background: 'radial-gradient(circle, rgba(0,180,255,0.42) 0%, rgba(37,99,235,0.18) 55%, transparent 78%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-[72%] top-[41%] h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-75 blur-[72px] sm:h-[360px] sm:w-[360px]"
        style={{
          background: 'radial-gradient(circle, rgba(217,70,239,0.40) 0%, rgba(124,58,237,0.18) 55%, transparent 78%)',
        }}
      />

      {/* Top Glass Header */}
      <header className="relative z-20 mx-auto w-full max-w-2xl px-0">
        <div className="rounded-b-[28px] bg-gradient-to-r from-[#1E3A8A]/45 via-[#312E81]/35 to-[#6B21A8]/45 pb-[1px] shadow-[0_12px_36px_rgba(0,0,0,0.65)]">
          <div className="flex items-center justify-between rounded-b-[27px] bg-[#060B1E]/90 px-4 pb-3.5 pt-[max(14px,env(safe-area-inset-top))] backdrop-blur-xl sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="shrink-0 rounded-full p-[2px] ring-2 ring-blue-400/70 shadow-[0_0_18px_rgba(59,130,246,0.55)]">
                <SujithBadgeLogo size={42} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate text-[18px] font-bold tracking-[-0.015em] text-white">
                    SUJITH Live
                  </h2>
                  <BadgeCheck
                    className="h-[19px] w-[19px] shrink-0 fill-[#4F46E5] text-white"
                    aria-label="Verified"
                  />
                </div>
                <p className="truncate text-[13px] font-normal text-slate-300/90">
                  {statusText}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={closeSession}
              aria-label="Close live voice mode"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#3B82F6]/45 bg-[#0A132F]/90 text-white shadow-[0_0_16px_rgba(59,130,246,0.3)] transition-colors hover:bg-white/15 active:scale-95"
            >
              <X className="h-5 w-5" strokeWidth={2} />
            </button>
          </div>
        </div>
      </header>

      {/* Center Stage: Neon Flowing Waves + Circular Neon Rings + Logo + Waveform + Glass Panel */}
      <main className="relative z-10 flex w-full flex-1 flex-col items-center justify-center px-4 py-1">
        {/* Horizontal Flowing Neon Audio Waves across center */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 260"
          preserveAspectRatio="none"
          className="pointer-events-none absolute left-0 right-0 top-[37%] h-52 w-full -translate-y-1/2 sm:h-60"
        >
          <defs>
            <linearGradient id="centerNeonRibbon" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#00D4FF" stopOpacity="0.34" />
              <stop offset="28%" stopColor="#2563EB" stopOpacity="0.28" />
              <stop offset="72%" stopColor="#9333EA" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#E82BFF" stopOpacity="0.36" />
            </linearGradient>
            <linearGradient id="centerNeonLine1" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#00E5FF" />
              <stop offset="30%" stopColor="#3B82F6" />
              <stop offset="70%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#F038FF" />
            </linearGradient>
            <linearGradient id="centerNeonLine2" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.7" />
              <stop offset="50%" stopColor="#818CF8" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#EC4899" stopOpacity="0.75" />
            </linearGradient>
            <filter id="waveBlurGlow" x="-10%" y="-40%" width="120%" height="180%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {/* Soft glowing wave ribbon fill */}
          <path
            d="M0,108 C120,62 210,168 330,118 C450,70 550,175 680,108 C735,80 772,96 800,92 L800,148 C740,168 655,105 535,148 C415,190 295,95 165,145 C85,175 35,148 0,136 Z"
            fill="url(#centerNeonRibbon)"
            filter="url(#waveBlurGlow)"
          />
          <path
            d="M0,112 C115,64 205,172 325,118 C445,68 545,174 675,106 C735,78 772,98 800,94"
            fill="none"
            stroke="url(#centerNeonLine1)"
            strokeWidth="3.2"
            filter="url(#waveBlurGlow)"
          />
          <path
            d="M0,144 C125,180 220,76 355,134 C480,188 575,86 700,138 C750,158 778,136 800,132"
            fill="none"
            stroke="url(#centerNeonLine2)"
            strokeWidth="2.2"
            filter="url(#waveBlurGlow)"
          />
        </svg>

        {/* Central Animated Concentric Rings + Glowing SUJITH AI Medallion */}
        <div
          className="relative flex items-center justify-center transition-transform duration-150 ease-out"
          style={{ transform: `scale(${dynamicScale})` }}
        >
          {/* Outer Dotted / Dashed Radial Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 280 280"
            className={`h-[246px] w-[246px] sm:h-[272px] sm:w-[272px] ${
              isActiveWave ? 'animate-[spin_30s_linear_infinite]' : 'opacity-70'
            }`}
          >
            <defs>
              <linearGradient id="tickRingGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                <stop offset="0%" stopColor="#00E5FF" />
                <stop offset="45%" stopColor="#3B82F6" />
                <stop offset="75%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#F038FF" />
              </linearGradient>
            </defs>
            {/* Outer subtle halo border cleanly outside ticks */}
            <circle
              cx="140"
              cy="140"
              r="134"
              fill="none"
              stroke="url(#tickRingGrad)"
              strokeOpacity="0.24"
              strokeWidth="1.2"
            />
            {Array.from({ length: TICK_COUNT }).map((_, i) => {
              const angle = (i * 360) / TICK_COUNT;
              const isMajor = i % 8 === 0;
              const len = isMajor ? 14 : 10;
              return (
                <rect
                  key={i}
                  x="138.2"
                  y={isMajor ? 11 : 13}
                  width="3.6"
                  height={len}
                  rx="1.8"
                  fill="url(#tickRingGrad)"
                  opacity={isMajor ? 0.96 : 0.72}
                  transform={`rotate(${angle} 140 140)`}
                />
              );
            })}
          </svg>

          {/* Neon Dual-Tone Halo Ring (Bright Cyan Left -> Deep Blue -> Vivid Magenta Right) */}
          <div
            aria-hidden="true"
            className="absolute h-[176px] w-[176px] rounded-full p-[4px] sm:h-[194px] sm:w-[194px]"
            style={{
              background:
                'linear-gradient(100deg, #00F2FF 0%, #0095FF 36%, #7C3AED 68%, #FF1CF7 100%)',
              boxShadow:
                '-12px 0 38px rgba(0,229,255,0.68), 12px 0 40px rgba(240,56,255,0.68), 0 0 28px rgba(59,130,246,0.55)',
            }}
          >
            <div className="h-full w-full rounded-full bg-[#030718] ring-1 ring-white/25" />
          </div>

          {/* Inner Dark Cushion Ring + Central Spinning White SUJITH AI Medallion */}
          <div className="absolute flex h-[154px] w-[154px] items-center justify-center rounded-full bg-[#04091D] shadow-[inset_0_0_26px_rgba(0,180,255,0.38)] sm:h-[170px] sm:w-[170px]">
            <div
              className={`flex items-center justify-center rounded-full shadow-[0_0_28px_rgba(255,255,255,0.45)] ${
                isActiveWave ? 'animate-[spin_9s_linear_infinite]' : ''
              }`}
            >
              <SujithBadgeLogo size={118} />
            </div>
          </div>
        </div>

        {/* Cyan-Purple Voice Waveform */}
        <div
          aria-hidden="true"
          className="relative z-10 mt-3 flex h-12 items-center justify-center gap-[4.5px] sm:gap-[5px]"
        >
          {WAVE_PROFILE.map((baseHeight, idx) => {
            const boost = isActiveWave ? audioLevel * 0.55 : 0;
            const factor = Math.min(1, baseHeight * (isActiveWave ? 0.84 + boost : 0.35));
            const heightPx = Math.max(5, Math.round(factor * 42));
            return (
              <span
                key={idx}
                style={{
                  height: `${heightPx}px`,
                  backgroundColor: WAVE_BAR_COLORS[idx % WAVE_BAR_COLORS.length],
                  boxShadow: isActiveWave
                    ? `0 0 10px ${WAVE_BAR_COLORS[idx % WAVE_BAR_COLORS.length]}AA`
                    : 'none',
                  animationDelay: `${idx * 45}ms`,
                }}
                className={`w-[3.8px] rounded-full transition-[height,opacity] duration-100 sm:w-[4px] ${
                  isActiveWave ? 'animate-live-wave opacity-100' : 'opacity-45'
                }`}
              />
            );
          })}
        </div>

        {/* Premium Glassmorphism Message Panel */}
        <div
          className="relative z-10 mt-5 w-full max-w-[356px] rounded-[24px] p-[1px] sm:max-w-[396px]"
          style={{
            background:
              'linear-gradient(135deg, rgba(56,189,248,0.6) 0%, rgba(59,130,246,0.5) 50%, rgba(168,85,247,0.5) 100%)',
            boxShadow: '0 0 28px rgba(37,99,235,0.34), 0 8px 28px rgba(0,0,0,0.5)',
          }}
        >
          <div className="flex items-center gap-3.5 rounded-[23px] bg-[#071029]/90 px-5 py-3.5 backdrop-blur-xl">
            <div className="flex shrink-0 items-center justify-center text-white">
              {micMuted ? (
                <MicOff className="h-6 w-6 text-rose-400" strokeWidth={2} />
              ) : (
                <Mic className="h-6 w-6 text-white" strokeWidth={2} />
              )}
            </div>

            <div className="min-w-0 flex-1 text-left">
              {error ? (
                <p className="text-[14px] font-medium leading-snug text-rose-300">{error}</p>
              ) : transcript ? (
                <p className="line-clamp-3 text-[14.5px] font-medium leading-snug text-white">
                  &ldquo;{transcript}&rdquo;
                </p>
              ) : replyText ? (
                <div className="max-h-24 overflow-y-auto text-[14px] leading-relaxed text-slate-200 no-scrollbar">
                  {replyText}
                </div>
              ) : (
                <p className="text-[14.5px] leading-[1.4] text-slate-100 sm:text-[15px]">
                  Speak naturally. Your voice streams directly to{' '}
                  <span className="font-semibold text-[#22D3EE]">SUJITH AI.</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Bottom Three Voice Controls + Bottom Flowing Neon Waves */}
      <footer className="relative z-20 flex flex-col items-center pb-[max(28px,env(safe-area-inset-bottom))] pt-2">
        <div
          className="relative z-20 rounded-full p-[1.5px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(56,189,248,0.45) 0%, rgba(59,130,246,0.55) 50%, rgba(217,70,239,0.48) 100%)',
            boxShadow: '0 14px 36px rgba(0,0,0,0.7), 0 0 26px rgba(59,130,246,0.28)',
          }}
        >
          <div className="inline-flex items-center gap-3.5 rounded-full bg-[#070D20]/95 px-3.5 py-2.5 backdrop-blur-xl sm:gap-4 sm:px-4">
            {/* 1. Speaker Mute/Unmute Toggle */}
            <button
              type="button"
              onClick={() => {
                setMuted((m) => {
                  const next = !m;
                  if (next) {
                    stopAudioPlayback();
                    setSpeaking(false);
                  }
                  return next;
                });
              }}
              aria-label={muted ? 'Unmute voice playback' : 'Mute voice playback'}
              className={`flex h-13 w-13 items-center justify-center rounded-full border transition-all active:scale-95 sm:h-14 sm:w-14 ${
                muted
                  ? 'border-amber-400/55 bg-amber-500/15 text-amber-300'
                  : 'border-white/35 bg-[#0F172F] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-[#192447]'
              }`}
            >
              {muted ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}
            </button>

            {/* 2. Large Glowing Blue Microphone */}
            <button
              type="button"
              onClick={() => {
                if (listening) {
                  pauseListening();
                } else {
                  stopAudioPlayback();
                  setSpeaking(false);
                  startListening();
                }
              }}
              aria-label={listening ? 'Pause microphone' : 'Start microphone'}
              style={
                listening
                  ? {
                      background:
                        'radial-gradient(circle at 50% 40%, #38BDF8 0%, #0084FF 55%, #0047FF 100%)',
                      boxShadow:
                        '0 0 32px rgba(0,150,255,0.95), 0 0 56px rgba(56,189,248,0.55)',
                    }
                  : undefined
              }
              className={`flex h-16 w-16 items-center justify-center rounded-full text-white transition-all active:scale-95 sm:h-[68px] sm:w-[68px] ${
                listening
                  ? 'ring-2 ring-cyan-200/85'
                  : 'border border-blue-400/55 bg-[#122659] shadow-[0_0_20px_rgba(37,99,235,0.45)] hover:bg-[#1A3578]'
              }`}
            >
              {/* Solid-filled white mic silhouette matching reference */}
              <svg viewBox="0 0 24 24" className="h-7 w-7 fill-current" aria-hidden="true">
                <path d="M12 14a3.5 3.5 0 0 0 3.5-3.5V5.5a3.5 3.5 0 1 0-7 0v5A3.5 3.5 0 0 0 12 14Z" />
                <path
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  d="M6.5 10.5a5.5 5.5 0 0 0 11 0M12 16v3.5M9 19.5h6"
                />
              </svg>
            </button>

            {/* 3. Red Mute / Unmute Microphone Control */}
            <button
              type="button"
              onClick={() => {
                if (micMuted || !listening) {
                  stopAudioPlayback();
                  setSpeaking(false);
                  startListening();
                } else {
                  pauseListening();
                }
              }}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`flex h-13 w-13 items-center justify-center rounded-full border transition-all active:scale-95 sm:h-14 sm:w-14 ${
                micMuted
                  ? 'border-red-400/85 bg-[#520E1B] text-[#FF3B3B] shadow-[0_0_24px_rgba(239,68,68,0.55)]'
                  : 'border-[#E11D48]/60 bg-[#2C0912] text-[#EF4444] shadow-[0_0_18px_rgba(239,68,68,0.3)] hover:bg-[#410E1B]'
              }`}
            >
              <MicOff className="h-6 w-6" strokeWidth={2.1} />
            </button>
          </div>
        </div>

        {/* Bottom Decorative Glowing Cyan-Purple Ribbon Waves */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 right-0 h-20 w-full opacity-95"
        >
          <defs>
            <linearGradient id="bottomWaveGrad" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#EC4899" />
              <stop offset="28%" stopColor="#A855F7" />
              <stop offset="68%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#00E5FF" />
            </linearGradient>
            <filter id="bottomWaveGlow" x="-10%" y="-40%" width="120%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <path
            d="M0,44 C135,96 270,12 420,58 C570,104 695,24 800,52"
            fill="none"
            stroke="url(#bottomWaveGrad)"
            strokeWidth="3.2"
            filter="url(#bottomWaveGlow)"
          />
          <path
            d="M0,68 C150,24 300,88 470,46 C620,10 725,74 800,28"
            fill="none"
            stroke="url(#bottomWaveGrad)"
            strokeWidth="2.2"
            opacity="0.8"
            filter="url(#bottomWaveGlow)"
          />
        </svg>
      </footer>
    </div>
  );
}
