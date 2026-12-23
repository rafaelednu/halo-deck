import type { LolLiveGameData, LolPlayer } from '../../core/types.ts';
import defaultRulesData from './rules.json';

export type DamageRole = 'AD' | 'AP' | 'TANK';
export type LolModeCategory = 'summoners_rift' | 'aram' | 'arena' | 'rotating';
export type EnemyThreatTag = 'FED' | 'CURA' | 'ARM' | 'AP' | 'CC';

export interface LolModeInfo {
  rawMode: string;
  category: LolModeCategory;
  label: string;
  allowsGuardianAngel: boolean;
  hasJungleObjectives: boolean;
}

export interface EnemyThreatSummary {
  championName: string;
  summonerName: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  isDead: boolean;
  itemIds: number[];
  itemNames: string[];
  tags: EnemyThreatTag[];
}

export function detectGameMode(gameMode?: string, mapName?: string): LolModeInfo {
  const mode = (gameMode || 'CLASSIC').toUpperCase().trim();
  const map = (mapName || '').toUpperCase().trim();

  if (mode === 'KIWI') {
    return {
      rawMode: mode,
      category: 'aram',
      label: 'ARAM Caos',
      allowsGuardianAngel: false,
      hasJungleObjectives: false,
    };
  }
  if (mode === 'ARAM' || map === 'MAP12') {
    return {
      rawMode: mode,
      category: 'aram',
      label: 'ARAM',
      allowsGuardianAngel: false,
      hasJungleObjectives: false,
    };
  }
  if (mode === 'CHERRY' || mode === 'ARENA' || map === 'MAP30') {
    return {
      rawMode: mode,
      category: 'arena',
      label: 'Arena',
      allowsGuardianAngel: false,
      hasJungleObjectives: false,
    };
  }
  if (mode === 'URF' || mode === 'ARURF') {
    return {
      rawMode: mode,
      category: 'rotating',
      label: mode,
      allowsGuardianAngel: true,
      hasJungleObjectives: map === 'MAP11' || map === '',
    };
  }
  if (mode === 'ONEFORALL') {
    return {
      rawMode: mode,
      category: 'rotating',
      label: 'Uno para Todos',
      allowsGuardianAngel: true,
      hasJungleObjectives: true,
    };
  }
  if (mode === 'NEXUSBLITZ' || map === 'MAP21') {
    return {
      rawMode: mode,
      category: 'rotating',
      label: 'Frenesí Nexo',
      allowsGuardianAngel: true,
      hasJungleObjectives: false,
    };
  }
  if (mode === 'SWIFTPLAY') {
    return {
      rawMode: mode,
      category: 'summoners_rift',
      label: 'Partida Rápida',
      allowsGuardianAngel: true,
      hasJungleObjectives: true,
    };
  }
  if (mode === 'ULTBOOK') {
    return {
      rawMode: mode,
      category: 'summoners_rift',
      label: 'Libro Hechizos',
      allowsGuardianAngel: true,
      hasJungleObjectives: true,
    };
  }
  if (mode === 'CLASSIC' || mode === 'PRACTICETOOL' || map === 'MAP11') {
    return {
      rawMode: mode,
      category: 'summoners_rift',
      label: 'Grieta',
      allowsGuardianAngel: true,
      hasJungleObjectives: true,
    };
  }
  return {
    rawMode: mode,
    category: 'rotating',
    label: mode || 'Especial',
    allowsGuardianAngel: map === 'MAP11',
    hasJungleObjectives: map === 'MAP11',
  };
}

export interface RuleItemSpec {
  id: number;
  name: string;
  price: number;
}

