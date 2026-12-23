import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ExternalLink,
  Flame,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sparkles,
  Swords,
} from 'lucide-react';
import {
  isTauri,
  platform,
  type LolMockMode,
  type LolMockScenario,
} from '../../core/platform.ts';
import { hexToRgba } from '../../core/theme.ts';
import type {
  LolLiveGameData,
  WidgetComponentProps,
  WidgetDefinition,
} from '../../core/types.ts';
import {
  DEFAULT_LOL_RULES,
  evaluateSituationalBuild,
  getDdragonChampionIcon,
  getDdragonItemIcon,
  parseRulesJson,
  type BuildSlotRecommendation,
  type EnemyThreatSummary,
  type EnemyThreatTag,
} from './engine.ts';

const DEFAULT_ENDPOINT = 'https://127.0.0.1:2999/liveclientdata/allgamedata';
const DEFAULT_RULES_STRING = JSON.stringify(DEFAULT_LOL_RULES, null, 2);

const SCENARIO_LABELS: { id: LolMockScenario; label: string }[] = [
  { id: 'healing', label: 'Curación' },
  { id: 'armor', label: 'Armadura' },
  { id: 'assassin', label: 'Asesino' },
  { id: 'ap_cc', label: 'AP / CC' },
  { id: 'balanced', label: 'Estándar' },
];

const MODE_LABELS: { id: LolMockMode; label: string }[] = [
  { id: 'CLASSIC', label: 'Grieta' },
  { id: 'KIWI', label: 'ARAM Caos' },
  { id: 'CHERRY', label: 'Arena' },
  { id: 'URF', label: 'URF' },
];

const THREAT_TAG_STYLES: Record<EnemyThreatTag, { bg: string; color: string }> = {
  FED: { bg: 'rgba(244, 63, 94, 0.2)', color: '#FDA4AF' },
  CURA: { bg: 'rgba(52, 211, 153, 0.18)', color: '#6EE7B7' },
  ARM: { bg: 'rgba(245, 158, 11, 0.18)', color: '#FCD34D' },
  AP: { bg: 'rgba(167, 139, 250, 0.2)', color: '#DDD6FE' },
  CC: { bg: 'rgba(56, 189, 248, 0.18)', color: '#7DD3FC' },
};

