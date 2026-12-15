import LZString from 'lz-string';
import { AppState, PreScheduleLeave, Student, SwapRequest } from '../types';
import {
  CURRENT_SCHEMA_VERSION,
  LEAVE_ROUND1_IDS,
  SUSPENDED_DEFAULT_IDS,
  createDefaultState,
  createDefaultStations,
} from '../data/defaultState';

const STORAGE_KEY = 'school_guard_scheduler_state_v1';
const ADMIN_PIN_KEY = 'school_guard_admin_pin';

export interface ServerCapabilities {
  available: boolean;
  requiresPin: boolean;
  serverTime?: string;
}

export function migrateState(raw: AppState): AppState {
  const defaults = createDefaultState();
  if (!raw || !Array.isArray(raw.rounds) || !Array.isArray(raw.students)) {
    return defaults;
  }

  // Upgrade schemaVersion < 2 to official 福山外国语小学瑞华校区 1~5号位 specs
  const needsV2Upgrade = !raw.schemaVersion || raw.schemaVersion < 2;
  // Upgrade schemaVersion < 3: mark #27 and #39 as suspended (已休学)
  const needsV3Upgrade = !raw.schemaVersion || raw.schemaVersion < 3;
  // Upgrade schemaVersion < 4: note #38 as on leave for round 1 (本轮请假)
  const needsV4Upgrade = !raw.schemaVersion || raw.schemaVersion < 4;
  // Upgrade schemaVersion < 5: mark #11 as active & on leave for round 1 (本轮请假)
  const needsV5Upgrade = !raw.schemaVersion || raw.schemaVersion < 5;
  // Upgrade schemaVersion < 7: initialize preScheduleLeaves from active round deferredIds
  const needsV7Upgrade = !raw.schemaVersion || raw.schemaVersion < 7;
  const legacyStationIds = new Set([
    'bus-stop',
    'gate-east',
    'gate-west',
    'crosswalk',
    'dropoff-zone',
    'leader-coord',
  ]);
  const hasLegacyStations =
    Array.isArray(raw.stations) &&
    raw.stations.some((st) => legacyStationIds.has(st.id));

  const nextStations =
    needsV2Upgrade && (!raw.stations || raw.stations.length === 0 || hasLegacyStations)
      ? createDefaultStations()
      : raw.stations.map((st, idx) => ({
          ...st,
          code: st.code || `${idx + 1}号位`,
          minCount: typeof st.minCount === 'number' ? st.minCount : st.requiredCount,
        }));

  const nextSettings = {
    ...defaults.settings,
    ...raw.settings,
    schoolName: raw.settings?.schoolName || defaults.settings.schoolName,
    dutyTimeRange: raw.settings?.dutyTimeRange || defaults.settings.dutyTimeRange,
    vestDescription: raw.settings?.vestDescription || defaults.settings.vestDescription,
  };

  let nextStudents = needsV3Upgrade
    ? raw.students.map((s) =>
        SUSPENDED_DEFAULT_IDS.has(s.id)
          ? {
              ...s,
              active: false,
              deferredPriority: false,
              note: '已休学',
            }
          : s
      )
    : raw.students;

  if (needsV4Upgrade) {
    nextStudents = nextStudents.map((s) =>
      LEAVE_ROUND1_IDS.has(s.id) &&
      (!s.note || s.note === '12:04版暂未排入，建议下轮优先')
        ? {
            ...s,
            note: '本轮请假（下轮优先补班）',
          }
        : s
    );
  }

  if (needsV5Upgrade) {
    nextStudents = nextStudents.map((s) =>
      s.id === 11
        ? {
            ...s,
            active: true,
            deferredPriority: true,
            note: !s.note || s.note === '空号/未在编' ? '本轮请假（下轮优先补班）' : s.note,
          }
        : s
    );
  }

  // Always strip any legacy personal name field for privacy
  nextStudents = nextStudents.map((s) => {
    const { name: _removedName, ...rest } = s as Student & { name?: string };
    return rest;
  });

  let nextRounds =
    needsV2Upgrade && hasLegacyStations
      ? raw.rounds.map((r) => ({
          ...r,
          days: r.days.map((d) => ({ ...d, stationAssignments: {} })),
        }))
      : raw.rounds;

  if (needsV3Upgrade) {
    nextRounds = nextRounds.map((r) => ({
      ...r,
      deferredIds: r.deferredIds.filter((id) => !SUSPENDED_DEFAULT_IDS.has(id)),
    }));
  }

  if (needsV5Upgrade) {
    nextRounds = nextRounds.map((r) => {
      if (r.id !== 'round-1') return r;
      const alreadyAssigned = r.days.some((d) => d.studentIds.includes(11));
      if (alreadyAssigned || r.deferredIds.includes(11)) return r;
      return {
        ...r,
        deferredIds: [...r.deferredIds, 11].sort((a, b) => a - b),
      };
    });
  }

  const activeIdSet = new Set(nextStudents.filter((s) => s.active).map((s) => s.id));
  const activeRound =
    nextRounds.find((r) => r.id === raw.activeRoundId) ?? nextRounds[0];
  let nextPreScheduleLeaves: PreScheduleLeave[] = Array.isArray(raw.preScheduleLeaves)
    ? raw.preScheduleLeaves.filter((l) => activeIdSet.has(l.studentId))
    : [];

  if (needsV7Upgrade && nextPreScheduleLeaves.length === 0 && activeRound?.deferredIds?.length) {
    nextPreScheduleLeaves = activeRound.deferredIds
      .filter((id) => activeIdSet.has(id))
      .map((studentId) => ({
        studentId,
        type: 'full-round' as const,
        reason: '本轮请假',
      }));
  }

  return {
    ...raw,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: nextSettings,
    students: nextStudents,
    stations: nextStations,
    rounds: nextRounds,
    preScheduleLeaves: nextPreScheduleLeaves,
  };
}

