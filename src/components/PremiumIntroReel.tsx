import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import introSceneVision from '../assets/images/intro_scene_vision_1798554464815.jpg';
import heroPlatformCommand from '../assets/images/hero_platform_command_1798549995720.jpg';
import introSceneGrowth from '../assets/images/intro_scene_growth_1798554464815.jpg';
import moduleAiIntelligence from '../assets/images/module_ai_intelligence_1798549996341.jpg';
import multilingualCommerceStudio from '../assets/images/multilingual_commerce_studio_1798549997101.jpg';
import { useApp } from '../context/AppContext';
import type { Language } from '../types';

interface ReelScene {
  id: string;
  image: string;
  alt: string;
  motion: 'a' | 'b';
  accent: string;
  copy: Record<Language, { eyebrow: string; title: string; subtitle: string; metric: string }>;
}

const SCENE_DURATION_MS = 3200;

const REEL_SCENES: ReelScene[] = [
  {
    id: 'vision',
    image: introSceneVision,
    alt: 'Luminous 3D glass prism radiating violet and teal energy waves on deep obsidian background',
    motion: 'a',
    accent: '#7666F5',
    copy: {
      en: {
        eyebrow: 'Opening Showcase · 01 / 05',
        title: 'One Vision. Multiple Innovations.',
        subtitle: 'One Platform. Infinite Business Possibilities.',
        metric: 'All-in-One SaaS',
      },
      te: {
        eyebrow: 'ఓపెనింగ్ ప్రివ్యూ · 01 / 05',
        title: 'ఒకే దృష్టి. అనేక ఆవిష్కరణలు.',
        subtitle: 'ఒకే ప్లాట్‌ఫామ్. అపరిమిత వ్యాపార అవకాశాలు.',
        metric: 'సమగ్ర SaaS',
      },
      hi: {
        eyebrow: 'ओपनिंग शोकेस · 01 / 05',
        title: 'एक दृष्टि। अनेक नवाचार।',
        subtitle: 'एक प्लेटफ़ॉर्म। अनंत व्यापार संभावनाएँ।',
        metric: 'ऑल-इन-वन SaaS',
      },
    },
  },
  {
    id: 'command',
    image: heroPlatformCommand,
    alt: 'Floating dark glass analytics dashboard displaying revenue and billing trends',
    motion: 'b',
    accent: '#2DD4BF',
    copy: {
      en: {
        eyebrow: 'Unified Command · 02 / 05',
        title: 'Billing, GST, Stock & CRM Together',
        subtitle: 'Every invoice, payment, and movement synced from a single side menu.',
        metric: 'Real-Time Sync',
      },
      te: {
        eyebrow: 'ఏకీకృత కమాండ్ · 02 / 05',
        title: 'బిల్లింగ్, GST, స్టాక్ & CRM ఒకేచోట',
        subtitle: 'ప్రతి ఇన్‌వాయిస్, చెల్లింపు మరియు స్టాక్ మార్పు ఒకే సైడ్ మెనూలో.',
        metric: 'రియల్-టైమ్ సింక్',
      },
      hi: {
        eyebrow: 'एकीकृत कमांड · 02 / 05',
        title: 'बिलिंग, GST, स्टॉक और CRM एक साथ',
        subtitle: 'हर इनवॉइस, भुगतान और स्टॉक एक ही साइड मेनू में।',
        metric: 'रियल-टाइम सिंक',
      },
    },
  },
  {
    id: 'growth',
    image: introSceneGrowth,
    alt: 'Ascending translucent glass data ribbons glowing in emerald teal and violet',
    motion: 'a',
    accent: '#22C9A2',
    copy: {
      en: {
        eyebrow: 'Financial Clarity · 03 / 05',
        title: 'Honest Profit & Cashflow Velocity',
        subtitle: 'Track revenue, partial payments, refunds, and operating costs separately.',
        metric: 'Zero Double-Count',
      },
      te: {
        eyebrow: 'ఆర్థిక స్పష్టత · 03 / 05',
        title: 'లాభం & క్యాష్‌ఫ్లో స్పష్టమైన లెక్కలు',
        subtitle: 'ఆదాయం, పాక్షిక చెల్లింపులు, రీఫండ్లు మరియు ఖర్చులు విడిగా ట్రాక్ చేయండి.',
        metric: 'ఖచ్చితమైన లెక్కలు',
      },
      hi: {
        eyebrow: 'वित्तीय स्पष्टता · 03 / 05',
        title: 'सटीक लाभ और कैशफ्लो गति',
        subtitle: 'आय, आंशिक भुगतान, रिफंड और खर्च अलग-अलग ट्रैक करें।',
        metric: 'शून्य दोहरी गिनती',
      },
    },
  },
  {
    id: 'ai',
    image: moduleAiIntelligence,
    alt: 'Refracting glass prisms representing unified artificial intelligence workflows',
    motion: 'b',
    accent: '#8B5CF6',
    copy: {
      en: {
        eyebrow: 'AI Growth Suite · 04 / 05',
        title: 'Smart Insights Grounded in Your Data',
        subtitle: 'Feedback analysis, 13-section business plans, marketing copy, and live assistant.',
        metric: '4 AI Engines',
      },
      te: {
        eyebrow: 'AI గ్రోత్ సూట్ · 04 / 05',
        title: 'మీ డేటా ఆధారిత స్మార్ట్ AI విశ్లేషణ',
        subtitle: 'ఫీడ్‌బ్యాక్, బిజినెస్ ప్లాన్, మార్కెటింగ్ కాపీ & లైవ్ అసిస్టెంట్.',
        metric: '4 AI టూల్స్',
      },
      hi: {
        eyebrow: 'AI ग्रोथ सूट · 04 / 05',
        title: 'आपके डेटा पर आधारित स्मार्ट AI',
        subtitle: 'फीडबैक, बिज़नेस प्लान, मार्केटिंग कॉपी और लाइव असिस्टेंट।',
        metric: '4 AI टूल्स',
      },
    },
  },
  {
    id: 'multilingual',
    image: multilingualCommerceStudio,
    alt: 'Modern business studio operating in dark mode across multiple languages',
    motion: 'a',
    accent: '#3B82F6',
    copy: {
      en: {
        eyebrow: 'Built for Every Founder · 05 / 05',
        title: 'English · తెలుగు · हिन्दी',
        subtitle: 'Installable PWA with dark and light themes and isolated workspaces.',
        metric: 'Ready to Launch',
      },
      te: {
        eyebrow: 'ప్రతి వ్యాపారి కోసం · 05 / 05',
        title: 'English · తెలుగు · हिन्दी',
        subtitle: 'డార్క్/లైట్ థీమ్‌లు, PWA సపోర్ట్ & సురక్షిత వర్క్‌స్పేస్‌లు.',
        metric: 'లాంచ్‌కు సిద్ధం',
      },
      hi: {
        eyebrow: 'हर संस्थापक के लिए · 05 / 05',
        title: 'English · తెలుగు · हिन्दी',
        subtitle: 'डार्क/लाइट थीम, PWA सपोर्ट और सुरक्षित वर्कस्पेस।',
        metric: 'लॉन्च के लिए तैयार',
      },
    },
  },
];

