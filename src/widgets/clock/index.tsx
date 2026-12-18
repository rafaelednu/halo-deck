import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale/es';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

function ClockWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const [now, setNow] = useState(() => new Date());

  const use24h = instance.settings.use24h !== false;
  const showSeconds = instance.settings.showSeconds !== false;
  const showDate = instance.settings.showDate !== false;
  const greeting =
    typeof instance.settings.greeting === 'string' ? instance.settings.greeting.trim() : '';

  useEffect(() => {
    const intervalMs = showSeconds ? 1000 : 15000;
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [showSeconds]);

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

  return (
    <div
      className="flex h-full w-full flex-col items-start justify-center"
      aria-label={format(now, timePattern, { locale: es })}
    >
      {greeting ? (
        <div
          className="mb-1 text-[0.78em] font-medium tracking-wide"
          style={{ color: resolvedTheme.accentColor }}
        >
          {greeting}
        </div>
      ) : null}

      <div className="flex items-baseline gap-1 font-semibold leading-none tracking-tight tabular-nums">
        <span
          className={compact ? 'text-[2.1em]' : 'text-[2.7em]'}
          style={{ color: resolvedTheme.textColor }}
        >
          {mainTime}
        </span>
        {secondsPart ? (
          <span
            className={compact ? 'text-[1.15em]' : 'text-[1.4em]'}
            style={{ color: resolvedTheme.accentColor }}
          >
            {secondsPart}
          </span>
        ) : null}
        {periodPart ? (
          <span
            className="ml-1 text-[0.85em] font-medium uppercase"
            style={{ color: resolvedTheme.mutedColor }}
          >
            {periodPart.trim()}
          </span>
        ) : null}
      </div>

      {showDate ? (
        <div
          className={`${compact ? 'mt-1 text-[0.8em]' : 'mt-2 text-[0.92em]'} font-medium`}
          style={{ color: resolvedTheme.mutedColor }}
        >
          {capitalizedDate}
        </div>
      ) : null}
    </div>
  );
}

const clockDefinition: WidgetDefinition = {
  id: 'clock',
  name: 'Reloj',
  description: 'Hora y fecha en español con formato 12/24h y segundos configurables',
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
