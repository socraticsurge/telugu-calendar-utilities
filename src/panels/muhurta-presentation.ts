import { muScoreTier } from '../muhurta-scorer';
import { consultationLink } from '../lib/consultation';
import { htmlEsc } from '../lib/html';
import { gcEvent } from '../lib/analytics';
import activityContract from '../data/activity-rules.generated.json';
import { roleForActivity } from '../scorer/personal-election-screening';
import {
  automatedRulesFor,
  chartAssessorCompleteFor,
  chartManualRemaindersFor,
} from '../scorer/election-chart-screening';
import {
  muClassifyManualChecks,
  muEventSpecificCompletionDisclosure,
  muManualCheckRows,
} from './muhurta-contracts';
import { getMuhurtaResult } from './muhurta-result-state';
import { muToT } from './muhurta-format';

const MU_ACTIVITY = activityContract.rules;

const MU_ACT_LABEL = {
  any: 'anything auspicious',
  travel: 'travel', purchase: 'a purchase',
  ceremony: 'a Shantika / Paushtika rite', beginning: 'a Dharma-kriya commencement',
  wedding: 'a wedding (Vivaha)',
  engagement: 'a mutual engagement (Kanya-Varavarana)',
  cremation: 'deferred funeral rites (Pretakriya)',
  naming: 'a naming ceremony', annaprasana: 'annaprasana (first feeding)',
  karnavedha: 'karnavedha (ear-piercing)', mundana: 'a mundana / chaula',
  upanayana: 'upanayana (sacred thread)',
  vidyarambha: 'Aksharabhyasa (first-letter writing)',
  seemantha: 'seemantha (prenatal ceremony)',
  gruhapravesha: 'gruhapravesha (home entry)',
  vehicle: 'a vehicle purchase', property: 'a land purchase for building',
  house_purchase: 'a completed house purchase',
  gold: 'a gold / jewelry purchase',
  business_inventory_purchase: 'a trade inventory purchase',
  borrowing_money: 'borrowing money / taking a loan',
  lending_money: 'lending money / giving a loan',
  bhumi_puja: 'bhumi puja (foundation laying)',
  well_digging: 'well digging',
  home_repair: 'a home repair / renovation start',
  business: 'a capital deployment / business investment', job: 'entering employment / starting service',
  yajna: 'a Homa offering (Homahuti)', pilgrimage: 'a pilgrimage',
  court: 'filing a lawsuit / court action', surgery: 'a surgery / medical procedure',
};

const MU_CHART_METHOD_URL = '/docs/reference/54-muhurtam-election-chart-screening';

type MuChartCompletionState = {
  state: string;
  candidateLimitReached: boolean;
  boundaryReviewCount: number;
  reviewGatedCount: number;
};

type MuChartDispositionState = MuChartCompletionState & {
  qualificationCappedCount: number;
};

type MuChartOutcomeState = {
  effect: string;
  status: string;
};

type MuChartBoundaryState = {
  boundaryConventionUncertain: boolean;
  needsReview: boolean;
  stable: boolean;
  qualificationFailed: boolean;
};

type MuRoleEnrichmentState = {
  state: string;
  screenedCount: number;
};

export function muPluralSuffix(count: number): string {
  return count === 1 ? '' : 's';
}

const MU_CHART_OUTCOME_LABELS: Record<string, { pass: string; unknown: string; fail: string }> = {
  reject: {
    pass: 'Required check passed',
    unknown: 'Required check could not be verified',
    fail: 'Removed by mandatory chart rule',
  },
  qualify: {
    pass: 'Qualification met',
    unknown: 'Indeterminate at calculation boundary · review needed',
    fail: 'Condition not met · slot retained · raw score unchanged · maximum rating Good',
  },
  inform: {
    pass: 'Information pattern present · no ranking effect',
    unknown: 'Information pattern could not be verified',
    fail: 'Information pattern not continuous · no adverse inference',
  },
  prefer: {
    pass: 'Preference met · tie-break only',
    unknown: 'Preference could not be verified',
    fail: 'Preference not present · no penalty',
  },
};

export function muChartOutcomeLabel(outcome: MuChartOutcomeState): string {
  const labels = MU_CHART_OUTCOME_LABELS[outcome.effect] || MU_CHART_OUTCOME_LABELS.prefer;
  if (outcome.status === 'pass') return labels.pass;
  if (outcome.status === 'unknown') return labels.unknown;
  return labels.fail;
}

function muReviewBoundaryMessage(stable: boolean): string {
  return stable
    ? 'One or more event-specific facts are indeterminate at a calculation boundary. The slot is retained, its raw score is unchanged, and the maximum rating is Good pending review.'
    : 'Sampled states changed within this window, and one or more event-specific facts are indeterminate. The slot is retained, its raw score is unchanged, and the maximum rating is Good pending review.';
}

export function muChartBoundaryMessage(screening: MuChartBoundaryState): string {
  if (screening.boundaryConventionUncertain) {
    return 'This window touches the five-minute Lagna convention guard at an edge. House-dependent checks remain unresolved; sign-based aspects are still evaluated.';
  }
  if (screening.needsReview) return muReviewBoundaryMessage(screening.stable);
  if (screening.qualificationFailed) {
    return 'At least one event-specific condition was conclusively not met. The slot is retained, its raw score is unchanged, and the maximum rating is Good; this is not an unknown or review result.';
  }
  return screening.stable
    ? 'The result was stable across every sampled Lagna-stable state in this window.'
    : 'Sampled states changed, but every controlling outcome was resolved automatically.';
}

export function muDaylightOutcomeLabel(status: string): string {
  if (status === 'pass') return 'Required daylight check passed';
  if (status === 'fail') return 'Day removed by daylight rule';
  return 'Boundary could not be verified · day removed';
}

export function muPersonalOutcomeLabel(outcome: MuChartOutcomeState): string {
  if (outcome.status === 'pass') return 'Passed';
  if (outcome.effect === 'prefer' && outcome.status === 'fail') {
    return 'Preference not present';
  }
  if (outcome.status === 'unknown') return 'Could not verify';
  return 'Not met';
}

export function muRoleStatus(
  roleProfile: { name: string } | null,
  chartEnrichment: MuRoleEnrichmentState | null,
): string {
  if (!roleProfile) {
    return 'No participant selected · source-specific personal checks remain unknown';
  }
  if (chartEnrichment?.state === 'screened' || chartEnrichment?.screenedCount) {
    return `${roleProfile.name} · evaluated locally against the source-specific personal rules`;
  }
  if (chartEnrichment?.state === 'unsupported-system') {
    return `${roleProfile.name} selected · source-specific personal checks were not run for this system`;
  }
  if (chartEnrichment?.state === 'not-run') {
    return `${roleProfile.name} selected · there was no shortlisted slot to evaluate`;
  }
  if (chartEnrichment?.state === 'disabled') {
    return `${roleProfile.name} selected · source-specific personal checks are not active in this build`;
  }
  return `${roleProfile.name} selected · source-specific personal checks could not run without exact chart facts`;
}

