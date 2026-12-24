import { canonicalYogaName, avoidsYoga } from '../scorer/nitya-yoga-names';
import sharedTables from '../data/shared-calendar-tables.generated.json';
import {
  MU_CHANDRA_GOOD,
  MU_CHANDRA_PUJA,
  computeDayDosha,
  muCanonicalNakshatra,
  muEndsBySolarNoon,
  muIsFavourableLagna,
  muLagnaAtMin,
  muLagnaPosition,
  muLagnaVerdict,
  muLagnasInClass,
  muScoreTithiClass,
} from '../muhurta-scorer';
import { lagnaDayFor } from '../lib/lagna-loader';
import { localWallTimeToInstant } from '../lib/election-chart-api';
import { MUHURTA_DAY } from '../data/muhurtas';
import { roleForActivity } from '../scorer/personal-election-screening';
import { automatedRulesFor } from '../scorer/election-chart-screening';
import {
  activityTithiNumber,
  muFactsAt,
  muHomaElection,
  muMin,
  muNatureBonus,
} from './muhurta-astronomy';
import {
  tbChandraOf,
  tbTaraIsGood,
  tbTaraLabel,
  tbTaraOf,
} from '../scorer/tara-chandra';

function taroOfSafe(janma, dayNak) {
  try { return tbTaraOf(janma, dayNak); } catch (_error) { return 1; }
}

function muOrdinal(value) {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  return `${value}${({ 1: 'st', 2: 'nd', 3: 'rd' })[value % 10] || 'th'}`;
}

const MU_GOOD_CHOG = { Amrit: 3, Shubh: 2, Labh: 2, Char: 1 };
const MU_YOGA_BONUS = { 'Sarvartha Siddhi Yoga': 2, 'Amrita Siddhi Yoga': 2,
                        'Dvipushkara Yoga': 1, 'Tripushkara Yoga': 1 };
const MU_YOGA_PENALTY = { 'Visha Yoga': -2, 'Dagdha Yoga': -2 };

// MU_TIER_NAMES, muScoreTier, muRelativeTier — imported from
// src/muhurta-scorer.ts (see the import block at the top of this
// file).
// Tier each slot relative to the min/max score in this batch — mirror
// telugu_panchangam/personal/muhurta.assign_tiers. "Excellent" means
// the best of what turned up in this search, not a fixed bar.
export { muAssignTiers, muRankCandidateSlots } from '../scorer/ranking';

// Nitya Yoga scoring — mirror telugu_panchangam/personal/nitya_yoga.py
const MU_NITYA_HARD_AVOID = new Set(sharedTables.nitya.hardAvoid);
const MU_NITYA_HARD_PENALTY = sharedTables.nitya.hardPenalty;
const MU_NITYA_PARTIAL_WINDOW_MIN = sharedTables.nitya.partialMinutes;
const MU_NITYA_PARTIAL_PENALTY = sharedTables.nitya.partialPenalty;
const MU_NITYA_AUSPICIOUS = new Set(sharedTables.nitya.auspicious);
const MU_NITYA_AUSPICIOUS_BONUS = sharedTables.nitya.auspiciousBonus;

export function muParticipantLabel(person, index: number): string {
  return `#${index + 1} (${person.name || person.nak})`;
}

export function muScoreParticipantTarabalam(people, nakshatra) {
  const favourable = [];
  const unfavourable = [];
  const unfavourableNames = [];
  let score = 0;
  people.forEach((person, index) => {
    const tara = taroOfSafe(person.nak, nakshatra);
    const label = muParticipantLabel(person, index);
    if (tbTaraIsGood(tara)) {
      favourable.push(label);
      score += 1;
    } else {
      unfavourable.push(`${label} ${tbTaraLabel(tara)}`);
      unfavourableNames.push(label);
      score -= 1;
    }
  });
  const reasons = [];
  if (favourable.length) {
    reasons.push(`Tarabalam favourable for ${favourable.join(', ')} (+${favourable.length})`);
  }
  if (unfavourable.length) {
    reasons.push(`Tarabalam avoid for ${unfavourable.join(', ')} (-${unfavourable.length})`);
  }
  return { score, reasons, unfavourableNames };
}

