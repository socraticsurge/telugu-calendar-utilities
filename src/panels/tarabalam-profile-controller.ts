import { htmlEsc } from '../lib/html';
import {
  GUEST_BIRTH_PROFILE_STORAGE_KEY,
  GUEST_PROFILE_COMMIT_STORAGE_KEY,
  GUEST_PROFILE_STORAGE_KEY,
  MAX_GUEST_PROFILES,
  guestProfileReadiness,
  mergeLegacyGuestProfileRow,
  removeLegacyGuestProfileRow,
  readLegacyGuestProfileRows,
  writeLegacyGuestProfileRows,
  type GuestProfile,
  type GuestProfileSnapshot,
  type GuestProfileStore,
  type ProfileStorage,
} from '../lib/guest-profile-store';
import {
  loadMuhurtamRoleSelections,
  loadMuhurtamProfileSelection,
  saveMuhurtamRoleSelection,
  saveMuhurtamProfileSelection,
  toggleMuhurtamProfileSelection,
  type JourneyGuestProfile,
} from '../lib/profile-selection';
import { NAKSHATRA_NAMES, RASI_NAMES, rasiFromStar } from '../data/rasis';
import { roleForActivity } from '../scorer/personal-election-screening';
import {
  borrowingPurposeContext,
  borrowingPurposeLabel,
  type BorrowingPurpose,
} from '../scorer/borrowing-context';

const TB_NAKSHATRAS = NAKSHATRA_NAMES;
const TB_RASIS = RASI_NAMES;

export interface TarabalamProfileRuntime {
  invalidateMuhurtaSearch(announce?: boolean): void;
  clearResults(): void;
}

type TarabalamPada = 1 | 2 | 3 | 4;

export interface TarabalamProfileActions {
  createProfile(trigger: HTMLElement): void;
  editProfile(id: string, trigger: HTMLElement): void;
  manageProfiles(trigger: HTMLElement): void;
}

export interface TarabalamProfilesController {
  render(): void;
  destroy(): void;
  getParticipants(): JourneyGuestProfile[];
  getSelectedIds(): string[];
  getRoleParticipant(activity: string): JourneyGuestProfile | null;
  getBorrowingPurpose(): BorrowingPurpose;
  selectProfile(id: string): boolean;
}

interface ManualParticipant {
  id: string;
  name: string;
  nak: string;
  pada: TarabalamPada | null;
  lagna: string | null;
}

interface InternalTarabalamProfilesController extends TarabalamProfilesController {
  addManualParticipant(): void;
  removeManualParticipant(index: number): void;
  clearParticipants(): void;
}

interface ManualSelectConfig {
  labelText: string;
  value: string;
  values: ReadonlyArray<readonly [string, string]>;
  onChange: (value: string) => void;
  participantId: string;
  field: string;
}

interface ProfileControllerState {
  readonly root: HTMLElement;
  readonly store: GuestProfileStore;
  readonly actions: TarabalamProfileActions;
  readonly runtime: TarabalamProfileRuntime;
  readonly selectionStorage: ProfileStorage;
  readonly activitySelect: HTMLSelectElement | null;
  snapshot: GuestProfileSnapshot;
  selection: ReturnType<typeof loadMuhurtamProfileSelection>;
  manualParticipants: ManualParticipant[];
  transientIssue: string | null;
  roleSelectionState: ReturnType<typeof loadMuhurtamRoleSelections>;
  readonly roleSelections: Map<string, string>;
  borrowingPurpose: BorrowingPurpose;
  render: () => void;
  addManual: () => void;
  removeManual: (index: number) => void;
}

let TB_PROFILE_CONTROLLER: InternalTarabalamProfilesController | null = null;
let TB_MANUAL_SEQUENCE = 0;
let TB_LEGACY_ROWS = 1;

function tbNode<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tbButton(text: string, className = 'tb-add'): HTMLButtonElement {
  const node = tbNode('button', className, text);
  node.type = 'button';
  return node;
}

function tbFocusAfterManualRemoval(root: HTMLElement, removedIndex: number): void {
  const removeButtons = root.querySelectorAll<HTMLButtonElement>(
    'button[data-action="remove-manual"]',
  );
  if (removeButtons.length) {
    removeButtons[Math.min(removedIndex, removeButtons.length - 1)]?.focus();
    return;
  }
  root.querySelector<HTMLButtonElement>('button[data-action="add-manual"]')?.focus();
}

function tbRestoreProfileSelectionFocus(root: HTMLElement, profileId: string): void {
  const target = Array.from(
    root.querySelectorAll<HTMLInputElement>('input[data-profile-selection]'),
  ).find(candidate => candidate.dataset.profileSelection === profileId);
  target?.focus();
}

function tbRestoreManualFieldFocus(
  root: HTMLElement,
  participantId: string,
  field: string,
): void {
  const target = Array.from(
    root.querySelectorAll<HTMLElement>('[data-manual-participant][data-manual-field]'),
  ).find(candidate =>
    candidate.dataset.manualParticipant === participantId
    && candidate.dataset.manualField === field);
  target?.focus();
}

function tbAppendOption(select: HTMLSelectElement, value: string, label: string): void {
  const option = tbNode('option', undefined, label);
  option.value = value;
  select.append(option);
}

