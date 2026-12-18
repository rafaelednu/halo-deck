import { useCallback, useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale/es';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  RefreshCw,
  Sun,
  WifiOff,
  Wind,
} from 'lucide-react';
import { platform } from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type { WidgetComponentProps, WidgetDefinition } from '../../core/types.ts';

type TempUnit = 'C' | 'F';

interface WeatherCurrent {
  temperatureC: number;
  apparentTemperatureC: number;
  humidity: number;
  windSpeedKmh: number;
  weatherCode: number;
  isDay: boolean;
}

interface WeatherDailyItem {
  date: string;
  weatherCode: number;
  maxC: number;
  minC: number;
}

interface CachedWeatherData {
  cityQuery: string;
  locationLabel: string;
  fetchedAt: number;
  current: WeatherCurrent;
  daily: WeatherDailyItem[];
}

interface GeocodingResponse {
  results?: Array<{
    name: string;
    country?: string;
    admin1?: string;
    latitude: number;
    longitude: number;
  }>;
}

interface ForecastResponse {
  current?: {
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    weather_code: number;
    wind_speed_10m: number;
    is_day?: number;
  };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
}

function normalizeUnit(raw: unknown): TempUnit {
  if (raw === 'F' || raw === 'fahrenheit') return 'F';
  return 'C';
}

function formatTemp(celsius: number, unit: TempUnit): string {
  const value = unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
  return `${Math.round(value)}°`;
}

function getWeatherMeta(code: number, isDay = true) {
  if (code === 0) {
    return {
      label: isDay ? 'Despejado' : 'Noche despejada',
      Icon: isDay ? Sun : Moon,
      tint: isDay ? '#FBBF24' : '#93C5FD',
    };
  }
  if (code === 1) {
    return {
      label: 'Mayormente despejado',
      Icon: isDay ? CloudSun : Moon,
      tint: isDay ? '#FCD34D' : '#93C5FD',
    };
  }
  if (code === 2) {
    return {
      label: 'Parcialmente nublado',
      Icon: CloudSun,
      tint: '#FBBF24',
    };
  }
  if (code === 3) {
    return {
      label: 'Nublado',
      Icon: Cloud,
      tint: '#94A3B8',
    };
  }
  if (code === 45 || code === 48) {
    return {
      label: 'Niebla',
      Icon: CloudFog,
      tint: '#CBD5E1',
    };
  }
  if ([51, 53, 55, 56, 57].includes(code)) {
    return {
      label: 'Llovizna',
      Icon: CloudDrizzle,
      tint: '#38BDF8',
    };
  }
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return {
      label: code >= 65 || code === 82 ? 'Lluvia fuerte' : 'Lluvia',
      Icon: CloudRain,
      tint: '#38BDF8',
    };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return {
      label: 'Nieve',
      Icon: CloudSnow,
      tint: '#E0F2FE',
    };
  }
  if ([95, 96, 99].includes(code)) {
    return {
      label: 'Tormenta eléctrica',
      Icon: CloudLightning,
      tint: '#A78BFA',
    };
  }
  return {
    label: 'Variable',
    Icon: CloudSun,
    tint: '#94A3B8',
  };
}

function readWeatherCache(cacheKey: string): CachedWeatherData | null {
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Partial<CachedWeatherData>;
    if (!candidate.current || !Array.isArray(candidate.daily)) return null;
    return candidate as CachedWeatherData;
  } catch {
    return null;
  }
}

function writeWeatherCache(cacheKey: string, data: CachedWeatherData): void {
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(data));
  } catch {
    // Ignorar errores de cuota de almacenamiento
  }
}