export function muParticipantChandraResult(person, index: number, lunarSign) {
  if (!person.rasi) return null;
  const chandra = tbChandraOf(person.rasi, lunarSign);
  if (!chandra) return null;
  const label = muParticipantLabel(person, index);
  if (MU_CHANDRA_GOOD.has(chandra.pos)) return { kind: 'good', label, score: 1 };
  if (MU_CHANDRA_PUJA.has(chandra.pos)) {
    return { kind: 'puja', label, text: `${label} Moon@${chandra.pos}`, score: 0 };
  }
  const ashtama = chandra.pos === 8;
  return {
    kind: 'avoid', label, ashtama,
    text: `${label}${ashtama ? ' Ashtama' : ''} Moon@${chandra.pos}`,
    score: -1,
  };
}

function muChandraModeDropsSlot(
  chandraMode: string,
  pujaCount: number,
  avoidCount: number,
): boolean {
  if (chandraMode === 'strict') return pujaCount > 0 || avoidCount > 0;
  if (chandraMode === 'puja_ok') return avoidCount > 0;
  return false;
}

function muChandraReasons(good: string[], puja: string[], avoid: string[]): string[] {
  const reasons: string[] = [];
  if (good.length) reasons.push(`Chandrabalam favourable for ${good.join(', ')} (+${good.length})`);
  if (puja.length) reasons.push(`Chandrabalam remedial for ${puja.join(', ')} (puja recommended)`);
  if (avoid.length) reasons.push(`Chandrabalam avoid for ${avoid.join(', ')} (-${avoid.length})`);
  return reasons;
}

export function muScoreParticipantChandrabalam(people, lunarSign, chandraMode) {
  const good: string[] = [];
  const puja: string[] = [];
  const avoid: string[] = [];
  const avoidNames: string[] = [];
  const pujaNames: string[] = [];
  let hasAshtama = false;
  let score = 0;
  people.forEach((person, index) => {
    const result = muParticipantChandraResult(person, index, lunarSign);
    if (!result) return;
    score += result.score;
    if (result.kind === 'good') good.push(result.label);
    if (result.kind === 'puja') {
      puja.push(result.text);
      pujaNames.push(result.label);
    }
    if (result.kind === 'avoid') {
      avoid.push(result.text);
      avoidNames.push(result.label);
      hasAshtama ||= result.ashtama;
    }
  });
  return {
    score,
    reasons: muChandraReasons(good, puja, avoid),
    avoidNames,
    pujaNames,
    hasAshtama,
    drop: muChandraModeDropsSlot(chandraMode, puja.length, avoid.length),
  };
}

interface MuLagnaReferenceInput {
  label: string;
  reference: string | null | undefined;
  slotLagna: string | null;
  suffix: string;
  includeNeutral: boolean;
}

export function muLagnaReferenceOutcome(input: MuLagnaReferenceInput) {
  const { label, reference, slotLagna, suffix, includeNeutral } = input;
  if (!reference) return null;
  const position = muLagnaPosition(reference, slotLagna);
  if (position === 8) {
    return { kind: 'ashtama', label, score: -1, text: `${label} lagna@8 from ${reference}${suffix}` };
  }
  if (position && muIsFavourableLagna(position)) {
    return {
      kind: 'favourable', label, score: 1,
      text: `${label} ${muLagnaVerdict(position)}@${position} from ${reference}${suffix}`,
    };
  }
  return includeNeutral && position
    ? { kind: 'neutral', label, score: 0, text: `${label} ${muOrdinal(position)} from ${reference}${suffix}` }
    : null;
}

const MU_LAGNA_GROUP_META: ReadonlyArray<readonly [string, string, (count: number) => string]> = [
  ['favourableRashi', 'favourable', count => ` (+${count})`],
  ['favourableLagna', 'favourable', count => ` (+${count})`],
  ['ashtamaRashi', 'Ashtama', count => ` (-${count})`],
  ['ashtamaLagna', 'Ashtama', count => ` (-${count})`],
  ['neutralRashi', 'neutral', () => ' (no effect)'],
  ['neutralLagna', 'neutral', () => ' (no effect)'],
];

