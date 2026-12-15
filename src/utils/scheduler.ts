import {
  AppState,
  DutyDay,
  ScheduleMode,
  ScheduleRound,
  Station,
  Student,
  ValidationIssue,
} from '../types';

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function getWeekdayCN(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return WEEKDAY_CN[d.getDay()] ?? '';
}

export function formatMonthDayLabel(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  return `${parts[1]}月${parts[2]}号`;
}

export function generateWorkdays(startDateStr: string, count: number, skipWeekends = true): Array<{ date: string; label: string }> {
  const parts = startDateStr.split('-').map(Number);
  const current =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(2026, 11, 21);

  const results: Array<{ date: string; label: string }> = [];
  let guard = 0;
  while (results.length < count && guard < 100) {
    guard++;
    const dayOfWeek = current.getDay();
    if (!skipWeekends || (dayOfWeek !== 0 && dayOfWeek !== 6)) {
      const y = current.getFullYear();
      const m = String(current.getMonth() + 1).padStart(2, '0');
      const d = String(current.getDate()).padStart(2, '0');
      const date = `${y}-${m}-${d}`;
      results.push({ date, label: `${current.getMonth() + 1}月${current.getDate()}号` });
    }
    current.setDate(current.getDate() + 1);
  }
  return results;
}

export function getNextMondayAfter(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(Number.isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(2026, 11, 25);
  d.setDate(d.getDate() + 1);
  while (d.getDay() !== 1) {
    d.setDate(d.getDate() + 1);
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMinRequiredDaily(stations: Station[]): number {
  return stations.reduce(
    (sum, s) => sum + Math.max(0, typeof s.minCount === 'number' ? s.minCount : s.requiredCount),
    0
  );
}

export function getStandardDaily(stations: Station[]): number {
  return stations.reduce((sum, s) => sum + Math.max(0, s.requiredCount), 0);
}

export function getStudentDutyCounts(
  students: Student[],
  rounds: ScheduleRound[],
  options?: { excludeRoundId?: string; includeActive?: boolean }
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const s of students) {
    counts.set(s.id, s.pastDutyCount);
  }
  for (const round of rounds) {
    if (options?.excludeRoundId && round.id === options.excludeRoundId) continue;
    if (options?.includeActive === false && round.status === 'active') continue;
    const seenInRound = new Set<number>();
    for (const day of round.days) {
      for (const sid of day.studentIds) {
        if (!seenInRound.has(sid)) {
          seenInRound.add(sid);
          counts.set(sid, (counts.get(sid) ?? 0) + 1);
        }
      }
    }
  }
  return counts;
}

export function getAssignedStudentSet(round: ScheduleRound): Set<number> {
  const set = new Set<number>();
  for (const day of round.days) {
    for (const id of day.studentIds) {
      set.add(id);
    }
  }
  return set;
}

export function getUnassignedActiveStudents(round: ScheduleRound, students: Student[]): Student[] {
  const assigned = getAssignedStudentSet(round);
  return students.filter((s) => s.active && !assigned.has(s.id));
}

export function validateRound(
  round: ScheduleRound,
  students: Student[],
  stations: Station[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const minRequired = getMinRequiredDaily(stations);
  const studentMap = new Map(students.map((s) => [s.id, s]));

  // 1. Check duplicates across days or within a day
  const occurrences = new Map<number, string[]>();
  for (const day of round.days) {
    for (const id of day.studentIds) {
      const list = occurrences.get(id) ?? [];
      list.push(day.label);
      occurrences.set(id, list);
    }
  }
  const dupEntries = [...occurrences.entries()].filter(([, labels]) => labels.length > 1);
  if (dupEntries.length > 0) {
    for (const [sid, labels] of dupEntries) {
      issues.push({
        level: 'error',
        code: 'duplicate',
        title: `${sid}号重复排班`,
        detail: `学号 ${sid} 出现在多个执勤位（${labels.join('、')}），请移除重复项。`,
        studentIds: [sid],
      });
    }
  }

  // 2. Check inactive students mistakenly assigned
  const inactiveAssigned: number[] = [];
  for (const [sid] of occurrences.entries()) {
    const stu = studentMap.get(sid);
    if (!stu || !stu.active) {
      inactiveAssigned.push(sid);
    }
  }
  if (inactiveAssigned.length > 0) {
    issues.push({
      level: 'warning',
      code: 'inactive-assigned',
      title: `包含未在编/休学学号（${inactiveAssigned.join('、')}号）`,
      detail: `这些学号在花名册中标记为空号或已休学，请核对是否需要启用或移出排班。`,
      studentIds: inactiveAssigned,
    });
  }

  // 3. Check each day headcount and leader
  const standardDaily = getStandardDaily(stations);
  for (const day of round.days) {
    if (day.studentIds.length < minRequired) {
      issues.push({
        level: 'error',
        code: 'understaffed',
        title: `${day.label}人数不足（${day.studentIds.length}/${minRequired}人）`,
        detail: `现有 ${stations.length} 个实操点位至少需要 ${minRequired} 位家长（官方满编 ${standardDaily} 人），还差 ${
          minRequired - day.studentIds.length
        } 人。`,
        date: day.date,
      });
    }
    if (day.studentIds.length > 0 && (day.leaderId === null || !day.studentIds.includes(day.leaderId))) {
      issues.push({
        level: 'warning',
        code: 'missing-leader',
        title: `${day.label}未指定领队`,
        detail: `建议指定首位学号（${day.studentIds[0]}号）作为当日领队。`,
        date: day.date,
      });
    }
  }

  // 4. Unassigned active students info
  const unassigned = getUnassignedActiveStudents(round, students);
  if (unassigned.length > 0) {
    const ids = unassigned.map((s) => s.id);
    issues.push({
      level: 'info',
      code: 'unassigned',
      title: `本轮未排入/延后共 ${ids.length} 人`,
      detail: `学号：${ids.join('、')}（将在下轮排班中自动优先安排）。`,
      studentIds: ids,
    });
  }

  return issues;
}

export interface GenerateOptions {
  startDate: string;
  dayCount: number;
  skipWeekends: boolean;
  mode: ScheduleMode;
  dailyTarget: number;
  prioritizeDeferred: boolean;
  prioritizeLowDuty: boolean;
  excludedIds: number[];
  unavailableDatesByStudent?: Record<number, string[]>;
  autoAssignStations: boolean;
}

export interface AvoidedLeaveRecord {
  studentId: number;
  avoidedDates: string[];
  assignedDate: string;
  assignedLabel: string;
}

export interface UnresolvedLeaveConflict {
  studentId: number;
  date: string;
  label: string;
}

export interface GeneratedSchedulePlan {
  days: DutyDay[];
  deferredIds: number[];
  dailyTarget: number;
  avoidedLeaves: AvoidedLeaveRecord[];
  unresolvedConflicts: UnresolvedLeaveConflict[];
}

export function autoAssignStationsForDay(day: DutyDay, stations: Station[]): Record<number, string> {
  const result: Record<number, string> = {};
  if (day.studentIds.length === 0 || stations.length === 0) return result;

  const remainingStudents = [...day.studentIds];
  const leaderId = day.leaderId ?? remainingStudents[0];

  const assignedCount = new Map<string, number>();
  for (const st of stations) {
    assignedCount.set(st.id, 0);
  }

  // Pass 0: Assign leader to leaderRecommended station first (e.g., 5号位·校门口)
  const leaderStation = stations.find((s) => s.leaderRecommended && s.requiredCount > 0);
  if (leaderStation && leaderId !== undefined && remainingStudents.includes(leaderId)) {
    result[leaderId] = leaderStation.id;
    assignedCount.set(leaderStation.id, 1);
    const idx = remainingStudents.indexOf(leaderId);
    remainingStudents.splice(idx, 1);
  }

  // Pass 1: Guarantee every station meets its minCount first (covers all 6 spots with 7 parents!)
  for (const st of stations) {
    const minNeeded = typeof st.minCount === 'number' ? st.minCount : st.requiredCount;
    while ((assignedCount.get(st.id) ?? 0) < minNeeded && remainingStudents.length > 0) {
      const sid = remainingStudents.shift()!;
      result[sid] = st.id;
      assignedCount.set(st.id, (assignedCount.get(st.id) ?? 0) + 1);
    }
  }

  // Pass 2: Top up stations from minCount to official requiredCount (e.g., 8th parent fills 4号位 to 2人!)
  for (const st of stations) {
    while ((assignedCount.get(st.id) ?? 0) < st.requiredCount && remainingStudents.length > 0) {
      const sid = remainingStudents.shift()!;
      result[sid] = st.id;
      assignedCount.set(st.id, (assignedCount.get(st.id) ?? 0) + 1);
    }
  }

  return result;
}

function resolveUnavailableDateConflicts(
  buckets: number[][],
  dayDates: string[],
  unavailMap: Map<number, Set<string>>
): void {
  const isBlocked = (sid: number, dayIdx: number) =>
    unavailMap.get(sid)?.has(dayDates[dayIdx]) ?? false;

  const totalStudents = buckets.reduce((sum, b) => sum + b.length, 0);
  if (totalStudents === 0 || dayDates.length <= 1 || unavailMap.size === 0) return;

  // Pass 1: Greedy closest-day swaps to preserve natural student-ID ordering
  let improved = true;
  let guard = 0;
  while (improved && guard < totalStudents * 3) {
    improved = false;
    guard++;

    for (let d = 0; d < buckets.length; d++) {
      for (let idx = 0; idx < buckets[d].length; idx++) {
        const sid = buckets[d][idx];
        if (!isBlocked(sid, d)) continue;

        let bestSwap: { d2: number; idx2: number; score: number } | null = null;
        for (let d2 = 0; d2 < buckets.length; d2++) {
          if (d2 === d || isBlocked(sid, d2)) continue;
          for (let idx2 = 0; idx2 < buckets[d2].length; idx2++) {
            const other = buckets[d2][idx2];
            if (isBlocked(other, d)) continue;
            const resolvesBoth = isBlocked(other, d2) ? 0 : 1;
            const dayDist = Math.abs(d2 - d);
            const idDist = Math.abs(other - sid);
            const score = resolvesBoth * 10000 + dayDist * 100 + idDist;
            if (!bestSwap || score < bestSwap.score) {
              bestSwap = { d2, idx2, score };
            }
          }
        }

        if (bestSwap) {
          const other = buckets[bestSwap.d2][bestSwap.idx2];
          buckets[d][idx] = other;
          buckets[bestSwap.d2][bestSwap.idx2] = sid;
          improved = true;
        }
      }
    }
  }

  // Check if any conflict remains; if not, we are done!
  const hasConflict = buckets.some((b, d) => b.some((sid) => isBlocked(sid, d)));
  if (!hasConflict) return;

  // Pass 2: Exact bipartite matching (Kuhn's algorithm) over fixed day-slot capacities
  const flatStudents: number[] = [];
  const slotToDay: number[] = [];
  for (let d = 0; d < buckets.length; d++) {
    for (const sid of buckets[d]) {
      flatStudents.push(sid);
      slotToDay.push(d);
    }
  }

  const n = flatStudents.length;
  // Build allowed day list per student (put more constrained students first)
  const studentOrder = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
    const aBlocked = dayDates.filter((_, d) => isBlocked(flatStudents[a], d)).length;
    const bBlocked = dayDates.filter((_, d) => isBlocked(flatStudents[b], d)).length;
    return bBlocked - aBlocked || a - b;
  });

  const slotMatch = new Array<number>(n).fill(-1); // slotIdx -> studentIdx
  const studentMatch = new Array<number>(n).fill(-1); // studentIdx -> slotIdx

  const tryAugment = (u: number, visitedSlot: boolean[]): boolean => {
    const sid = flatStudents[u];
    for (let slot = 0; slot < n; slot++) {
      if (visitedSlot[slot]) continue;
      if (isBlocked(sid, slotToDay[slot])) continue;
      visitedSlot[slot] = true;
      if (slotMatch[slot] === -1 || tryAugment(slotMatch[slot], visitedSlot)) {
        slotMatch[slot] = u;
        studentMatch[u] = slot;
        return true;
      }
    }
    return false;
  };

  for (const u of studentOrder) {
    const visited = new Array<boolean>(n).fill(false);
    tryAugment(u, visited);
  }

  // Assign any mathematically impossible students to leftover slots so no one is dropped
  const freeSlots: number[] = [];
  for (let slot = 0; slot < n; slot++) {
    if (slotMatch[slot] === -1) freeSlots.push(slot);
  }
  for (let u = 0; u < n; u++) {
    if (studentMatch[u] === -1 && freeSlots.length > 0) {
      const slot = freeSlots.shift()!;
      slotMatch[slot] = u;
      studentMatch[u] = slot;
    }
  }

  const nextBuckets: number[][] = Array.from({ length: dayDates.length }, () => []);
  for (let slot = 0; slot < n; slot++) {
    const u = slotMatch[slot];
    if (u !== -1) {
      nextBuckets[slotToDay[slot]].push(flatStudents[u]);
    }
  }

  for (let d = 0; d < buckets.length; d++) {
    buckets[d] = nextBuckets[d];
  }
}

export function generateSchedulePlan(
  state: AppState,
  options: GenerateOptions,
  historicalCounts: Map<number, number>,
  priorityIds: Set<number>
): GeneratedSchedulePlan {
  const dayMeta = generateWorkdays(options.startDate, options.dayCount, options.skipWeekends);
  const dayDates = dayMeta.map((d) => d.date);
  const dayDateSet = new Set(dayDates);

  const unavailMap = new Map<number, Set<string>>();
  const allDaysBlockedIds = new Set<number>();
  if (options.unavailableDatesByStudent) {
    for (const [sidStr, rawDates] of Object.entries(options.unavailableDatesByStudent)) {
      const sid = Number(sidStr);
      const relevant = rawDates.filter((d) => dayDateSet.has(d));
      if (relevant.length === 0) continue;
      if (relevant.length >= dayDates.length && dayDates.length > 0) {
        allDaysBlockedIds.add(sid);
      } else {
        unavailMap.set(sid, new Set(relevant));
      }
    }
  }

  const excludedSet = new Set([...options.excludedIds, ...allDaysBlockedIds]);
  const activeStudents = state.students.filter((s) => s.active);
  const eligible = activeStudents.filter((s) => !excludedSet.has(s.id));

  // Sort eligible students cleanly
  const sorted = [...eligible].sort((a, b) => {
    if (options.prioritizeDeferred) {
      const aPri = priorityIds.has(a.id) || a.deferredPriority ? 1 : 0;
      const bPri = priorityIds.has(b.id) || b.deferredPriority ? 1 : 0;
      if (aPri !== bPri) return bPri - aPri;
    }
    if (options.prioritizeLowDuty) {
      const aCnt = historicalCounts.get(a.id) ?? 0;
      const bCnt = historicalCounts.get(b.id) ?? 0;
      if (aCnt !== bCnt) return aCnt - bCnt;
    }
    return a.id - b.id;
  });

  const effectiveDaily =
    options.mode === 'fixed-7'
      ? Math.max(getMinRequiredDaily(state.stations), 7)
      : options.mode === 'all-in'
        ? Math.ceil(sorted.length / Math.max(1, options.dayCount))
        : Math.max(1, options.dailyTarget);

  const buckets: number[][] = Array.from({ length: dayMeta.length }, () => []);
  const overflow: number[] = [];

  if (options.mode === 'all-in') {
    const selectedOrdered = [...sorted].sort((a, b) => a.id - b.id);
    const base = Math.floor(selectedOrdered.length / Math.max(1, dayMeta.length));
    const extra = selectedOrdered.length % Math.max(1, dayMeta.length);
    // Match the chat habit: put extra students on the later days (e.g., 8,8,8,9,9)
    let cursor = 0;
    for (let i = 0; i < dayMeta.length; i++) {
      const size = i >= dayMeta.length - extra ? base + 1 : base;
      buckets[i] = selectedOrdered.slice(cursor, cursor + size).map((s) => s.id);
      cursor += size;
    }
  } else {
    const totalCapacity = effectiveDaily * dayMeta.length;
    const selected = sorted.slice(0, totalCapacity);
    const leftOver = sorted.slice(totalCapacity);

    // Keep natural student-ID ascending order within the selected cohort
    // and balance daily headcounts evenly if eligible students < totalCapacity
    const selectedOrdered = [...selected].sort((a, b) => a.id - b.id);
    const base = Math.floor(selectedOrdered.length / Math.max(1, dayMeta.length));
    const extra = selectedOrdered.length % Math.max(1, dayMeta.length);
    let cursor = 0;
    for (let i = 0; i < dayMeta.length; i++) {
      const size = i < extra ? base + 1 : base;
      buckets[i] = selectedOrdered.slice(cursor, cursor + size).map((s) => s.id);
      cursor += size;
    }
    overflow.push(...leftOver.map((s) => s.id));
  }

  // Respect per-day unavailable date constraints
  resolveUnavailableDateConflicts(buckets, dayDates, unavailMap);

  const avoidedLeaves: AvoidedLeaveRecord[] = [];
  const unresolvedConflicts: UnresolvedLeaveConflict[] = [];

  const days: DutyDay[] = dayMeta.map((meta, idx) => {
    const ids = [...buckets[idx]].sort((a, b) => a - b);
    for (const sid of ids) {
      const blocked = unavailMap.get(sid);
      if (!blocked || blocked.size === 0) continue;
      if (blocked.has(meta.date)) {
        unresolvedConflicts.push({ studentId: sid, date: meta.date, label: meta.label });
      } else {
        avoidedLeaves.push({
          studentId: sid,
          avoidedDates: [...blocked].sort(),
          assignedDate: meta.date,
          assignedLabel: meta.label,
        });
      }
    }

    const day: DutyDay = {
      id: meta.date,
      date: meta.date,
      label: meta.label,
      studentIds: ids,
      leaderId: ids.length > 0 ? ids[0] : null,
      stationAssignments: {},
      checkedInIds: [],
      vestReturnedIds: [],
      photoPosted: false,
    };
    if (options.autoAssignStations) {
      day.stationAssignments = autoAssignStationsForDay(day, state.stations);
    }
    return day;
  });

  avoidedLeaves.sort((a, b) => a.studentId - b.studentId);

  const deferredIds = [
    ...new Set([
      ...[...excludedSet].filter((id) => activeStudents.some((s) => s.id === id)),
      ...overflow,
    ]),
  ].sort((a, b) => a - b);

  return { days, deferredIds, dailyTarget: effectiveDaily, avoidedLeaves, unresolvedConflicts };
}

export interface FairnessSimulationResult {
  activeCount: number;
  weeklySlots: number;
  perRoundSkipped: number;
  roundsToPerfectBalance: number;
  timeline: Array<{
    round: number;
    minDuties: number;
    maxDuties: number;
    gap: number;
    distribution: Array<{ count: number; students: number }>;
  }>;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function simulateMultiRoundFairness(
  activeCount: number,
  dailyCount: number,
  daysPerRound: number,
  totalRounds: number
): FairnessSimulationResult {
  const safeActive = Math.max(1, activeCount);
  const weeklySlots = Math.min(safeActive, Math.max(1, dailyCount * daysPerRound));
  const perRoundSkipped = Math.max(0, safeActive - weeklySlots);
  const roundsToPerfectBalance = safeActive / gcd(safeActive, weeklySlots);

  const duties = Array.from({ length: safeActive }, () => 0);
  const timeline: FairnessSimulationResult['timeline'] = [];

  for (let r = 1; r <= totalRounds; r++) {
    // Pick weeklySlots indices with lowest duty counts (tie-break by index)
    const order = duties
      .map((cnt, idx) => ({ cnt, idx }))
      .sort((a, b) => a.cnt - b.cnt || a.idx - b.idx);
    for (let i = 0; i < weeklySlots; i++) {
      duties[order[i].idx] += 1;
    }

    const minDuties = Math.min(...duties);
    const maxDuties = Math.max(...duties);
    const distMap = new Map<number, number>();
    for (const d of duties) {
      distMap.set(d, (distMap.get(d) ?? 0) + 1);
    }
    const distribution = [...distMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([count, students]) => ({ count, students }));

    timeline.push({
      round: r,
      minDuties,
      maxDuties,
      gap: maxDuties - minDuties,
      distribution,
    });
  }

  return {
    activeCount: safeActive,
    weeklySlots,
    perRoundSkipped,
    roundsToPerfectBalance,
    timeline,
  };
}