export function muDroppedOutcomeLabel(status: string): string {
  if (status === 'pass') return 'passed';
  if (status === 'fail') return 'failed';
  return 'could not be verified';
}

export function muChartRemovalRow(rule): string {
  let evidence = '';
  if (rule.evidence?.length) {
    evidence = `<small>Observed: ${htmlEsc(rule.evidence.join(' '))}</small>`;
  }
  return `<li><strong>${htmlEsc(rule.label)}</strong> · ${rule.count} slot${muPluralSuffix(rule.count)}${evidence}</li>`;
}

export function muChartProvenanceParts(
  sourceReferences,
  decisionPolicies,
  conventions,
) {
  const eventSourceSuffix = muPluralSuffix(sourceReferences.length);
  let decisionPolicyHtml = '';
  if (decisionPolicies.length) {
    decisionPolicyHtml = `<p class="mu-rule-reference mu-rule-policy">
                  <strong>Product ranking policy:</strong>
                  The source defines the chart condition. This project policy defines how a resolved failure or an unresolved fact changes removal, rating caps, or tie-break ordering.
                </p>`;
  }
  const conventionHtml = conventions.map(convention => (
    `<p class="mu-rule-reference mu-rule-convention">
                  <strong>Interpretation convention:</strong> ${htmlEsc(convention.label)}<br>
                  ${htmlEsc(convention.formula)}
                </p>`
  )).join('');
  let rankingPolicyClaimsHtml = '';
  if (decisionPolicies.length) {
    const claims = decisionPolicies.map(claim => `<code>${htmlEsc(claim)}</code>`).join(' · ');
    rankingPolicyClaimsHtml = `<p><strong>Ranking policy claim${muPluralSuffix(decisionPolicies.length)}:</strong> ${claims}</p>`;
  }
  const conventionClaimsHtml = conventions.map(convention => {
    let methodClaimsHtml = '';
    if (convention.claims.length) {
      const claims = convention.claims.map(claim => `<code>${htmlEsc(claim)}</code>`).join(' · ');
      methodClaimsHtml = `<br><strong>Method claims:</strong> ${claims}`;
    }
    return `<p><strong>Convention:</strong> <code>${htmlEsc(convention.id)}</code>${methodClaimsHtml}</p>`;
  }).join('');
  return {
    eventSourceSuffix,
    decisionPolicyHtml,
    conventionHtml,
    rankingPolicyClaimsHtml,
    conventionClaimsHtml,
  };
}

function muDayWindowListHtml(wins): string {
  return wins.map(w => `<span class="mu-tim"><b>${w.name}</b> ${w.ranges.join(', ')}</span>`).join('');
}

function muDayAngaChipsHtml(dc): string {
  const chips: string[] = [];
  if (dc.tithi) chips.push(`<span class="mu-angachip">🌙 ${dc.tithi}</span>`);
  if (dc.nakshatra) chips.push(`<span class="mu-angachip">⭐ ${dc.nakshatra}</span>`);
  if (dc.yoga) chips.push(`<span class="mu-angachip">🧘 ${dc.yoga} yoga</span>`);
  return chips.join('\n                ');
}

function muDaySummaryTimingsHtml(dc): string {
  const parts: string[] = [];
  if (dc.sunrise) parts.push(`<span>🌅 Sunrise ${dc.sunrise}</span>`);
  if (dc.abhijit) parts.push(`<span class="mu-t-aus">✨ Abhijit ${dc.abhijit}</span>`);
  if (dc.rahu) parts.push(`<span class="mu-t-warn">⛔ Rahu Kalam ${dc.rahu}</span>`);
  return parts.join('\n                  ');
}

export function muDayContextHtml(dc): string {
  if (!dc) return '';
  const auspiciousHtml = dc.auspicious.length
    ? `<div class="mu-tim-row">
                    <span class="mu-tim-lbl mu-t-aus">🟢 Auspicious</span>
                    <span class="mu-tim-wins mu-t-aus">${muDayWindowListHtml(dc.auspicious)}</span></div>`
    : '';
  const avoidHtml = dc.avoid.length
    ? `<div class="mu-tim-row">
                    <span class="mu-tim-lbl mu-t-warn">🔴 Avoid</span>
                    <span class="mu-tim-wins mu-t-warn">${muDayWindowListHtml(dc.avoid)}</span></div>`
    : '';
  return `<div class="mu-dayctx">
              <div class="mu-anga">
                ${muDayAngaChipsHtml(dc)}
              </div>
              <details class="mu-timings-d">
                <summary class="mu-timings">
                  ${muDaySummaryTimingsHtml(dc)}
                  <span class="mu-tim-toggle">all timings</span>
                </summary>
                <div class="mu-timings-full">
                  ${auspiciousHtml}
                  ${avoidHtml}
                </div>
              </details>
            </div>`;
}

export function muDroppedOutcomeHtml(outcomes): string {
  if (!outcomes?.length) return '';
  return `<ul class="mu-dropped-daylight" aria-label="Karnavedha daylight rule outcomes">
         ${outcomes.map(outcome => {
           const evidence = outcome.evidence?.length
             ? `<small>${htmlEsc(outcome.evidence.join(' '))}</small>`
             : '';
           return `<li class="mu-dropped-daylight--${outcome.status}">
           <strong>${htmlEsc(outcome.label)}</strong> · ${htmlEsc(muDroppedOutcomeLabel(outcome.status))}
           ${evidence}
         </li>`;
         }).join('')}
       </ul>`;
}

export function muChartReviewDetail(chartEnrichment): string {
  if (chartEnrichment?.boundaryReviewCount) {
    return ' · boundary-adjacent house checks held for review';
  }
  if (chartEnrichment?.reviewGatedCount) {
    return ' · unresolved chart facts held for review';
  }
  return '';
}

export function muChartStatusDispositionClass(disposition: string | null): string {
  return disposition ? ` mu-chart-status--screened-${disposition}` : '';
}

export function muChartValidationItems(screening, reasonGroups) {
  if (screening && Array.isArray(reasonGroups?.chart_remainder)) {
    return reasonGroups.chart_remainder;
  }
  return reasonGroups?.chart_validation;
}