function muFormatLagnaGroupReasons(groups: Record<string, string[]>, slotLagna: string | null): string[] {
  const reasons: string[] = [];
  for (const [key, label, formatSuffix] of MU_LAGNA_GROUP_META) {
    const entries = groups[key];
    if (entries.length) {
      reasons.push(`${slotLagna} lagna ${label} for ${entries.join(', ')}${formatSuffix(entries.length)}`);
    }
  }
  return reasons;
}

export function muScoreParticipantLagna(people, slotLagna) {
  const groups: Record<string, string[]> = {
    favourableRashi: [], favourableLagna: [],
    ashtamaRashi: [], ashtamaLagna: [],
    neutralRashi: [], neutralLagna: [],
  };
  const ashtamaNames: string[] = [];
  let score = 0;
  people.forEach((person, index) => {
    const label = muParticipantLabel(person, index);
    const outcomes: Array<[string, ReturnType<typeof muLagnaReferenceOutcome>]> = [
      ['Rashi', muLagnaReferenceOutcome({ label, reference: person.rasi, slotLagna, suffix: '', includeNeutral: !!person.lagna })],
      ['Lagna', muLagnaReferenceOutcome({ label, reference: person.lagna, slotLagna, suffix: ' lagna', includeNeutral: true })],
    ];
    for (const [source, outcome] of outcomes) {
      if (!outcome) continue;
      score += outcome.score;
      groups[`${outcome.kind}${source}`].push(outcome.text);
      if (outcome.kind === 'ashtama' && !ashtamaNames.includes(label)) {
        ashtamaNames.push(label);
      }
    }
  });
  return { score, reasons: muFormatLagnaGroupReasons(groups, slotLagna), ashtamaNames };
}

function muRequiredLagnaClassReason(
  slotLagna: string | null,
  requiredLagnaClass: string | null,
): string | false | null {
  if (!requiredLagnaClass) return null;
  const required = muLagnasInClass(requiredLagnaClass);
  if (!slotLagna || !required?.has(slotLagna)) return false;
  return `${slotLagna} lagna satisfies required ${requiredLagnaClass} class`;
}

function muAllowedLagnaReason(
  slotLagna: string | null,
  allowedLagnas: Set<string>,
  activityLabel: string,
  allowConditionalAdmission: boolean,
): string | false | null {
  if (!allowedLagnas.size) return null;
  if (!slotLagna) return false;
  if (allowedLagnas.has(slotLagna)) {
    return `${slotLagna} lagna is admitted for ${activityLabel}`;
  }
  return allowConditionalAdmission
    ? `${slotLagna} lagna retained provisionally for exact Navamsa assessment`
    : false;
}

function muPreferredLagnaClassBonus(
  slotLagna: string | null,
  preferLagnaClass: string | null,
  hasCityLagna: boolean,
  activityLabel: string,
): string | null {
  if (!slotLagna || !preferLagnaClass || !hasCityLagna) return null;
  const favoured = muLagnasInClass(preferLagnaClass);
  return favoured?.has(slotLagna)
    ? `${slotLagna} lagna (${preferLagnaClass}) favoured for ${activityLabel} (+1)`
    : null;
}

export function muScoreActivityLagna(
  ...args: [
    slotLagna: string | null,
    requiredLagnaClass: string | null,
    allowedLagnas: Set<string>,
    preferLagnas: Set<string>,
    preferLagnaClass: string | null,
    lagnaCityData: unknown,
    activityLabel: string,
    allowConditionalAdmission?: boolean,
  ]
) {
  const [
    slotLagna, requiredLagnaClass, allowedLagnas, preferLagnas,
    preferLagnaClass, lagnaCityData, activityLabel, allowConditionalAdmission = false,
  ] = args;
  const reasons: string[] = [];
  let score = 0;

  const classCheck = muRequiredLagnaClassReason(slotLagna, requiredLagnaClass);
  if (classCheck === false) return null;
  if (classCheck) reasons.push(classCheck);

  const allowedCheck = muAllowedLagnaReason(
    slotLagna, allowedLagnas, activityLabel, allowConditionalAdmission,
  );
  if (allowedCheck === false) return null;
  if (allowedCheck) reasons.push(allowedCheck);

  if (slotLagna && preferLagnas.has(slotLagna)) {
    score += 1;
    reasons.push(`${slotLagna} lagna specifically favoured for ${activityLabel} (+1)`);
  }
  const classBonus = muPreferredLagnaClassBonus(
    slotLagna, preferLagnaClass, Boolean(lagnaCityData), activityLabel,
  );
  if (classBonus) {
    score += 1;
    reasons.push(classBonus);
  }
  return { score, reasons };
}