function WeatherWidget({ instance, resolvedTheme }: WidgetComponentProps) {
  const city =
    typeof instance.settings.city === 'string' && instance.settings.city.trim().length > 0
      ? instance.settings.city.trim()
      : 'Caracas';
  const unit = normalizeUnit(instance.settings.unit);
  const rawRefresh = Number(instance.settings.refreshMinutes);
  const refreshMinutes =
    Number.isFinite(rawRefresh) && rawRefresh >= 5 ? Math.min(120, rawRefresh) : 15;

  const cacheKey = `halo-weather-${instance.instanceId}`;

  const [data, setData] = useState<CachedWeatherData | null>(() => readWeatherCache(cacheKey));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);

  const fetchWeather = useCallback(
    async (force = false) => {
      const cached = readWeatherCache(cacheKey);
      const maxAgeMs = refreshMinutes * 60 * 1000;
      if (
        !force &&
        cached &&
        cached.cityQuery.toLowerCase() === city.toLowerCase() &&
        Date.now() - cached.fetchedAt < maxAgeMs
      ) {
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          city
        )}&count=1&language=es&format=json`;
        const geoRes = await platform.httpFetch(geoUrl);
        if (!geoRes.ok) {
          throw new Error(`Error de geocodificación (${geoRes.status})`);
        }
        const geoJson = (await geoRes.json()) as GeocodingResponse;
        const place = geoJson.results?.[0];
        if (!place) {
          throw new Error(`Ciudad no encontrada: "${city}"`);
        }

        const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4`;
        const forecastRes = await platform.httpFetch(forecastUrl);
        if (!forecastRes.ok) {
          throw new Error(`Error al consultar el pronóstico (${forecastRes.status})`);
        }
        const forecastJson = (await forecastRes.json()) as ForecastResponse;
        const curr = forecastJson.current;
        const dailyRaw = forecastJson.daily;

        if (!curr || !dailyRaw || !Array.isArray(dailyRaw.time)) {
          throw new Error('Respuesta meteorológica incompleta');
        }

        const daily: WeatherDailyItem[] = dailyRaw.time.slice(1, 4).map((dateStr, idx) => {
          const offset = idx + 1;
          return {
            date: dateStr,
            weatherCode: dailyRaw.weather_code?.[offset] ?? curr.weather_code,
            maxC: dailyRaw.temperature_2m_max?.[offset] ?? curr.temperature_2m,
            minC: dailyRaw.temperature_2m_min?.[offset] ?? curr.temperature_2m,
          };
        });

        const locationParts = [place.name, place.country].filter(Boolean);
        const nextData: CachedWeatherData = {
          cityQuery: city,
          locationLabel: locationParts.join(', '),
          fetchedAt: Date.now(),
          current: {
            temperatureC: curr.temperature_2m,
            apparentTemperatureC: curr.apparent_temperature,
            humidity: curr.relative_humidity_2m,
            windSpeedKmh: curr.wind_speed_10m,
            weatherCode: curr.weather_code,
            isDay: curr.is_day !== 0,
          },
          daily,
        };

        writeWeatherCache(cacheKey, nextData);
        setData(nextData);
        setIsOfflineFallback(false);
        setError(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Sin conexión con Open-Meteo';
        const fallback = readWeatherCache(cacheKey);
        if (fallback) {
          setData(fallback);
          setIsOfflineFallback(true);
          setError(null);
        } else {
          setError(message);
        }
      } finally {
        setLoading(false);
      }
    },
    [cacheKey, city, refreshMinutes]
  );

  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void fetchWeather(false);
    }, 0);
    const id = setInterval(() => {
      void fetchWeather(true);
    }, refreshMinutes * 60 * 1000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(id);
    };
  }, [fetchWeather, refreshMinutes]);

  const compact = resolvedTheme.visibility.compactMode;

  const meta = data ? getWeatherMeta(data.current.weatherCode, data.current.isDay) : null;

  if (!data && loading) {
    return (
      <div className="flex h-full w-full min-h-0 flex-col items-center justify-center gap-2">
        <RefreshCw
          className="h-5 w-5 animate-spin"
          style={{ color: resolvedTheme.accentColor }}
        />
        <span className="text-[0.82em]" style={{ color: resolvedTheme.mutedColor }}>
          Consultando clima para {city}…
        </span>
      </div>
    );
  }

  if (!data && error) {
    return (
      <div className="flex h-full w-full min-h-0 flex-col items-center justify-center gap-2 text-center">
        <WifiOff className="h-5 w-5 text-rose-400" />
        <span className="text-[0.82em] font-medium" style={{ color: resolvedTheme.textColor }}>
          No se pudo obtener el clima
        </span>
        <span className="max-w-full truncate text-[0.74em]" style={{ color: resolvedTheme.mutedColor }}>
          {error}
        </span>
        <button
          type="button"
          onClick={() => void fetchWeather(true)}
          className="halo-no-drag mt-1 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[0.76em] font-medium transition hover:opacity-90"
          style={{
            backgroundColor: hexToRgba(resolvedTheme.accentColor, 0.16),
            color: resolvedTheme.accentColor,
          }}
        >
          <RefreshCw className="h-3 w-3" />
          Reintentar
        </button>
      </div>
    );
  }

  if (!data || !meta) return null;

  const CurrentIcon = meta.Icon;

  return (
    <div className="flex h-full w-full min-h-0 flex-col justify-between gap-2">
      {/* Cabecera: ubicación y estado */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <MapPin
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: resolvedTheme.accentColor }}
          />
          <span
            className="truncate text-[0.82em] font-medium"
            style={{ color: resolvedTheme.textColor }}
            title={data.locationLabel}
          >
            {data.locationLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isOfflineFallback ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[0.68em] font-medium"
              style={{
                backgroundColor: hexToRgba('#F59E0B', 0.16),
                color: '#FBBF24',
              }}
              title="Mostrando último pronóstico guardado en caché"
            >
              <WifiOff className="h-2.5 w-2.5" />
              Caché
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void fetchWeather(true)}
            disabled={loading}
            className="halo-no-drag rounded-md p-1 transition hover:bg-white/10 disabled:opacity-50"
            style={{ color: resolvedTheme.mutedColor }}
            title="Actualizar clima ahora"
            aria-label="Actualizar clima"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Bloque principal: temperatura, condición y métricas */}
      <div className="flex min-h-0 flex-1 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex shrink-0 items-center justify-center rounded-xl p-2"
            style={{ backgroundColor: hexToRgba(meta.tint, 0.14) }}
          >
            <CurrentIcon
              className={compact ? 'h-6 w-6' : 'h-8 w-8'}
              style={{ color: meta.tint }}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-baseline gap-1 leading-none">
              <span
                className={`${compact ? 'text-[1.85em]' : 'text-[2.25em]'} font-semibold tracking-tight tabular-nums`}
                style={{ color: resolvedTheme.textColor }}
              >
                {formatTemp(data.current.temperatureC, unit)}
              </span>
              <span className="text-[0.85em] font-medium" style={{ color: resolvedTheme.mutedColor }}>
                {unit}
              </span>
            </div>
            <div
              className="mt-1 truncate text-[0.8em] font-medium"
              style={{ color: resolvedTheme.mutedColor }}
            >
              {meta.label}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1 text-[0.76em] tabular-nums">
          <div className="flex items-center gap-1" style={{ color: resolvedTheme.textColor }}>
            <Droplets className="h-3.5 w-3.5" style={{ color: resolvedTheme.accentColor }} />
            <span>{Math.round(data.current.humidity)}%</span>
          </div>
          <div className="flex items-center gap-1" style={{ color: resolvedTheme.mutedColor }}>
            <Wind className="h-3.5 w-3.5" />
            <span>{Math.round(data.current.windSpeedKmh)} km/h</span>
          </div>
          {!compact ? (
            <div className="text-[0.9em]" style={{ color: resolvedTheme.mutedColor }}>
              Sens. {formatTemp(data.current.apparentTemperatureC, unit)}
            </div>
          ) : null}
        </div>
      </div>

      {/* Pronóstico de 3 días (oculto en compactMode) */}
      {!compact && data.daily.length > 0 ? (
        <div className="grid shrink-0 grid-cols-3 gap-1.5 border-t border-white/10 pt-2">
          {data.daily.map((day) => {
            const dayMeta = getWeatherMeta(day.weatherCode, true);
            const DayIcon = dayMeta.Icon;
            const dayLabel = format(parseISO(day.date), 'EEE', { locale: es }).replace('.', '');
            const capitalizedDay = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);
            return (
              <div
                key={day.date}
                className="flex items-center justify-between gap-1 rounded-lg px-2 py-1"
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.04)' }}
                title={`${capitalizedDay}: ${dayMeta.label}`}
              >
                <span className="text-[0.74em] font-medium" style={{ color: resolvedTheme.mutedColor }}>
                  {capitalizedDay}
                </span>
                <DayIcon className="h-3.5 w-3.5 shrink-0" style={{ color: dayMeta.tint }} />
                <span
                  className="text-[0.74em] font-medium tabular-nums"
                  style={{ color: resolvedTheme.textColor }}
                >
                  {formatTemp(day.maxC, unit)}
                  <span style={{ color: resolvedTheme.mutedColor }}>
                    /{formatTemp(day.minC, unit)}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

const weatherDefinition: WidgetDefinition = {
  id: 'weather',
  name: 'Clima',
  description: 'Temperatura actual, humedad, viento y pronóstico de 3 días vía Open-Meteo',
  icon: 'CloudSun',
  category: 'utilidades',
  defaultSize: { w: 6, h: 4 },
  minSize: { w: 4, h: 3 },
  maxSize: { w: 12, h: 8 },
  settingsSchema: [
    {
      key: 'city',
      label: 'Ciudad',
      type: 'text',
      defaultValue: 'Caracas',
      placeholder: 'Ej. Caracas, Madrid, Bogotá',
    },
    {
      key: 'unit',
      label: 'Unidad',
      type: 'select',
      defaultValue: 'C',
      options: [
        { label: 'Celsius (°C)', value: 'C' },
        { label: 'Fahrenheit (°F)', value: 'F' },
      ],
    },
    {
      key: 'refreshMinutes',
      label: 'Actualizar cada (min)',
      type: 'number',
      defaultValue: 15,
      min: 5,
      max: 120,
      step: 5,
    },
  ],
  component: WeatherWidget,
};

export default weatherDefinition;
