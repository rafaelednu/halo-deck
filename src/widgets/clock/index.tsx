import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale/es';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

function ClockWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const [now, setNow] = useState(() => new Date());
  const [boxSize, setBoxSize] = useState({ width: 0, height: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const use24h = instance.settings.use24h !== false;
  const showSeconds = instance.settings.showSeconds !== false;
  const showDate = instance.settings.showDate !== false;
  const greeting =
    typeof instance.settings.greeting === 'string' ? instance.settings.greeting.trim() : '';
  const align =
    instance.settings.align === 'left' || instance.settings.align === 'right'
      ? instance.settings.align
      : 'center';

  useEffect(() => {
    const intervalMs = showSeconds ? 1000 : 15000;
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [showSeconds]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setBoxSize({ width: rect.width, height: rect.height });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const timePattern = use24h
    ? showSeconds
      ? 'HH:mm:ss'
      : 'HH:mm'
    : showSeconds
    ? 'hh:mm:ss a'
    : 'hh:mm a';

  const mainTime = format(now, use24h ? 'HH:mm' : 'hh:mm', { locale: es });
  const secondsPart = showSeconds ? format(now, ':ss', { locale: es }) : '';
  const periodPart = !use24h ? format(now, ' a', { locale: es }) : '';
  const fullDate = format(now, "EEEE, d 'de' MMMM", { locale: es });
  const capitalizedDate = fullDate.charAt(0).toUpperCase() + fullDate.slice(1);
  const compact = resolvedTheme.visibility.compactMode;

  const widthDivisor = showSeconds ? (use24h ? 5.1 : 6.0) : use24h ? 3.5 : 4.5;
  const heightFactor = showDate ? (greeting ? 0.36 : 0.44) : greeting ? 0.5 : 0.62;
  const hasMeasure = boxSize.width > 0 && boxSize.height > 0;
  const basePx = hasMeasure
    ? Math.max(24, Math.min(180, Math.min(boxSize.width / widthDivisor, boxSize.height * heightFactor)))
    : compact
    ? 32
    : 42;
  const timePx = Math.round(basePx * resolvedTheme.fontSizeScale * 10) / 10;
  const metaPx = Math.max(11, Math.min(28, Math.round(timePx * 0.23)));

  const alignClass =
    align === 'left'
      ? 'items-start text-left'
      : align === 'right'
      ? 'items-end text-right'
      : 'items-center text-center';

  return (
    <div
      ref={containerRef}
      className={`flex h-full w-full flex-col justify-center overflow-hidden ${alignClass}`}
      aria-label={format(now, timePattern, { locale: es })}
    >
      {greeting ? (
        <div
          className="mb-1.5 font-semibold uppercase tracking-[0.16em]"
          style={{
            color: resolvedTheme.accentColor,
            fontSize: `${Math.max(10, Math.round(metaPx * 0.88))}px`,
          }}
        >
          {greeting}
        </div>
      ) : null}

      <div
        className="flex items-baseline gap-1 font-bold leading-none tracking-tight tabular-nums"
        style={{ fontSize: `${timePx}px` }}
      >
        <span style={{ color: resolvedTheme.textColor }}>{mainTime}</span>
        {secondsPart ? (
          <span
            className="text-[0.46em] font-semibold"
            style={{ color: resolvedTheme.accentColor }}
          >
            {secondsPart}
          </span>
        ) : null}
        {periodPart ? (
          <span
            className="ml-1 text-[0.28em] font-semibold uppercase tracking-wider"
            style={{ color: resolvedTheme.mutedColor }}
          >
            {periodPart.trim()}
          </span>
        ) : null}
      </div>

      {showDate ? (
        <div className={`flex flex-col ${alignClass}`} style={{ marginTop: `${Math.max(6, Math.round(timePx * 0.14))}px` }}>
          <div
            className="mb-1.5 h-[2px] w-10 rounded-full opacity-70"
            style={{ backgroundColor: resolvedTheme.accentColor }}
          />
          <div
            className="font-medium leading-tight"
            style={{
              color: resolvedTheme.mutedColor,
              fontSize: `${metaPx}px`,
            }}
          >
            {capitalizedDate}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const clockDefinition: WidgetDefinition = {
  id: 'clock',
  name: 'Reloj',
  description: 'Hora y fecha en español escalable dinámicamente con formato 12/24h y alineación',
  icon: 'Clock',
  category: 'utilidades',
  defaultSize: { w: 6, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 12, h: 8 },
  settingsSchema: [
    {
      key: 'use24h',
      label: 'Formato 24 horas',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'showSeconds',
      label: 'Mostrar segundos',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'showDate',
      label: 'Mostrar fecha en español',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'align',
      label: 'Alineación',
      type: 'select',
      defaultValue: 'center',
      options: [
        { label: 'Centrado', value: 'center' },
        { label: 'Izquierda', value: 'left' },
        { label: 'Derecha', value: 'right' },
      ],
    },
    {
      key: 'greeting',
      label: 'Subtítulo opcional',
      type: 'text',
      defaultValue: '',
      placeholder: 'Ej. Estación Principal',
    },
  ],
  component: ClockWidget,
};

export default clockDefinition;
