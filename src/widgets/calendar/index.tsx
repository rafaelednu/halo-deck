import { useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { es } from 'date-fns/locale/es';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { hexToRgba } from '../../core/theme.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

const WEEKDAYS_MON_FULL = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAYS_SUN_FULL = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const WEEKDAYS_MON_COMPACT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const WEEKDAYS_SUN_COMPACT = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

function CalendarWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(new Date()));
  const [todayTick, setTodayTick] = useState(() => new Date());

  const weekStartsOnMonday =
    instance.settings.weekStartsOnMonday !== undefined
      ? instance.settings.weekStartsOnMonday !== false
      : instance.settings.weekStartsOn !== '0';
  const showHeaderControls = instance.settings.showHeaderControls !== false;
  const compact = resolvedTheme.visibility.compactMode;

  useEffect(() => {
    const id = setInterval(() => {
      const now = new Date();
      setTodayTick((prev) => (isSameDay(prev, now) ? prev : now));
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  const weekStartsOn = weekStartsOnMonday ? 1 : 0;

  const days = useMemo(() => {
    const monthStart = startOfMonth(viewMonth);
    const monthEnd = endOfMonth(viewMonth);
    const gridStart = startOfWeek(monthStart, { weekStartsOn });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn });
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [viewMonth, weekStartsOn]);

  const weekDayLabels = compact
    ? weekStartsOnMonday
      ? WEEKDAYS_MON_COMPACT
      : WEEKDAYS_SUN_COMPACT
    : weekStartsOnMonday
    ? WEEKDAYS_MON_FULL
    : WEEKDAYS_SUN_FULL;

  const rawMonthTitle = format(viewMonth, 'MMMM yyyy', { locale: es });
  const monthTitle = rawMonthTitle.charAt(0).toUpperCase() + rawMonthTitle.slice(1);
  const isCurrentMonth = isSameMonth(viewMonth, todayTick);
  const weekRowCount = Math.ceil(days.length / 7);

  return (
    <div className="flex h-full w-full min-h-0 flex-col gap-1.5">
      {/* Cabecera de mes y controles */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span
          className={`${compact ? 'text-[0.88em]' : 'text-[0.98em]'} truncate font-semibold tracking-tight`}
          style={{ color: resolvedTheme.textColor }}
        >
          {monthTitle}
        </span>

        {showHeaderControls ? (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setViewMonth(startOfMonth(new Date()))}
              className="halo-no-drag rounded-md px-2 py-0.5 text-[0.72em] font-medium transition hover:opacity-90"
              style={{
                backgroundColor: isCurrentMonth
                  ? 'rgba(255, 255, 255, 0.06)'
                  : hexToRgba(resolvedTheme.accentColor, 0.16),
                color: isCurrentMonth ? resolvedTheme.mutedColor : resolvedTheme.accentColor,
              }}
              title="Volver al mes actual"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => setViewMonth((prev) => subMonths(prev, 1))}
              className="halo-no-drag rounded-md p-1 transition hover:bg-white/10"
              style={{ color: resolvedTheme.mutedColor }}
              title="Mes anterior"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMonth((prev) => addMonths(prev, 1))}
              className="halo-no-drag rounded-md p-1 transition hover:bg-white/10"
              style={{ color: resolvedTheme.mutedColor }}
              title="Mes siguiente"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Nombres de los días */}
      <div className="grid shrink-0 grid-cols-7 gap-0.5 text-center">
        {weekDayLabels.map((label) => (
          <div
            key={label}
            className="py-0.5 text-[0.68em] font-semibold uppercase tracking-wider"
            style={{ color: resolvedTheme.mutedColor }}
          >
            {label}
          </div>
        ))}
      </div>

      {/* Cuadrícula de días */}
      <div
        className="grid min-h-0 flex-1 grid-cols-7 gap-0.5"
        style={{ gridTemplateRows: `repeat(${weekRowCount}, minmax(0, 1fr))` }}
      >
        {days.map((day) => {
          const inMonth = isSameMonth(day, viewMonth);
          const today = isToday(day);
          const dayNumber = format(day, 'd');

          return (
            <div
              key={day.toISOString()}
              className="flex items-center justify-center rounded-lg text-[0.78em] tabular-nums transition-colors"
              style={{
                backgroundColor: today ? resolvedTheme.accentColor : 'transparent',
                color: today
                  ? '#090D16'
                  : inMonth
                  ? resolvedTheme.textColor
                  : hexToRgba(resolvedTheme.mutedColor, 0.35),
                fontWeight: today ? 700 : inMonth ? 500 : 400,
                boxShadow: today
                  ? `0 0 12px ${hexToRgba(resolvedTheme.accentColor, 0.35)}`
                  : undefined,
              }}
              aria-current={today ? 'date' : undefined}
            >
              {dayNumber}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const calendarDefinition: WidgetDefinition = {
  id: 'calendar',
  name: 'Calendario',
  description: 'Vista mensual en español con navegación rápida y resaltado del día actual',
  icon: 'CalendarDays',
  category: 'productividad',
  defaultSize: { w: 6, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 12, h: 8 },
  settingsSchema: [
    {
      key: 'weekStartsOnMonday',
      label: 'La semana comienza el lunes',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'showHeaderControls',
      label: 'Mostrar controles de navegación',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  component: CalendarWidget,
};

export default calendarDefinition;