export function loadLocalState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as AppState;
    return migrateState(parsed);
  } catch {
    return createDefaultState();
  }
}

export function saveLocalState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function getSavedAdminPin(): string {
  try {
    return sessionStorage.getItem(ADMIN_PIN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveAdminPin(pin: string): void {
  try {
    if (pin) {
      sessionStorage.setItem(ADMIN_PIN_KEY, pin);
    } else {
      sessionStorage.removeItem(ADMIN_PIN_KEY);
    }
  } catch {
    // ignore
  }
}

export function encodeStateToShareUrl(state: AppState): string {
  const json = JSON.stringify(state);
  const compressed = LZString.compressToEncodedURIComponent(json);
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}#share=${compressed}`;
}

export function decodeStateFromLocationHash(): AppState | null {
  try {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith('#share=')) return null;
    const payload = hash.slice('#share='.length);
    if (!payload) return null;
    const json = LZString.decompressFromEncodedURIComponent(payload);
    if (!json) return null;
    const parsed = JSON.parse(json) as AppState;
    if (!parsed || !Array.isArray(parsed.rounds) || !Array.isArray(parsed.students)) {
      return null;
    }
    return migrateState(parsed);
  } catch {
    return null;
  }
}

export function clearShareHashFromUrl(): void {
  try {
    if (window.location.hash.startsWith('#share=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch {
    // ignore
  }
}

export async function checkServerCapabilities(): Promise<ServerCapabilities> {
  try {
    const res = await fetch('./api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return { available: false, requiresPin: false };
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return { available: false, requiresPin: false };
    const data = (await res.json()) as { ok?: boolean; requiresPin?: boolean; serverTime?: string };
    if (!data?.ok) return { available: false, requiresPin: false };
    return {
      available: true,
      requiresPin: Boolean(data.requiresPin),
      serverTime: data.serverTime,
    };
  } catch {
    return { available: false, requiresPin: false };
  }
}

export async function fetchServerState(): Promise<AppState | null> {
  try {
    const res = await fetch('./api/state', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { state?: AppState | null };
    if (data?.state && Array.isArray(data.state.rounds)) {
      return migrateState(data.state);
    }
    return null;
  } catch {
    return null;
  }
}

export async function pushServerState(
  state: AppState,
  pin?: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (pin) {
      headers['X-Admin-Pin'] = pin;
    }
    const res = await fetch('./api/state', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ state }),
    });
    if (!res.ok) {
      let msg = `保存失败 (${res.status})`;
      try {
        const err = (await res.json()) as { error?: string };
        if (err?.error) msg = err.error;
      } catch {
        // ignore
      }
      return { ok: false, status: res.status, error: msg };
    }
    return { ok: true, status: res.status };
  } catch {
    return { ok: false, status: 0, error: '无法连接同步服务' };
  }
}

export async function submitServerSwapRequest(
  request: SwapRequest
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('./api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request }),
    });
    if (!res.ok) {
      return { ok: false, error: `提交失败 (${res.status})` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: '无法连接同步服务' };
  }
}

export function exportScheduleToCsv(state: AppState): string {
  const round = state.rounds.find((r) => r.id === state.activeRoundId) ?? state.rounds[0];
  const rows: string[][] = [['日期', '星期', '领队学号', '执勤学号列表', '总人数', '备注']];

  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  for (const day of round.days) {
    const parts = day.date.split('-').map(Number);
    const wd =
      parts.length === 3 ? weekdays[new Date(parts[0], parts[1] - 1, parts[2]).getDay()] : '';
    const listStr = day.studentIds
      .map((id) => {
        const label = `${id}号`;
        return day.leaderId === id ? `${label}[领队]` : label;
      })
      .join('、');
    rows.push([
      day.date,
      wd,
      day.leaderId ? `${day.leaderId}号` : '',
      listStr,
      String(day.studentIds.length),
      day.note ?? '',
    ]);
  }
  if (round.deferredIds.length > 0) {
    rows.push(['本轮延后/轮空', '', '', round.deferredIds.map((id) => `${id}号`).join('、'), String(round.deferredIds.length), '下轮优先排班']);
  }

  const escapeCsv = (cell: string) => `"${cell.replace(/"/g, '""')}"`;
  return '\uFEFF' + rows.map((r) => r.map(escapeCsv).join(',')).join('\n');
}