export interface SituationalRulesConfig {
  version: number;
  ddragonVersion: string;
  thresholds: {
    armorEnemyCount: number;
    apEnemyCount: number;
    ccEnemyCount: number;
    fedKills: number;
    fedKillLead: number;
  };
  champions: {
    healing: string[];
    armorTanks: string[];
    apThreats: string[];
    highCc: string[];
    assassins: string[];
  };
  triggerItems: {
    healing: number[];
    armor: number[];
  };
  recommendations: {
    antiHeal: Record<DamageRole, RuleItemSpec>;
    armorPen: Record<DamageRole, RuleItemSpec>;
    antiAp: Record<DamageRole, RuleItemSpec>;
    antiCc: Record<DamageRole, RuleItemSpec>;
    antiAssassin: Record<DamageRole, RuleItemSpec>;
    mercuryBoots: RuleItemSpec;
    platedSteelcaps: RuleItemSpec;
  };
}

export interface BuildSlotRecommendation {
  slotKey: 'starter' | 'core1' | 'core2' | 'core3' | 'boots' | 'situational1' | 'situational2';
  item: RuleItemSpec;
  owned: boolean;
  isDynamic: boolean;
  reason?: string;
  detail?: string;
  ruleId?: 'antiHeal' | 'armorPen' | 'antiAp' | 'antiCc' | 'antiAssassin' | 'default';
}

export interface BuildEvaluationResult {
  role: DamageRole;
  roleLabel: string;
  modeInfo: LolModeInfo;
  slots: BuildSlotRecommendation[];
  nextTarget: { item: RuleItemSpec; goldNeeded: number; progressPct: number } | null;
  tips: string[];
  matchupTitle: string;
  enemyRoster: EnemyThreatSummary[];
  ddragonVersion: string;
}

export const DEFAULT_LOL_RULES: SituationalRulesConfig = defaultRulesData as SituationalRulesConfig;

export function parseRulesJson(raw: unknown): {
  rules: SituationalRulesConfig;
  error: string | null;
} {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { rules: DEFAULT_LOL_RULES, error: null };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SituationalRulesConfig>;
    if (!parsed || typeof parsed !== 'object' || !parsed.recommendations || !parsed.champions) {
      return {
        rules: DEFAULT_LOL_RULES,
        error: 'JSON de reglas incompleto; usando reglas por defecto.',
      };
    }
    return {
      rules: {
        ...DEFAULT_LOL_RULES,
        ...parsed,
        thresholds: {
          ...DEFAULT_LOL_RULES.thresholds,
          ...(parsed.thresholds ?? {}),
        },
        champions: {
          ...DEFAULT_LOL_RULES.champions,
          ...(parsed.champions ?? {}),
        },
        triggerItems: {
          ...DEFAULT_LOL_RULES.triggerItems,
          ...(parsed.triggerItems ?? {}),
        },
        recommendations: {
          ...DEFAULT_LOL_RULES.recommendations,
          ...(parsed.recommendations ?? {}),
        },
      },
      error: null,
    };
  } catch {
    return {
      rules: DEFAULT_LOL_RULES,
      error: 'JSON inválido en reglas situacionales; usando valores por defecto.',
    };
  }
}