export function muChartDispositionHtml(screening): string {
  if (screening?.needsReview) {
    return '<span class="mu-chart-disposition mu-chart-disposition--review">Review needed</span>';
  }
  if (screening?.qualificationFailed) {
    return '<span class="mu-chart-disposition mu-chart-disposition--capped">Condition not met · max Good</span>';
  }
  return '';
}

export function muSafetyTitle(activity: string): string {
  return activity === 'surgery'
    ? 'Medical care overrides timing'
    : 'Legal duties override timing';
}

export function muChartAssessorCanClaimComplete(
  activity: string,
  enrichment: MuChartCompletionState,
): boolean {
  if (enrichment.state !== 'screened' || enrichment.candidateLimitReached) return false;
  if (enrichment.boundaryReviewCount > 0 || enrichment.reviewGatedCount > 0) return false;
  return chartAssessorCompleteFor(activity);
}

export function muChartScreeningDisposition(
  enrichment: MuChartDispositionState,
): 'review' | 'capped' | 'bounded' | 'resolved' | null {
  if (enrichment.state !== 'screened') return null;
  if (enrichment.reviewGatedCount || enrichment.boundaryReviewCount) {
    return 'review';
  }
  if (enrichment.qualificationCappedCount) return 'capped';
  if (enrichment.candidateLimitReached) return 'bounded';
  return 'resolved';
}

const MU_COMPLETE_ASSESSMENT_TITLES: Record<string, string> = {
  annaprasana: 'Annaprasana event-specific chart assessment complete',
  gold: 'Gold event-specific chart clauses resolved',
  court: 'Court filing chart assessment complete',
  borrowing_money: 'Borrowing event-specific chart clause resolved',
};

export function muChartAssessmentTitle(
  activity: string,
  enrichment: MuChartCompletionState,
): string {
  if (enrichment.boundaryReviewCount) return 'Chart screening applied with boundary review';
  if (enrichment.reviewGatedCount) return 'Chart screening applied with unresolved facts';
  if (enrichment.candidateLimitReached) return 'Chart screening applied to a bounded candidate set';
  const completeTitle = MU_COMPLETE_ASSESSMENT_TITLES[activity];
  if (completeTitle && muChartAssessorCanClaimComplete(activity, enrichment)) {
    return completeTitle;
  }
  return activity === 'karnavedha'
    ? 'Karnavedha event checks resolved'
    : 'Exact chart screening applied';
}

export function muSafetyOverrideFor(activity: string) {
  if (activity !== 'surgery' && activity !== 'court') return null;
  return muManualCheckRows(activity).find(
    row => row.purpose === 'safety_override',
  )?.text || null;
}

const MU_COMPLETE_SCOPE_DETAILS: Record<string, readonly [string, string]> = {
  annaprasana: [
    ' · all six Annaprasana event-specific clauses resolved; the general election-chart baseline #284 remains open',
    ' · all six Annaprasana event-specific clauses attempted; unresolved or bounded outcomes remain review-gated; the general election-chart baseline #284 remains open',
  ],
  court: [
    ' · all five Court filing clauses resolved; two mandatory gates, two score-neutral preferences, and one non-ranking information pattern were evaluated',
    ' · all five Court filing clauses attempted; unresolved, boundary-adjacent, or bounded outcomes remain visibly incomplete',
  ],
  borrowing_money: [
    ' · the Raman same-Rasi Chandra–Kuja/Shani prohibition resolved; purpose-specific qualitative judgment and the shared election baseline remain manual',
    ' · the Raman same-Rasi Chandra–Kuja/Shani prohibition was attempted; unresolved or bounded outcomes remain review-gated, and the shared election baseline remains incomplete',
  ],
};

function muKarnavedhaScopeDetail(hasScreeningReview: boolean, candidateLimitReached: boolean): string {
  if (hasScreeningReview) {
    return ' · daylight Tithi and Nakshatra gates resolved; the vacant-8th chart gate has an unresolved fact; the general election-chart baseline is not assessed';
  }
  if (candidateLimitReached) {
    return ' · daylight Tithi and Nakshatra gates resolved; the vacant-8th chart gate was attempted on a bounded candidate set; the general election-chart baseline is not assessed';
  }
  return ' · daylight Tithi, daylight Nakshatra and vacant-8th outcomes all resolved';
}

function muSpecificActivityScopeDetail(
  activity: string,
  chartEnrichment,
  hasScreeningReview: boolean,
): string | null {
  if (activity === 'gold') {
    return hasScreeningReview
      ? ' · all four Gold v1 event-specific clauses attempted; unresolved outcomes remain review-gated; the general election-chart baseline is not assessed'
      : ' · all four Gold v1 event-specific outcomes resolved; the general election-chart baseline is not assessed';
  }
  const completePair = MU_COMPLETE_SCOPE_DETAILS[activity];
  if (completePair) {
    return muChartAssessorCanClaimComplete(activity, chartEnrichment)
      ? completePair[0]
      : completePair[1];
  }
  if (activity === 'karnavedha') {
    return muKarnavedhaScopeDetail(
      hasScreeningReview,
      Boolean(chartEnrichment?.candidateLimitReached),
    );
  }
  return null;
}

export function muResultScopeDetail(activity, chartEnrichment, partialAssessor: boolean): string {
  const hasScreeningReview = Boolean(
    chartEnrichment?.boundaryReviewCount || chartEnrichment?.reviewGatedCount,
  );
  const specific = muSpecificActivityScopeDetail(
    activity, chartEnrichment, hasScreeningReview,
  );
  if (specific !== null) return specific;
  if (partialAssessor) {
    return ' · event-specific clauses computed; overall assessment remains partial/provisional because the shared baseline is not complete';
  }
  return hasScreeningReview ? '' : ' · every implemented event-specific outcome resolved';
}