export function muScoreSlotTithi(
  ...args: [
    facts: { tithi: string; nakshatra: string | null; specialYogas: string[] },
    preferTithiClass: string | null,
    activityLabel: string,
    avoidTithiClasses: string[],
    preferTithiNumbers: Set<number>,
  ]
) {
  const [facts, preferTithiClass, activityLabel, avoidTithiClasses, preferTithiNumbers] = args;
  const result = muScoreTithiClass(
    facts.tithi, preferTithiClass, activityLabel, facts.nakshatra,
    facts.specialYogas, avoidTithiClasses,
  );
  const dayReasons = result.dayReason ? [result.dayReason] : [];
  const activityReasons = result.activityReason ? [result.activityReason] : [];
  let score = result.bonus;
  const tithiNumber = activityTithiNumber(facts.tithi);
  if (tithiNumber && preferTithiNumbers.has(tithiNumber)) {
    score += 1;
    activityReasons.push(`${facts.tithi} specifically favoured for ${activityLabel} (+1)`);
  }
  return { score, family: result.family, dayReasons, activityReasons };
}

export function muScoreSpecialYogas(facts, skipYogas) {
  let score = 0;
  const reasons = [];
  for (const yoga of facts.specialYogas) {
    if (MU_YOGA_BONUS[yoga]) {
      score += MU_YOGA_BONUS[yoga];
      reasons.push(`${yoga} day (+${MU_YOGA_BONUS[yoga]})`);
    }
    if (MU_YOGA_PENALTY[yoga] === undefined) continue;
    if (skipYogas.has(yoga)) return null;
    score += MU_YOGA_PENALTY[yoga];
    reasons.push(`${yoga} day (${MU_YOGA_PENALTY[yoga]})`);
  }
  return { score, reasons };
}

function muPartialNityaYogaScore(
  yogaLabel: string,
  canonicalYoga: string,
  dataYoga: { name: string; start: string; end: string; sflag?: string; eflag?: string },
  startMinute: number,
) {
  const windowMin = MU_NITYA_PARTIAL_WINDOW_MIN[canonicalYoga];
  const yogaStartMin = canonicalYoga === canonicalYogaName(dataYoga.name)
    ? muMin(dataYoga.start, dataYoga.sflag)
    : muMin(dataYoga.end, dataYoga.eflag);
  return startMinute - yogaStartMin <= windowMin
    ? { score: MU_NITYA_PARTIAL_PENALTY, reason: `${yogaLabel} yoga dosha-window (${MU_NITYA_PARTIAL_PENALTY})` }
    : { score: 0, reason: null };
}

export function muScoreNityaYoga(
  ...args: [
    facts: { yoga: string },
    data: { yoga?: { name: string; start: string; end: string; sflag?: string; eflag?: string } | null },
    skipYogas: Set<string>,
    avoidNityaYogas: Set<string>,
    startMinute: number,
  ]
) {
  const [facts, data, skipYogas, avoidNityaYogas, startMinute] = args;
  const yoga = canonicalYogaName(facts.yoga);
  if (avoidsYoga(yoga, avoidNityaYogas)) return null;
  if (MU_NITYA_HARD_AVOID.has(yoga)) {
    if (skipYogas.size) return null;
    return { score: MU_NITYA_HARD_PENALTY, reason: `${facts.yoga} yoga (${MU_NITYA_HARD_PENALTY})` };
  }
  if (MU_NITYA_PARTIAL_WINDOW_MIN[yoga] !== undefined && data.yoga) {
    return muPartialNityaYogaScore(facts.yoga, yoga, data.yoga, startMinute);
  }
  return MU_NITYA_AUSPICIOUS.has(yoga)
    ? { score: MU_NITYA_AUSPICIOUS_BONUS, reason: `${facts.yoga} yoga (+${MU_NITYA_AUSPICIOUS_BONUS})` }
    : { score: 0, reason: null };
}