function tbDisplayName(profile: Readonly<GuestProfile>): string {
  return profile.name || 'Unnamed profile';
}

function tbSelectionStorage(): ProfileStorage {
  try {
    return globalThis.localStorage;
  } catch {
    return {
      getItem: () => { throw new Error('storage unavailable'); },
      setItem: () => { throw new Error('storage unavailable'); },
    };
  }
}

const TB_STORE_ISSUE_MESSAGES: Readonly<Record<string, string>> = {
  'malformed-storage': 'Saved profile data was unreadable and has been reset safely.',
  'uncommitted-birth-storage':
    'A saved birth calculation could not be verified. Manual profile details remain available.',
  'unsupported-storage-version':
    'These profiles use a newer or unrecognized format. They are available for this session, but changes cannot be saved here.',
  'storage-unavailable':
    'Browser storage is unavailable. Profile choices work for this page only.',
};

function tbProfileStoreIssue(snapshot: GuestProfileSnapshot): string | null {
  if (snapshot.issue && TB_STORE_ISSUE_MESSAGES[snapshot.issue]) {
    return TB_STORE_ISSUE_MESSAGES[snapshot.issue];
  }
  return snapshot.persistence === 'memory'
    ? TB_STORE_ISSUE_MESSAGES['storage-unavailable']
    : null;
}

function tbManualProfile(
  participant: ManualParticipant,
  index: number,
): JourneyGuestProfile | null {
  if (!participant.nak) return null;
  return {
    id: participant.id,
    name: participant.name.trim() || `Person ${index + 1}`,
    nak: participant.nak,
    pada: participant.pada,
    rasi: rasiFromStar(participant.nak, participant.pada),
    lagna: participant.lagna,
  };
}

function tbKnownProfileValue(rawValue, values): string | null {
  return typeof rawValue === 'string' && values.includes(rawValue)
    ? rawValue
    : null;
}

function tbLegacyPada(rawValue): TarabalamPada | null {
  const value = Number(rawValue);
  return ([1, 2, 3, 4] as const).includes(value as TarabalamPada)
    ? value as TarabalamPada
    : null;
}

function tbLegacyName(rawValue, index: number): string {
  if (typeof rawValue === 'string' && rawValue.trim()) return rawValue.trim();
  return index === 0 ? 'You' : `Person ${index + 1}`;
}

function tbLegacyParticipant(previous, index: number): JourneyGuestProfile | null {
  const valueOf = (field: string, fallback) => {
    const input = document.getElementById(`tb-${field}-${index}`) as HTMLInputElement | null;
    return input?.value ?? fallback;
  };
  const nakshatra = tbKnownProfileValue(
    valueOf('nak', previous.nak),
    TB_NAKSHATRAS,
  );
  if (!nakshatra) return null;
  const pada = tbLegacyPada(valueOf('pada', previous.pada));
  return {
    id: typeof previous.id === 'string' ? previous.id : `legacy_${index}`,
    name: tbLegacyName(valueOf('name', previous.name), index),
    nak: nakshatra,
    pada,
    rasi: rasiFromStar(nakshatra, pada),
    lagna: tbKnownProfileValue(valueOf('lagna', previous.lagna), TB_RASIS),
  };
}

/** The exact participant adapter consumed by Tarabalam and findMuhurta. */
export function tbProfiles(): JourneyGuestProfile[] {
  if (TB_PROFILE_CONTROLLER) return TB_PROFILE_CONTROLLER.getParticipants();

  const saved = readLegacyGuestProfileRows(localStorage);
  const participants: JourneyGuestProfile[] = [];
  for (let index = 0; index < TB_LEGACY_ROWS; index += 1) {
    const participant = tbLegacyParticipant(saved[index] || {}, index);
    if (participant) participants.push(participant);
  }
  return participants;
}

export function tbRoleParticipant(activity: string): JourneyGuestProfile | null {
  return TB_PROFILE_CONTROLLER?.getRoleParticipant(activity) || null;
}

export function tbBorrowingPurpose(): BorrowingPurpose {
  return TB_PROFILE_CONTROLLER?.getBorrowingPurpose() || 'other_or_unknown';
}

function tbOccupiedSlots(state: ProfileControllerState): number {
  return state.selection.selectedIds.length + state.manualParticipants.length;
}

function tbReadyManualCount(state: ProfileControllerState): number {
  return state.manualParticipants.filter((manual, index) =>
    Boolean(tbManualProfile(manual, index))).length;
}

function tbParticipantCount(state: ProfileControllerState): number {
  return state.selection.profiles.length + tbReadyManualCount(state);
}

function tbCurrentParticipants(state: ProfileControllerState): JourneyGuestProfile[] {
  const saved = state.selection.profiles.map(profile => ({ ...profile }));
  const manual = state.manualParticipants
    .map((participant, index) => tbManualProfile(participant, index))
    .filter((profile): profile is JourneyGuestProfile => profile !== null);
  return [...saved, ...manual].slice(0, MAX_GUEST_PROFILES);
}