export function muChartStatusFor(
  activity,
  chartEnrichment,
  hasManualChartGuidance: boolean,
  scopeDetail: string,
) {
  if (!chartEnrichment) return null;
  return {
    screened: {
      title: muChartAssessmentTitle(activity, chartEnrichment),
      detail: chartEnrichment.engine
        ? `${chartEnrichment.engine.name} ${chartEnrichment.engine.version} · ${chartEnrichment.engine.ayanamsha} · ${chartEnrichment.engine.ephemeris} planetary positions · ${chartEnrichment.engine.nodeConvention} lunar nodes · local Drik/Lahiri Lagna frame · whole-sign houses${muChartReviewDetail(chartEnrichment)}${scopeDetail}`
        : 'Every sampled Lagna-stable state checked',
    },
    'not-run': {
      title: 'Chart screening not run',
      detail: 'There was no Panchangam-shortlisted slot to send for chart projection.',
    },
    'manual-only': {
      title: hasManualChartGuidance
        ? 'Panchangam shortlist complete; chart review remains manual'
        : 'Panchangam shortlist complete',
      detail: hasManualChartGuidance
        ? 'This activity’s source guidance is qualitative and stays with a practitioner.'
        : 'No source-specific election-chart condition is defined for this general search.',
    },
    'unsupported-system': {
      title: 'Selected system kept separate',
      detail: 'Exact chart screening currently uses Drik/Lahiri, so it was not blended into this result.',
    },
    disabled: {
      title: 'Panchangam shortlist shown · review needed',
      detail: 'Exact chart screening is intentionally not active in this public build; no slot is presented as chart-screened.',
    },
    unavailable: {
      title: chartEnrichment.screenedCount
        ? 'Partial exact chart screening applied'
        : 'Panchangam shortlist shown',
      detail: chartEnrichment.screenedCount
        ? 'Only already-screened survivors are shown; every unprocessed candidate was withheld.'
        : 'Exact chart screening could not be reached; no slot is presented as chart-screened.',
    },
  }[chartEnrichment.state];
}

function muChartStatusHtml(params: {
  activity;
  chartEnrichment;
  chartStatus;
  sourceScope;
  partialAssessorDisclosure;
}): string {
  const {
    activity, chartEnrichment, chartStatus, sourceScope, partialAssessorDisclosure,
  } = params;
  if (!chartEnrichment || !chartStatus) return '';
  const disposition = muChartScreeningDisposition(chartEnrichment);
  const message = roleForActivity(activity)
    ? chartEnrichment.message
    : chartEnrichment.message.replace('chart or profile facts', 'chart facts');
  return `<section class="mu-chart-status mu-chart-status--${chartEnrichment.state}${muChartStatusDispositionClass(disposition)}" aria-label="Election-chart assessment status">
              <strong>${htmlEsc(chartStatus.title)}</strong>
              <span>${htmlEsc(message)}</span>
              <small>${htmlEsc(chartStatus.detail)}</small>
              ${sourceScope ? `<small class="mu-chart-source-scope"><b>Source scope:</b> ${htmlEsc(sourceScope)}</small>` : ''}
              ${partialAssessorDisclosure ? `<small class="mu-chart-assessment-boundary"><b>Assessment boundary:</b> ${htmlEsc(partialAssessorDisclosure)}</small>` : ''}
              <a href="${MU_CHART_METHOD_URL}">Verify the method and sources</a>
            </section>`;
}

function muNoSlotsResultHtml(options) {
  const {
    droppedEclipseDays, droppedModeDays, chartEnrichment,
    personalRemovalCount, droppedDays, safetyHtml, chartStatusHtml,
    personalRoleHtml, chartRemovalHtml, personalRemovalHtml, droppedHtml,
  } = options;
  const notes = [];
  if (droppedEclipseDays) notes.push(`${droppedEclipseDays} eclipse day(s) deferred`);
  if (droppedModeDays) notes.push(`${droppedModeDays} slot(s) filtered by chandra mode`);
  if (chartEnrichment?.chartRemovedCount) {
    notes.push(`${chartEnrichment.chartRemovedCount} shortlisted slot(s) failed an exact chart requirement`);
  }
  if (personalRemovalCount) {
    notes.push(`${personalRemovalCount} candidate slot(s) failed a profile-specific source rule`);
  }
  const daylightDropped = droppedDays.filter(
    day => Array.isArray(day.daylightOutcomes) && day.daylightOutcomes.length,
  );
  if (daylightDropped.length) {
    notes.push(
      `${daylightDropped.length} Karnavedha day(s) filtered: ${daylightDropped[0].reason}`,
    );
  }
  const suffix = notes.length ? ` · ${notes.join(', ')}` : '';
  const message = `No clear slots found${suffix}. Try more days, relax the standard, or clear the people above.`;
  return {
    message,
    html: `${safetyHtml}${chartStatusHtml}${personalRoleHtml}<p class="preview-error">${htmlEsc(message)}</p>${chartRemovalHtml}${personalRemovalHtml}${droppedHtml}`,
  };
}

function muAnnounceResult(top, chartEnrichment, chartStatus): void {
  const announcement = document.getElementById('mu-result-announcement');
  if (!announcement) return;
  const cappedCount = chartEnrichment?.qualificationCappedCount || 0;
  const reviewCount = chartEnrichment?.reviewGatedCount || 0;
  const overlapCount = chartEnrichment?.overlappingDispositionCount || 0;
  const chartCounts = chartEnrichment?.state === 'screened' ? (
    ` ${cappedCount} retained slot${muPluralSuffix(cappedCount)} capped by a conclusive miss; `
    + `${reviewCount} retained slot${muPluralSuffix(reviewCount)} review-gated by an unknown; `
    + `${overlapCount} included in both counts.`
  ) : '';
  announcement.textContent = `${top.length} slot${muPluralSuffix(top.length)} found. ${chartStatus?.title || 'Search complete'}.${chartCounts}`;
}

const MU_SHARE_BUTTON_HTML = `<button class="wa-share-mini" style="position:static;width:28px;height:28px;flex:none;margin-left:auto;" title="Share these slots on WhatsApp" aria-label="Share on WhatsApp" onclick="shareMuhurtaOnWhatsApp()"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12.04 2a9.9 9.9 0 0 0-8.46 15.1L2 22l5.05-1.55A9.9 9.9 0 1 0 12.04 2zm0 18.1a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3 .92.93-2.92-.2-.3a8.2 8.2 0 1 1 6.75 3.63zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.13-.17.24-.64.8-.78.96-.14.16-.29.18-.53.06a6.7 6.7 0 0 1-3.35-2.93c-.25-.43.25-.4.72-1.34.08-.16.04-.3-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.42-.55-.43h-.47c-.16 0-.43.06-.65.3-.22.25-.85.84-.85 2.04 0 1.2.88 2.36 1 2.52.12.16 1.72 2.63 4.17 3.69.58.25 1.04.4 1.4.51.58.19 1.11.16 1.53.1.47-.07 1.46-.6 1.67-1.18.2-.58.2-1.07.14-1.18-.06-.1-.22-.16-.47-.28z"/></svg></button>`;