const UI_TEXT: Record<
  Language,
  {
    skip: string;
    enter: string;
    watchOpening: string;
    replay: string;
    pause: string;
    play: string;
    next: string;
    prev: string;
    motionNote: string;
  }
> = {
  en: {
    skip: 'Skip Intro',
    enter: 'Enter Platform',
    watchOpening: 'Watch Opening',
    replay: 'Replay',
    pause: 'Pause',
    play: 'Play',
    next: 'Next scene',
    prev: 'Previous scene',
    motionNote: 'Premium Motion Reel',
  },
  te: {
    skip: 'స్కిప్ చేయండి',
    enter: 'ప్లాట్‌ఫామ్‌లోకి వెళ్లండి',
    watchOpening: 'ఓపెనింగ్ చూడండి',
    replay: 'మళ్లీ చూడండి',
    pause: 'ఆపండి',
    play: 'ప్లే',
    next: 'తదుపరి సీన్',
    prev: 'మునుపటి సీన్',
    motionNote: 'ప్రీమియం మోషన్ రీల్',
  },
  hi: {
    skip: 'स्किप करें',
    enter: 'प्लेटफ़ॉर्म में प्रवेश करें',
    watchOpening: 'ओपनिंग देखें',
    replay: 'दोबारा देखें',
    pause: 'रोकें',
    play: 'चलाएँ',
    next: 'अगला दृश्य',
    prev: 'पिछला दृश्य',
    motionNote: 'प्रीमियम मोशन रील',
  },
};