function tbPersistRoleSelection(
  state: ProfileControllerState,
  activity: string,
  profileId: string,
): void {
  const savedId = state.snapshot.profiles.some(profile => profile.id === profileId)
    ? profileId
    : null;
  if ((state.roleSelectionState.selections[activity] || null) === savedId) return;
  state.roleSelectionState = saveMuhurtamRoleSelection(
    state.selectionStorage,
    state.roleSelectionState.selections,
    activity,
    savedId,
    state.snapshot.profiles,
  );
}

function tbSelectionSummary(state: ProfileControllerState): string {
  const saved = state.selection.profiles.length;
  const manual = tbReadyManualCount(state);
  const total = saved + manual;
  if (!total) {
    const role = roleForActivity(state.activitySelect?.value || 'any');
    return role?.required
      ? `No ${role.label.toLowerCase()} is selected. The source-specific personal check will remain unresolved.`
      : 'No participant screening is selected. Slots will use general Muhurtam rules.';
  }
  const parts: string[] = [];
  if (saved) parts.push(`${saved} saved`);
  if (manual) parts.push(`${manual} just for this search`);
  return `${total} ${total === 1 ? 'participant' : 'participants'} selected · ${parts.join(', ')}.`;
}

function tbSavedProfileDetailsText(
  profile: Readonly<GuestProfile>,
  readiness: ReturnType<typeof guestProfileReadiness>,
): string {
  if (!readiness.muhurta) return 'Needs Nakshatra before Muhurtam';
  const details = [
    profile.pada
      ? `${profile.nakshatra}, Padam ${profile.pada}`
      : String(profile.nakshatra),
    readiness.janmaRasi
      ? `${readiness.janmaRasi} Janma Rashi`
      : 'Add Padam to derive Janma Rashi',
  ];
  if (profile.lagna) details.push(`${profile.lagna} Lagna`);
  return details.join(' · ');
}

function tbCreateSavedProfileOption(
  state: ProfileControllerState,
  profile: Readonly<GuestProfile>,
): HTMLLIElement {
  const readiness = guestProfileReadiness(profile);
  const item = tbNode('li', 'muhurta-profile-option');
  item.dataset.profileId = profile.id;

  const label = tbNode('label', 'muhurta-profile-option__label');
  const checkbox = tbNode('input');
  checkbox.type = 'checkbox';
  checkbox.value = profile.id;
  checkbox.checked = state.selection.selectedIds.includes(profile.id);
  checkbox.disabled = !readiness.muhurta
    || (!checkbox.checked && tbOccupiedSlots(state) >= MAX_GUEST_PROFILES);
  checkbox.dataset.profileSelection = profile.id;

  const identity = tbNode('span', 'muhurta-profile-option__identity');
  identity.append(
    tbNode('strong', 'muhurta-profile-option__name', tbDisplayName(profile)),
    tbNode('span', 'muhurta-profile-option__details', tbSavedProfileDetailsText(profile, readiness)),
  );
  label.append(checkbox, identity);

  const edit = tbButton(
    readiness.muhurta ? 'Edit' : 'Complete profile',
    'tb-reset muhurta-profile-option__edit',
  );
  edit.setAttribute(
    'aria-label',
    readiness.muhurta
      ? `Edit ${tbDisplayName(profile)}`
      : `Complete ${tbDisplayName(profile)} profile`,
  );
  edit.dataset.action = 'edit-profile';
  edit.addEventListener('click', event => {
    state.actions.editProfile(profile.id, event.currentTarget as HTMLElement);
  });
  item.append(label, edit);

  checkbox.addEventListener('change', () => {
    state.runtime.invalidateMuhurtaSearch();
    const shouldRestoreFocus = document.activeElement === checkbox;
    if (checkbox.checked && tbOccupiedSlots(state) >= MAX_GUEST_PROFILES) {
      state.transientIssue = `Choose up to ${MAX_GUEST_PROFILES} participants for one Muhurtam search.`;
    } else {
      state.transientIssue = null;
      state.selection = toggleMuhurtamProfileSelection(
        state.selectionStorage,
        state.selection.selectedIds,
        profile.id,
        checkbox.checked,
        state.snapshot.profiles,
      );
    }
    state.render();
    if (shouldRestoreFocus) tbRestoreProfileSelectionFocus(state.root, profile.id);
  });

  return item;
}

function tbCreateLabelledSelect(
  state: ProfileControllerState,
  config: ManualSelectConfig,
): HTMLLabelElement {
  const { labelText, value, values, onChange, participantId, field } = config;
  const label = tbNode('label', 'muhurta-manual-field');
  const text = tbNode('span', 'muhurta-manual-field__label', labelText);
  const select = tbNode('select');
  for (const [optionValue, optionLabel] of values) {
    tbAppendOption(select, optionValue, optionLabel);
  }
  select.value = value;
  select.dataset.manualParticipant = participantId;
  select.dataset.manualField = field;
  select.addEventListener('change', () => {
    state.runtime.invalidateMuhurtaSearch();
    const shouldRestoreFocus = document.activeElement === select;
    onChange(select.value);
    state.render();
    if (shouldRestoreFocus) tbRestoreManualFieldFocus(state.root, participantId, field);
  });
  label.append(text, select);
  return label;
}