function normChamp(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function champInList(name: string, list: string[]): boolean {
  const n = normChamp(name);
  return list.some((c) => normChamp(c) === n);
}

function inferRole(player: LolPlayer, rules: SituationalRulesConfig): {
  role: DamageRole;
  label: string;
} {
  if (champInList(player.championName, rules.champions.armorTanks)) {
    return { role: 'TANK', label: 'Tanque' };
  }
  if (champInList(player.championName, rules.champions.apThreats)) {
    return { role: 'AP', label: 'Mago AP' };
  }
  const pos = (player.position || '').toUpperCase();
  if (pos === 'BOTTOM') return { role: 'AD', label: 'AD Carry' };
  if (pos === 'MIDDLE') return { role: 'AP', label: 'Mid Laner' };
  if (pos === 'UTILITY') return { role: 'TANK', label: 'Soporte' };
  if (pos === 'JUNGLE') return { role: 'AD', label: 'Jungla' };
  if (pos === 'TOP') return { role: 'AD', label: 'Top Laner' };
  return { role: 'AD', label: 'AD Carry' };
}

interface BaseBuildTemplate {
  starter: RuleItemSpec;
  core: [RuleItemSpec, RuleItemSpec, RuleItemSpec];
  defaultBoots: RuleItemSpec;
  defaultSit1: RuleItemSpec;
  defaultSit2: RuleItemSpec;
}

const EZREAL_BUILD: BaseBuildTemplate = {
  starter: { id: 1055, name: 'Espada de Doran', price: 450 },
  core: [
    { id: 3070, name: 'Lágrima de la Diosa', price: 400 },
    { id: 3004, name: 'Manamune', price: 2900 },
    { id: 3078, name: 'Fuerza de la Trinidad', price: 3333 },
  ],
  defaultBoots: { id: 3158, name: 'Botas Jonias', price: 900 },
  defaultSit1: { id: 6694, name: 'Rencor de Serylda', price: 3200 },
  defaultSit2: { id: 3026, name: 'Ángel Guardián', price: 3200 },
};

const ROLE_DEFAULT_BUILDS: Record<DamageRole, BaseBuildTemplate> = {
  AD: {
    starter: { id: 1055, name: 'Espada de Doran', price: 450 },
    core: [
      { id: 6672, name: 'Verdugo de Krakens', price: 3100 },
      { id: 3031, name: 'Filo del Infinito', price: 3400 },
      { id: 3094, name: 'Cañón de Fuego Rápido', price: 2650 },
    ],
    defaultBoots: { id: 3006, name: 'Grebas de Berserker', price: 1100 },
    defaultSit1: { id: 3036, name: 'Recuerdos de Lord Dominik', price: 3000 },
    defaultSit2: { id: 3026, name: 'Ángel Guardián', price: 3200 },
  },
  AP: {
    starter: { id: 1056, name: 'Anillo de Doran', price: 400 },
    core: [
      { id: 6655, name: 'Compañero de Luden', price: 2850 },
      { id: 4645, name: 'Llamasombría', price: 3200 },
      { id: 3089, name: 'Sombrero de Rabadon', price: 3600 },
    ],
    defaultBoots: { id: 3020, name: 'Botas de Hechicero', price: 1100 },
    defaultSit1: { id: 3135, name: 'Bastón del Vacío', price: 3000 },
    defaultSit2: { id: 3157, name: 'Reloj de Zhonya', price: 3250 },
  },
  TANK: {
    starter: { id: 1054, name: 'Escudo de Doran', price: 450 },
    core: [
      { id: 3068, name: 'Égida de Fuego Solar', price: 2700 },
      { id: 3084, name: 'Corazón de Acero', price: 3000 },
      { id: 6665, name: 'Jak\'Sho, el Proteico', price: 3200 },
    ],
    defaultBoots: { id: 3047, name: 'Botas Blindadas', price: 1200 },
    defaultSit1: { id: 3075, name: 'Cota de Espinas', price: 2700 },
    defaultSit2: { id: 2504, name: 'Rukern Kaénico', price: 2900 },
  },
};

const ARAM_STARTERS: Record<DamageRole, RuleItemSpec> = {
  AD: { id: 3184, name: 'Martillo de Guardián', price: 950 },
  AP: { id: 3112, name: 'Orbe de Guardián', price: 950 },
  TANK: { id: 2051, name: 'Cuerno de Guardián', price: 950 },
};

const ARAM_ANTI_ASSASSIN_AD: RuleItemSpec = {
  id: 6333,
  name: 'Baile de la Muerte',
  price: 3300,
};

function getBaseBuild(
  championName: string,
  role: DamageRole,
  modeInfo: LolModeInfo
): BaseBuildTemplate {
  const base =
    normChamp(championName) === 'ezreal' ? EZREAL_BUILD : ROLE_DEFAULT_BUILDS[role];
  if (modeInfo.category === 'aram' || modeInfo.category === 'arena') {
    return {
      ...base,
      starter: ARAM_STARTERS[role],
      defaultSit2:
        !modeInfo.allowsGuardianAngel && base.defaultSit2.id === 3026
          ? ARAM_ANTI_ASSASSIN_AD
          : base.defaultSit2,
    };
  }
  return base;
}

function isFed(player: LolPlayer, rules: SituationalRulesConfig): boolean {
  const { kills, deaths } = player.scores;
  return (
    kills >= rules.thresholds.fedKills &&
    kills - deaths >= rules.thresholds.fedKillLead
  );
}

interface SituationalCandidate {
  priority: number;
  ruleId: 'antiHeal' | 'armorPen' | 'antiAp' | 'antiCc' | 'antiAssassin';
  item: RuleItemSpec;
  reason: string;
  detail: string;
  tip: string;
}

export function evaluateSituationalBuild(
  data: LolLiveGameData,
  rules: SituationalRulesConfig
): BuildEvaluationResult {
  const activeName = data.activePlayer.summonerName.toLowerCase();
  const selfPlayer =
    data.allPlayers.find((p) => p.summonerName.toLowerCase() === activeName) ??
    data.allPlayers[0];

  const enemies = selfPlayer
    ? data.allPlayers.filter((p) => p.team !== selfPlayer.team)
    : [];

  const modeInfo = detectGameMode(data.gameData?.gameMode, data.gameData?.mapName);
  const { role, label: roleLabel } = selfPlayer
    ? inferRole(selfPlayer, rules)
    : { role: 'AD' as DamageRole, label: 'AD Carry' };

  const base = getBaseBuild(selfPlayer?.championName ?? 'Ezreal', role, modeInfo);
  const ownedIds = new Set((selfPlayer?.items ?? []).map((it) => it.itemID));

  // Analyze enemy threats & build enemy roster summary
  const healingChamps: string[] = [];
  const healingItemOwners: string[] = [];
  const armorEnemies: string[] = [];
  const apEnemies: LolPlayer[] = [];
  const ccEnemies: string[] = [];
  const fedAssassins: LolPlayer[] = [];
  const enemyRoster: EnemyThreatSummary[] = [];

  for (const enemy of enemies) {
    const enemyItemIds = new Set(enemy.items.map((i) => i.itemID));
    const tags: EnemyThreatTag[] = [];

    if (isFed(enemy, rules)) {
      tags.push('FED');
    }

    if (champInList(enemy.championName, rules.champions.healing)) {
      healingChamps.push(enemy.championName);
      tags.push('CURA');
    } else if (rules.triggerItems.healing.some((id) => enemyItemIds.has(id))) {
      healingItemOwners.push(enemy.championName);
      tags.push('CURA');
    }

    const hasArmorItem = rules.triggerItems.armor.some((id) => enemyItemIds.has(id));
    const isArmorTank = champInList(enemy.championName, rules.champions.armorTanks);
    if (hasArmorItem || isArmorTank) {
      armorEnemies.push(enemy.championName);
      tags.push('ARM');
    }

    if (champInList(enemy.championName, rules.champions.apThreats)) {
      apEnemies.push(enemy);
      tags.push('AP');
    }

    if (champInList(enemy.championName, rules.champions.highCc)) {
      ccEnemies.push(enemy.championName);
      tags.push('CC');
    }

    if (
      champInList(enemy.championName, rules.champions.assassins) &&
      isFed(enemy, rules)
    ) {
      fedAssassins.push(enemy);
    }

    enemyRoster.push({
      championName: enemy.championName,
      summonerName: enemy.summonerName,
      level: enemy.level,
      kills: enemy.scores.kills,
      deaths: enemy.scores.deaths,
      assists: enemy.scores.assists,
      isDead: enemy.isDead,
      itemIds: enemy.items
        .filter((it) => it.itemID > 0 && it.slot < 6)
        .map((it) => it.itemID),
      itemNames: enemy.items
        .filter((it) => it.itemID > 0 && it.slot < 6)
        .map((it) => it.displayName),
      tags,
    });
  }

  const fedMages = apEnemies.filter((e) => isFed(e, rules));
  const candidates: SituationalCandidate[] = [];

  // 1. High enemy healing -> Anti-heal
  if (healingChamps.length > 0 || healingItemOwners.length > 0) {
    const targetName = healingChamps[0] ?? healingItemOwners[0];
    const reason =
      healingChamps.length > 0
        ? `Por curación de ${targetName}`
        : `Robo de vida (${targetName})`;
    candidates.push({
      priority: healingChamps.length > 0 ? 95 : 85,
      ruleId: 'antiHeal',
      item: rules.recommendations.antiHeal[role],
      reason,
      detail: `Detectada curación elevada en ${[...healingChamps, ...healingItemOwners].join(', ')}.`,
      tip: `Prioridad: corta-curas (${rules.recommendations.antiHeal[role].name}) contra ${targetName}.`,
    });
  }

  // 2. 2+ enemies building armor -> Armor/Magic Pen
  if (armorEnemies.length >= rules.thresholds.armorEnemyCount) {
    candidates.push({
      priority: 90,
      ruleId: 'armorPen',
      item: rules.recommendations.armorPen[role],
      reason: `Armadura enemiga (${armorEnemies.length})`,
      detail: `${armorEnemies.join(', ')} están acumulando armadura.`,
      tip: `${armorEnemies.length} enemigos arman armadura (${armorEnemies.slice(0, 2).join(', ')}): prioriza ${rules.recommendations.armorPen[role].name}.`,
    });
  }

  // 3. Fed enemy assassins -> GA / Death's Dance (in ARAM/Arena) / Zhonya
  if (fedAssassins.length > 0) {
    const topAssassin = [...fedAssassins].sort(
      (a, b) => b.scores.kills - a.scores.kills
    )[0];
    let antiAssassinItem = rules.recommendations.antiAssassin[role];
    if (!modeInfo.allowsGuardianAngel && antiAssassinItem.id === 3026) {
      antiAssassinItem = ARAM_ANTI_ASSASSIN_AD;
    }
    candidates.push({
      priority: 92,
      ruleId: 'antiAssassin',
      item: antiAssassinItem,
      reason: `Asesino fed (${topAssassin.championName})`,
      detail: `${topAssassin.championName} va ${topAssassin.scores.kills}/${topAssassin.scores.deaths}/${topAssassin.scores.assists}.`,
      tip: `Cuidado con ${topAssassin.championName} (${topAssassin.scores.kills}/${topAssassin.scores.deaths}): prioriza ${antiAssassinItem.name}.`,
    });
  }

  // 4. Heavy AP or fed mage -> MR
  if (apEnemies.length >= rules.thresholds.apEnemyCount || fedMages.length > 0) {
    const topMage = fedMages[0] ?? apEnemies[0];
    const reason =
      fedMages.length > 0
        ? `Mago fed (${topMage.championName})`
        : `Predominio AP (${apEnemies.length})`;
    candidates.push({
      priority: fedMages.length > 0 ? 88 : 78,
      ruleId: 'antiAp',
      item: rules.recommendations.antiAp[role],
      reason,
      detail: `Daño mágico elevado (${apEnemies.map((m) => m.championName).join(', ')}).`,
      tip: `Amenaza AP (${topMage.championName}): considera ${rules.recommendations.antiAp[role].name} y Botas de Mercurio.`,
    });
  }

  // 5. High enemy CC -> QSS / Banshee
  if (ccEnemies.length >= rules.thresholds.ccEnemyCount) {
    candidates.push({
      priority: 82,
      ruleId: 'antiCc',
      item: rules.recommendations.antiCc[role],
      reason: `Alto CC (${ccEnemies.slice(0, 2).join(', ')})`,
      detail: `Control de masas pesado de ${ccEnemies.join(', ')}.`,
      tip: `Alto CC enemigo (${ccEnemies.slice(0, 2).join(' / ')}): guarda distancia y valora ${rules.recommendations.antiCc[role].name}.`,
    });
  }

  // Sort candidates by priority and deduplicate item IDs
  candidates.sort((a, b) => b.priority - a.priority);
  const picked: SituationalCandidate[] = [];
  const usedIds = new Set<number>([base.starter.id, ...base.core.map((c) => c.id)]);
  for (const cand of candidates) {
    if (!usedIds.has(cand.item.id)) {
      picked.push(cand);
      usedIds.add(cand.item.id);
    }
    if (picked.length >= 2) break;
  }

  // Dynamic Boots selection
  let bootsItem = base.defaultBoots;
  let bootsDynamic = false;
  let bootsReason: string | undefined;
  let bootsDetail: string | undefined;
  let bootsRuleId: BuildSlotRecommendation['ruleId'] = 'default';

  if (ccEnemies.length >= rules.thresholds.ccEnemyCount) {
    bootsItem = rules.recommendations.mercuryBoots;
    bootsDynamic = true;
    bootsReason = `Alto CC (${ccEnemies[0]})`;
    bootsDetail = `Tenacidad y RM contra ${ccEnemies.join(', ')}.`;
    bootsRuleId = 'antiCc';
  } else if (apEnemies.length >= rules.thresholds.apEnemyCount || fedMages.length > 0) {
    bootsItem = rules.recommendations.mercuryBoots;
    bootsDynamic = true;
    bootsReason = fedMages.length > 0 ? `AP fed (${fedMages[0].championName})` : 'Predominio AP';
    bootsDetail = `Resistencia mágica contra daño AP enemigo.`;
    bootsRuleId = 'antiAp';
  } else if (fedAssassins.length > 0 && role !== 'AP') {
    bootsItem = rules.recommendations.platedSteelcaps;
    bootsDynamic = true;
    bootsReason = `Vs ${fedAssassins[0].championName}`;
    bootsDetail = `Mitigación física contra asesino con ventaja.`;
    bootsRuleId = 'antiAssassin';
  }

  const sit1 = picked[0];
  const sit2 = picked[1];
  const sit1Item = sit1 ? sit1.item : base.defaultSit1;
  const fallbackSit2 =
    sit1Item.id === base.defaultSit2.id ? base.defaultSit1 : base.defaultSit2;
  const sit2Item = sit2 ? sit2.item : fallbackSit2;

  const slots: BuildSlotRecommendation[] = [
    {
      slotKey: 'starter',
      item: base.starter,
      owned: ownedIds.has(base.starter.id),
      isDynamic: false,
      ruleId: 'default',
    },
    {
      slotKey: 'core1',
      item: base.core[0],
      owned: ownedIds.has(base.core[0].id) || ownedIds.has(base.core[1].id),
      isDynamic: false,
      ruleId: 'default',
    },
    {
      slotKey: 'core2',
      item: base.core[1],
      owned: ownedIds.has(base.core[1].id),
      isDynamic: false,
      ruleId: 'default',
    },
    {
      slotKey: 'core3',
      item: base.core[2],
      owned: ownedIds.has(base.core[2].id),
      isDynamic: false,
      ruleId: 'default',
    },
    {
      slotKey: 'boots',
      item: bootsItem,
      owned: ownedIds.has(bootsItem.id) || ownedIds.has(base.defaultBoots.id),
      isDynamic: bootsDynamic,
      reason: bootsReason,
      detail: bootsDetail,
      ruleId: bootsRuleId,
    },
    {
      slotKey: 'situational1',
      item: sit1Item,
      owned: ownedIds.has(sit1Item.id),
      isDynamic: Boolean(sit1),
      reason: sit1?.reason,
      detail: sit1?.detail,
      ruleId: sit1?.ruleId ?? 'default',
    },
    {
      slotKey: 'situational2',
      item: sit2Item,
      owned: ownedIds.has(sit2Item.id),
      isDynamic: Boolean(sit2),
      reason: sit2?.reason,
      detail: sit2?.detail,
      ruleId: sit2?.ruleId ?? 'default',
    },
  ];

  // Next unowned item target & gold progress
  const nextSlot = slots.find((s) => !s.owned && s.slotKey !== 'starter') ?? null;
  let nextTarget: BuildEvaluationResult['nextTarget'] = null;
  if (nextSlot) {
    const goldNeeded = Math.max(0, nextSlot.item.price - Math.round(data.activePlayer.currentGold));
    const progressPct = Math.max(
      5,
      Math.min(100, Math.round((data.activePlayer.currentGold / Math.max(1, nextSlot.item.price)) * 100))
    );
    nextTarget = {
      item: nextSlot.item,
      goldNeeded,
      progressPct,
    };
  }

  // Matchup title adapted to game mode
  const botEnemies = enemies.filter(
    (e) => e.position === 'BOTTOM' || e.position === 'UTILITY'
  );
  const keyEnemies =
    modeInfo.category === 'summoners_rift' && botEnemies.length > 0
      ? botEnemies.slice(0, 2)
      : enemies.slice(0, 3);
  const matchupTitle =
    modeInfo.category === 'aram'
      ? `CONSEJOS ${modeInfo.label.toUpperCase()} (5V5)`
      : modeInfo.category === 'arena'
      ? 'CONSEJOS ARENA'
      : keyEnemies.length > 0
      ? `CONSEJOS VS ${keyEnemies.map((e) => e.championName.toUpperCase()).join(' / ')}`
      : `CONSEJOS (${modeInfo.label.toUpperCase()})`;

  const tips: string[] = [];
  for (const c of candidates.slice(0, 3)) {
    tips.push(c.tip);
  }
  if (tips.length < 2) {
    if (modeInfo.category === 'aram') {
      tips.push(
        data.activePlayer.currentGold >= 2600
          ? `Tienes ${Math.round(data.activePlayer.currentGold)}g acumulados: busca un buen reset para comprar.`
          : 'Controla las Reliquias de vida y evita peleas desiguales en puente.'
      );
    } else if (modeInfo.category === 'arena') {
      tips.push('Prioriza aumentos/ítems defensivos contra el dúo con mayor racha.');
    } else {
      tips.push('Mantén control de visión en río antes de rotar a Dragón o Barón.');
    }
  }

  return {
    role,
    roleLabel,
    modeInfo,
    slots,
    nextTarget,
    tips: tips.slice(0, 3),
    matchupTitle,
    enemyRoster,
    ddragonVersion: rules.ddragonVersion || '14.24.1',
  };
}

export function getDdragonItemIcon(itemId: number, version: string): string {
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${itemId}.png`;
}

const DDRAGON_CHAMPION_ALIASES: Record<string, string> = {
  khazix: 'Khazix',
  kaisa: 'Kaisa',
  reksai: 'RekSai',
  belveth: 'Belveth',
  chogath: 'Chogath',
  kogmaw: 'KogMaw',
  velkoz: 'Velkoz',
  wukong: 'MonkeyKing',
  leblanc: 'Leblanc',
  drmundo: 'DrMundo',
  leesin: 'LeeSin',
  masteryi: 'MasterYi',
  missfortune: 'MissFortune',
  twistedfate: 'TwistedFate',
  xinzhao: 'XinZhao',
  aurelionsol: 'AurelionSol',
  tahmkench: 'TahmKench',
  renataglasc: 'Renata',
  ksante: 'KSante',
  nunuwillump: 'Nunu',
  jarvaniv: 'JarvanIV',
};

export function getDdragonChampionIcon(championName: string, version: string): string {
  const clean = championName.replace(/[^a-zA-Z0-9]/g, '');
  const mapped = DDRAGON_CHAMPION_ALIASES[clean.toLowerCase()] ?? clean;
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${mapped}.png`;
}