export function muScoreSlotPreferences(options) {
  const {
    facts, varaReason, preferNakshatras, amrita, s0, e0,
    preferChog, choghadiya, avoidKaranaNames, activityLabel,
  } = options;
  const slotReasons = [];
  const activityReasons = [];
  let score = 0;
  if (varaReason) {
    score += 1;
    activityReasons.push(varaReason);
  }
  if (preferNakshatras.has(facts.nakshatra)) {
    score += 1;
    activityReasons.push(`${facts.nakshatra} specifically favoured for ${activityLabel} (+1)`);
  }
  if (amrita.some(window =>
    s0 < muMin(window.end, window.eflag)
    && muMin(window.start, window.sflag) < e0)) {
    score += 2;
    slotReasons.push('overlaps Amrita Kalam (+2)');
  }
  if (preferChog?.[0] === choghadiya.name) {
    score += preferChog[1];
    activityReasons.push(`${choghadiya.name} favoured for ${activityLabel} (+${preferChog[1]})`);
  }
  for (const karana of avoidKaranaNames) {
    activityReasons.push(`${karana} karana avoided`);
  }
  return { score, slotReasons, activityReasons };
}

const MU_SIDDHI_YOGAS = new Set(['Sarvartha Siddhi Yoga', 'Amrita Siddhi Yoga']);
const MU_PUSHKARA_YOGAS = new Set(['Dvipushkara Yoga', 'Tripushkara Yoga']);

function muAppendSiddhiNotes(
  notes: string[],
  siddhiYogas: string[],
  taraUnfavNames: string[],
  chandraAvoidNames: string[],
): void {
  if (!siddhiYogas.length) return;
  if (taraUnfavNames.length) {
    notes.push(`${siddhiYogas.join(' + ')} traditionally rectifies tara dosha `
      + `(Muhurta Chintamani) · ${taraUnfavNames.join(', ')} mitigated.`);
  }
  if (chandraAvoidNames.length) {
    notes.push('Chandra dosha is not rectified by Siddhi yogas · '
      + `${chandraAvoidNames.join(', ')} remains a personal caution.`);
  }
}

export function muSlotDoctrinalNotes(options): { notes: string[]; siddhiYogas: string[] } {
  const {
    cautionLagnaSolar, lagnaCityData, slotLagna, solarSign,
    specialYogas, taraUnfavNames, chandraAvoidNames, tithiFamily,
  } = options;
  const notes: string[] = [];
  const hasSolarLagnaCaution = Boolean(cautionLagnaSolar && lagnaCityData);
  if (hasSolarLagnaCaution && slotLagna === solarSign) {
    notes.push(`Source caution · ${slotLagna} Lagna is occupied by Surya; `
      + 'Raman associates this with delay from hard rock.');
  }
  const siddhiYogas = specialYogas.filter((yoga: string) => MU_SIDDHI_YOGAS.has(yoga));
  const hasPushkara = specialYogas.some((yoga: string) => MU_PUSHKARA_YOGAS.has(yoga));
  muAppendSiddhiNotes(notes, siddhiYogas, taraUnfavNames, chandraAvoidNames);
  if (hasPushkara && tithiFamily === 'Rikta') {
    notes.push(`Pushkara amplifies the day's nature; combined with Rikta tithi, `
      + 'even small inauspicious factors magnify.');
  }
  return { notes, siddhiYogas };
}