function tbManualNameField(
  state: ProfileControllerState,
  participant: ManualParticipant,
): HTMLLabelElement {
  const nameLabel = tbNode('label', 'muhurta-manual-field');
  const nameText = tbNode('span', 'muhurta-manual-field__label', 'Name');
  const nameInput = tbNode('input');
  nameInput.type = 'text';
  nameInput.value = participant.name;
  nameInput.placeholder = 'Optional';
  nameInput.autocomplete = 'off';
  nameInput.dataset.manualParticipant = participant.id;
  nameInput.dataset.manualField = 'name';
  nameInput.addEventListener('input', () => {
    state.runtime.invalidateMuhurtaSearch();
    participant.name = nameInput.value;
    const summary = state.root.querySelector<HTMLElement>('[data-muhurta-selection-summary]');
    if (summary) summary.textContent = tbSelectionSummary(state);
  });
  nameLabel.append(nameText, nameInput);
  return nameLabel;
}

function tbManualReadinessSummary(participant: ManualParticipant, index: number): string {
  const adapted = tbManualProfile(participant, index);
  if (!adapted) return 'Add a birth star to include this person in the search.';
  const facts = [
    'Ready for Muhurtam',
    adapted.rasi ? `${adapted.rasi} Janma Rashi` : 'Add Padam to derive Janma Rashi',
  ];
  if (adapted.lagna) facts.push(`${adapted.lagna} Lagna`);
  return facts.join(' · ');
}

