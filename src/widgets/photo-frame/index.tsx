import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const FALLBACK_SLIDES: string[] = [
  svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675">
      <defs>
        <linearGradient id="sky1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#061224"/>
          <stop offset="55%" stop-color="#0f2942"/>
          <stop offset="100%" stop-color="#0b1320"/>
        </linearGradient>
        <linearGradient id="aurora" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#22d3ee" stop-opacity="0"/>
          <stop offset="45%" stop-color="#38bdf8" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#a78bfa" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="675" fill="url(#sky1)"/>
      <path d="M0 240 Q320 130 620 220 T1200 170 L1200 320 Q850 260 540 310 T0 290 Z" fill="url(#aurora)"/>
      <circle cx="940" cy="145" r="44" fill="#bae6fd" fill-opacity="0.22"/>
      <path d="M0 510 L210 350 L430 475 L690 305 L950 465 L1200 340 L1200 675 L0 675 Z" fill="#0b1b2b"/>
      <path d="M0 570 L280 440 L560 555 L860 410 L1200 540 L1200 675 L0 675 Z" fill="#060d16"/>
    </svg>
  `),
  svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675">
      <defs>
        <linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#130d24"/>
          <stop offset="60%" stop-color="#1f1b42"/>
          <stop offset="100%" stop-color="#090c14"/>
        </linearGradient>
        <radialGradient id="sun2" cx="50%" cy="55%" r="36%">
          <stop offset="0%" stop-color="#f472b6" stop-opacity="0.55"/>
          <stop offset="60%" stop-color="#6366f1" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1200" height="675" fill="url(#sky2)"/>
      <rect width="1200" height="675" fill="url(#sun2)"/>
      <circle cx="600" cy="360" r="120" fill="#f472b6" fill-opacity="0.24"/>
      <path d="M0 470 L320 390 L590 480 L900 365 L1200 455 L1200 675 L0 675 Z" fill="#0c0f1d"/>
      <path d="M0 560 Q400 500 800 560 T1200 535 L1200 675 L0 675 Z" fill="#05070e"/>
    </svg>
  `),
  svgToDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675">
      <defs>
        <linearGradient id="sky3" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#041c1b"/>
          <stop offset="55%" stop-color="#0c3438"/>
          <stop offset="100%" stop-color="#071019"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="675" fill="url(#sky3)"/>
      <circle cx="240" cy="180" r="190" fill="#2dd4bf" fill-opacity="0.1"/>
      <circle cx="980" cy="210" r="240" fill="#38bdf8" fill-opacity="0.09"/>
      <path d="M0 485 Q260 360 540 460 T1200 420 L1200 675 L0 675 Z" fill="#071a22"/>
      <path d="M0 565 Q360 495 720 560 T1200 530 L1200 675 L0 675 Z" fill="#040c12"/>
    </svg>
  `),
];

const DEFAULT_IMAGE_URLS = [
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1400&q=80',
  'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1400&q=80',
  'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1400&q=80',
  'https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&w=1400&q=80',
].join(', ');

function parseImageUrls(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/\r?\n|,\s*(?=https?:\/\/|data:image\/|\/)/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function PhotoFrameWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const rawUrls = instance.settings.imageUrls ?? DEFAULT_IMAGE_URLS;
  const rawInterval = Number(instance.settings.intervalSeconds);
  const intervalSeconds = Number.isFinite(rawInterval)
    ? Math.max(2, Math.min(300, rawInterval))
    : 10;
  const fitMode = instance.settings.fitMode === 'contain' ? 'contain' : 'cover';
  const showControls = instance.settings.showControls !== false;

  const configuredSlides = useMemo(() => {
    const parsed = parseImageUrls(rawUrls);
    return parsed.length > 0 ? parsed : FALLBACK_SLIDES;
  }, [rawUrls]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  const safeIndex = configuredSlides.length > 0 ? activeIndex % configuredSlides.length : 0;

  useEffect(() => {
    if (paused || configuredSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % configuredSlides.length);
    }, intervalSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [paused, configuredSlides.length, intervalSeconds]);

  const goPrev = () => {
    setActiveIndex(
      (prev) => (prev - 1 + configuredSlides.length) % configuredSlides.length
    );
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % configuredSlides.length);
  };

  const compact = resolvedTheme.visibility.compactMode;

  return (
    <div className="group/frame relative flex h-full w-full min-h-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-black/35">
      {configuredSlides.map((url, idx) => {
        const isFailed = Boolean(failedUrls[url]);
        const resolvedSrc = isFailed
          ? FALLBACK_SLIDES[idx % FALLBACK_SLIDES.length]
          : url;
        const isActive = idx === safeIndex;

        return (
          <img
            key={`${idx}-${url}`}
            src={resolvedSrc}
            alt={`Diapositiva ${idx + 1}`}
            loading="lazy"
            onError={() => {
              if (!isFailed) {
                setFailedUrls((prev) => ({ ...prev, [url]: true }));
              }
            }}
            className={`absolute inset-0 h-full w-full transition-opacity duration-700 ease-in-out ${
              fitMode === 'contain' ? 'object-contain' : 'object-cover'
            } ${isActive ? 'z-10 opacity-100' : 'pointer-events-none z-0 opacity-0'}`}
          />
        );
      })}

      {/* Subtle bottom gradient for control legibility */}
      {showControls ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-14 bg-gradient-to-t from-black/65 via-black/25 to-transparent" />
      ) : null}

      {/* Controls Overlay */}
      {showControls ? (
        <div
          className={`halo-no-drag absolute inset-x-2 z-30 flex items-center justify-between gap-2 ${
            compact ? 'bottom-1.5' : 'bottom-2'
          }`}
        >
          <div className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/75 px-1.5 py-1 backdrop-blur-md">
            <button
              type="button"
              onClick={goPrev}
              className="flex h-6 w-6 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/15 active:scale-95"
              title="Imagen anterior"
              aria-label="Imagen anterior"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="flex h-6 w-6 items-center justify-center rounded-full transition hover:bg-white/15 active:scale-95"
              style={{ color: resolvedTheme.accentColor }}
              title={paused ? 'Reanudar pase' : 'Pausar pase'}
              aria-label={paused ? 'Reanudar pase' : 'Pausar pase'}
            >
              {paused ? (
                <Play className="h-3 w-3 translate-x-[0.5px] fill-current" />
              ) : (
                <Pause className="h-3 w-3 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={goNext}
              className="flex h-6 w-6 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/15 active:scale-95"
              title="Siguiente imagen"
              aria-label="Siguiente imagen"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/75 px-2.5 py-1 text-[0.7em] font-medium tabular-nums text-slate-200 backdrop-blur-md">
            {configuredSlides.length <= 6 ? (
              <div className="flex items-center gap-1">
                {configuredSlides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Ir a imagen ${idx + 1}`}
                    className="h-1.5 rounded-full transition-all"
                    style={{
                      width: idx === safeIndex ? '12px' : '6px',
                      backgroundColor:
                        idx === safeIndex
                          ? resolvedTheme.accentColor
                          : 'rgba(255,255,255,0.35)',
                    }}
                  />
                ))}
              </div>
            ) : (
              <span>
                {safeIndex + 1} / {configuredSlides.length}
              </span>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const photoFrameDefinition: WidgetDefinition = {
  id: 'photo-frame',
  name: 'Marco de Fotos',
  description: 'Presentación de imágenes con transición suave y respaldo sin conexión',
  icon: 'Image',
  category: 'multimedia',
  defaultSize: { w: 6, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'imageUrls',
      label: 'URLs de imágenes',
      type: 'text',
      defaultValue: DEFAULT_IMAGE_URLS,
      placeholder: 'https://..., https://...',
      description: 'URLs separadas por coma o salto de línea',
    },
    {
      key: 'intervalSeconds',
      label: 'Intervalo (segundos)',
      type: 'number',
      defaultValue: 10,
      min: 2,
      max: 300,
      step: 1,
    },
    {
      key: 'fitMode',
      label: 'Ajuste de imagen',
      type: 'select',
      defaultValue: 'cover',
      options: [
        { label: 'Cubrir (cover)', value: 'cover' },
        { label: 'Contener (contain)', value: 'contain' },
      ],
    },
    {
      key: 'showControls',
      label: 'Mostrar controles',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  component: PhotoFrameWidget,
};

export default photoFrameDefinition;