export function muPersonalDosha(options): string | null {
  const {
    chandraAvoidNames, hasAshtama, ashtamaLagnaNames,
    chandraPujaNames, taraUnfavNames, siddhiYogas,
  } = options;
  if (chandraAvoidNames.length) {
    return hasAshtama ? 'ashtama_chandra' : 'chandra_avoid';
  }
  if (ashtamaLagnaNames.length) return 'ashtama_lagna';
  if (chandraPujaNames.length) return 'chandra_remedial';
  return taraUnfavNames.length && !siddhiYogas.length ? 'tara_dosha' : null;
}

function muHasUnresolvedPrerequisite(
  system: string,
  effectiveChartRemainder: unknown[] | null,
  rules: { manual_prerequisites?: boolean },
  manualGuidance: { chart: unknown[] },
): boolean {
  if (system === 'drik' && effectiveChartRemainder !== null) {
    return effectiveChartRemainder.length > 0;
  }
  return Boolean(rules.manual_prerequisites || manualGuidance.chart.length > 0);
}

export function muSlotDayDosha(options) {
  const {
    tithiFamily, facts, nityaYoga, system, effectiveChartRemainder,
    rules, manualGuidance, personal,
  } = options;
  const computed = computeDayDosha({
    tithiFamily,
    isAmavasya: /Amavasya/i.test(facts.tithi),
    hasYogaPenalty: facts.specialYogas.some(
      yoga => MU_YOGA_PENALTY[yoga] !== undefined),
    nityaHardAvoid: MU_NITYA_HARD_AVOID.has(nityaYoga),
  });
  if (computed) return computed;
  const needsReview = muHasUnresolvedPrerequisite(
    system, effectiveChartRemainder, rules, manualGuidance,
  ) || Boolean(personal.needsReview);
  return needsReview ? 'practitioner_review' : null;
}

export function muDominantChoghadiya(choghadiya, startMinute: number, endMinute: number) {
  let best = null;
  let bestOverlap = 0;
  const touched = [];
  for (const block of choghadiya) {
    const blockStart = muMin(block.start);
    const blockEnd = muMin(block.end);
    const overlap = Math.min(endMinute, blockEnd) - Math.max(startMinute, blockStart);
    if (overlap <= 0) continue;
    touched.push(block.name);
    if (overlap > bestOverlap) {
      best = block;
      bestOverlap = overlap;
    }
  }
  return {
    block: best,
    straddle: best ? touched.find(name => name !== best.name) || null : null,
  };
}

function muSlotStartDate(
  isoDate: string,
  s0: number,
  chartLocation: { timezone: string } | null | undefined,
  date: Date,
): Date {
  return chartLocation
    ? new Date(localWallTimeToInstant(isoDate, s0, chartLocation.timezone))
    : new Date(date.getTime() + s0 * 60000);
}

function muInitialPersonalState(system: string, activity: string) {
  const needsDrikRole = system !== 'drik' && Boolean(roleForActivity(activity));
  return {
    rejected: false,
    needsReview: needsDrikRole,
    preferencePasses: 0,
    evidence: needsDrikRole
      ? ['Source-specific personal screening is currently limited to Drik/Lahiri.']
      : [],
    outcomes: [],
    stable: true,
  };
}

function muSlotLagnaPair(lagnaCityData, isoDate: string, s0: number) {
  const lagnaDay = lagnaCityData ? lagnaDayFor(lagnaCityData, isoDate) : null;
  return {
    lagnaDay,
    slotLagna: lagnaDay ? muLagnaAtMin(lagnaDay, s0) : null,
  };
}

export function muSlotTimeFoundation(options) {
  const {
    mi, srMin, ssMin, muLen, rules, bad, data, abhijit,
    chartLocation, isoDate, date, lagnaCityData, system, activity,
  } = options;
  const s0 = Math.round(srMin + mi * muLen);
  const e0 = Math.round(srMin + (mi + 1) * muLen);
  if (rules.forenoon_only && !muEndsBySolarNoon(e0, srMin, ssMin)) return null;
  if (bad.some(([start, end]) => s0 < end && start < e0)) return null;
  const dominant = muDominantChoghadiya(data.choghadiya, s0, e0);
  if (!dominant.block) return null;
  const slotStart = muSlotStartDate(isoDate, s0, chartLocation, date);
  const { lagnaDay, slotLagna } = muSlotLagnaPair(lagnaCityData, isoDate, s0);
  return {
    s0,
    e0,
    dominant,
    choghadiya: dominant.block,
    base: MU_GOOD_CHOG[dominant.block.name] || 0,
    muRow: MUHURTA_DAY[mi],
    isAbhijit: mi === 7 && Boolean(abhijit),
    facts: muFactsAt(slotStart, data.vaaram),
    lagnaDay,
    slotLagna,
    personal: muInitialPersonalState(system, activity),
  };
}