function tbCreateManualParticipantFieldset(
  state: ProfileControllerState,
  participant: ManualParticipant,
  index: number,
): HTMLFieldSetElement {
  const fields = tbNode('fieldset', 'tb-profile-row muhurta-manual-profile');
  fields.dataset.manualId = participant.id;
  const legend = tbNode('legend', 'muhurta-manual-profile__legend', `Person ${index + 1} · just for this search`);
  const nakshatra = tbCreateLabelledSelect(state, {
    labelText: 'Birth star',
    value: participant.nak,
    values: [['', 'Choose Nakshatra'], ...TB_NAKSHATRAS.map(value => [value, value] as const)],
    onChange: value => {
      participant.nak = value;
      if (!value) participant.pada = null;
      state.transientIssue = null;
    },
    participantId: participant.id,
    field: 'nakshatra',
  });
  const padam = tbCreateLabelledSelect(state, {
    labelText: 'Padam',
    value: participant.pada ? String(participant.pada) : '',
    values: [['', 'Not known'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']],
    onChange: value => {
      participant.pada = value ? Number(value) as TarabalamPada : null;
    },
    participantId: participant.id,
    field: 'pada',
  });
  const lagna = tbCreateLabelledSelect(state, {
    labelText: 'Lagna',
    value: participant.lagna || '',
    values: [['', 'Not known'], ...TB_RASIS.map(value => [value, value] as const)],
    onChange: value => {
      participant.lagna = value || null;
    },
    participantId: participant.id,
    field: 'lagna',
  });
  const readiness = tbNode(
    'p',
    'muhurta-manual-profile__readiness',
    tbManualReadinessSummary(participant, index),
  );
  readiness.setAttribute('aria-live', 'polite');

  const remove = tbButton(`Remove person ${index + 1}`, 'tb-remove');
  remove.dataset.action = 'remove-manual';
  remove.addEventListener('click', () => state.removeManual(index));
  fields.append(
    legend,
    tbManualNameField(state, participant),
    nakshatra,
    padam,
    lagna,
    readiness,
    remove,
  );
  return fields;
}

function tbRoleStorageIssueMessage(issue: string | null | undefined): string | null {
  if (issue === 'storage-unavailable') {
    return 'Role choices work for this page, but this browser cannot save them.';
  }
  if (issue === 'malformed-storage') {
    return 'Saved role choices were unreadable and have been reset safely.';
  }
  return null;
}

function tbAppendNotices(state: ProfileControllerState): void {
  const notices = [
    tbProfileStoreIssue(state.snapshot),
    state.selection.message,
    tbRoleStorageIssueMessage(state.roleSelectionState.storageIssue),
    state.transientIssue,
  ].filter((message): message is string => Boolean(message));
  for (const message of notices) {
    const notice = tbNode('p', 'preview-error muhurta-profile-notice', message);
    notice.setAttribute('role', 'status');
    state.root.append(notice);
  }
}

function tbAppendSavedProfiles(state: ProfileControllerState): void {
  if (!state.snapshot.profiles.length) {
    const role = roleForActivity(state.activitySelect?.value || 'any');
    state.root.append(tbNode(
      'p',
      'muhurta-profile-empty',
      role?.required
        ? `No saved profiles yet. Add someone for this search or create a saved profile; the required ${role.label.toLowerCase()} check otherwise remains unresolved.`
        : 'No saved profiles yet. You can still search without personal screening or add someone for this search.',
    ));
    return;
  }
  const fieldset = tbNode('fieldset', 'muhurta-saved-profiles');
  const legend = tbNode('legend', 'muhurta-saved-profiles__legend', 'Saved profiles');
  const list = tbNode('ul', 'muhurta-saved-profiles__list');
  for (const profile of state.snapshot.profiles) {
    list.append(tbCreateSavedProfileOption(state, profile));
  }
  fieldset.append(legend, list);
  state.root.append(fieldset);
}

function tbAppendManualProfiles(state: ProfileControllerState): void {
  if (!state.manualParticipants.length) return;
  const manual = tbNode('div', 'muhurta-manual-profiles');
  manual.append(tbNode('h3', 'muhurta-manual-profiles__title', 'Just for this search'));
  state.manualParticipants.forEach((participant, index) => {
    manual.append(tbCreateManualParticipantFieldset(state, participant, index));
  });
  state.root.append(manual);
}

function tbAppendProfileActions(state: ProfileControllerState): void {
  const actionsRow = tbNode('div', 'muhurta-profile-actions');
  const addManual = tbButton('Add someone for this search');
  addManual.dataset.action = 'add-manual';
  addManual.disabled = tbOccupiedSlots(state) >= MAX_GUEST_PROFILES;
  addManual.addEventListener('click', state.addManual);
  const create = tbButton('Create saved profile', 'tb-add muhurta-profile-create');
  create.dataset.action = 'create-profile';
  create.disabled = state.snapshot.profiles.length >= MAX_GUEST_PROFILES;
  create.addEventListener('click', event => {
    state.actions.createProfile(event.currentTarget as HTMLElement);
  });
  const manage = tbButton('Manage profiles', 'tb-reset muhurta-profile-manage');
  manage.dataset.action = 'manage-profiles';
  manage.addEventListener('click', event => {
    state.actions.manageProfiles(event.currentTarget as HTMLElement);
  });
  actionsRow.append(addManual, create, manage);
  state.root.append(actionsRow);
}

function tbAppendRoleSelection(state: ProfileControllerState): void {
  const activity = state.activitySelect?.value || 'any';
  const role = roleForActivity(activity);
  if (!role) return;
  const participants = tbCurrentParticipants(state);
  const roleBlock = tbNode('div', 'muhurta-role-selection');
  const prompt = tbNode('p', 'muhurta-role-selection__prompt', role.prompt);
  const label = tbNode('label', 'muhurta-role-selection__field');
  const labelText = tbNode('span', 'muhurta-role-selection__label', role.label);
  const roleSelect = tbNode('select');
  roleSelect.dataset.muhurtaRole = role.role;
  if (!participants.length) {
    tbAppendOption(roleSelect, '', 'Select or add a participant first');
    roleSelect.disabled = true;
  } else {
    for (const participant of participants) {
      tbAppendOption(roleSelect, participant.id, participant.name);
    }
    const requested = state.roleSelections.get(activity);
    const selected = participants.some(participant => participant.id === requested)
      ? requested as string
      : participants[0].id;
    state.roleSelections.set(activity, selected);
    if (state.roleSelectionState.selections[activity] !== selected) {
      tbPersistRoleSelection(state, activity, selected);
    }
    roleSelect.value = selected;
    roleSelect.addEventListener('change', () => {
      state.runtime.invalidateMuhurtaSearch();
      state.roleSelections.set(activity, roleSelect.value);
      tbPersistRoleSelection(state, activity, roleSelect.value);
    });
  }
  label.append(labelText, roleSelect);
  roleBlock.append(prompt, label);
  state.root.append(roleBlock);
}

function tbAppendBorrowingPurpose(state: ProfileControllerState): void {
  const activity = state.activitySelect?.value || 'any';
  if (activity !== 'borrowing_money') return;
  const context = borrowingPurposeContext(state.borrowingPurpose);
  const block = tbNode('div', 'muhurta-role-selection muhurta-borrowing-purpose');
  const prompt = tbNode(
    'p',
    'muhurta-role-selection__prompt',
    'Choose only the broad purpose needed to show the applicable source guidance. Do not enter financial details.',
  );
  const label = tbNode('label', 'muhurta-role-selection__field');
  const labelText = tbNode('span', 'muhurta-role-selection__label', 'Borrowing purpose');
  const select = tbNode('select');
  select.dataset.borrowingPurpose = '';
  for (const purpose of [
    'quick_domestic_or_personal', 'business', 'other_or_unknown',
  ] as const) {
    tbAppendOption(select, purpose, borrowingPurposeLabel(purpose));
  }
  select.value = context.purpose;
  select.addEventListener('change', () => {
    state.borrowingPurpose = borrowingPurposeContext(select.value).purpose;
    state.runtime.invalidateMuhurtaSearch();
  });
  label.append(labelText, select);
  block.append(prompt, label);
  state.root.append(block);
}

function tbRenderControllerRoot(state: ProfileControllerState): void {
  state.snapshot = state.store.getSnapshot();
  state.root.replaceChildren();
  const intro = tbNode(
    'p',
    'muhurta-profile-intro',
    'Choose saved profiles, or add someone just for this search. Saved profiles stay only in this browser.',
  );
  const summary = tbNode('p', 'muhurta-profile-summary', tbSelectionSummary(state));
  summary.dataset.muhurtaSelectionSummary = '';
  summary.setAttribute('aria-live', 'polite');
  state.root.append(intro, summary);
  tbAppendNotices(state);
  tbAppendSavedProfiles(state);
  tbAppendManualProfiles(state);
  tbAppendProfileActions(state);
  tbAppendRoleSelection(state);
  tbAppendBorrowingPurpose(state);
  state.root.dataset.selectedCount = String(tbParticipantCount(state));
}

function tbAddManualToState(state: ProfileControllerState): void {
  state.runtime.invalidateMuhurtaSearch();
  if (tbOccupiedSlots(state) >= MAX_GUEST_PROFILES) {
    state.transientIssue = `Choose up to ${MAX_GUEST_PROFILES} participants for one Muhurtam search.`;
    state.render();
    return;
  }
  TB_MANUAL_SEQUENCE += 1;
  const participantId = `manual_${TB_MANUAL_SEQUENCE}`;
  state.manualParticipants.push({
    id: participantId,
    name: '',
    nak: '',
    pada: null,
    lagna: null,
  });
  state.transientIssue = null;
  state.render();
  tbRestoreManualFieldFocus(state.root, participantId, 'name');
}

function tbClearResultContainers(): void {
  for (const id of ['tb-summary', 'tb-result', 'mu-context', 'mu-result']) {
    document.getElementById(id)?.replaceChildren();
  }
}

function tbClearStateParticipants(state: ProfileControllerState): void {
  state.runtime.invalidateMuhurtaSearch(false);
  state.selection = saveMuhurtamProfileSelection(
    state.selectionStorage,
    [],
    state.snapshot.profiles,
  );
  state.manualParticipants = [];
  state.transientIssue = null;
  state.runtime.clearResults();
  tbClearResultContainers();
  state.render();
}

function tbSelectProfileInState(state: ProfileControllerState, id: string): boolean {
  state.runtime.invalidateMuhurtaSearch();
  state.snapshot = state.store.getSnapshot();
  const profile = state.snapshot.profiles.find(candidate => candidate.id === id);
  if (!profile) {
    state.transientIssue = 'That saved profile is no longer available.';
    state.render();
    return false;
  }
  if (!guestProfileReadiness(profile).muhurta) {
    state.transientIssue = 'Complete this profile with a birth star before using it for Muhurtam.';
    state.render();
    return false;
  }
  if (state.selection.selectedIds.includes(id)) {
    state.transientIssue = null;
    state.render();
    return true;
  }
  if (tbOccupiedSlots(state) >= MAX_GUEST_PROFILES) {
    state.transientIssue = `Choose up to ${MAX_GUEST_PROFILES} participants for one Muhurtam search.`;
    state.render();
    return false;
  }
  state.selection = toggleMuhurtamProfileSelection(
    state.selectionStorage,
    state.selection.selectedIds,
    id,
    true,
    state.snapshot.profiles,
  );
  const selected = state.selection.selectedIds.includes(id);
  state.transientIssue = selected
    ? null
    : state.selection.message || 'That profile could not be added to this Muhurtam search.';
  state.render();
  if (selected) tbRestoreProfileSelectionFocus(state.root, id);
  return selected;
}

function tbHandleStoreSnapshot(
  state: ProfileControllerState,
  nextSnapshot: GuestProfileSnapshot,
): void {
  state.runtime.invalidateMuhurtaSearch();
  state.snapshot = nextSnapshot;
  state.selection = loadMuhurtamProfileSelection(state.selectionStorage, state.snapshot.profiles);
  const manualRoles = [...state.roleSelections.entries()].filter(([, id]) =>
    state.manualParticipants.some(participant => participant.id === id));
  state.roleSelectionState = loadMuhurtamRoleSelections(
    state.selectionStorage,
    state.snapshot.profiles,
  );
  state.roleSelections.clear();
  for (const [activity, id] of Object.entries(state.roleSelectionState.selections)) {
    state.roleSelections.set(activity, id);
  }
  for (const [activity, id] of manualRoles) state.roleSelections.set(activity, id);
  const availableManualSlots = Math.max(
    0,
    MAX_GUEST_PROFILES - state.selection.selectedIds.length,
  );
  if (state.manualParticipants.length > availableManualSlots) {
    state.manualParticipants = state.manualParticipants.slice(0, availableManualSlots);
    state.transientIssue = `Choose up to ${MAX_GUEST_PROFILES} participants for one Muhurtam search.`;
  }
  state.render();
}

function tbWireLegacyHeaderControls(
  legacyAddButton: HTMLButtonElement | null,
  clearButton: HTMLButtonElement | null,
  onLegacyAdd: (event: Event) => void,
  onClear: (event: Event) => void,
): void {
  if (legacyAddButton) {
    legacyAddButton.removeAttribute('onclick');
    legacyAddButton.hidden = true;
    legacyAddButton.addEventListener('click', onLegacyAdd);
  }
  if (clearButton) {
    clearButton.removeAttribute('onclick');
    clearButton.textContent = 'clear selection';
    clearButton.title = 'Clear participants from this search';
    clearButton.addEventListener('click', onClear);
  }
}

function tbRemoveManualAtIndex(state: ProfileControllerState, index: number): void {
  if (index < 0 || index >= state.manualParticipants.length) return;
  state.runtime.invalidateMuhurtaSearch();
  state.manualParticipants.splice(index, 1);
  state.transientIssue = null;
  state.render();
  tbFocusAfterManualRemoval(state.root, index);
}

function tbGetRoleParticipantFromState(
  state: ProfileControllerState,
  activity: string,
): JourneyGuestProfile | null {
  if (!roleForActivity(activity)) return null;
  const participants = tbCurrentParticipants(state);
  const selectedId = state.roleSelections.get(activity);
  return participants.find(participant => participant.id === selectedId)
    || participants[0]
    || null;
}

function tbBuildProfilesController(
  state: ProfileControllerState,
  cleanup: () => void,
): InternalTarabalamProfilesController {
  const controller: InternalTarabalamProfilesController = {
    render: () => state.render(),
    destroy(): void {
      cleanup();
      if (TB_PROFILE_CONTROLLER === controller) TB_PROFILE_CONTROLLER = null;
    },
    getParticipants: () => tbCurrentParticipants(state),
    getSelectedIds: () => [...state.selection.selectedIds],
    getRoleParticipant: (activity: string) => tbGetRoleParticipantFromState(state, activity),
    getBorrowingPurpose: () => state.borrowingPurpose,
    selectProfile: (id: string) => tbSelectProfileInState(state, id),
    addManualParticipant: () => state.addManual(),
    removeManualParticipant: (index: number) => tbRemoveManualAtIndex(state, index),
    clearParticipants: () => tbClearStateParticipants(state),
  };
  return controller;
}

/**
 * Bind stable local guest profiles to the existing Muhurtam participant root.
 * Saved-profile choices persist by ID; one-off participants live only in this
 * controller and are deliberately never written to the profile store.
 */
export function initTarabalamProfiles(
  store: GuestProfileStore,
  actions: TarabalamProfileActions,
  runtime: TarabalamProfileRuntime,
): TarabalamProfilesController {
  TB_PROFILE_CONTROLLER?.destroy();

  const root = document.querySelector<HTMLElement>('#tb-profiles');
  if (!root) throw new Error('Muhurtam profile root #tb-profiles was not found');

  const section = root.closest<HTMLElement>('.tb-section');
  const legacyAddButton = section?.querySelector<HTMLButtonElement>('#tb-add-btn') || null;
  const clearButton = section?.querySelector<HTMLButtonElement>('.tb-reset') || null;
  const activitySelect = document.querySelector<HTMLSelectElement>('#mu-activity');
  const selectionStorage = tbSelectionStorage();
  const initialSnapshot = store.getSnapshot();
  const initialRoles = loadMuhurtamRoleSelections(selectionStorage, initialSnapshot.profiles);

  const state: ProfileControllerState = {
    root,
    store,
    actions,
    runtime,
    selectionStorage,
    activitySelect,
    snapshot: initialSnapshot,
    selection: loadMuhurtamProfileSelection(selectionStorage, initialSnapshot.profiles),
    manualParticipants: [],
    transientIssue: null,
    roleSelectionState: initialRoles,
    roleSelections: new Map<string, string>(Object.entries(initialRoles.selections)),
    borrowingPurpose: 'other_or_unknown',
    render: () => tbRenderControllerRoot(state),
    addManual: () => tbAddManualToState(state),
    removeManual: (index: number) => tbRemoveManualAtIndex(state, index),
  };

  const onLegacyAdd = (event: Event): void => { event.preventDefault(); state.addManual(); };
  const onClear = (event: Event): void => { event.preventDefault(); tbClearStateParticipants(state); };
  const onActivityChange = (): void => { runtime.invalidateMuhurtaSearch(); state.render(); };

  tbWireLegacyHeaderControls(legacyAddButton, clearButton, onLegacyAdd, onClear);
  activitySelect?.addEventListener('change', onActivityChange);
  const unsubscribe = store.subscribe(next => tbHandleStoreSnapshot(state, next));

  const controller = tbBuildProfilesController(state, () => {
    unsubscribe();
    legacyAddButton?.removeEventListener('click', onLegacyAdd);
    clearButton?.removeEventListener('click', onClear);
    activitySelect?.removeEventListener('change', onActivityChange);
  });

  TB_PROFILE_CONTROLLER = controller;
  controller.render();
  return controller;
}

function tbSelectOptionsHtml(
  placeholder: string,
  values: readonly (string | number)[],
  selectedValue: string | number | null | undefined,
): string {
  const selectedText = selectedValue == null ? '' : String(selectedValue);
  const options = [`<option value="">${placeholder}</option>`];
  for (const value of values) {
    const selected = String(value) === selectedText ? 'selected' : '';
    options.push(`<option value="${value}" ${selected}>${value}</option>`);
  }
  return options.join('');
}

function tbLegacyRowHtml(savedRow, index: number): string {
  const v = savedRow || { name: '', nak: '', pada: '', lagna: '' };
  const nakshatraOptions = tbSelectOptionsHtml('birth star', TB_NAKSHATRAS, v.nak);
  const padaOptions = tbSelectOptionsHtml('padam?', [1, 2, 3, 4], v.pada);
  const lagnaOptions = tbSelectOptionsHtml('lagna? (optional)', TB_RASIS, v.lagna);
  const placeholder = index === 0 ? 'Your name (optional)' : 'Name (optional)';
  const removeBtn = index === 0
    ? ''
    : `<button type="button" class="tb-remove" title="Remove" onclick="tbRemoveRow(${index})">Remove</button>`;
  return `<div class="tb-profile-row">
      <input type="text" id="tb-name-${index}" placeholder="${placeholder}" value="${htmlEsc(v.name || '')}" onchange="tbSaveProfiles()">
      <select id="tb-nak-${index}" onchange="tbSaveProfiles(); tbRenderProfileInputs();">${nakshatraOptions}</select>
      <select id="tb-pada-${index}" title="Padam (quarter) of the birth star" onchange="tbSaveProfiles(); tbRenderProfileInputs();">${padaOptions}</select>
      <select id="tb-lagna-${index}" title="Janma Lagna (optional)" onchange="tbSaveProfiles();">${lagnaOptions}</select>
      ${removeBtn}
    </div>`;
}

// Compatibility exports for the existing main.ts globals while the static
// inline form is retired. Normal startup delegates to the stable-ID
// controller; a narrowly scoped fallback keeps older bootstrap entry points
// functional without rewriting hidden or future-schema legacy rows.
export function tbRenderProfileInputs(): void {
  if (TB_PROFILE_CONTROLLER) {
    TB_PROFILE_CONTROLLER.render();
    return;
  }

  const saved = readLegacyGuestProfileRows(localStorage);
  const populatedCount = saved.filter(value => value && (value.nak || value.name)).length || 1;
  TB_LEGACY_ROWS = Math.max(TB_LEGACY_ROWS, Math.min(MAX_GUEST_PROFILES, populatedCount));
  const root = document.getElementById('tb-profiles');
  if (!root) return;
  root.innerHTML = Array.from(
    { length: TB_LEGACY_ROWS },
    (_unused, index) => tbLegacyRowHtml(saved[index], index),
  ).join('');
  const addButton = document.getElementById('tb-add-btn');
  if (addButton) addButton.style.display = TB_LEGACY_ROWS < MAX_GUEST_PROFILES ? '' : 'none';
}

function tbLegacyFieldText(field: string, index: number): string {
  return (document.getElementById(`tb-${field}-${index}`) as HTMLInputElement | HTMLSelectElement | null)?.value || '';
}

function tbMergedLegacyDomRow(previous, index: number) {
  const row = mergeLegacyGuestProfileRow(previous, {
    name: tbLegacyFieldText('name', index),
    nak: tbLegacyFieldText('nak', index),
    pada: tbLegacyFieldText('pada', index),
    lagna: tbLegacyFieldText('lagna', index),
  });
  return {
    name: row.name || '',
    nak: row.nak || '',
    pada: row.pada || '',
    lagna: row.lagna || '',
  };
}

export function tbSaveProfiles(): boolean {
  if (TB_PROFILE_CONTROLLER) return true;
  if (tbHasBirthProfileStorage()) return false;

  const existing = readLegacyGuestProfileRows(localStorage);
  const fields = Array.from(
    { length: TB_LEGACY_ROWS },
    (_unused, index) => tbMergedLegacyDomRow(existing[index] || {}, index),
  );
  writeLegacyGuestProfileRows(localStorage, fields);
  return true;
}

function tbHasBirthProfileStorage(): boolean {
  try {
    return localStorage.getItem(GUEST_BIRTH_PROFILE_STORAGE_KEY) !== null
      || localStorage.getItem(GUEST_PROFILE_COMMIT_STORAGE_KEY) !== null;
  } catch {
    return true;
  }
}

export function tbResetProfiles(runtime: TarabalamProfileRuntime): void {
  if (TB_PROFILE_CONTROLLER) {
    TB_PROFILE_CONTROLLER.clearParticipants();
    return;
  }
  localStorage.removeItem(GUEST_BIRTH_PROFILE_STORAGE_KEY);
  localStorage.removeItem(GUEST_PROFILE_COMMIT_STORAGE_KEY);
  localStorage.removeItem(GUEST_PROFILE_STORAGE_KEY);
  TB_LEGACY_ROWS = 1;
  runtime.clearResults();
  tbRenderProfileInputs();
  tbClearResultContainers();
}

export function tbAddRow(): void {
  if (TB_PROFILE_CONTROLLER) {
    TB_PROFILE_CONTROLLER.addManualParticipant();
    return;
  }
  if (!tbSaveProfiles()) return;
  TB_LEGACY_ROWS = Math.min(MAX_GUEST_PROFILES, TB_LEGACY_ROWS + 1);
  tbRenderProfileInputs();
}

export function tbRemoveRow(index: number): void {
  if (TB_PROFILE_CONTROLLER) {
    TB_PROFILE_CONTROLLER.removeManualParticipant(index);
    return;
  }
  const saved = readLegacyGuestProfileRows(localStorage);
  if (index < 0 || index >= saved.length) return;
  if (tbHasBirthProfileStorage()) return;
  removeLegacyGuestProfileRow(localStorage, index);
  TB_LEGACY_ROWS = Math.max(1, TB_LEGACY_ROWS - 1);
  tbRenderProfileInputs();
}