function PrismEmblem({ accent }: { accent: string }) {
  return (
    <div className="relative w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
      <div
        className="ov-pulse-ring absolute inset-0 rounded-2xl blur-xl"
        style={{ background: `radial-gradient(circle, ${accent}99 0%, transparent 72%)` }}
      />
      <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border border-white/25 bg-white/10 backdrop-blur-md flex items-center justify-center shadow-2xl">
        <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8" fill="none" aria-hidden="true">
          <path d="M18 4L30 28H6L18 4Z" stroke="url(#ovPrismGrad)" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M18 4V28" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="1.4" />
          <path d="M11 20L18 14L25 20" stroke="#2DD4BF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <defs>
            <linearGradient id="ovPrismGrad" x1="6" y1="4" x2="30" y2="28" gradientUnits="userSpaceOnUse">
              <stop stopColor="#A78BFA" />
              <stop offset="0.55" stopColor="#7666F5" />
              <stop offset="1" stopColor="#2DD4BF" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  );
}

interface OpeningIntroOverlayProps {
  open: boolean;
  onClose: () => void;
}

export function OpeningIntroOverlay({ open, onClose }: OpeningIntroOverlayProps) {
  const { language } = useApp();
  const [sceneIndex, setSceneIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [cycleKey, setCycleKey] = useState(0);
  const [exiting, setExiting] = useState(false);
  const closingRef = React.useRef(false);
  const closeTimerRef = React.useRef<number | null>(null);

  const ui = UI_TEXT[language];
  const scene = REEL_SCENES[sceneIndex];
  const copy = scene.copy[language];

  const triggerClose = React.useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setExiting(true);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
      closingRef.current = false;
      setExiting(false);
      closeTimerRef.current = null;
    }, 420);
  }, [onClose]);

  useEffect(() => {
    if (open) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      closingRef.current = false;
      setSceneIndex(0);
      setIsPlaying(true);
      setExiting(false);
      setCycleKey((k) => k + 1);
    }
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') triggerClose();
      if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
      if (e.key === 'ArrowRight') {
        setSceneIndex((idx) => (idx + 1 < REEL_SCENES.length ? idx + 1 : idx));
        setCycleKey((k) => k + 1);
      }
      if (e.key === 'ArrowLeft') {
        setSceneIndex((idx) => (idx > 0 ? idx - 1 : 0));
        setCycleKey((k) => k + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, triggerClose]);

  useEffect(() => {
    if (!open || !isPlaying || exiting) return;
    const timer = window.setTimeout(() => {
      if (sceneIndex + 1 < REEL_SCENES.length) {
        setSceneIndex((idx) => idx + 1);
        setCycleKey((k) => k + 1);
      } else {
        triggerClose();
      }
    }, SCENE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [open, isPlaying, exiting, sceneIndex, cycleKey, triggerClose]);

  if (!open) return null;

  const goTo = (index: number) => {
    setSceneIndex(index);
    setCycleKey((k) => k + 1);
  };

  const handleReplay = () => {
    setSceneIndex(0);
    setIsPlaying(true);
    setCycleKey((k) => k + 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="One Vision Opening Showcase"
      className={`fixed inset-0 z-[100] bg-[#060810] text-[#F5F6FA] overflow-hidden select-none transition-opacity duration-500 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Crossfading Ken Burns Cinema Backdrop */}
      {REEL_SCENES.map((item, idx) => {
        const active = idx === sceneIndex;
        return (
          <div
            key={item.id}
            className={`absolute inset-0 transition-opacity duration-1000 ${
              active ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            <img
              key={active ? `${item.id}-${cycleKey}` : item.id}
              src={item.image}
              alt={item.alt}
              className={`w-full h-full object-cover ${
                active ? (item.motion === 'a' ? 'ov-ken-burns-a' : 'ov-ken-burns-b') : ''
              }`}
              style={{ animationPlayState: isPlaying ? 'running' : 'paused' }}
              referrerPolicy="no-referrer"
            />
          </div>
        );
      })}

      {/* Ambient Atmospheric Layers & Diagonal Light Sweep */}
      <div className="absolute inset-0 z-20 pointer-events-none">
        <div
          className="ov-float-slow absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full blur-[110px] opacity-40"
          style={{ backgroundColor: scene.accent }}
        />
        <div className="ov-float-slow absolute -bottom-28 -right-20 w-[440px] h-[440px] rounded-full blur-[120px] opacity-30 bg-[#2DD4BF]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#060810]/95 via-[#060810]/38 to-[#060810]/65" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#060810]/85 via-transparent to-[#060810]/45" />
        <div className="ov-light-sweep absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      </div>

      {/* Top Segmented Timeline Bar + Skip Control */}
      <div className="absolute top-0 inset-x-0 z-30 p-5 sm:p-7 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          {REEL_SCENES.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => goTo(idx)}
              aria-label={`Go to scene ${idx + 1}`}
              className="group relative flex-1 h-1.5 rounded-full bg-white/20 overflow-hidden cursor-pointer"
            >
              {idx < sceneIndex && <span className="absolute inset-0 bg-white rounded-full" />}
              {idx === sceneIndex && (
                <span
                  key={`prog-${cycleKey}-${sceneIndex}`}
                  className="ov-progress-fill absolute inset-0 rounded-full"
                  style={{
                    backgroundColor: '#FFFFFF',
                    animationDuration: `${SCENE_DURATION_MS}ms`,
                    animationPlayState: isPlaying ? 'running' : 'paused',
                  }}
                />
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2 text-xs font-medium tracking-[0.08em] uppercase text-white/80">
            <Sparkles className="w-3.5 h-3.5 text-[#2DD4BF]" />
            <span>{ui.motionNote}</span>
          </div>

          <button
            type="button"
            onClick={triggerClose}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/12 hover:bg-white/22 backdrop-blur-md border border-white/20 text-xs sm:text-sm font-medium text-white transition-colors"
          >
            <span>{ui.skip}</span>
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Prism Mark & Kinetic Typography */}
      <div className="relative z-30 h-full max-w-[1200px] mx-auto px-6 sm:px-10 flex flex-col justify-end pb-24 sm:pb-28">
        <div key={`copy-${scene.id}-${cycleKey}`} className="max-w-3xl">
          <div className="ov-kinetic-in mb-5" style={{ animationDelay: '40ms' }}>
            <PrismEmblem accent={scene.accent} />
          </div>
          <p
            className="ov-kinetic-in text-xs sm:text-sm font-medium tracking-[0.14em] uppercase"
            style={{ color: scene.accent === '#7666F5' ? '#C4B5FD' : '#5EEAD4', animationDelay: '110ms' }}
          >
            {copy.eyebrow}
          </p>
          <h2
            className="ov-kinetic-in mt-3 font-display font-bold tracking-[-0.03em] leading-[1.06] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.45)]"
            style={{ fontSize: 'clamp(2.1rem, 5.2vw, 4.25rem)', animationDelay: '180ms' }}
          >
            {copy.title}
          </h2>
          <p
            className="ov-kinetic-in mt-4 text-base sm:text-xl text-white/80 max-w-2xl leading-relaxed"
            style={{ animationDelay: '260ms' }}
          >
            {copy.subtitle}
          </p>
        </div>
      </div>

      {/* Bottom Transport Dock */}
      <div className="absolute bottom-0 inset-x-0 z-30 px-6 sm:px-10 pb-6 sm:pb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goTo(sceneIndex > 0 ? sceneIndex - 1 : REEL_SCENES.length - 1)}
            aria-label={ui.prev}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? ui.pause : ui.play}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/12 hover:bg-white/22 border border-white/20 backdrop-blur-md text-xs sm:text-sm font-medium transition-colors"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{isPlaying ? ui.pause : ui.play}</span>
          </button>
          <button
            type="button"
            onClick={() => goTo((sceneIndex + 1) % REEL_SCENES.length)}
            aria-label={ui.next}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleReplay}
            aria-label={ui.replay}
            className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-block font-mono text-xs text-white/75 tracking-wide">
            {copy.metric}
          </span>
          <button
            type="button"
            onClick={triggerClose}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#7666F5] hover:bg-[#6755F0] text-white text-sm font-semibold shadow-lg shadow-[#7666F5]/30 transition-colors"
          >
            <span>{ui.enter}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