function muPassesSlotNakshatraRules(facts, restrictions, people): boolean {
  if (restrictions.allowedNakshatras.size && !restrictions.allowedNakshatras.has(facts.nakshatra)) {
    return false;
  }
  if (restrictions.avoidNakshatras.has(facts.nakshatra)) return false;
  if (!restrictions.avoidJanmaNakshatra) return true;
  return !people.some(person => muCanonicalNakshatra(person.nak) === facts.nakshatra);
}

function muPassesSlotTithiRules(facts, restrictions, vaaram: string): boolean {
  const tithiNumber = activityTithiNumber(facts.tithi);
  if (restrictions.allowedTithiNumbers.size && !restrictions.allowedTithiNumbers.has(tithiNumber)) {
    return false;
  }
  if (restrictions.allowedTithiNames.size && !restrictions.allowedTithiNames.has(facts.tithi)) {
    return false;
  }
  if (restrictions.avoidTithiNumbers.has(tithiNumber)) return false;
  return !restrictions.avoidVaraTithiNames.has(`${vaaram}|${facts.tithi}`);
}

export function muSlotElectionReasons(
  ...args: [
    facts: { nakshatra: string; tithi: string; solarNakshatra?: string | null; vaaram?: string },
    rules: { require_homa_election?: boolean },
    restrictions: {
      allowedNakshatras: Set<string>;
      avoidNakshatras: Set<string>;
      avoidJanmaNakshatra?: boolean;
      allowedTithiNumbers: Set<number>;
      allowedTithiNames: Set<string>;
      avoidTithiNumbers: Set<number>;
      avoidVaraTithiNames: Set<string>;
    },
    data: { vaaram: string },
    people: ReadonlyArray<{ nak: string }>,
  ]
) {
  const [facts, rules, restrictions, data, people] = args;
  let reasons: string[] = [];
  if (rules.require_homa_election) {
    const election = muHomaElection(facts);
    if (!election.admitted) return null;
    reasons = election.reasons;
  }
  if (!muPassesSlotNakshatraRules(facts, restrictions, people)) return null;
  return muPassesSlotTithiRules(facts, restrictions, data.vaaram) ? reasons : null;
}

export function muInitialSlotScore(foundation, electionReasons) {
  const { base, muRow, isAbhijit, dominant, choghadiya } = foundation;
  const natureBonus = muNatureBonus(isAbhijit, muRow[2]);
  const muLabel = muRow[0] + (isAbhijit ? ' (Abhijit)' : '');
  const muDeity = muRow[1] ? ` · ${muRow[1]}` : '';
  const straddleDescription = dominant.straddle
    ? ` (spans ${dominant.straddle})`
    : '';
  const chogDescription = `${choghadiya.name} choghadiya${straddleDescription}`;
  const chogLine = base ? `${chogDescription} (+${base})` : chogDescription;
  return {
    score: base + natureBonus,
    slotQuality: [
      `${muLabel} muhurta${muDeity} · ${muRow[2]} (${natureBonus >= 0 ? '+' : ''}${natureBonus})`,
      chogLine,
    ],
    dayQuality: [],
    groupFit: [],
    activityMatch: [...electionReasons],
  };
}

export function muActivityNeedsLagna(activity: string, rules): boolean {
  return Boolean(
    rules.prefer_lagna_class
    || rules.required_lagna_class
    || rules.allowed_lagnas?.length
    || rules.skip_on_combust?.length
    || automatedRulesFor(activity).length
  );
}