function muFmtShortDate(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function muFmtIsoShortDate(iso: string): string {
  const [y, mo, da] = iso.split('-').map(Number);
  return muFmtShortDate(new Date(y, mo - 1, da));
}

function muLineClass(item: string): string {
  if (/\(\+\d+\)\s*$/.test(item)) return 'mu-pos';
  if (/\(-\d+\)\s*$/.test(item)) return 'mu-neg';
  if (/rectifies/i.test(item)) return 'mu-pos';
  if (/not rectified|remains a personal caution|puja recommended/i.test(item)) return 'mu-caution';
  return '';
}

function muCapitalize(item: string): string {
  return item.charAt(0).toUpperCase() + item.slice(1);
}

function muRenderReasonGroup(label: string, items: string[] | undefined, extraClass = ''): string {
  if (!items?.length) return '';
  const lis = items.map(it => `<li class="${muLineClass(it)}">${htmlEsc(muCapitalize(it))}</li>`).join('');
  return `<div class="mu-rg ${extraClass}">
              <span class="mu-rg-label">${htmlEsc(label)}</span>
              <ul class="mu-rg-items">${lis}</ul>
            </div>`;
}

function muRenderChartValidationGroup(items: string[] | undefined): string {
  if (!items?.length) return '';
  const lis = items.map(it => `<li>${htmlEsc(muCapitalize(it))}</li>`).join('');
  return `<div class="mu-rg mu-rg-validation">
              <span class="mu-rg-label">Still needs practitioner review</span>
              <div class="mu-rg-content">
                <p>The source also gives broader chart guidance that is not a complete deterministic algorithm. Automated clauses appear above; a practitioner must interpret what remains:</p>
                <ul class="mu-rg-items">${lis}</ul>
              </div>
            </div>`;
}

function muExtractScreeningProvenance(outcomes) {
  const sourceReferences = Array.from(new Map<string, { claim: string; locator: string }>(
    outcomes.map(outcome => [
      outcome.sourceClaim,
      { claim: outcome.sourceClaim, locator: outcome.sourceLocator },
    ]),
  ).values());
  const decisionPolicies = [...new Set(
    outcomes
      .map(outcome => outcome.decisionPolicyClaim)
      .filter((claim): claim is string => !!claim),
  )];
  const conventions = Array.from(new Map<string, {
    id: string; label: string; formula: string; claims: string[];
  }>(outcomes
    .filter(outcome => outcome.conventionId)
    .map(outcome => [outcome.conventionId, {
      id: outcome.conventionId,
      label: outcome.conventionLabel || outcome.conventionId,
      formula: outcome.formula || '',
      claims: outcome.methodClaims || [],
    }])).values());
  return { sourceReferences, decisionPolicies, conventions };
}

function muRenderChartOutcomeItem(outcome): string {
  const label = muChartOutcomeLabel(outcome);
  const evidence = Array.isArray(outcome.evidence) && outcome.evidence.length
    ? `<small>Observed: ${htmlEsc(outcome.evidence.join(' '))}</small>`
    : '';
  return `<li class="mu-chart-rule mu-chart-rule--${outcome.effect} mu-chart-rule--${outcome.status}">
                <span>${htmlEsc(muCapitalize(outcome.label))}</span>
                <b>${label}</b>
                ${evidence}
              </li>`;
}

function muRenderComputedChartGroup(screening): string {
  if (!screening?.outcomes?.length) return '';
  const lis = screening.outcomes.map(muRenderChartOutcomeItem).join('');
  const boundary = muChartBoundaryMessage(screening);
  const { sourceReferences, decisionPolicies, conventions } =
    muExtractScreeningProvenance(screening.outcomes);
  const {
    eventSourceSuffix,
    decisionPolicyHtml,
    conventionHtml,
    rankingPolicyClaimsHtml,
    conventionClaimsHtml,
  } = muChartProvenanceParts(sourceReferences, decisionPolicies, conventions);
  return `<section class="mu-rg mu-rg-computed" aria-label="Computed election-chart checks">
              <h4 class="mu-rg-label">Computed chart checks</h4>
              <div class="mu-rg-content">
                <ul class="mu-rg-items">${lis}</ul>
                <p class="mu-chart-boundary">${boundary}</p>
                <p class="mu-rule-reference"><strong>Event source${eventSourceSuffix}:</strong>
                  ${sourceReferences.map(reference => htmlEsc(reference.locator)).join('<br>')}
                </p>
                ${decisionPolicyHtml}
                ${conventionHtml}
                <details class="mu-technical-provenance">
                  <summary>Technical provenance</summary>
                  <p><strong>Event claim${eventSourceSuffix}:</strong> ${sourceReferences.map(reference => `<code>${htmlEsc(reference.claim)}</code>`).join(' · ')}</p>
                  ${rankingPolicyClaimsHtml}
                  ${conventionClaimsHtml}
                </details>
                <p class="mu-rule-reference"><a href="${MU_CHART_METHOD_URL}">Method, formulas, assumptions and exact references</a></p>
              </div>
            </section>`;
}

function muRenderComputedDaylightGroup(outcomes): string {
  if (!outcomes?.length) return '';
  const lis = outcomes.map(outcome => {
    const label = muDaylightOutcomeLabel(outcome.status);
    const evidence = Array.isArray(outcome.evidence) && outcome.evidence.length
      ? `<small>Observed: ${htmlEsc(outcome.evidence.join(' '))}</small>`
      : '';
    return `<li class="mu-chart-rule mu-chart-rule--reject mu-chart-rule--${outcome.status}">
                <span>${htmlEsc(muCapitalize(outcome.label))}</span>
                <b>${label}</b>
                ${evidence}
              </li>`;
  }).join('');
  const first = outcomes[0];
  return `<section class="mu-rg mu-rg-computed mu-rg-daylight" aria-label="Computed Karnavedha daylight checks">
              <h4 class="mu-rg-label">Computed daylight checks</h4>
              <div class="mu-rg-content">
                <ul class="mu-rg-items">${lis}</ul>
                <p class="mu-chart-boundary">Evaluated once for this day over the half-open interval [local sunrise, local sunset), using the feed's published Tithi and Nakshatra transition boundaries rather than candidate-window samples. A same-minute sunset boundary stays unknown.</p>
                <p class="mu-rule-reference"><strong>Event source:</strong> ${htmlEsc(first.sourceLocator)}</p>
                <details class="mu-technical-provenance">
                  <summary>Technical provenance</summary>
                  <p><strong>Event claim:</strong> <code>${htmlEsc(first.sourceClaim)}</code><br><strong>Named policy:</strong> <code>${htmlEsc(first.policyId)}</code><br><strong>Policy claim:</strong> <code>${htmlEsc(first.decisionPolicyClaim)}</code></p>
                </details>
                <p class="mu-rule-reference"><a href="${MU_CHART_METHOD_URL}">Method, boundary semantics and source crosswalk</a></p>
              </div>
            </section>`;
}

function muRenderPersonalChecksGroup(outcomes, evidence): string {
  if (!outcomes?.length) {
    return muRenderReasonGroup('Profile-specific check', evidence, 'mu-rg-personal');
  }
  const lis = outcomes.map((outcome, index) => {
    const label = muPersonalOutcomeLabel(outcome);
    return `<li class="mu-personal-rule mu-personal-rule--${outcome.status}">
                <span>${htmlEsc(muCapitalize(outcome.label))}</span>
                <b>${label}</b>
                ${evidence?.[index] ? `<small>${htmlEsc(evidence[index])}</small>` : ''}
                <span class="mu-rule-claim">Source record <code>${htmlEsc(outcome.sourceClaim)}</code></span>
              </li>`;
  }).join('');
  const sourceLocator = outcomes.find(outcome => outcome.sourceLocator)?.sourceLocator;
  return `<div class="mu-rg mu-rg-personal-computed">
              <span class="mu-rg-label">Profile-specific checks</span>
              <div class="mu-rg-content">
                <ul class="mu-rg-items">${lis}</ul>
                ${sourceLocator ? `<p class="mu-rule-reference">Reference: ${htmlEsc(sourceLocator)} · <a href="${MU_CHART_METHOD_URL}">method and source crosswalk</a></p>` : ''}
              </div>
            </div>`;
}

function muRenderSlotReasonDetails(slot, tier: string): string {
  const rg = slot.reasonGroups;
  if (!rg) {
    return `<details class="mu-reason-details"><summary>Why this slot ranked here</summary><span class="mu-reasons">${slot.reasons.map(reason => htmlEsc(reason)).join(' · ')}</span></details>`;
  }
  return `<details class="mu-reason-details">
           <summary>Why this slot earned its ${tier} rating</summary>
           <div class="mu-rgroups">
             ${muRenderReasonGroup('Slot quality', rg.slot_quality)}
             ${muRenderReasonGroup('Day quality', rg.day_quality)}
             ${muRenderReasonGroup('Group fit', rg.group_fit)}
             ${muRenderPersonalChecksGroup(rg.personal_outcomes, rg.personal_source)}
             ${muRenderReasonGroup('Activity', rg.activity_match)}
             ${muRenderComputedDaylightGroup(rg.day_source_outcomes)}
             ${muRenderComputedChartGroup(slot.chartScreening)}
             ${muRenderChartValidationGroup(muChartValidationItems(slot.chartScreening, rg))}
             ${muRenderReasonGroup('About this election', rg.information, 'mu-rg-information')}
             ${muRenderReasonGroup('Practical checks', rg.practical, 'mu-rg-practical')}
             ${muRenderReasonGroup('Important nuance', rg.notes, 'mu-rg-notes')}
           </div>
         </details>`;
}

function muRenderSlotCard(slot): string {
  const tier = slot.tier || muScoreTier(slot.score);
  const tierClass = `mu-tier-${tier.toLowerCase()}`;
  return `<div class="mu-slot">
              <span class="mu-when">${muFmtShortDate(slot.d)} · ${muToT(slot.s0)} to ${muToT(slot.e0)}</span>
              <span class="mu-tier ${tierClass}">${tier}</span>
              <span class="mu-score">score ${slot.score}</span>
              ${muChartDispositionHtml(slot.chartScreening)}
              ${muDayContextHtml(slot.dayCtx)}
              ${muRenderSlotReasonDetails(slot, tier)}
            </div>`;
}

function muRenderDroppedDaysHtml(droppedDays): string {
  if (!droppedDays.length) return '';
  const items = droppedDays.map(dd =>
    `<li><span class="dd-date">${muFmtIsoShortDate(dd.date)}</span> · ${htmlEsc(dd.reason)}${muDroppedOutcomeHtml(dd.daylightOutcomes)}</li>`,
  ).join('');
  return `<details class="mu-dropped"><summary>${droppedDays.length} day${muPluralSuffix(droppedDays.length)} filtered · see why</summary>
         <ul>${items}</ul>
       </details>`;
}

function muBuildRemovalDetails(chartEnrichment, droppedPersonalRules) {
  const personalRemovalCount = chartEnrichment?.personalRemovedCount
    ?? droppedPersonalRules.reduce((total, rule) => total + rule.count, 0);
  const personalRemovalHtml = personalRemovalCount
    ? `<details class="mu-personal-removals">
         <summary>${personalRemovalCount} candidate slot${muPluralSuffix(personalRemovalCount)} removed by profile-specific source rules</summary>
         <ul>${droppedPersonalRules.map(rule => `<li>${htmlEsc(rule.label)} · ${rule.count} slot${muPluralSuffix(rule.count)}</li>`).join('')}</ul>
       </details>`
    : '';
  const chartRemovedRules = chartEnrichment?.chartRemovedRules || [];
  const chartRemovalHtml = chartEnrichment?.chartRemovedCount
    ? `<details class="mu-chart-removals">
         <summary>${chartEnrichment.chartRemovedCount} candidate slot${muPluralSuffix(chartEnrichment.chartRemovedCount)} removed by exact event-chart rules</summary>
         <ul>${chartRemovedRules.map(rule => muChartRemovalRow(rule)).join('')}</ul>
       </details>`
    : '';
  return { personalRemovalCount, personalRemovalHtml, chartRemovalHtml };
}

function muBuildResultSections(result) {
  const {
    chartEnrichment,
    activity,
    roleProfile = null,
    droppedDays = [],
    droppedPersonalRules = [],
  } = result;
  const partialAssessor = automatedRulesFor(activity).length > 0
    && !chartAssessorCompleteFor(activity);
  const hasManualChartGuidance = Boolean(
    muClassifyManualChecks(activity).chart.length || partialAssessor,
  );
  const sourceScope = (MU_ACTIVITY[activity] as { source_scope?: string })?.source_scope || null;
  const partialAssessorDisclosure = muEventSpecificCompletionDisclosure(activity, chartEnrichment);
  const scopeDetail = muResultScopeDetail(activity, chartEnrichment, partialAssessor);
  const chartStatus = muChartStatusFor(
    activity, chartEnrichment, hasManualChartGuidance, scopeDetail,
  );
  const chartStatusHtml = muChartStatusHtml({
    activity, chartEnrichment, chartStatus, sourceScope, partialAssessorDisclosure,
  });
  const roleRequirement = roleForActivity(activity);
  const personalRoleHtml = roleRequirement
    ? `<div class="mu-personal-role">
         <strong>${htmlEsc(roleRequirement.label)}</strong>
         <span>${htmlEsc(muRoleStatus(roleProfile, chartEnrichment))}</span>
       </div>`
    : '';
  const removals = muBuildRemovalDetails(chartEnrichment, droppedPersonalRules);
  const safetyOverride = muSafetyOverrideFor(activity);
  const safetyHtml = safetyOverride
    ? `<aside class="mu-safety-override" role="note">
         <strong>${muSafetyTitle(activity)}</strong>
         <span>${htmlEsc(safetyOverride)}</span>
       </aside>`
    : '';
  return {
    chartStatus,
    chartStatusHtml,
    personalRoleHtml,
    ...removals,
    safetyHtml,
    droppedHtml: muRenderDroppedDaysHtml(droppedDays),
  };
}

const MU_RANKING_NOTE_HTML = `<p class="mu-ranking-note">Excellent slots appear before Good ones. Mandatory chart failures remove a slot. A conclusive event-specific qualification miss retains the slot, leaves its raw score unchanged, and sets Good as its maximum rating. A calculation-boundary unknown also retains the slot and sets the same maximum pending review. Source preferences only break ties; they do not inflate the Panchangam score. Informational patterns do not change ranking and do not support an adverse prediction when absent.</p>`;

const MU_PREVIEW_NOTE_HTML = `<p class="preview-note" style="margin-top:0.5rem;">Each slot's score is the sum of the (+n)/(-n) bonuses across
       Slot quality (choghadiya, Abhijit/Amrita overlap), Day quality (Siddhi yogas, Nitya yoga, Rikta tithi),
       Group fit (per-person tarabalam and chandrabalam), and Activity match (preferred tithi class / vara).
       Being clear of every inauspicious window is a requirement, not a bonus. The tier reflects this score's
       rank within this search, capped below Excellent whenever a named dosha or unresolved review is present.
       Exact event-specific election-chart checks are evaluated at both sides of every known Lagna transition in each window; a failed
       mandatory rule removes the slot, a conclusive qualification miss retains it with unchanged raw score and a maximum Good rating, and a source preference only breaks ties. Houses use the same local Drik/Lahiri
       Lagna frame as the shortlist. A window touching the five-minute transition-convention guard at either edge remains
       review-gated.</p>`;

function muConsultationLink({ activity, context }): HTMLAnchorElement {
  return consultationLink(
    'Need help choosing? Ask on WhatsApp',
    [
      'I would like help choosing a muhurtam.',
      '',
      `For: ${MU_ACT_LABEL[activity]}`,
      `Place: ${context.cityLabel}`,
      `Dates: ${context.fromIso} to ${context.toIso}`,
    ].join('\n'),
    'Muhurtam',
  );
}

export function renderMuhurta() {
  const result = getMuhurtaResult();
  if (!result) return;
  const box = document.getElementById('mu-result');
  const {
    top,
    chartEnrichment,
    droppedEclipseDays = 0,
    droppedModeDays = 0,
    droppedDays = [],
  } = result;
  const sections = muBuildResultSections(result);
  if (!top.length) {
    const noSlots = muNoSlotsResultHtml({
      droppedEclipseDays,
      droppedModeDays,
      chartEnrichment,
      personalRemovalCount: sections.personalRemovalCount,
      droppedDays,
      safetyHtml: sections.safetyHtml,
      chartStatusHtml: sections.chartStatusHtml,
      personalRoleHtml: sections.personalRoleHtml,
      chartRemovalHtml: sections.chartRemovalHtml,
      personalRemovalHtml: sections.personalRemovalHtml,
      droppedHtml: sections.droppedHtml,
    });
    box.innerHTML = noSlots.html;
    box.append(muConsultationLink(result));
    const announcement = document.getElementById('mu-result-announcement');
    if (announcement) announcement.textContent = noSlots.message;
    return;
  }
  box.innerHTML =
    `<div class="tb-summary"><span class="count">${top.length}</span>&nbsp;slot${muPluralSuffix(top.length)} found · ranked by tier, then score, then source preference${MU_SHARE_BUTTON_HTML}</div>`
    + sections.safetyHtml
    + sections.chartStatusHtml
    + sections.personalRoleHtml
    + sections.chartRemovalHtml
    + sections.personalRemovalHtml
    + MU_RANKING_NOTE_HTML
    + top.map(muRenderSlotCard).join('')
    + sections.droppedHtml
    + MU_PREVIEW_NOTE_HTML;
  box.querySelector('.tb-summary').after(muConsultationLink(result));
  muAnnounceResult(top, chartEnrichment, sections.chartStatus);
}

/** Select only non-personal result evidence for the public share payload. */
export function muShareableMuhurtaReasons(slot) {
  const groups = slot?.reasonGroups || {};
  return [
    ...(groups.slot_quality || []),
    ...(groups.day_quality || []),
    ...(groups.activity_match || []),
  ].filter(reason => reason !== 'clear of all inauspicious windows').slice(0, 3);
}

export function muChartShareScreeningLine(chartEnrichment) {
  if (chartEnrichment?.state === 'screened') {
    if (chartEnrichment.candidateLimitReached) {
      return `Exact chart screening reached its safety budget after ${chartEnrichment.screenedCount} candidate${chartEnrichment.screenedCount === 1 ? '' : 's'}; every shown survivor was screened, but lower-ranked candidates were not assessed.`;
    }
    return 'The automated, source-backed election-chart subset was checked across every sampled Lagna-stable state.';
  }
  if (chartEnrichment?.state === 'unavailable' && chartEnrichment.screenedCount > 0) {
    return `Partial exact chart screening was applied to ${chartEnrichment.screenedCount} candidate${chartEnrichment.screenedCount === 1 ? '' : 's'}; only already-screened survivors are included, and unprocessed candidates were withheld.`;
  }
  return 'Panchangam-ranked; exact election-chart screening was not applied.';
}

export function muChartShareIncludesRemainder(chartEnrichment) {
  return chartEnrichment?.state === 'screened'
    || (chartEnrichment?.state === 'unavailable' && chartEnrichment.screenedCount > 0);
}

function muShownSlotNeedsReview(slot): boolean {
  return Boolean(slot.chartScreening?.needsReview) || (
    Array.isArray(slot.reasonGroups?.personal_outcomes)
    && slot.reasonGroups.personal_outcomes.some(
      outcome => outcome?.status === 'unknown')
  );
}

function muEventShareScopeLine(activity: string): string | null {
  if (activity === 'gold') {
    return 'Gold v1 assesses four event-specific clauses; the general election-chart baseline is not assessed.';
  }
  if (activity === 'annaprasana') {
    return 'Annaprasana v1 assesses six event-specific chart clauses; the general election-chart baseline #284 remains open.';
  }
  if (activity === 'karnavedha') {
      return 'Karnavedha v1 assesses two daylight-limb gates and the vacant-eighth chart clause; the general election-chart baseline is not assessed.';
  }
  if (activity === 'court') {
    return 'Court filing v1 assesses five Raman clauses: two mandatory gates, two score-neutral preferences, and one non-ranking information pattern. It does not predict a legal outcome.';
  }
  if (activity === 'borrowing_money') {
    return 'Borrowing v1 applies the primary borrower Janma-star gate locally and assesses Raman’s same-Rasi Chandra–Kuja/Shani prohibition. Purpose-specific qualitative judgment and the shared election baseline remain manual.';
  }
  return null;
}

function muResolvedEventClauseLine(
  activity: string,
  qualificationCapped: number,
  reviewGated: number,
): string {
  if (activity === 'annaprasana') {
    return reviewGated
      ? 'All six Annaprasana event-specific chart clauses were attempted; unresolved facts still require review.'
      : 'All six Annaprasana event-specific chart clauses were evaluated and resolved.';
  }
  if (reviewGated) {
    return 'All disclosed event chart clauses were attempted; unresolved facts still require review.';
  }
  if (qualificationCapped) {
    return 'All disclosed event chart clauses were evaluated; one or more qualifications were not met and the affected ratings were capped.';
  }
  return 'All disclosed event chart clauses were evaluated and resolved under the documented interpretation convention.';
}

export function muChartCompletionShareLines(
  ...args: [
    activity: string,
    chartEnrichment: { candidateLimitReached?: boolean; screenedCount?: number },
    remainder: readonly unknown[],
    qualificationCapped: number,
    reviewGated: number,
  ]
): string[] {
  const [activity, chartEnrichment, remainder, qualificationCapped, reviewGated] = args;
  const lines: string[] = [];
  const assessorPartial = automatedRulesFor(activity).length > 0
    && !chartAssessorCompleteFor(activity);
  if (assessorPartial) {
    lines.push('This event assessor is still partial/provisional; the event-specific clauses are computed, but they are not complete chart certification because the shared baseline remains unresolved.');
  }
  if (chartEnrichment.candidateLimitReached) {
    const screened = chartEnrichment.screenedCount ?? 0;
    lines.push(`The chart-search safety budget was reached after ${screened} candidate${muPluralSuffix(screened)}; every shown slot was screened, but lower-ranked candidates were not assessed.`);
    return lines;
  }
  if (!remainder.length) {
    lines.push(muResolvedEventClauseLine(activity, qualificationCapped, reviewGated));
    return lines;
  }
  lines.push(
    'The automated, source-backed election-chart clauses were checked across every sampled Lagna-stable state.',
    'Qualitative chart or ritual checks still require practitioner review; see the result details.',
  );
  return lines;
}

function muPluralWord(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

function muChartCountShareLines(
  qualificationCapped: number,
  reviewGated: number,
  overlapping: number,
): string[] {
  const lines: string[] = [];
  if (qualificationCapped) {
    lines.push(`${qualificationCapped} shown slot${muPluralSuffix(qualificationCapped)} had a conclusive event-specific condition miss; ${muPluralWord(qualificationCapped, 'it was', 'they were')} retained with unchanged raw score and a maximum Good rating.`);
  }
  if (reviewGated) {
    lines.push(`${reviewGated} shown slot${muPluralSuffix(reviewGated)} ${muPluralWord(reviewGated, 'is', 'are')} indeterminate at a calculation boundary or missing fact and ${muPluralWord(reviewGated, 'remains', 'remain')} review-gated.`);
  }
  if (overlapping) {
    lines.push(`${overlapping} shown slot${muPluralWord(overlapping, ' is', 's are')} included in both counts because a conclusive miss and a separate unknown coexist.`);
  }
  return lines;
}

function muChartShareDetailLines(top, activity, chartEnrichment): string[] {
  const remainder = chartManualRemaindersFor(activity) || [];
  const qualificationCapped = top.filter(
    slot => slot.chartScreening?.qualificationFailed).length;
  const reviewGated = top.filter(muShownSlotNeedsReview).length;
  const overlapping = top.filter(
    slot => slot.chartScreening?.qualificationFailed
      && muShownSlotNeedsReview(slot)).length;
  const scopeLine = muEventShareScopeLine(activity);
  return [
    ...(scopeLine ? [scopeLine] : []),
    ...muChartCompletionShareLines(
      activity, chartEnrichment, remainder, qualificationCapped, reviewGated,
    ),
    ...muChartCountShareLines(qualificationCapped, reviewGated, overlapping),
    `Method: https://panchangam.astrochaganti.com${MU_CHART_METHOD_URL}`,
  ];
}


export function shareMuhurtaOnWhatsApp() {
  const result = getMuhurtaResult();
  if (!result?.top.length) return;
  const { top, activity, chartEnrichment, context } = result;
  const fmtD = d => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const lines = [];
  lines.push(
    `⏱ *Good time slots · ${MU_ACT_LABEL[activity]}*`,
    `📍 ${context.cityLabel} · ${context.fromIso} to ${context.toIso}`,
  );
  if (roleForActivity(activity)) {
    lines.push('Source-specific personal checks were applied locally when possible; profile details are intentionally omitted from this share.');
  }
  lines.push(muChartShareScreeningLine(chartEnrichment));
  if (muChartShareIncludesRemainder(chartEnrichment)) {
    lines.push(...muChartShareDetailLines(top, activity, chartEnrichment));
  }
  lines.push('');
  top.slice(0, 5).forEach(s => {
    lines.push(`• ${s.tier || muScoreTier(s.score)} · ${fmtD(s.d)} · ${muToT(s.s0)} to ${muToT(s.e0)}`);
    const shareableReasons = muShareableMuhurtaReasons(s);
    if (shareableReasons.length) lines.push(`   ${shareableReasons.join(' · ')}`);
  });
  lines.push(
    '',
    'Every slot is clear of Rahu Kalam, Varjyam and all inauspicious windows.',
    'Find your own: https://panchangam.astrochaganti.com/?src=share-slots#tarabalam',
  );
  gcEvent('share-slots');
  window.open('https://wa.me/?text=' + encodeURIComponent(lines.join('\n')), '_blank');
}
