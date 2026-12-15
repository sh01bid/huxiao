import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarOff,
  CalendarPlus,
  CheckCircle2,
  ClipboardPaste,
  Scale,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  SAMPLE_WECHAT_1139,
  SAMPLE_WECHAT_1144,
  SAMPLE_WECHAT_1204,
} from '../data/defaultState';
import { AppState, PreScheduleLeave, ScheduleMode, ScheduleRound } from '../types';
import {
  formatMonthDayLabel,
  generateSchedulePlan,
  generateWorkdays,
  getMinRequiredDaily,
  getNextMondayAfter,
  getStandardDaily,
  getStudentDutyCounts,
  getWeekdayCN,
} from '../utils/scheduler';
import { parseWechatScheduleText } from '../utils/wechatParser';

interface SmartPlannerProps {
  state: AppState;
  activeRound: ScheduleRound;
  onReplaceActiveRound: (
    nextDays: ScheduleRound['days'],
    deferredIds: number[],
    meta: { mode: ScheduleMode; dailyTarget: number; name?: string }
  ) => void;
  onCreateNextRound: (newRound: ScheduleRound, markCurrentCompleted: boolean) => void;
  onUpdatePreScheduleLeaves: (next: PreScheduleLeave[]) => void;
  onGoToSchedule: () => void;
  onToast: (msg: string) => void;
}

