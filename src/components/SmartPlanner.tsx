import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  ClipboardPaste,
  Scale,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import {
  SAMPLE_WECHAT_1139,
  SAMPLE_WECHAT_1144,
  SAMPLE_WECHAT_1204,
} from '../data/defaultState';
import { AppState, ScheduleMode, ScheduleRound } from '../types';
import {
  generateSchedulePlan,
  getMinRequiredDaily,
  getNextMondayAfter,
  getStandardDaily,
  getStudentDutyCounts,
  getWeekdayCN,
  simulateMultiRoundFairness,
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
  onUpdateGraduationRounds: (rounds: number) => void;
  onGoToSchedule: () => void;
  onToast: (msg: string) => void;
}

export const SmartPlanner: React.FC<SmartPlannerProps> = ({
  state,
  activeRound,
  onReplaceActiveRound,
  onCreateNextRound,
  onUpdateGraduationRounds,
  onGoToSchedule,
  onToast,
}) => {
  const minRequired = useMemo(() => getMinRequiredDaily(state.stations), [state.stations]);
  const standardDaily = useMemo(() => getStandardDaily(state.stations), [state.stations]);
  const activeStudents = useMemo(
    () => state.students.filter((s) => s.active),
    [state.students]
  );

  // Generator controls (default to official 8-person standard)
  const [startDate, setStartDate] = useState(activeRound.days[0]?.date ?? '2026-12-21');
  const [dayCount, setDayCount] = useState(activeRound.days.length || 5);
  const [skipWeekends, setSkipWeekends] = useState(true);
  const [mode, setMode] = useState<ScheduleMode>('custom');
  const [customDaily, setCustomDaily] = useState(Math.max(standardDaily, 8));
  const [prioritizeDeferred, setPrioritizeDeferred] = useState(true);
  const [prioritizeLowDuty, setPrioritizeLowDuty] = useState(true);
  const [autoAssignStations, setAutoAssignStations] = useState(true);
  const [excludedIds, setExcludedIds] = useState<number[]>(activeRound.deferredIds);

  // WeChat text parser state
  const [wechatInput, setWechatInput] = useState('');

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

  const priorityIdsForRegen = useMemo(() => {
    const set = new Set<number>();
    for (const s of state.students) {
      if (s.deferredPriority) set.add(s.id);
    }
    return set;
  }, [state.students]);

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
          excludedIds,
          autoAssignStations,
        },
        historicalCounts,
        priorityIdsForRegen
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
      excludedIds,
      autoAssignStations,
      historicalCounts,
      priorityIdsForRegen,
    ]
  );

  // Fairness comparison simulation (official 8-person primary vs 7-person backup)
  const targetRounds = state.settings.graduationTargetRounds || 6;
  const sim8 = useMemo(
    () =>
      simulateMultiRoundFairness(activeStudents.length, Math.max(standardDaily, 8), 5, targetRounds),
    [activeStudents.length, standardDaily, targetRounds]
  );
  const sim7 = useMemo(
    () => simulateMultiRoundFairness(activeStudents.length, Math.max(minRequired, 7), 5, targetRounds),
    [activeStudents.length, minRequired, targetRounds]
  );
  const simAll = useMemo(
    () =>
      simulateMultiRoundFairness(
        activeStudents.length,
        Math.ceil(activeStudents.length / 5),
        5,
        targetRounds
      ),
    [activeStudents.length, targetRounds]
  );

  const allInSplitLabel = useMemo(() => {
    const n = activeStudents.length;
    const base = Math.floor(n / 5);
    const extra = n % 5;
    return Array.from({ length: 5 }, (_, i) => (i >= 5 - extra ? base + 1 : base)).join('/');
  }, [activeStudents.length]);

  const parsedWechat = useMemo(
    () => (wechatInput.trim() ? parseWechatScheduleText(wechatInput, state.students) : null),
    [wechatInput, state.students]
  );

  const toggleExcluded = (id: number) => {
    setExcludedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].sort((a, b) => a - b)
    );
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
          excludedIds: [],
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
          excludedIds: [],
          autoAssignStations: true,
        },
        historicalCounts,
        new Set()
      );
      const splitStr = plan.days.map((d) => d.studentIds.length).join('/');
      onReplaceActiveRound(plan.days, plan.deferredIds, {
        mode: 'all-in',
        dailyTarget: plan.dailyTarget,
        name: `第${state.rounds.length}轮 · ${plan.days[0]?.label}-${plan.days[plan.days.length - 1]?.label}（${activeStudents.length}人全员覆盖）`,
      });
      onToast(`已切换为「${activeStudents.length}人全员5天排完」方案（${splitStr}人）`);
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

  const handleGenerateNextRound = () => {
    const lastDate = activeRound.days[activeRound.days.length - 1]?.date ?? '2026-12-25';
    const nextStart = getNextMondayAfter(lastDate);
    const carryoverSet = new Set<number>(activeRound.deferredIds);
    const nextRoundNum = state.rounds.length + 1;

    const nextMode: ScheduleMode =
      activeRound.mode === 'fixed-7'
        ? 'fixed-7'
        : activeRound.mode === 'all-in'
          ? 'all-in'
          : 'custom';
    const nextDailyTarget =
      nextMode === 'fixed-7' ? Math.max(minRequired, 7) : Math.max(standardDaily, 8);
    const modeLabel =
      nextMode === 'fixed-7'
        ? '7人备用轮岗'
        : nextMode === 'all-in'
          ? '全员覆盖'
          : `官方${nextDailyTarget}人满编`;

    const plan = generateSchedulePlan(
      state,
      {
        startDate: nextStart,
        dayCount: 5,
        skipWeekends: true,
        mode: nextMode,
        dailyTarget: nextDailyTarget,
        prioritizeDeferred: true,
        prioritizeLowDuty: true,
        excludedIds: [],
        autoAssignStations: true,
      },
      countsIncludingActive,
      carryoverSet
    );

    const newRound: ScheduleRound = {
      id: `round-${Date.now()}`,
      name: `第${nextRoundNum}轮 · ${plan.days[0]?.label}-${plan.days[plan.days.length - 1]?.label}（${modeLabel}）`,
      version: 1,
      updatedAt: new Date().toISOString(),
      mode: nextMode,
      dailyTarget: plan.dailyTarget,
      days: plan.days,
      deferredIds: plan.deferredIds,
      status: 'active',
    };

    onCreateNextRound(newRound, true);
    onToast(`已归档本轮并生成第${nextRoundNum}轮排班（上轮延后与少次学号已自动优先）`);
    onGoToSchedule();
  };

  const handleImportParsedWechat = () => {
    if (!parsedWechat || parsedWechat.days.length === 0) {
      onToast('未能从文本中识别出有效的日期与学号');
      return;
    }
    // Deduplicate automatically on import so the resulting board is clean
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

  return (
    <div className="space-y-6">
      {/* Section 1: Official 8-person standard (primary) vs 7-person backup */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <Scale className="h-5 w-5 text-violet-700" />
              排班方案：官方 8 人满编（优先） vs 7 人精简轮岗（备用）
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              优先严格按照《2026学年护校工作提示》满编 {standardDaily} 人执行（1~5号位共 6 处点位），7 人精简轮岗保留作为人手紧张时的备用方案。
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-stone-50 border border-stone-200 px-3 py-2 text-xs">
            <span className="text-stone-600 font-medium">预计至毕业总轮次：</span>
            <input
              type="range"
              min={2}
              max={12}
              value={targetRounds}
              onChange={(e) => onUpdateGraduationRounds(Number(e.target.value))}
              className="w-24 accent-orange-600 cursor-pointer"
            />
            <span className="font-bold text-orange-700 tabular-nums w-8 text-right">
              {targetRounds} 轮
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Scheme A (Primary): Official 8-person / Full coverage */}
          <div className="rounded-2xl border-2 border-violet-500/70 bg-gradient-to-b from-violet-50/60 to-white p-4 space-y-3">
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
                • 当前在编 <strong>{activeStudents.length} 人</strong>（11号空号，27/39号休学）：本轮 12:04 版每日刚好 8 人（40 人上岗，<strong>38 号请假延后至下轮优先</strong>）；也可切换 {activeStudents.length} 人全员 5 天排完（{allInSplitLabel}）。
              </li>
              <li>
                • 按每日 8 人轮转至第 {targetRounds} 轮，全班累计执勤{' '}
                <strong>
                  {sim8.timeline[targetRounds - 1]?.minDuties}~{sim8.timeline[targetRounds - 1]?.maxDuties}
                </strong>{' '}
                次（最大差值 ≤ {sim8.timeline[targetRounds - 1]?.gap} 次）；全员覆盖则每人稳定{' '}
                <strong>{simAll.timeline[targetRounds - 1]?.maxDuties}</strong> 次。
              </li>
            </ul>

            <div className="rounded-xl bg-white border border-violet-100 p-2.5 text-xs text-stone-600">
              <span className="font-semibold text-stone-800">官方满编快捷预设：</span>
              一键恢复本轮 12:04 官方 8 人版，或切换为 {activeStudents.length} 人全员覆盖（{allInSplitLabel}），不丢花名册。
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => applyQuickPreset('final-1204')}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-violet-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-violet-800 transition cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                恢复12:04版(每日8人·38号请假)
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('all-42')}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-violet-300 bg-white px-3 py-2.5 text-xs font-semibold text-violet-800 hover:bg-violet-50 transition cursor-pointer"
              >
                套用{activeStudents.length}人全员({allInSplitLabel})
              </button>
            </div>
          </div>

          {/* Scheme B (Backup): 7-person rotation */}
          <div className="rounded-2xl border border-stone-200 bg-stone-50/50 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                  备用方案 · 暂不启用（人手紧张时可选）
                </span>
                <h3 className="mt-1.5 text-base font-bold text-stone-800">
                  方案 B（备用）：每日 {Math.max(minRequired, 7)} 人精简轮岗（5天共 {sim7.weeklySlots} 人）
                </h3>
              </div>
              <Users className="h-5 w-5 text-stone-500 shrink-0" />
            </div>

            <ul className="space-y-1.5 text-xs text-stone-600">
              <li>
                • 仅在多人请假、凑不满 8 人时作为备用：4号位改由 1 人值守，7 人仍可覆全 6 处点位。
              </li>
              <li>
                • 每轮上岗 <strong>{sim7.weeklySlots}</strong> 人，轮空{' '}
                <strong>{sim7.perRoundSkipped}</strong> 人自动排入下轮最前；
                {sim7.roundsToPerfectBalance <= 12
                  ? `只需 ${sim7.roundsToPerfectBalance} 轮即可完全拉平。`
                  : `按「少次优先 + 轮空顺延」机制，任意轮次最大差值始终 ≤ 1 次。`}
              </li>
              <li>
                • 测算至第 {targetRounds} 轮：全班最少{' '}
                <strong>{sim7.timeline[targetRounds - 1]?.minDuties}</strong> 次、最多{' '}
                <strong>{sim7.timeline[targetRounds - 1]?.maxDuties}</strong> 次（差值{' '}
                <strong>{sim7.timeline[targetRounds - 1]?.gap}</strong> 次）。
              </li>
            </ul>

            <div className="rounded-xl bg-white border border-stone-200/80 p-2.5">
              <div className="text-[11px] font-semibold text-stone-500 mb-1.5">
                备用 7 人轮岗差值推演参考（1 ~ {targetRounds} 轮）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sim7.timeline.map((t) => (
                  <div
                    key={t.round}
                    className={`rounded-lg px-2 py-1 text-[11px] tabular-nums border ${
                      t.gap === 0
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold'
                        : 'bg-stone-50 border-stone-200 text-stone-600'
                    }`}
                  >
                    第{t.round}轮: {t.minDuties === t.maxDuties ? `全员${t.minDuties}次 ✓` : `${t.minDuties}~${t.maxDuties}次`}
                  </div>
                ))}
              </div>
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

        {/* Next Round Rollover CTA */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl bg-orange-50/80 border border-orange-200 px-4 py-3">
          <div className="text-xs text-orange-950">
            <strong className="text-sm">本轮执勤结束后，一键生成下一轮排班：</strong>
            <p className="mt-0.5 text-orange-800">
              自动将本轮归档计入每人历史执勤次数，并把本轮延后/轮空的{' '}
              <strong>
                {activeRound.deferredIds.length > 0
                  ? `${activeRound.deferredIds.map((id) => `${id}号`).join('、')}`
                  : '0人'}
              </strong>{' '}
              优先安排到下一轮！
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateNextRound}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition cursor-pointer"
          >
            <CalendarPlus className="h-4 w-4" />
            归档本轮并生成下一轮
          </button>
        </div>
      </div>

      {/* Section 2: Custom Auto-Scheduler */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
          <Wand2 className="h-5 w-5 text-orange-600" />
          自定义智能排班器（实时预览）
        </h2>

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
              value={mode === 'fixed-7' ? Math.max(minRequired, 7) : mode === 'all-in' ? Math.ceil((activeStudents.length - excludedIds.length) / Math.max(1, dayCount)) : customDaily}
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
            优先安排上轮延后学号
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

        {/* Select temporarily excluded/leave students */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-stone-600">
              点击勾选本轮请假 / 暂不参与的学号（已选 {excludedIds.length} 人）：
            </span>
            {excludedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setExcludedIds([])}
                className="text-orange-700 hover:underline cursor-pointer"
              >
                清空请假勾选
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeStudents.map((stu) => {
              const excluded = excludedIds.includes(stu.id);
              return (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() => toggleExcluded(stu.id)}
                  className={`rounded-lg px-2 py-1 text-xs font-semibold tabular-nums transition cursor-pointer ${
                    excluded
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  {stu.id}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Generated Preview */}
        <div className="rounded-xl border border-stone-200 bg-[#faf7f2] p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-stone-700">
            <span>
              预览结果：{previewPlan.days.length} 天共安排{' '}
              {previewPlan.days.reduce((s, d) => s + d.studentIds.length, 0)} 人，轮空/延后{' '}
              {previewPlan.deferredIds.length} 人
            </span>
          </div>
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
                <span className="ml-auto text-stone-400 tabular-nums">{d.studentIds.length}人</span>
              </div>
            ))}
            {previewPlan.deferredIds.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900 tabular-nums">
                <strong>本轮轮空/延后（下轮优先）：</strong>
                {previewPlan.deferredIds.join('、')}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                onReplaceActiveRound(previewPlan.days, previewPlan.deferredIds, {
                  mode,
                  dailyTarget: previewPlan.dailyTarget,
                });
                onToast('已按自定义设置更新当前排班');
                onGoToSchedule();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition cursor-pointer"
            >
              覆盖更新本轮排班
              <ArrowRight className="h-3.5 w-3.5" />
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