function EnemyMiniCard({
  enemy,
  ddragonVersion,
  textColor,
  mutedColor,
  subtleBorder,
}: {
  enemy: EnemyThreatSummary;
  ddragonVersion: string;
  textColor: string;
  mutedColor: string;
  subtleBorder: string;
}) {
  const [imgErr, setImgErr] = useState(false);
  const itemsTooltip =
    enemy.itemNames.length > 0
      ? `Ítems: ${enemy.itemNames.join(', ')}`
      : 'Sin ítems completos';

  return (
    <div
      className="flex min-w-0 items-center gap-1.5 rounded-lg border px-1.5 py-1"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.028)',
        borderColor: enemy.tags.includes('FED')
          ? 'rgba(244, 63, 94, 0.35)'
          : subtleBorder,
      }}
      title={`${enemy.championName} (${enemy.kills}/${enemy.deaths}/${enemy.assists}) · ${itemsTooltip}`}
    >
      <div className="relative h-6 w-6 shrink-0 overflow-hidden rounded-md border border-white/15 bg-slate-900">
        {!imgErr ? (
          <img
            src={getDdragonChampionIcon(enemy.championName, ddragonVersion)}
            alt={enemy.championName}
            onError={() => setImgErr(true)}
            className={`h-full w-full object-cover ${enemy.isDead ? 'grayscale opacity-50' : ''}`}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[0.55em] font-bold text-slate-300">
            {enemy.championName.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <span
            className="truncate text-[0.68em] font-semibold leading-tight"
            style={{ color: textColor }}
          >
            {enemy.championName}
          </span>
          <span
            className="shrink-0 text-[0.62em] tabular-nums"
            style={{ color: mutedColor }}
          >
            {enemy.kills}/{enemy.deaths}/{enemy.assists}
          </span>
        </div>

        <div className="mt-0.5 flex items-center gap-1 overflow-hidden">
          {enemy.tags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="rounded px-1 text-[0.52em] font-bold leading-tight"
              style={{
                backgroundColor: THREAT_TAG_STYLES[tag].bg,
                color: THREAT_TAG_STYLES[tag].color,
              }}
            >
              {tag}
            </span>
          ))}
          {enemy.itemIds.slice(0, 3).map((itemId, idx) => (
            <img
              key={`${itemId}-${idx}`}
              src={getDdragonItemIcon(itemId, ddragonVersion)}
              alt=""
              className="h-3 w-3 shrink-0 rounded-[3px] border border-white/10 object-cover"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function formatGameTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatGold(gold: number): string {
  return `${Math.round(gold).toLocaleString('en-US')}g`;
}

function LolEmblemIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M5 3h5v14h9v4H5V3z"
        fill="#C8AA6E"
        stroke="#785A28"
        strokeWidth="1.2"
      />
    </svg>
  );
}

function ItemTile({
  slot,
  ddragonVersion,
  accent,
  mutedColor,
  subtleBorder,
  isNextTarget,
  nextGoldNeeded,
  justChanged,
  compact,
}: {
  slot: BuildSlotRecommendation;
  ddragonVersion: string;
  accent: string;
  mutedColor: string;
  subtleBorder: string;
  isNextTarget: boolean;
  nextGoldNeeded?: number;
  justChanged: boolean;
  compact: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const iconUrl = getDdragonItemIcon(slot.item.id, ddragonVersion);
  const tooltipText = slot.reason
    ? `${slot.item.name} (${slot.item.price}g) — ${slot.detail || slot.reason}`
    : `${slot.item.name} (${slot.item.price}g)`;

  return (
    <div
      className="flex min-w-0 flex-col items-center text-center"
      style={{ width: compact ? '54px' : '64px' }}
      title={tooltipText}
    >
      <div className="relative">
        <div
          className={`relative flex items-center justify-center overflow-hidden rounded-xl border transition-all duration-300 ${
            compact ? 'h-9 w-9' : 'h-11 w-11'
          }`}
          style={{
            borderColor: justChanged
              ? '#F59E0B'
              : isNextTarget
              ? accent
              : slot.owned
              ? hexToRgba(accent, 0.55)
              : slot.isDynamic
              ? hexToRgba(accent, 0.4)
              : subtleBorder,
            boxShadow: justChanged
              ? '0 0 14px rgba(245, 158, 11, 0.45)'
              : isNextTarget
              ? `0 0 12px ${hexToRgba(accent, 0.4)}`
              : undefined,
            backgroundColor: 'rgba(10, 14, 22, 0.85)',
          }}
        >
          {!imgFailed ? (
            <img
              src={iconUrl}
              alt={slot.item.name}
              onError={() => setImgFailed(true)}
              className={`h-full w-full object-cover ${
                !slot.owned && !isNextTarget ? 'opacity-85' : ''
              }`}
            />
          ) : (
            <span className="px-1 text-[0.62em] font-bold leading-tight text-slate-200">
              {slot.item.name.slice(0, 4)}
            </span>
          )}
        </div>

        {/* Subtle dynamic-change badge */}
        {justChanged ? (
          <span
            className="absolute -right-2 -top-1.5 z-10 inline-flex items-center gap-0.5 rounded-full border border-amber-300/60 bg-amber-500 px-1.5 py-[1px] text-[0.52em] font-bold uppercase tracking-wide text-slate-950 shadow-md"
            title="Recomendación actualizada durante la partida"
          >
            <Sparkles className="h-2 w-2" />
            Nuevo
          </span>
        ) : slot.isDynamic ? (
          <span
            className="absolute -right-1 -top-1 z-10 h-2.5 w-2.5 rounded-full border border-slate-950"
            style={{ backgroundColor: accent }}
            title={`Ítem situacional dinámico: ${slot.reason}`}
          />
        ) : null}
      </div>

      {/* Status / Dynamic Reason label below item */}
      <div className="mt-1 flex min-h-[20px] w-full flex-col items-center justify-start">
        {slot.owned ? (
          <Check className="h-3 w-3" style={{ color: accent }} />
        ) : isNextTarget && nextGoldNeeded !== undefined ? (
          <span
            className="truncate text-[0.6em] font-medium tabular-nums"
            style={{ color: mutedColor }}
          >
            {nextGoldNeeded > 0 ? `Falta ${nextGoldNeeded}g` : '¡Listo!'}
          </span>
        ) : slot.reason ? (
          <span
            className="line-clamp-2 w-full rounded bg-white/[0.05] px-1 py-[1px] text-[0.56em] font-medium leading-[1.15]"
            style={{ color: justChanged ? '#FCD34D' : accent }}
          >
            {slot.reason}
          </span>
        ) : (
          <span
            className="truncate text-[0.58em] opacity-60"
            style={{ color: mutedColor }}
          >
            {slot.item.name.split(' ')[0]}
          </span>
        )}
      </div>
    </div>
  );
}

function LolCompanionWidget({
  instance,
  resolvedTheme,
  openStudio,
}: WidgetComponentProps) {
  const endpoint =
    typeof instance.settings.endpoint === 'string' && instance.settings.endpoint.trim()
      ? instance.settings.endpoint.trim()
      : DEFAULT_ENDPOINT;
  const demoMode = instance.settings.demoMode === true || !isTauri;
  const showEnemyTeam = instance.settings.showEnemyTeam !== false;
  const rawPoll = Number(instance.settings.pollSeconds);
  const pollSeconds = Number.isFinite(rawPoll)
    ? Math.max(2, Math.min(30, Math.round(rawPoll)))
    : 4;

  const { rules, error: rulesError } = useMemo(
    () => parseRulesJson(instance.settings.rulesJson),
    [instance.settings.rulesJson]
  );

  const [scenario, setScenario] = useState<LolMockScenario>('healing');
  const [mockMode, setMockMode] = useState<LolMockMode>('KIWI');
  const [gameData, setGameData] = useState<LolLiveGameData | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [champImgFailed, setChampImgFailed] = useState(false);
  const [changedSlots, setChangedSlots] = useState<Record<string, number>>({});

  const prevDynamicIdsRef = useRef<Record<string, number>>({});

  const accent = resolvedTheme.accentColor || '#38BDF8';
  const subtleBorder = hexToRgba(
    resolvedTheme.borderColor,
    Math.max(0.08, resolvedTheme.borderOpacity)
  );
  const compact = resolvedTheme.visibility.compactMode;

  const fetchLive = useCallback(async () => {
    setLoading(true);
    try {
      const data = demoMode
        ? await platform.lol.getLiveGameData(endpoint, scenario, mockMode)
        : await platform.lol.getLiveGameData(endpoint);
      setGameData(data);
      setIsLive(true);
      setErrorMsg(null);
    } catch {
      setIsLive(false);
      setErrorMsg('Esperando partida activa en League of Legends (127.0.0.1:2999)');
    } finally {
      setLoading(false);
    }
  }, [endpoint, demoMode, scenario, mockMode]);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void fetchLive();
    }, 0);
    const intervalId = window.setInterval(() => {
      void fetchLive();
    }, pollSeconds * 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, [fetchLive, pollSeconds]);

  const evaluation = useMemo(() => {
    if (!gameData) return null;
    return evaluateSituationalBuild(gameData, rules);
  }, [gameData, rules]);

  // Detect dynamic slot recommendation changes during the match
  useEffect(() => {
    if (!evaluation) return;
    const dynamicKeys = ['boots', 'situational1', 'situational2'] as const;
    const prev = prevDynamicIdsRef.current;
    const nextChanged: Record<string, number> = {};
    const now = Date.now();
    let hasChanges = false;

    for (const key of dynamicKeys) {
      const slot = evaluation.slots.find((s) => s.slotKey === key);
      if (!slot) continue;
      if (prev[key] !== undefined && prev[key] !== slot.item.id) {
        nextChanged[key] = now;
        hasChanges = true;
      }
      prev[key] = slot.item.id;
    }

    if (hasChanges) {
      const markTimer = window.setTimeout(() => {
        setChangedSlots((curr) => ({ ...curr, ...nextChanged }));
      }, 0);
      const clearTimer = window.setTimeout(() => {
        setChangedSlots((curr) => {
          const copy = { ...curr };
          for (const k of Object.keys(nextChanged)) {
            if (copy[k] === nextChanged[k]) {
              delete copy[k];
            }
          }
          return copy;
        });
      }, 15_000);
      return () => {
        window.clearTimeout(markTimer);
        window.clearTimeout(clearTimer);
      };
    }
  }, [evaluation]);

  const selfPlayer = useMemo(() => {
    if (!gameData) return null;
    const activeLower = gameData.activePlayer.summonerName.toLowerCase();
    return (
      gameData.allPlayers.find((p) => p.summonerName.toLowerCase() === activeLower) ??
      gameData.allPlayers[0] ??
      null
    );
  }, [gameData]);

  const gameTime = gameData?.gameData.gameTime ?? 0;
  const csPerMin =
    selfPlayer && gameTime > 30
      ? (selfPlayer.scores.creepScore / (gameTime / 60)).toFixed(1)
      : '0.0';

  const objectives = useMemo(() => {
    const modeCat = evaluation?.modeInfo.category ?? 'summoners_rift';
    const hasJungle = evaluation?.modeInfo.hasJungleObjectives ?? true;
    const goldNow = Math.round(gameData?.activePlayer.currentGold ?? 0);

    if (modeCat === 'aram') {
      // ARAM Health Relics spawn at 2:00 (120s) and respawn every 90s
      const relicRemain =
        gameTime < 120 ? Math.round(120 - gameTime) : Math.round(90 - ((gameTime - 120) % 90));
      const relicPct =
        gameTime < 120
          ? Math.max(8, Math.min(100, Math.round((gameTime / 120) * 100)))
          : Math.max(8, Math.min(100, Math.round(((90 - relicRemain) / 90) * 100)));
      return {
        title: `OBJETIVOS ${evaluation?.modeInfo.label.toUpperCase() || 'ARAM'}`,
        primaryLabel: 'Reliquias de Vida',
        primaryTimer: relicRemain <= 1 ? 'Disponibles' : formatGameTimer(relicRemain),
        primaryPct: relicPct,
        secondaryLabel: 'Oro para resetear',
        secondaryValue:
          goldNow >= 2500 ? `${formatGold(goldNow)} (¡Compra!)` : formatGold(goldNow),
      };
    }

    if (modeCat === 'arena') {
      const roundEst = Math.max(1, Math.floor(gameTime / 75) + 1);
      return {
        title: 'ESTADO DE ARENA',
        primaryLabel: `Ronda estimada #${roundEst}`,
        primaryTimer: formatGameTimer(gameTime),
        primaryPct: Math.min(100, Math.round(((gameTime % 75) / 75) * 100)),
        secondaryLabel: 'Oro disponible',
        secondaryValue: formatGold(goldNow),
      };
    }

    if (!hasJungle) {
      return {
        title: `MODO ${evaluation?.modeInfo.label.toUpperCase() || 'ESPECIAL'}`,
        primaryLabel: 'Tiempo de partida',
        primaryTimer: formatGameTimer(gameTime),
        primaryPct: Math.min(100, Math.round(((gameTime % 180) / 180) * 100)),
        secondaryLabel: 'Oro en bolsa',
        secondaryValue: formatGold(goldNow),
      };
    }

    const events = gameData?.events?.Events ?? [];
    const lastDragon = [...events]
      .reverse()
      .find((e) => e.EventName === 'DragonKill');
    const dragonNextAt = lastDragon ? lastDragon.EventTime + 300 : 300;
    const dragonRemain = Math.max(0, Math.round(dragonNextAt - gameTime));

    const baronSpawnAt = 1200;
    const lastBaron = [...events].reverse().find((e) => e.EventName === 'BaronKill');
    const baronNextAt = lastBaron ? lastBaron.EventTime + 360 : baronSpawnAt;
    const baronRemain = Math.max(0, Math.round(baronNextAt - gameTime));

    return {
      title: 'PRÓXIMOS OBJETIVOS',
      primaryLabel: lastDragon?.DragonType
        ? `Dragón ${lastDragon.DragonType}`
        : 'Próximo Dragón',
      primaryTimer: dragonRemain === 0 ? 'Disponible' : formatGameTimer(dragonRemain),
      primaryPct: Math.max(8, Math.min(100, Math.round((1 - dragonRemain / 300) * 100))),
      secondaryLabel: 'Barón Nashor',
      secondaryValue: baronRemain === 0 ? 'Activo en mapa' : formatGameTimer(baronRemain),
    };
  }, [gameData, gameTime, evaluation]);

  return (
    <div className="flex h-full w-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
      {/* 1. HEADER */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b pb-1.5"
        style={{ borderColor: subtleBorder }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: accent }}
          />
          <span
            className="truncate text-[0.82em] font-bold uppercase tracking-[0.12em]"
            style={{ color: accent }}
          >
            LEAGUE OF LEGENDS
          </span>
          <LolEmblemIcon className="h-3.5 w-3.5 shrink-0" />
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isLive && evaluation?.modeInfo ? (
            <span
              className="rounded-full border px-2 py-0.5 text-[0.64em] font-semibold uppercase tracking-wider"
              style={{
                borderColor: hexToRgba(accent, 0.35),
                backgroundColor: hexToRgba(accent, 0.12),
                color: accent,
              }}
            >
              {evaluation.modeInfo.label}
            </span>
          ) : null}
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.66em] font-semibold uppercase tracking-wider"
            style={{
              borderColor: isLive
                ? 'rgba(52, 211, 153, 0.35)'
                : 'rgba(148, 163, 184, 0.25)',
              backgroundColor: isLive
                ? 'rgba(52, 211, 153, 0.12)'
                : 'rgba(148, 163, 184, 0.1)',
              color: isLive ? '#34D399' : '#94A3B8',
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: isLive ? '#34D399' : '#94A3B8' }}
            />
            {isLive ? 'EN PARTIDA' : 'EN ESPERA'}
          </span>
          {isLive ? (
            <span
              className="text-[0.82em] font-bold tabular-nums"
              style={{ color: resolvedTheme.textColor }}
            >
              {formatGameTimer(gameTime)}
            </span>
          ) : null}
        </div>
      </div>

      {/* 2. BODY */}
      {!gameData || !selfPlayer || !evaluation ? (
        <div
          className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center"
          style={{ borderColor: subtleBorder }}
        >
          <Swords className="h-6 w-6 opacity-50" style={{ color: accent }} />
          <div className="text-[0.82em] font-medium" style={{ color: resolvedTheme.textColor }}>
            {errorMsg || 'Esperando partida de League of Legends...'}
          </div>
          <p className="max-w-xs text-[0.72em]" style={{ color: resolvedTheme.mutedColor }}>
            Se conecta automáticamente a la Live Client Data API (127.0.0.1:2999) cuando entras a partida.
          </p>
          <button
            type="button"
            onClick={() => openStudio(instance.instanceId)}
            className="halo-no-drag rounded-lg px-3 py-1 text-[0.74em] font-semibold transition hover:brightness-110"
            style={{ backgroundColor: hexToRgba(accent, 0.18), color: accent }}
          >
            Activar Modo Demo / Ajustes
          </button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-y-auto pr-0.5">
          {/* Player & Economy Row */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="relative shrink-0">
                <div
                  className="h-12 w-12 overflow-hidden rounded-xl border bg-slate-900"
                  style={{ borderColor: hexToRgba(accent, 0.45) }}
                >
                  {!champImgFailed ? (
                    <img
                      src={getDdragonChampionIcon(
                        selfPlayer.championName,
                        evaluation.ddragonVersion
                      )}
                      alt={selfPlayer.championName}
                      onError={() => setChampImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sm font-bold text-sky-300">
                      {selfPlayer.championName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>
                <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-white/20 bg-slate-950 text-[0.65em] font-bold text-white">
                  {selfPlayer.level}
                </span>
              </div>

              <div>
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="text-[1.05em] font-bold leading-tight"
                    style={{ color: resolvedTheme.textColor }}
                  >
                    {selfPlayer.championName}
                  </span>
                  <span className="text-[0.76em]" style={{ color: resolvedTheme.mutedColor }}>
                    · {evaluation.roleLabel}
                  </span>
                </div>
                <div
                  className="mt-0.5 text-[1.02em] font-bold tracking-tight tabular-nums"
                  style={{ color: resolvedTheme.textColor }}
                >
                  {selfPlayer.scores.kills} / {selfPlayer.scores.deaths} /{' '}
                  {selfPlayer.scores.assists}
                </div>
              </div>
            </div>

            {/* Economy + Next Item Progress */}
            <div className="flex min-w-[210px] flex-1 flex-col gap-1.5 sm:max-w-[320px]">
              <div className="grid grid-cols-3 gap-2 text-[0.72em] tabular-nums">
                <div>
                  <div style={{ color: resolvedTheme.mutedColor }}>CS:</div>
                  <div className="font-semibold" style={{ color: resolvedTheme.textColor }}>
                    {selfPlayer.scores.creepScore}{' '}
                    <span className="font-normal opacity-75">({csPerMin}/m)</span>
                  </div>
                </div>
                <div>
                  <div style={{ color: resolvedTheme.mutedColor }}>ORO:</div>
                  <div className="font-semibold" style={{ color: resolvedTheme.textColor }}>
                    {formatGold(gameData.activePlayer.currentGold)}
                  </div>
                </div>
                <div>
                  <div style={{ color: resolvedTheme.mutedColor }}>VISIÓN:</div>
                  <div className="font-semibold" style={{ color: resolvedTheme.textColor }}>
                    {Math.round(selfPlayer.scores.wardScore)}
                  </div>
                </div>
              </div>

              {evaluation.nextTarget ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[0.7em]">
                    <span className="truncate font-medium" style={{ color: resolvedTheme.textColor }}>
                      {evaluation.nextTarget.item.name}
                    </span>
                    <span className="shrink-0 tabular-nums" style={{ color: accent }}>
                      {evaluation.nextTarget.progressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${evaluation.nextTarget.progressPct}%`,
                        backgroundColor: accent,
                      }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* Dynamic Build Path */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[0.68em] font-semibold uppercase tracking-wider"
                style={{ color: resolvedTheme.mutedColor }}
              >
                RUTA DE BUILD RECOMENDADA (DINÁMICA)
              </span>
              {Object.keys(changedSlots).length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[0.62em] font-semibold text-amber-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  Build adaptada al enemigo
                </span>
              ) : null}
            </div>

            <div className="halo-no-drag flex items-start justify-between gap-1 overflow-x-auto pb-1 pt-2">
              {evaluation.slots.map((slot, idx) => {
                const isNext =
                  evaluation.nextTarget?.item.id === slot.item.id && !slot.owned;
                return (
                  <div key={slot.slotKey} className="flex items-start gap-1">
                    <ItemTile
                      slot={slot}
                      ddragonVersion={evaluation.ddragonVersion}
                      accent={accent}
                      mutedColor={resolvedTheme.mutedColor}
                      subtleBorder={subtleBorder}
                      isNextTarget={isNext}
                      nextGoldNeeded={isNext ? evaluation.nextTarget?.goldNeeded : undefined}
                      justChanged={Boolean(changedSlots[slot.slotKey])}
                      compact={compact}
                    />
                    {idx < evaluation.slots.length - 1 ? (
                      <ArrowRight
                        className="mt-3.5 h-3 w-3 shrink-0 opacity-40"
                        style={{ color: resolvedTheme.mutedColor }}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Enemy Team Roster */}
          {showEnemyTeam && evaluation.enemyRoster.length > 0 ? (
            <div className="space-y-1">
              <div
                className="text-[0.64em] font-semibold uppercase tracking-wider"
                style={{ color: resolvedTheme.mutedColor }}
              >
                EQUIPO ENEMIGO ({evaluation.enemyRoster.length})
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
                {evaluation.enemyRoster.slice(0, 5).map((enemy) => (
                  <EnemyMiniCard
                    key={`${enemy.championName}-${enemy.summonerName}`}
                    enemy={enemy}
                    ddragonVersion={evaluation.ddragonVersion}
                    textColor={resolvedTheme.textColor}
                    mutedColor={resolvedTheme.mutedColor}
                    subtleBorder={subtleBorder}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {/* Matchup Advice + Objectives */}
          {!compact ? (
            <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-2">
              <div
                className="rounded-xl border p-2.5"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                  borderColor: subtleBorder,
                }}
              >
                <div
                  className="mb-1 flex items-center gap-1.5 text-[0.68em] font-semibold uppercase tracking-wider"
                  style={{ color: resolvedTheme.mutedColor }}
                >
                  <ShieldAlert className="h-3 w-3" style={{ color: accent }} />
                  <span className="truncate">{evaluation.matchupTitle}</span>
                </div>
                <ul className="space-y-1 text-[0.72em] leading-snug">
                  {evaluation.tips.map((tip, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-1.5"
                      style={{ color: resolvedTheme.textColor }}
                    >
                      <span style={{ color: accent }}>•</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div
                className="rounded-xl border p-2.5"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                  borderColor: subtleBorder,
                }}
              >
                <div
                  className="mb-1.5 flex items-center gap-1.5 text-[0.68em] font-semibold uppercase tracking-wider"
                  style={{ color: resolvedTheme.mutedColor }}
                >
                  <Flame className="h-3 w-3 text-amber-400" />
                  <span>{objectives.title}</span>
                </div>
                <div className="space-y-1.5 text-[0.72em] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: resolvedTheme.textColor }}>
                      {objectives.primaryLabel}
                    </span>
                    <span className="font-semibold" style={{ color: accent }}>
                      {objectives.primaryTimer}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${objectives.primaryPct}%`,
                        backgroundColor: '#34D399',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span style={{ color: resolvedTheme.textColor }}>
                      {objectives.secondaryLabel}
                    </span>
                    <span style={{ color: resolvedTheme.mutedColor }}>
                      {objectives.secondaryValue}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {rulesError ? (
            <div className="text-[0.68em] text-amber-300">{rulesError}</div>
          ) : null}
        </div>
      )}

      {/* 3. FOOTER */}
      <div
        className="halo-no-drag flex shrink-0 flex-wrap items-center justify-between gap-2 border-t pt-1.5 text-[0.7em]"
        style={{ borderColor: subtleBorder, color: resolvedTheme.mutedColor }}
      >
        <div className="flex items-center gap-1.5">
          <span>Live Client Data API · {isLive ? 'Sincronizado' : 'En espera'}</span>
          <button
            type="button"
            onClick={() => void fetchLive()}
            disabled={loading}
            className="rounded p-0.5 transition hover:bg-white/10"
            title="Refrescar datos de partida"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Interactive mode + scenario switcher in preview/demo mode */}
        {demoMode ? (
          <div className="flex flex-wrap items-center gap-1">
            {MODE_LABELS.map((md) => {
              const active = mockMode === md.id;
              return (
                <button
                  key={md.id}
                  type="button"
                  onClick={() => setMockMode(md.id)}
                  className="rounded-md border px-1.5 py-0.5 text-[0.85em] font-semibold transition"
                  style={{
                    borderColor: active ? hexToRgba('#34D399', 0.45) : 'transparent',
                    backgroundColor: active
                      ? 'rgba(52, 211, 153, 0.16)'
                      : 'rgba(255, 255, 255, 0.04)',
                    color: active ? '#34D399' : resolvedTheme.mutedColor,
                  }}
                  title={`Simular modo de juego: ${md.label}`}
                >
                  {md.label}
                </button>
              );
            })}
            <span className="mx-0.5 opacity-30">|</span>
            {SCENARIO_LABELS.map((sc) => {
              const active = scenario === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setScenario(sc.id)}
                  className="rounded-md px-1.5 py-0.5 text-[0.85em] font-medium transition"
                  style={{
                    backgroundColor: active
                      ? hexToRgba(accent, 0.22)
                      : 'rgba(255, 255, 255, 0.05)',
                    color: active ? accent : resolvedTheme.mutedColor,
                  }}
                  title={`Simular escenario enemigo: ${sc.label}`}
                >
                  {sc.label}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const champSlug = (selfPlayer?.championName || 'ezreal')
                .toLowerCase()
                .replace(/[^a-z0-9]/g, '');
              void platform.launchTarget(
                `https://u.gg/lol/champions/${champSlug}/build`
              );
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 font-medium transition hover:bg-white/10"
            style={{ color: resolvedTheme.textColor }}
          >
            <span>Ver Guía Completa</span>
            <ExternalLink className="h-2.5 w-2.5 opacity-70" />
          </button>
          <button
            type="button"
            onClick={() => openStudio(instance.instanceId)}
            className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] transition hover:bg-white/10"
            style={{ color: resolvedTheme.mutedColor }}
            title="Editar reglas situacionales en Widget Studio"
          >
            <Settings className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

const lolCompanionDefinition: WidgetDefinition = {
  id: 'lol-companion',
  name: 'LoL Companion',
  description:
    'Live Client Data API con motor de build situacional dinámico (anti-curas, penetración, RM, CC, asesinos)',
  icon: 'Swords',
  category: 'utilidades',
  defaultSize: { w: 12, h: 5 },
  minSize: { w: 8, h: 4 },
  maxSize: { w: 24, h: 12 },
  settingsSchema: [
    {
      key: 'endpoint',
      label: 'URL Live Client Data API',
      type: 'url',
      defaultValue: DEFAULT_ENDPOINT,
      placeholder: DEFAULT_ENDPOINT,
      description: 'Endpoint local de Riot Games cuando estás en partida.',
    },
    {
      key: 'demoMode',
      label: 'Modo Simulación / Demo',
      type: 'boolean',
      defaultValue: false,
      description:
        'Permite probar modos (Grieta, ARAM Caos, Arena, URF) y escenarios dinámicos sin partida activa.',
    },
    {
      key: 'showEnemyTeam',
      label: 'Mostrar equipo enemigo en vivo',
      type: 'boolean',
      defaultValue: true,
      description:
        'Muestra los campeones enemigos, su KDA, ítems y etiquetas de amenaza (FED, CURA, ARM, AP, CC).',
    },
    {
      key: 'pollSeconds',
      label: 'Intervalo de refresco (segundos)',
      type: 'number',
      defaultValue: 4,
      min: 2,
      max: 30,
      step: 1,
    },
    {
      key: 'rulesJson',
      label: 'Reglas situacionales (JSON editable)',
      type: 'text',
      defaultValue: DEFAULT_RULES_STRING,
      description:
        'Umbrales, listas de campeones/ítems disparadores y recomendaciones por rol (AD/AP/TANK).',
    },
  ],
  component: LolCompanionWidget,
};

export default lolCompanionDefinition;