export const SmartPlanner: React.FC<SmartPlannerProps> = ({
  state,
  activeRound,
  onReplaceActiveRound,
  onCreateNextRound,
  onUpdatePreScheduleLeaves,
  onGoToSchedule,
  onToast,
}) => {
  const minRequired = useMemo(() => getMinRequiredDaily(state.stations), [state.stations]);
  const standardDaily = useMemo(() => getStandardDaily(state.stations), [state.stations]);
  const activeStudents = useMemo(
    () => state.students.filter((s) => s.active),
    [state.students]
  );

  // Saved pre-schedule leaves (persisted to localStorage & server)
  const leaves = useMemo(
    () =>
      [...(state.preScheduleLeaves ?? [])]
        .filter((l) => activeStudents.some((s) => s.id === l.studentId))
        .sort((a, b) => a.studentId - b.studentId),
    [state.preScheduleLeaves, activeStudents]
  );

  // Planning target: edit current round vs plan a new upcoming round
  const [planTarget, setPlanTarget] = useState<'current' | 'next'>('current');

  // Generator controls (default to official 8-person standard)
  const [startDate, setStartDate] = useState(activeRound.days[0]?.date ?? '2026-12-21');
  const [dayCount, setDayCount] = useState(activeRound.days.length || 5);
  const [skipWeekends, setSkipWeekends] = useState(true);
  const [mode, setMode] = useState<ScheduleMode>('custom');
  const [customDaily, setCustomDaily] = useState(Math.max(standardDaily, 8));
  const [prioritizeDeferred, setPrioritizeDeferred] = useState(true);
  const [prioritizeLowDuty, setPrioritizeLowDuty] = useState(true);
  const [autoAssignStations, setAutoAssignStations] = useState(true);

  // Unified single-entry pre-schedule leave editor state
  const [editingStudentId, setEditingStudentId] = useState<number>(activeStudents[0]?.id ?? 1);
  const [datesPanelForId, setDatesPanelForId] = useState<number | null>(null);
  const [draftReason, setDraftReason] = useState('');

  // WeChat text parser state
  const [wechatInput, setWechatInput] = useState('');

  // Target dates generated from current startDate + dayCount
  const targetDayMeta = useMemo(
    () => generateWorkdays(startDate, dayCount, skipWeekends),
    [startDate, dayCount, skipWeekends]
  );
  const targetDateSet = useMemo(() => new Set(targetDayMeta.map((d) => d.date)), [targetDayMeta]);

  // Split saved leaves into full-round excludedIds & per-day unavailable map
  const { fullRoundLeaveIds, unavailableDatesByStudent, leaveByStudentId } = useMemo(() => {
    const fullIds: number[] = [];
    const dateMap: Record<number, string[]> = {};
    const byId = new Map<number, PreScheduleLeave>();
    for (const item of leaves) {
      byId.set(item.studentId, item);
      if (item.type === 'full-round') {
        fullIds.push(item.studentId);
      } else if (item.dates && item.dates.length > 0) {
        dateMap[item.studentId] = [...item.dates].sort();
      }
    }
    return {
      fullRoundLeaveIds: fullIds,
      unavailableDatesByStudent: dateMap,
      leaveByStudentId: byId,
    };
  }, [leaves]);

  const historicalCounts = useMemo(
    () =>
      getStudentDutyCounts(state.students, state.rounds, {
        excludeRoundId: activeRound.id,
      }),
    [state.students, state.rounds, activeRound.id]
  );

  const countsIncludingActive = useMemo(
    () => getStudentDutyCounts(state.students, state.rounds),
    [state.students, state.rounds]
  );

  const priorityIdsForCurrent = useMemo(() => {
    const set = new Set<number>();
    for (const s of state.students) {
      if (s.deferredPriority) set.add(s.id);
    }
    return set;
  }, [state.students]);

  const priorityIdsForNext = useMemo(
    () => new Set<number>(activeRound.deferredIds),
    [activeRound.deferredIds]
  );

  const effectiveCounts = planTarget === 'next' ? countsIncludingActive : historicalCounts;
  const effectivePriorityIds = planTarget === 'next' ? priorityIdsForNext : priorityIdsForCurrent;

  const previewPlan = useMemo(
    () =>
      generateSchedulePlan(
        state,
        {
          startDate,
          dayCount,
          skipWeekends,
          mode,
          dailyTarget: mode === 'fixed-7' ? Math.max(minRequired, 7) : customDaily,
          prioritizeDeferred,
          prioritizeLowDuty,
          excludedIds: fullRoundLeaveIds,
          unavailableDatesByStudent,
          autoAssignStations,
        },
        effectiveCounts,
        effectivePriorityIds
      ),
    [
      state,
      startDate,
      dayCount,
      skipWeekends,
      mode,
      customDaily,
      minRequired,
      prioritizeDeferred,
      prioritizeLowDuty,
      fullRoundLeaveIds,
      unavailableDatesByStudent,
      autoAssignStations,
      effectiveCounts,
      effectivePriorityIds,
    ]
  );

  const backupDaily = Math.max(minRequired, 7);
  const backupWeeklySlots = Math.min(activeStudents.length, backupDaily * 5);
  const backupSkipped = Math.max(0, activeStudents.length - backupWeeklySlots);

  const allInEligibleCount = Math.max(0, activeStudents.length - fullRoundLeaveIds.length);
  const allInSplitLabel = useMemo(() => {
    const n = allInEligibleCount;
    const base = Math.floor(n / 5);
    const extra = n % 5;
    return Array.from({ length: 5 }, (_, i) => (i >= 5 - extra ? base + 1 : base)).join('/');
  }, [allInEligibleCount]);

  const parsedWechat = useMemo(
    () => (wechatInput.trim() ? parseWechatScheduleText(wechatInput, state.students) : null),
    [wechatInput, state.students]
  );

  const safeEditingId = activeStudents.some((s) => s.id === editingStudentId)
    ? editingStudentId
    : (activeStudents[0]?.id ?? 1);
  const currentEditingLeave = leaveByStudentId.get(safeEditingId);
  const activeEditMode: 'normal' | 'full-round' | 'dates' =
    currentEditingLeave?.type === 'full-round'
      ? 'full-round'
      : currentEditingLeave?.type === 'dates'
        ? 'dates'
        : datesPanelForId === safeEditingId
          ? 'dates'
          : 'normal';

  // Switch between adjusting current round vs planning next round
  const handleSwitchPlanTarget = (nextTarget: 'current' | 'next') => {
    setPlanTarget(nextTarget);
    if (nextTarget === 'next') {
      const lastDate = activeRound.days[activeRound.days.length - 1]?.date ?? '2026-12-25';
      setStartDate(getNextMondayAfter(lastDate));
    } else {
      setStartDate(activeRound.days[0]?.date ?? '2026-12-21');
    }
    setDatesPanelForId(null);
  };

  // Unified pre-schedule leave mutators (instant apply, no redundant submit step)
  const handleSelectStudent = (studentId: number) => {
    setEditingStudentId(studentId);
    setDatesPanelForId(null);
    setDraftReason('');
  };

  const upsertLeave = (entry: PreScheduleLeave) => {
    const next = [...leaves.filter((l) => l.studentId !== entry.studentId), entry].sort(
      (a, b) => a.studentId - b.studentId
    );
    onUpdatePreScheduleLeaves(next);
  };

  const handleSetStudentLeaveMode = (nextMode: 'normal' | 'full-round' | 'dates') => {
    if (nextMode === 'normal') {
      setDatesPanelForId(null);
      setDraftReason('');
      if (currentEditingLeave) {
        onUpdatePreScheduleLeaves(leaves.filter((l) => l.studentId !== safeEditingId));
      }
      return;
    }

    if (nextMode === 'full-round') {
      const reason = (currentEditingLeave?.reason ?? draftReason).trim() || undefined;
      setDatesPanelForId(null);
      setDraftReason('');
      upsertLeave({
        studentId: safeEditingId,
        type: 'full-round',
        reason,
      });
      return;
    }

    // nextMode === 'dates'
    if (currentEditingLeave?.type === 'dates') return;
    if (currentEditingLeave?.type === 'full-round') {
      setDraftReason(currentEditingLeave.reason ?? '');
      onUpdatePreScheduleLeaves(leaves.filter((l) => l.studentId !== safeEditingId));
    }
    setDatesPanelForId(safeEditingId);
  };

  const handleToggleStudentAvoidDate = (date: string) => {
    const existingDates =
      currentEditingLeave?.type === 'dates' ? (currentEditingLeave.dates ?? []) : [];
    const nextDates = existingDates.includes(date)
      ? existingDates.filter((d) => d !== date)
      : [...existingDates, date].sort();

    if (nextDates.length === 0) {
      setDraftReason(currentEditingLeave?.reason ?? draftReason);
      setDatesPanelForId(safeEditingId);
      onUpdatePreScheduleLeaves(leaves.filter((l) => l.studentId !== safeEditingId));
      return;
    }

    const reason = (currentEditingLeave?.reason ?? draftReason).trim() || undefined;
    if (targetDayMeta.length > 0 && targetDayMeta.every((d) => nextDates.includes(d.date))) {
      setDatesPanelForId(null);
      setDraftReason('');
      upsertLeave({
        studentId: safeEditingId,
        type: 'full-round',
        reason,
      });
      onToast(`${safeEditingId}号已避开全部 ${targetDayMeta.length} 天，已自动转为「整轮请假」`);
      return;
    }

    setDraftReason('');
    upsertLeave({
      studentId: safeEditingId,
      type: 'dates',
      dates: nextDates,
      reason,
    });
  };

  const handleChangeLeaveReason = (value: string) => {
    if (currentEditingLeave) {
      upsertLeave({
        ...currentEditingLeave,
        reason: value || undefined,
      });
    } else {
      setDraftReason(value);
    }
  };

  const handleRemoveLeave = (studentId: number) => {
    if (datesPanelForId === studentId) setDatesPanelForId(null);
    onUpdatePreScheduleLeaves(leaves.filter((l) => l.studentId !== studentId));
  };

  const handleClearAllLeaves = () => {
    setDatesPanelForId(null);
    setDraftReason('');
    onUpdatePreScheduleLeaves([]);
    onToast('已清空排班前请假登记');
  };

  const handleApplyPreviewPlan = () => {
    const modeLabel =
      mode === 'fixed-7'
        ? '7人备用轮岗'
        : mode === 'all-in'
          ? '全员覆盖'
          : `官方${previewPlan.dailyTarget}人满编`;

    if (planTarget === 'next') {
      const nextRoundNum = state.rounds.length + 1;
      const newRound: ScheduleRound = {
        id: `round-${Date.now()}`,
        name: `第${nextRoundNum}轮 · ${previewPlan.days[0]?.label}-${previewPlan.days[previewPlan.days.length - 1]?.label}（${modeLabel}）`,
        version: 1,
        updatedAt: new Date().toISOString(),
        mode,
        dailyTarget: previewPlan.dailyTarget,
        days: previewPlan.days,
        deferredIds: previewPlan.deferredIds,
        status: 'active',
      };
      onCreateNextRound(newRound, true);
      onToast(
        `已归档本轮并生成第${nextRoundNum}轮排班${
          leaves.length > 0 ? `（已自动按 ${leaves.length} 条请假登记避让）` : ''
        }`
      );
      onGoToSchedule();
      return;
    }

    onReplaceActiveRound(previewPlan.days, previewPlan.deferredIds, {
      mode,
      dailyTarget: previewPlan.dailyTarget,
    });
    onToast(
      `已按请假预设更新当前排班${
        previewPlan.avoidedLeaves.length > 0
          ? `（自动避开 ${previewPlan.avoidedLeaves.length} 位同学的不便日期）`
          : ''
      }`
    );
    onGoToSchedule();
  };

  const applyQuickPreset = (preset: 'fixed-7' | 'all-42' | 'final-1204') => {
    const baseStart = activeRound.days[0]?.date ?? '2026-12-21';
    if (preset === 'fixed-7') {
      const plan = generateSchedulePlan(
        state,
        {
          startDate: baseStart,
          dayCount: 5,
          skipWeekends: true,
          mode: 'fixed-7',
          dailyTarget: Math.max(minRequired, 7),
          prioritizeDeferred: false,
          prioritizeLowDuty: true,
          excludedIds: fullRoundLeaveIds,
          unavailableDatesByStudent,
          autoAssignStations: true,
        },
        historicalCounts,
        new Set()
      );
      onReplaceActiveRound(plan.days, plan.deferredIds, {
        mode: 'fixed-7',
        dailyTarget: plan.dailyTarget,
        name: `第${state.rounds.length}轮 · ${plan.days[0]?.label}-${plan.days[plan.days.length - 1]?.label}（7人备用轮岗）`,
      });
      onToast(
        `已切换为备用「每日${plan.dailyTarget}人精简轮岗」方案，其余 ${plan.deferredIds.length} 人已自动列入下轮优先`
      );
      onGoToSchedule();
      return;
    }

    if (preset === 'all-42') {
      const plan = generateSchedulePlan(
        state,
        {
          startDate: baseStart,
          dayCount: 5,
          skipWeekends: true,
          mode: 'all-in',
          dailyTarget: 9,
          prioritizeDeferred: false,
          prioritizeLowDuty: true,
          excludedIds: fullRoundLeaveIds,
          unavailableDatesByStudent,
          autoAssignStations: true,
        },
        historicalCounts,
        new Set()
      );
      const splitStr = plan.days.map((d) => d.studentIds.length).join('/');
      onReplaceActiveRound(plan.days, plan.deferredIds, {
        mode: 'all-in',
        dailyTarget: plan.dailyTarget,
        name: `第${state.rounds.length}轮 · ${plan.days[0]?.label}-${plan.days[plan.days.length - 1]?.label}（${allInEligibleCount}人全员覆盖）`,
      });
      onToast(`已按当前请假设置排完 ${allInEligibleCount} 人（每日 ${splitStr} 人）`);
      onGoToSchedule();
      return;
    }

    // 12:04 preset
    const parsed = parseWechatScheduleText(SAMPLE_WECHAT_1204, state.students);
    const days = parsed.days.map((d) => ({
      id: d.date,
      date: d.date,
      label: d.label,
      studentIds: d.studentIds,
      leaderId: d.leaderId,
      stationAssignments: {},
      checkedInIds: [],
      vestReturnedIds: [],
      photoPosted: false,
    }));
    onReplaceActiveRound(days, parsed.missingActiveIds, {
      mode: 'custom',
      dailyTarget: 8,
      name: '第1轮 · 12月21日-25日（12:04发布版）',
    });
    const deferredDesc =
      parsed.missingActiveIds.length > 0
        ? `${parsed.missingActiveIds.map((id) => `${id}号`).join('、')}请假延后`
        : '全员已排入';
    onToast(`已恢复「12:04 官方8人版」（每日8人，${deferredDesc}）`);
    onGoToSchedule();
  };

  const handleImportParsedWechat = () => {
    if (!parsedWechat || parsedWechat.days.length === 0) {
      onToast('未能从文本中识别出有效的日期与学号');
      return;
    }
    const seen = new Set<number>();
    const days = parsedWechat.days.map((d) => {
      const cleanIds = d.studentIds.filter((id) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      const leaderId =
        d.leaderId && cleanIds.includes(d.leaderId) ? d.leaderId : (cleanIds[0] ?? null);
      return {
        id: d.date,
        date: d.date,
        label: d.label,
        studentIds: cleanIds,
        leaderId,
        stationAssignments: {},
        checkedInIds: [],
        vestReturnedIds: [],
        photoPosted: false,
      };
    });

    const activeIds = new Set(activeStudents.map((s) => s.id));
    const unassigned = [...activeIds].filter((id) => !seen.has(id)).sort((a, b) => a - b);

    onReplaceActiveRound(days, unassigned, {
      mode: 'custom',
      dailyTarget: Math.max(...days.map((d) => d.studentIds.length), minRequired),
      name: `导入排班 · ${days[0]?.label}-${days[days.length - 1]?.label}`,
    });
    onToast(
      parsedWechat.duplicates.length > 0
        ? `已自动去除 ${parsedWechat.duplicates.length} 个重复学号并导入排班`
        : '已成功解析微信排班并导入'
    );
    onGoToSchedule();
  };

  const hasOverlapWithPrevDeferred =
    planTarget === 'next' &&
    activeRound.deferredIds.length > 0 &&
    fullRoundLeaveIds.some((id) => activeRound.deferredIds.includes(id));

  return (
    <div className="space-y-6">
      {/* Section 1: Pre-Schedule Leave Registration & Live Auto-Scheduler */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <Wand2 className="h-5 w-5 text-orange-600" />
              排班前请假登记 & 智能排班器（实时避让预览）
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              可先收集并登记「整轮请假」或「指定某天不便」的学号，再一键按官方 {standardDaily} 人满编生成排班。
            </p>
          </div>

          {/* Target switcher */}
          <div className="inline-flex rounded-xl bg-stone-100 p-1 text-xs font-semibold shrink-0 self-start">
            <button
              type="button"
              onClick={() => handleSwitchPlanTarget('current')}
              className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                planTarget === 'current'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              调整当前轮
            </button>
            <button
              type="button"
              onClick={() => handleSwitchPlanTarget('next')}
              className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                planTarget === 'next'
                  ? 'bg-orange-600 text-white shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              规划新一轮（归档当前）
            </button>
          </div>
        </div>

        {/* Step A: Date & Policy settings */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">开始日期</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">执勤天数</label>
            <select
              value={dayCount}
              onChange={(e) => setDayCount(Number(e.target.value))}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            >
              {[3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n} 天
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">排班策略</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as ScheduleMode)}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            >
              <option value="custom">官方标准 {standardDaily} 人 / 自定义人数（优先）</option>
              <option value="all-in">全员 5 天覆盖（均匀分完）</option>
              <option value="fixed-7">备用：精简 7 人轮岗（6点位底线）</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              {mode === 'custom' ? '每日人数' : '自动计算每日人数'}
            </label>
            <input
              type="number"
              min={1}
              max={20}
              disabled={mode !== 'custom'}
              value={
                mode === 'fixed-7'
                  ? Math.max(minRequired, 7)
                  : mode === 'all-in'
                    ? Math.ceil(
                        Math.max(0, activeStudents.length - fullRoundLeaveIds.length) /
                          Math.max(1, dayCount)
                      )
                    : customDaily
              }
              onChange={(e) => setCustomDaily(Math.max(1, Number(e.target.value)))}
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm tabular-nums disabled:bg-stone-100 disabled:text-stone-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-stone-700">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={skipWeekends}
              onChange={(e) => setSkipWeekends(e.target.checked)}
              className="accent-orange-600"
            />
            自动跳过周末
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={prioritizeDeferred}
              onChange={(e) => setPrioritizeDeferred(e.target.checked)}
              className="accent-orange-600"
            />
            优先安排上轮请假/延后学号
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={prioritizeLowDuty}
              onChange={(e) => setPrioritizeLowDuty(e.target.checked)}
              className="accent-orange-600"
            />
            优先安排累计执勤较少学号
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAssignStations}
              onChange={(e) => setAutoAssignStations(e.target.checked)}
              className="accent-orange-600"
            />
            自动预分配 6 个岗位站位
          </label>
        </div>

        {/* Step B: Unified Single-Entry Pre-Schedule Leave Registration Box */}
        <div className="rounded-xl border border-amber-200/90 bg-amber-50/40 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
                <CalendarOff className="h-4 w-4 text-amber-700" />
                排班前请假 / 避开日期（已登记 {leaves.length} 人）
              </h3>
              <div className="flex items-center gap-2.5 text-[11px] text-stone-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs border border-stone-300 bg-white" />
                  正常
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                  整轮请假
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs border border-sky-400 bg-sky-100" />
                  避开指定日期
                </span>
              </div>
            </div>
            {leaves.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllLeaves}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清空全部
              </button>
            )}
          </div>

          {hasOverlapWithPrevDeferred && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-900">
              <span>
                <strong>提示：</strong>
                当前请假列表中仍包含上轮请假学号（
                {fullRoundLeaveIds
                  .filter((id) => activeRound.deferredIds.includes(id))
                  .map((id) => `${id}号`)
                  .join('、')}
                ）。如果新一轮要为他们优先补班，请先清空上轮请假再登记新一轮请假。
              </span>
              <button
                type="button"
                onClick={handleClearAllLeaves}
                className="shrink-0 rounded-md bg-orange-600 px-2.5 py-1 font-semibold text-white hover:bg-orange-700 cursor-pointer"
              >
                清空上轮请假
              </button>
            </div>
          )}

          {/* 1. Student Number Picker Grid (select to inspect/edit, never overwrites) */}
          <div className="flex flex-wrap gap-1.5">
            {activeStudents.map((stu) => {
              const entry = leaveByStudentId.get(stu.id);
              const isFull = entry?.type === 'full-round';
              const isDates = entry?.type === 'dates';
              const isSelected = safeEditingId === stu.id;
              return (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() => handleSelectStudent(stu.id)}
                  title={
                    isFull
                      ? `${stu.id}号：整轮请假（点击编辑）`
                      : isDates
                        ? `${stu.id}号：避开 ${entry.dates?.map(formatMonthDayLabel).join('、')}（点击编辑）`
                        : `点击设置 ${stu.id}号 请假或避开日期`
                  }
                  className={`rounded-lg px-2 py-1 text-xs font-semibold tabular-nums transition cursor-pointer ${
                    isFull
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : isDates
                        ? 'bg-sky-100 text-sky-900 border border-sky-300 hover:bg-sky-200'
                        : 'bg-white text-stone-700 border border-stone-200/80 hover:bg-stone-100'
                  } ${isSelected ? 'ring-2 ring-stone-900 ring-offset-1' : ''}`}
                >
                  {stu.id}
                  {isDates ? '·避' : ''}
                </button>
              );
            })}
          </div>

          {/* 2. Instant Editor Strip for Currently Selected Student */}
          <div className="rounded-xl border border-amber-200/80 bg-white p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-bold text-white tabular-nums shrink-0">
                {safeEditingId}号
              </span>

              <div className="inline-flex rounded-lg bg-stone-100 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => handleSetStudentLeaveMode('normal')}
                  className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                    activeEditMode === 'normal'
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  正常排班
                </button>
                <button
                  type="button"
                  onClick={() => handleSetStudentLeaveMode('full-round')}
                  className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                    activeEditMode === 'full-round'
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  整轮请假
                </button>
                <button
                  type="button"
                  onClick={() => handleSetStudentLeaveMode('dates')}
                  className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                    activeEditMode === 'dates'
                      ? 'bg-sky-600 text-white shadow-2xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  避开指定日期
                </button>
              </div>

              {activeEditMode !== 'normal' && (
                <input
                  type="text"
                  value={currentEditingLeave ? (currentEditingLeave.reason ?? '') : draftReason}
                  onChange={(e) => handleChangeLeaveReason(e.target.value)}
                  placeholder="原因选填，如出差/早会（勿填姓名）"
                  className="min-w-[180px] flex-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs focus:border-orange-500 focus:outline-none"
                />
              )}
            </div>

            {activeEditMode === 'dates' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-medium text-stone-500 mr-1">
                  点击勾选 {safeEditingId}号 不便日期（即时生效）：
                </span>
                {targetDayMeta.map((d) => {
                  const picked =
                    currentEditingLeave?.type === 'dates' &&
                    Boolean(currentEditingLeave.dates?.includes(d.date));
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => handleToggleStudentAvoidDate(d.date)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums transition cursor-pointer ${
                        picked
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-sky-300 hover:bg-sky-50'
                      }`}
                    >
                      {d.label}（{getWeekdayCN(d.date)}）
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Compact Registered Leaves Summary Pills (click pill to jump & edit) */}
          {leaves.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-semibold text-stone-500 mr-0.5">已登记：</span>
              {leaves.map((item) => {
                const isFull = item.type === 'full-round';
                const validDates = (item.dates ?? []).filter((d) => targetDateSet.has(d));
                const outOfRange = !isFull && validDates.length === 0;
                const isSelected = safeEditingId === item.studentId;
                return (
                  <div
                    key={item.studentId}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs transition ${
                      isFull
                        ? 'border-amber-300 bg-amber-100/80 text-amber-950'
                        : outOfRange
                          ? 'border-stone-200 bg-stone-100 text-stone-500'
                          : 'border-sky-200 bg-sky-50 text-sky-950'
                    } ${isSelected ? 'ring-1 ring-stone-900' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectStudent(item.studentId)}
                      className="inline-flex items-center gap-1 cursor-pointer text-left"
                    >
                      <span className="font-bold tabular-nums">{item.studentId}号</span>
                      <span>
                        {isFull
                          ? '整轮请假'
                          : `避 ${(item.dates ?? []).map((d) => formatMonthDayLabel(d)).join('/')}`}
                      </span>
                      {item.reason && (
                        <span className="opacity-75">· {item.reason}</span>
                      )}
                      {outOfRange && (
                        <span className="text-[10px] text-stone-400">(非当前日期)</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveLeave(item.studentId)}
                      aria-label={`移除 ${item.studentId}号 请假登记`}
                      className="rounded p-0.5 hover:bg-black/10 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Step C: Live Generated Preview */}
        <div className="rounded-xl border border-stone-200 bg-[#faf7f2] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-stone-700">
            <span>
              {planTarget === 'next' ? '新一轮' : '本轮'}实时预览：{previewPlan.days.length} 天共安排{' '}
              {previewPlan.days.reduce((s, d) => s + d.studentIds.length, 0)} 人，请假/延后{' '}
              {previewPlan.deferredIds.length} 人
            </span>
          </div>

          {previewPlan.avoidedLeaves.length > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>已自动避开单日不便：</strong>
                {previewPlan.avoidedLeaves
                  .map(
                    (a) =>
                      `${a.studentId}号（避开 ${a.avoidedDates.map(formatMonthDayLabel).join('、')} → 安排至 ${a.assignedLabel}）`
                  )
                  .join('；')}
              </div>
            </div>
          )}

          {previewPlan.unresolvedConflicts.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <strong>部分避开日期人数冲突，无法同时满足：</strong>
                {previewPlan.unresolvedConflicts
                  .map((c) => `${c.studentId}号（${c.label}）`)
                  .join('、')}
                ，建议将个别同学调整为「整轮请假」或减少避开天数。
              </div>
            </div>
          )}

          <div className="space-y-1.5 text-xs">
            {previewPlan.days.map((d) => (
              <div
                key={d.date}
                className="flex flex-wrap items-baseline gap-2 rounded-lg bg-white border border-stone-200/70 px-3 py-2"
              >
                <span className="font-bold text-stone-900 tabular-nums shrink-0">
                  {d.label}（{getWeekdayCN(d.date)}）
                </span>
                <span className="text-stone-700 tabular-nums">
                  {d.studentIds
                    .map((id) => (d.leaderId === id ? `${id}（领队）` : `${id}`))
                    .join('、')}
                </span>
                <span
                  className={`ml-auto tabular-nums font-medium ${
                    d.studentIds.length >= standardDaily
                      ? 'text-emerald-700'
                      : d.studentIds.length >= minRequired
                        ? 'text-amber-700'
                        : 'text-red-600'
                  }`}
                >
                  {d.studentIds.length}人
                </span>
              </div>
            ))}
            {previewPlan.deferredIds.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900 tabular-nums">
                <strong>本轮请假/延后（下轮优先）：</strong>
                {previewPlan.deferredIds.map((id) => `${id}号`).join('、')}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleApplyPreviewPlan}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition cursor-pointer"
            >
              {planTarget === 'next' ? (
                <>
                  <CalendarPlus className="h-3.5 w-3.5" />
                  确认归档本轮并生成第 {state.rounds.length + 1} 轮
                </>
              ) : (
                <>
                  按以上预览覆盖更新本轮排班
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Section 2: Quick Presets — Official 8-person standard (primary) vs 7-person backup */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div>
          <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <Scale className="h-5 w-5 text-violet-700" />
            快捷方案切换：官方 8 人满编（优先） vs 7 人精简轮岗（备用）
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            优先严格按照《2026学年护校工作提示》满编 {standardDaily} 人执行（1~5号位共 6 处点位），7 人精简轮岗保留作为人手紧张时的备用方案；快捷切换同样自动遵循上方已登记的请假信息。
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Scheme A (Primary): Official 8-person / Full coverage */}
          <div className="flex flex-col justify-between rounded-2xl border-2 border-violet-500/70 bg-gradient-to-b from-violet-50/60 to-white p-4 space-y-3">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-700 px-2.5 py-0.5 text-xs font-semibold text-white">
                    优先主用 · 贴合官方《工作提示》
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-stone-900">
                    方案 A：官方 {standardDaily} 人满编排班（推荐）
                  </h3>
                </div>
                <Users className="h-5 w-5 text-violet-600 shrink-0" />
              </div>

              <ul className="space-y-1.5 text-xs text-stone-700">
                <li>
                  • 严格满足官方 1~5号位满编 <strong>{standardDaily} 人</strong>（1号位2人、2号位1人、3号位1人、4号位2人、5号位校门口1人+对面弄堂1人）。
                </li>
                <li>
                  • 当前在编 <strong>{activeStudents.length} 人</strong>（27/39号休学）：本轮 12:04 版每日刚好 8 人（40 人上岗，<strong>11、38 号本轮请假延后至下次优先补班</strong>）；也可将当前未请假的 {allInEligibleCount} 人 5 天排完（{allInSplitLabel}）。
                </li>
                <li>
                  • 以后再轮到本班护校时，在上方切到「规划新一轮」先登记请假再生成，系统会自动把上次请假延后或少次同学排在最前。
                </li>
              </ul>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => applyQuickPreset('final-1204')}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-violet-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-violet-800 transition cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                恢复12:04版(每日8人·11/38请假)
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('all-42')}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-violet-300 bg-white px-3 py-2.5 text-xs font-semibold text-violet-800 hover:bg-violet-50 transition cursor-pointer"
              >
                排完未请假{allInEligibleCount}人({allInSplitLabel})
              </button>
            </div>
          </div>

          {/* Scheme B (Backup): 7-person rotation */}
          <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-stone-50/50 p-4 space-y-3">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                    备用方案 · 暂不启用（人手紧张时可选）
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-stone-800">
                    方案 B（备用）：每日 {backupDaily} 人精简轮岗（5天共 {backupWeeklySlots} 人）
                  </h3>
                </div>
                <Users className="h-5 w-5 text-stone-500 shrink-0" />
              </div>

              <ul className="space-y-1.5 text-xs text-stone-600">
                <li>
                  • 仅在多人请假、凑不满 8 人时作为备用：4号位改由 1 人值守，7 人仍可覆全 6 处点位（1号位仍保持 2 人）。
                </li>
                <li>
                  • 每轮上岗 <strong>{backupWeeklySlots}</strong> 人，未排入的{' '}
                  <strong>{backupSkipped}</strong> 人自动标记为下次轮到本班时优先安排，确保不漏不重。
                </li>
                <li>
                  • 随时可在上方或左侧一键切回官方 8 人满编，不会影响花名册与历史记录。
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => applyQuickPreset('fixed-7')}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 transition cursor-pointer"
            >
              切换为备用「每日7人精简轮岗」
            </button>
          </div>
        </div>
      </div>

      {/* Section 3: WeChat Schedule Smart Text Parser */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div>
          <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <ClipboardPaste className="h-5 w-5 text-orange-600" />
            微信群排班原文智能解析 & 防错漏校验
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            直接粘贴微信群里的排班文字，系统自动识别日期、领队和学号，并秒查<strong>重复排班</strong>（如11:39版37号重复）和<strong>漏排学号</strong>（如43号遗漏）！
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setWechatInput(SAMPLE_WECHAT_1139)}
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition cursor-pointer"
          >
            测试载入：11:39 错漏版（看秒抓37重复+43漏排）
          </button>
          <button
            type="button"
            onClick={() => setWechatInput(SAMPLE_WECHAT_1144)}
            className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 transition cursor-pointer"
          >
            载入：11:44 历史版（含27号）
          </button>
          <button
            type="button"
            onClick={() => setWechatInput(SAMPLE_WECHAT_1204)}
            className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 transition cursor-pointer"
          >
            载入：12:04 发布版（40人）
          </button>
        </div>

        <textarea
          rows={7}
          value={wechatInput}
          onChange={(e) => setWechatInput(e.target.value)}
          placeholder={`粘贴微信群排班文本，例如：\n12月21号:\n1（领队）、2、3、4、5、6、7、8\n12月22号:\n9（领队）、10、12、13、14、15、16、17...`}
          className="w-full rounded-xl border border-stone-200 bg-stone-50/50 p-3 text-xs leading-relaxed text-stone-800 font-mono focus:border-orange-500 focus:bg-white focus:outline-none"
        />

        {parsedWechat && (
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-stone-800">
                解析结果：共识别 {parsedWechat.days.length} 天，{parsedWechat.totalSlots} 人次（去重后{' '}
                {parsedWechat.uniqueCount} 人）
              </div>
              <button
                type="button"
                onClick={handleImportParsedWechat}
                disabled={parsedWechat.days.length === 0}
                className="rounded-lg bg-orange-600 px-3.5 py-1.5 font-semibold text-white hover:bg-orange-700 disabled:opacity-40 cursor-pointer"
              >
                {parsedWechat.duplicates.length > 0 ? '自动去重并导入排班' : '导入为当前排班'}
              </button>
            </div>

            {parsedWechat.duplicates.length > 0 ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <div>
                  <strong>发现重复学号：</strong>
                  {parsedWechat.duplicates
                    .map((d) => `${d.studentId}号（同时出现在 ${d.labels.join(' 和 ')}）`)
                    .join('；')}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                未发现重复学号，结构清晰！
              </div>
            )}

            {parsedWechat.missingActiveIds.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                <strong>未排入的在编学号（共 {parsedWechat.missingActiveIds.length} 人）：</strong>
                <span className="tabular-nums">{parsedWechat.missingActiveIds.join('、')}</span>
              </div>
            )}

            {parsedWechat.inactiveIds.length > 0 && (
              <div className="rounded-lg border border-stone-200 bg-white p-2.5 text-stone-700">
                <strong>注意：文本中包含当前标记为未在编的学号：</strong>
                {parsedWechat.inactiveIds.join('、')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
