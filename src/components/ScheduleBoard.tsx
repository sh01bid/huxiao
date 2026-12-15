import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Crown,
  Info,
  MapPin,
  PauseCircle,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AppState,
  DutyDay,
  ScheduleRound,
  SwapRequest,
  ValidationIssue,
} from '../types';
import {
  autoAssignStationsForDay,
  getMinRequiredDaily,
  getStandardDaily,
  getUnassignedActiveStudents,
  getWeekdayCN,
  validateRound,
} from '../utils/scheduler';
import { formatSwapWechatMessage } from '../utils/wechatFormatter';

interface ScheduleBoardProps {
  state: AppState;
  activeRound: ScheduleRound;
  serverAvailable: boolean;
  onUpdateRound: (updater: (round: ScheduleRound) => ScheduleRound, bumpVersion?: boolean) => void;
  onAddSwapRequest: (req: SwapRequest, applyImmediately?: boolean) => void;
  onResolveSwapRequest: (id: string, decision: 'approved' | 'rejected') => void;
  onGoToTab: (tab: 'schedule' | 'planner' | 'stations' | 'roster' | 'export') => void;
  onQuickCopyNotice: () => void;
  onToast: (msg: string) => void;
}

interface SelectedChip {
  dayDate: string;
  studentId: number;
}

export const ScheduleBoard: React.FC<ScheduleBoardProps> = ({
  state,
  activeRound,
  serverAvailable,
  onUpdateRound,
  onAddSwapRequest,
  onResolveSwapRequest,
  onGoToTab,
  onQuickCopyNotice,
  onToast,
}) => {
  const [queryId, setQueryId] = useState('');
  const [selectedChip, setSelectedChip] = useState<SelectedChip | null>(null);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
  const [addingToDay, setAddingToDay] = useState<string | null>(null);
  const [swapModalOpen, setSwapModalOpen] = useState(false);

  // Swap modal form state
  const [swapType, setSwapType] = useState<'swap' | 'move' | 'defer'>('swap');
  const [swapFromId, setSwapFromId] = useState<number>(1);
  const [swapTargetId, setSwapTargetId] = useState<number>(9);
  const [swapToDate, setSwapToDate] = useState<string>(activeRound.days[0]?.date ?? '');
  const [swapReason, setSwapReason] = useState('');

  const minRequired = useMemo(() => getMinRequiredDaily(state.stations), [state.stations]);
  const standardDaily = useMemo(() => getStandardDaily(state.stations), [state.stations]);
  const studentMap = useMemo(() => new Map(state.students.map((s) => [s.id, s])), [state.students]);
  const stationMap = useMemo(() => new Map(state.stations.map((s) => [s.id, s])), [state.stations]);

  const issues: ValidationIssue[] = useMemo(
    () => validateRound(activeRound, state.students, state.stations),
    [activeRound, state.students, state.stations]
  );

  const errorIssues = issues.filter((i) => i.level === 'error');
  const warningIssues = issues.filter((i) => i.level === 'warning');
  const unassignedStudents = useMemo(
    () => getUnassignedActiveStudents(activeRound, state.students),
    [activeRound, state.students]
  );

  const activeCount = useMemo(() => state.students.filter((s) => s.active).length, [state.students]);
  const assignedUniqueCount = useMemo(
    () => new Set(activeRound.days.flatMap((d) => d.studentIds)).size,
    [activeRound]
  );
  const compliantDaysCount = useMemo(
    () => activeRound.days.filter((d) => d.studentIds.length >= minRequired).length,
    [activeRound, minRequired]
  );
  const fullStandardDaysCount = useMemo(
    () => activeRound.days.filter((d) => d.studentIds.length >= standardDaily).length,
    [activeRound, standardDaily]
  );

  // Quick student ID lookup result
  const parsedQueryId = queryId.trim() ? Number(queryId.trim().replace(/[^\d]/g, '')) : null;
  const lookupResult = useMemo(() => {
    if (!parsedQueryId || Number.isNaN(parsedQueryId)) return null;
    const student = studentMap.get(parsedQueryId);
    const matchingDays = activeRound.days.filter((d) => d.studentIds.includes(parsedQueryId));
    return {
      id: parsedQueryId,
      student,
      matchingDays,
      isDeferred: activeRound.deferredIds.includes(parsedQueryId),
    };
  }, [parsedQueryId, studentMap, activeRound]);

  const studentDisplay = (id: number) => {
    const stu = studentMap.get(id);
    return stu?.name?.trim() ? `${id}号 ${stu.name.trim()}` : `${id}号`;
  };

  const toggleDayExpand = (date: string) => {
    setExpandedDays((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  // Day mutation helpers
  const setLeader = (dayDate: string, studentId: number) => {
    onUpdateRound((round) => ({
      ...round,
      days: round.days.map((d) => {
        if (d.date !== dayDate) return d;
        const rest = d.studentIds.filter((id) => id !== studentId);
        return { ...d, leaderId: studentId, studentIds: [studentId, ...rest] };
      }),
    }));
    setSelectedChip(null);
    onToast(`已将 ${studentId}号 设为当日领队并置顶`);
  };

  const moveStudentToDay = (fromDate: string, toDate: string, studentId: number) => {
    if (fromDate === toDate) return;
    onUpdateRound((round) => ({
      ...round,
      deferredIds: round.deferredIds.filter((id) => id !== studentId),
      days: round.days.map((d) => {
        if (d.date === fromDate) {
          const nextIds = d.studentIds.filter((id) => id !== studentId);
          const nextLeader =
            d.leaderId === studentId ? (nextIds[0] ?? null) : d.leaderId;
          const nextAssign = { ...d.stationAssignments };
          delete nextAssign[studentId];
          return {
            ...d,
            studentIds: nextIds,
            leaderId: nextLeader,
            stationAssignments: nextAssign,
            checkedInIds: d.checkedInIds.filter((id) => id !== studentId),
            vestReturnedIds: d.vestReturnedIds.filter((id) => id !== studentId),
          };
        }
        if (d.date === toDate) {
          const nextIds = d.studentIds.includes(studentId)
            ? d.studentIds
            : [...d.studentIds, studentId];
          return {
            ...d,
            studentIds: nextIds,
            leaderId: d.leaderId ?? nextIds[0] ?? null,
          };
        }
        return d;
      }),
    }));
    setSelectedChip(null);
    const targetDay = activeRound.days.find((d) => d.date === toDate);
    onToast(`已将 ${studentId}号 调整至 ${targetDay?.label ?? toDate}`);
  };

  const deferStudent = (fromDate: string, studentId: number) => {
    onUpdateRound((round) => ({
      ...round,
      deferredIds: [...new Set([...round.deferredIds, studentId])].sort((a, b) => a - b),
      days: round.days.map((d) => {
        if (d.date !== fromDate) return d;
        const nextIds = d.studentIds.filter((id) => id !== studentId);
        const nextLeader =
          d.leaderId === studentId ? (nextIds[0] ?? null) : d.leaderId;
        const nextAssign = { ...d.stationAssignments };
        delete nextAssign[studentId];
        return {
          ...d,
          studentIds: nextIds,
          leaderId: nextLeader,
          stationAssignments: nextAssign,
          checkedInIds: d.checkedInIds.filter((id) => id !== studentId),
          vestReturnedIds: d.vestReturnedIds.filter((id) => id !== studentId),
        };
      }),
    }));
    setSelectedChip(null);
    onToast(`已将 ${studentId}号 移入本轮延后池（下轮优先安排）`);
  };

  const assignStudentFromPool = (dayDate: string, studentId: number) => {
    onUpdateRound((round) => ({
      ...round,
      deferredIds: round.deferredIds.filter((id) => id !== studentId),
      days: round.days.map((d) => {
        if (d.date !== dayDate) return d;
        if (d.studentIds.includes(studentId)) return d;
        const nextIds = [...d.studentIds, studentId];
        return {
          ...d,
          studentIds: nextIds,
          leaderId: d.leaderId ?? nextIds[0] ?? null,
        };
      }),
    }));
    setAddingToDay(null);
    const targetDay = activeRound.days.find((d) => d.date === dayDate);
    onToast(`已将 ${studentId}号 加入 ${targetDay?.label ?? dayDate}`);
  };

  const toggleCheckIn = (dayDate: string, studentId: number, field: 'checkedInIds' | 'vestReturnedIds') => {
    onUpdateRound((round) => ({
      ...round,
      days: round.days.map((d) => {
        if (d.date !== dayDate) return d;
        const has = d[field].includes(studentId);
        return {
          ...d,
          [field]: has
            ? d[field].filter((id) => id !== studentId)
            : [...d[field], studentId],
        };
      }),
    }), false);
  };

  const assignStation = (dayDate: string, studentId: number, stationId: string) => {
    onUpdateRound((round) => ({
      ...round,
      days: round.days.map((d) => {
        if (d.date !== dayDate) return d;
        const next = { ...d.stationAssignments };
        if (!stationId) {
          delete next[studentId];
        } else {
          next[studentId] = stationId;
        }
        return { ...d, stationAssignments: next };
      }),
    }), false);
  };

  const autoAssignDayStations = (day: DutyDay) => {
    const assigned = autoAssignStationsForDay(day, state.stations);
    onUpdateRound((round) => ({
      ...round,
      days: round.days.map((d) =>
        d.date === day.date ? { ...d, stationAssignments: assigned } : d
      ),
    }), false);
    onToast(`已为 ${day.label} 智能分配 ${state.stations.length} 个岗位站位`);
  };

  const togglePhotoPosted = (dayDate: string) => {
    onUpdateRound((round) => ({
      ...round,
      days: round.days.map((d) =>
        d.date === dayDate ? { ...d, photoPosted: !d.photoPosted } : d
      ),
    }), false);
  };

  const fixDuplicates = () => {
    onUpdateRound((round) => {
      const seen = new Set<number>();
      return {
        ...round,
        days: round.days.map((d) => {
          const clean = d.studentIds.filter((id) => {
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
          });
          return {
            ...d,
            studentIds: clean,
            leaderId: clean.includes(d.leaderId ?? -1) ? d.leaderId : (clean[0] ?? null),
          };
        }),
      };
    });
    onToast('已自动清除所有重复学号');
  };

  const openSwapModalFor = (studentId?: number) => {
    const firstAssigned = activeRound.days.find((d) => d.studentIds.length > 0)?.studentIds[0] ?? 1;
    const fromId = studentId ?? firstAssigned;
    const fromDay = activeRound.days.find((d) => d.studentIds.includes(fromId));
    const otherDay = activeRound.days.find((d) => d.date !== fromDay?.date && d.studentIds.length > 0);
    setSwapFromId(fromId);
    setSwapToDate(otherDay?.date ?? activeRound.days[0]?.date ?? '');
    setSwapTargetId(otherDay?.studentIds[0] ?? firstAssigned);
    setSwapReason('');
    setSwapType('swap');
    setSwapModalOpen(true);
    setSelectedChip(null);
  };

  const fromDayForSwap = activeRound.days.find((d) => d.studentIds.includes(swapFromId));
  const targetDayForSwap = activeRound.days.find((d) => d.studentIds.includes(swapTargetId));
  const toDayObjForSwap = activeRound.days.find((d) => d.date === swapToDate);

  const generatedSwapText = useMemo(() => {
    if (!fromDayForSwap) return '';
    return formatSwapWechatMessage({
      type: swapType,
      fromStudentId: swapFromId,
      fromLabel: fromDayForSwap.label,
      toLabel: swapType === 'swap' ? targetDayForSwap?.label : toDayObjForSwap?.label,
      targetStudentId: swapType === 'swap' ? swapTargetId : undefined,
      reason: swapReason,
    });
  }, [swapType, swapFromId, fromDayForSwap, swapTargetId, targetDayForSwap, toDayObjForSwap, swapReason]);

  const handleSubmitSwap = (applyNow: boolean) => {
    if (!fromDayForSwap) {
      onToast('请先选择一位已在本轮排班中的学号');
      return;
    }
    if (swapType === 'swap' && (!targetDayForSwap || swapTargetId === swapFromId)) {
      onToast('请选择另一位不同学号的家长进行互换');
      return;
    }
    const req: SwapRequest = {
      id: `req-${Date.now()}`,
      createdAt: new Date().toISOString(),
      type: swapType,
      fromStudentId: swapFromId,
      fromDate: fromDayForSwap.date,
      toDate: swapType === 'swap' ? targetDayForSwap?.date : swapType === 'move' ? swapToDate : undefined,
      targetStudentId: swapType === 'swap' ? swapTargetId : undefined,
      reason: swapReason.trim() || '时间冲突申请调整',
      status: applyNow ? 'approved' : 'pending',
    };
    onAddSwapRequest(req, applyNow);
    setSwapModalOpen(false);
  };

  const pendingRequests = state.swapRequests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-5">
      {/* Quick Student ID Lookup Hero Card */}
      <div className="rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50 via-amber-50/50 to-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                <ShieldCheck className="h-3.5 w-3.5" />
                {activeRound.name}
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-stone-600 border border-stone-200">
                v{activeRound.version}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-stone-600">
              输入孩子学号，一秒查询执勤日期、领队身份与岗位指引；点击任意学号可调班或签到。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openSwapModalFor(lookupResult?.matchingDays[0] ? lookupResult.id : undefined)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3.5 py-2 text-sm font-medium text-orange-700 hover:bg-orange-50 transition cursor-pointer"
            >
              <ArrowLeftRight className="h-4 w-4" />
              调换 / 请假
            </button>
            <button
              type="button"
              onClick={onQuickCopyNotice}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-orange-700 transition cursor-pointer"
            >
              <Copy className="h-4 w-4" />
              复制群公告
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="mt-3.5 relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            inputMode="numeric"
            value={queryId}
            onChange={(e) => setQueryId(e.target.value)}
            placeholder="输入学号速查我的护校日（例如：1、18、37、38）..."
            className="w-full rounded-xl border border-orange-200/90 bg-white py-2.5 pl-10 pr-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200 tabular-nums"
          />
          {queryId && (
            <button
              type="button"
              onClick={() => setQueryId('')}
              aria-label="清除搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Instant Lookup Result Banner */}
        {lookupResult && (
          <div className="mt-3 rounded-xl border border-orange-200 bg-white p-3.5 shadow-xs">
            {lookupResult.matchingDays.length > 0 ? (
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-stone-900 tabular-nums">
                      {studentDisplay(lookupResult.id)}
                    </span>
                    {lookupResult.matchingDays.map((d) => {
                      const isLeader = d.leaderId === lookupResult.id;
                      const assignedStationId = d.stationAssignments[lookupResult.id];
                      const station = assignedStationId ? stationMap.get(assignedStationId) : null;
                      return (
                        <React.Fragment key={d.date}>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-orange-100 px-2.5 py-0.5 text-sm font-semibold text-orange-800">
                            <Calendar className="h-3.5 w-3.5" />
                            {d.label}（{getWeekdayCN(d.date)}）
                          </span>
                          {isLeader && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-0.5 text-xs font-bold text-white">
                              <Crown className="h-3 w-3" />
                              本日领队
                            </span>
                          )}
                          {station && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800 border border-teal-200">
                              <MapPin className="h-3 w-3" />
                              {station.name}
                            </span>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <p className="text-xs text-stone-600">
                    请于当日 <strong className="text-stone-800">{state.settings.dutyTimeRange}</strong>{' '}
                    提前到校门口门卫/保安处签名签到并穿着
                    <strong className="text-violet-700">{state.settings.vestDescription}</strong>
                    {lookupResult.matchingDays.some((d) => d.leaderId === lookupResult.id)
                      ? '；作为领队，请对照1~5号位示意图安排站位并组织合影发家长群。'
                      : '；建议手部消毒戴好口罩，结束后归还背心并配合领队合影。'}
                  </p>
                  {(() => {
                    const firstDay = lookupResult.matchingDays[0];
                    const stId = firstDay?.stationAssignments[lookupResult.id];
                    const st = stId ? stationMap.get(stId) : null;
                    if (!st) return null;
                    return (
                      <div className="mt-1.5 rounded-lg bg-violet-50 border border-violet-200 px-2.5 py-1.5 text-xs text-violet-950">
                        <strong>已分配点位：{st.code}（{st.location}）</strong>
                        <div className="text-violet-800 mt-0.5">职责：{st.responsibility}</div>
                      </div>
                    );
                  })()}
                </div>
                <button
                  type="button"
                  onClick={() => openSwapModalFor(lookupResult.id)}
                  className="shrink-0 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 transition cursor-pointer"
                >
                  时间不合适？申请调换
                </button>
              </div>
            ) : lookupResult.student && !lookupResult.student.active ? (
              <div className="flex items-center gap-2 text-sm text-stone-500">
                <Info className="h-4 w-4 text-stone-400" />
                <span>
                  <strong>{lookupResult.id}号</strong> 在班级花名册中标记为「{lookupResult.student.note || '空号 / 未在编'}」（不参与排班）。
                </span>
              </div>
            ) : lookupResult.student ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-sm text-amber-800">
                  <PauseCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    <strong>{studentDisplay(lookupResult.id)}</strong>{' '}
                    {lookupResult.student.note
                      ? `本轮暂未排班（${lookupResult.student.note}）。`
                      : '本轮暂未排班（已列入请假/延后名单，将在下一轮优先安排）。'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAddingToDay(activeRound.days[0]?.date ?? null)}
                  className="shrink-0 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
                >
                  补排入本轮
                </button>
              </div>
            ) : (
              <div className="text-sm text-stone-500">
                未在花名册中找到 <strong>{lookupResult.id}号</strong>，可在「班级花名册」中新增该学号。
              </div>
            )}
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200/80 bg-white p-3.5 shadow-2xs">
          <div className="text-xs font-medium text-stone-500">本轮上岗 / 班级在编</div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-2xl font-bold text-stone-900">{assignedUniqueCount}</span>
            <span className="text-sm text-stone-500">/ {activeCount} 人</span>
          </div>
          <div className="mt-1 text-xs text-stone-500">
            请假/延后 {unassignedStudents.length} 人
          </div>
        </div>

        <div className="rounded-xl border border-stone-200/80 bg-white p-3.5 shadow-2xs">
          <div className="text-xs font-medium text-stone-500">
            官方满编达标（标准{standardDaily}人 / 备用底线{minRequired}人）
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span
              className={`text-2xl font-bold ${
                fullStandardDaysCount === activeRound.days.length
                  ? 'text-emerald-700'
                  : compliantDaysCount === activeRound.days.length
                    ? 'text-amber-700'
                    : 'text-red-600'
              }`}
            >
              {fullStandardDaysCount}
            </span>
            <span className="text-sm text-stone-500">/ {activeRound.days.length} 天</span>
          </div>
          <div className="mt-1 text-xs text-stone-500">
            {fullStandardDaysCount === activeRound.days.length
              ? `1~5号位（${state.stations.length}点位 · 紫色背心）均满编`
              : `备用底线(${minRequired}人)达标 ${compliantDaysCount}/${activeRound.days.length} 天`}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200/80 bg-white p-3.5 shadow-2xs">
          <div className="text-xs font-medium text-stone-500">防手误智能体检</div>
          <div className="mt-1 flex items-center gap-1.5">
            {errorIssues.length === 0 && warningIssues.length === 0 ? (
              <>
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <span className="text-lg font-bold text-emerald-700">全部正常</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-5 w-5 text-red-600" />
                <span className="text-lg font-bold text-red-600">
                  {errorIssues.length + warningIssues.length} 项需关注
                </span>
              </>
            )}
          </div>
          <div className="mt-1 text-xs text-stone-500">自动实时检测重复/漏排/缺人</div>
        </div>

        <button
          type="button"
          onClick={() => onGoToTab('planner')}
          className="group rounded-xl border border-violet-200 bg-violet-50/60 p-3.5 text-left transition hover:bg-violet-50 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-violet-800">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5" />
              官方标准优先 · 含备用方案
            </span>
            <span className="text-violet-600 group-hover:translate-x-0.5 transition">排班 →</span>
          </div>
          <div className="mt-1 text-sm font-bold text-violet-950">
            1~5号位 · 官方{standardDaily}人满编
          </div>
          <div className="mt-0.5 text-xs text-violet-700">
            生成下轮排班 / 7人精简轮岗作备用
          </div>
        </button>
      </div>

      {/* Validation Alerts */}
      {(errorIssues.length > 0 || warningIssues.length > 0) && (
        <div className="rounded-xl border border-red-200 bg-red-50/80 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-red-800">
              <AlertTriangle className="h-4 w-4" />
              排班体检发现 {errorIssues.length + warningIssues.length} 处异常
            </div>
            {errorIssues.some((i) => i.code === 'duplicate') && (
              <button
                type="button"
                onClick={fixDuplicates}
                className="rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                一键去重修复
              </button>
            )}
          </div>
          <ul className="space-y-1 text-xs text-red-800/90">
            {[...errorIssues, ...warningIssues].map((issue, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-0.5">•</span>
                <span>
                  <strong>{issue.title}：</strong>
                  {issue.detail}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Pending Swap Requests (if any) */}
      {pendingRequests.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
              <ArrowLeftRight className="h-4 w-4 text-amber-700" />
              待家委处理的调换/请假申请（{pendingRequests.length}条）
            </div>
          </div>
          <div className="space-y-2">
            {pendingRequests.map((req) => {
              const fromLabel =
                activeRound.days.find((d) => d.date === req.fromDate)?.label ?? req.fromDate;
              const toLabel =
                activeRound.days.find((d) => d.date === req.toDate)?.label ?? req.toDate;
              return (
                <div
                  key={req.id}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg bg-white border border-amber-200 p-3 text-sm"
                >
                  <div>
                    <div className="font-semibold text-stone-900">
                      {req.type === 'swap'
                        ? `${req.fromStudentId}号（${fromLabel}）⇄ ${req.targetStudentId}号（${toLabel}）互换`
                        : req.type === 'move'
                          ? `${req.fromStudentId}号 从 ${fromLabel} 调至 ${toLabel}`
                          : `${req.fromStudentId}号（${fromLabel}）申请延至下轮补班`}
                    </div>
                    <div className="text-xs text-stone-500 mt-0.5">说明：{req.reason}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onResolveSwapRequest(req.id, 'approved')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      批准并自动更新
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolveSwapRequest(req.id, 'rejected')}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      忽略
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 5-Day Duty Schedule Cards */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {activeRound.days.map((day) => {
          const isOk = day.studentIds.length >= minRequired;
          const isFullStandard = day.studentIds.length >= standardDaily;
          const extraOverStandard = day.studentIds.length - standardDaily;
          const isExpanded = Boolean(expandedDays[day.date]);
          const weekday = getWeekdayCN(day.date);
          const isQueriedDay =
            parsedQueryId !== null && day.studentIds.includes(parsedQueryId);

          return (
            <div
              key={day.date}
              className={`rounded-2xl border bg-white transition shadow-2xs ${
                isQueriedDay
                  ? 'border-orange-500 ring-2 ring-orange-200'
                  : isOk
                    ? 'border-stone-200/90'
                    : 'border-red-300'
              }`}
            >
              {/* Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-3">
                <div className="flex items-center gap-2">
                  <div
                    className={`h-2.5 w-2.5 rounded-full ${
                      isOk ? 'bg-orange-500' : 'bg-red-500'
                    }`}
                  />
                  <h3 className="text-base font-bold text-stone-900 tabular-nums">
                    {day.label}
                  </h3>
                  <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-700">
                    {weekday}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-stone-400">
                    <Clock className="h-3 w-3" />
                    7:40-8:15
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                      isFullStandard
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                        : isOk
                          ? 'bg-teal-50 text-teal-700 border border-teal-200/70'
                          : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {day.studentIds.length} 人
                    {isFullStandard
                      ? extraOverStandard > 0
                        ? ` · 满编(+${extraOverStandard}机动)`
                        : ' · 官方8人满编'
                      : isOk
                        ? ' · 达最低岗(6点位)'
                        : ` · 缺${minRequired - day.studentIds.length}人`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAddingToDay(addingToDay === day.date ? null : day.date)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-xs font-medium text-stone-700 hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700 transition cursor-pointer"
                    title="向当天添加学号"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    加人
                  </button>
                </div>
              </div>

              {/* Student Chips Area */}
              <div className="p-4">
                <div className="flex flex-wrap gap-2">
                  {day.studentIds.map((sid, idx) => {
                    const isLeader = day.leaderId === sid;
                    const isSelected =
                      selectedChip?.dayDate === day.date && selectedChip.studentId === sid;
                    const isMatch = parsedQueryId === sid;
                    const isCheckedIn = day.checkedInIds.includes(sid);
                    const isReturned = day.vestReturnedIds.includes(sid);
                    const stationId = day.stationAssignments[sid];
                    const station = stationId ? stationMap.get(stationId) : null;
                    const stu = studentMap.get(sid);

                    return (
                      <button
                        key={`${sid}-${idx}`}
                        type="button"
                        onClick={() =>
                          setSelectedChip(isSelected ? null : { dayDate: day.date, studentId: sid })
                        }
                        className={`group relative inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold tabular-nums transition cursor-pointer ${
                          isSelected
                            ? 'bg-stone-900 text-white ring-2 ring-orange-400 shadow-sm'
                            : isMatch
                              ? 'bg-orange-600 text-white ring-2 ring-orange-300 shadow-sm scale-[1.03]'
                              : isLeader
                                ? 'bg-gradient-to-r from-orange-600 to-amber-500 text-white shadow-xs hover:brightness-105'
                                : 'bg-stone-100/90 text-stone-800 border border-stone-200/80 hover:border-orange-300 hover:bg-orange-50'
                        }`}
                      >
                        {isLeader && <Crown className="h-3.5 w-3.5 shrink-0" />}
                        <span>
                          {sid}
                          {stu?.name?.trim() ? ` ${stu.name.trim()}` : '号'}
                        </span>
                        {isLeader && (
                          <span className="rounded bg-white/20 px-1 py-0.2 text-[11px] font-bold">
                            领队
                          </span>
                        )}
                        {station && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              isLeader || isSelected || isMatch
                                ? 'bg-black/15 text-white'
                                : 'bg-violet-50 text-violet-800 border border-violet-200/70'
                            }`}
                          >
                            {station.code}
                          </span>
                        )}
                        {isCheckedIn && (
                          <span
                            title={isReturned ? '已签到并归还马甲' : '已签到'}
                            className={`inline-flex h-4 w-4 items-center justify-center rounded-full ${
                              isReturned
                                ? 'bg-emerald-500 text-white'
                                : 'bg-sky-500 text-white'
                            }`}
                          >
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {day.studentIds.length === 0 && (
                    <span className="text-xs text-stone-400 py-2">
                      暂未安排人员，点击右上角「加人」添加
                    </span>
                  )}
                </div>

                {/* Inline Action Panel when a student chip in THIS day is selected */}
                {selectedChip && selectedChip.dayDate === day.date && (
                  <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-800">
                        调整 {studentDisplay(selectedChip.studentId)}（{day.label}）
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedChip(null)}
                        className="rounded p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Quick move to another day */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-stone-500 mr-1">改期到：</span>
                      {activeRound.days.map((target) => (
                        <button
                          key={target.date}
                          type="button"
                          disabled={target.date === day.date}
                          onClick={() =>
                            moveStudentToDay(day.date, target.date, selectedChip.studentId)
                          }
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                            target.date === day.date
                              ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                              : 'bg-white border border-stone-200 text-stone-700 hover:border-orange-400 hover:text-orange-700'
                          }`}
                        >
                          {target.label}({getWeekdayCN(target.date)})
                        </button>
                      ))}
                    </div>

                    {/* Station selector */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-stone-500 mr-1">分配岗位：</span>
                      <select
                        value={day.stationAssignments[selectedChip.studentId] ?? ''}
                        onChange={(e) =>
                          assignStation(day.date, selectedChip.studentId, e.target.value)
                        }
                        className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-800 focus:border-orange-500 focus:outline-none"
                      >
                        <option value="">暂未指定 / 机动支援</option>
                        {state.stations.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.code} · {st.name.replace(/^.*?·\s*/, '')}（
                            {st.minCount !== st.requiredCount
                              ? `${st.minCount}~${st.requiredCount}人`
                              : `${st.requiredCount}人`}
                            ）
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-stone-200/70">
                      {day.leaderId !== selectedChip.studentId && (
                        <button
                          type="button"
                          onClick={() => setLeader(day.date, selectedChip.studentId)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-600 cursor-pointer"
                        >
                          <Crown className="h-3 w-3" />
                          设为领队
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openSwapModalFor(selectedChip.studentId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:border-orange-300 hover:text-orange-700 cursor-pointer"
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        与人互换
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleCheckIn(day.date, selectedChip.studentId, 'checkedInIds')
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          day.checkedInIds.includes(selectedChip.studentId)
                            ? 'bg-sky-600 text-white'
                            : 'bg-white border border-stone-200 text-stone-700 hover:bg-sky-50'
                        }`}
                      >
                        <UserCheck className="h-3 w-3" />
                        {day.checkedInIds.includes(selectedChip.studentId)
                          ? '已签到领紫背心'
                          : '标记签到领紫背心'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleCheckIn(day.date, selectedChip.studentId, 'vestReturnedIds')
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          day.vestReturnedIds.includes(selectedChip.studentId)
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white border border-stone-200 text-stone-700 hover:bg-emerald-50'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        {day.vestReturnedIds.includes(selectedChip.studentId)
                          ? '已归还紫背心'
                          : '标记归还紫背心'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deferStudent(day.date, selectedChip.studentId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <PauseCircle className="h-3 w-3" />
                        延至下轮
                      </button>
                    </div>
                  </div>
                )}

                {/* Quick Add Student Panel */}
                {addingToDay === day.date && (
                  <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50/60 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-orange-900">
                      <span className="inline-flex items-center gap-1">
                        <UserPlus className="h-3.5 w-3.5" />
                        选择要加入 {day.label} 的本轮未排学号
                      </span>
                      <button
                        type="button"
                        onClick={() => setAddingToDay(null)}
                        className="text-stone-400 hover:text-stone-600 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {unassignedStudents.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {unassignedStudents.map((stu) => (
                          <button
                            key={stu.id}
                            type="button"
                            onClick={() => assignStudentFromPool(day.date, stu.id)}
                            className="rounded-lg border border-orange-200 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800 hover:bg-orange-600 hover:text-white hover:border-orange-600 transition cursor-pointer tabular-nums"
                          >
                            + {stu.id}号{stu.name ? ` ${stu.name}` : ''}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-stone-500">
                        全部 {activeCount} 位在编同学均已排入本轮！如需跨天调整，可直接点击对应学号改期。
                      </div>
                    )}
                  </div>
                )}

                {/* Footer bar for Day Card: Station assignment & Check-in toggle */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-xs text-stone-500">
                  <div className="flex items-center gap-3 tabular-nums">
                    <span>
                      签到 {day.checkedInIds.length}/{day.studentIds.length}
                    </span>
                    <span>
                      还马甲 {day.vestReturnedIds.length}/{day.studentIds.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => togglePhotoPosted(day.date)}
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium transition cursor-pointer ${
                        day.photoPosted
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'hover:bg-stone-100 text-stone-500'
                      }`}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {day.photoPosted ? '已发合影' : '未发合影'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleDayExpand(day.date)}
                    className="inline-flex items-center gap-1 font-medium text-orange-700 hover:text-orange-800 cursor-pointer"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    领队站位分工
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {/* Expandable 1~5号位 (6-Spot) Station Assignment Helper for Leader */}
                {isExpanded && (
                  <div className="mt-3 rounded-xl border border-violet-200/80 bg-[#faf7fc] p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-800">
                        {day.label} 1~5号位分工表（满编 {standardDaily} 人 / 最低 {minRequired} 人）
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onGoToTab('stations')}
                          className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-50 transition cursor-pointer"
                        >
                          <MapPin className="h-3 w-3" />
                          查看站位地图
                        </button>
                        <button
                          type="button"
                          onClick={() => autoAssignDayStations(day)}
                          className="inline-flex items-center gap-1 rounded-lg bg-violet-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-800 transition cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" />
                          一键智能分配站位
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {state.stations.map((st) => {
                        const assignedIds = day.studentIds.filter(
                          (sid) => day.stationAssignments[sid] === st.id
                        );
                        const meetsMin = assignedIds.length >= st.minCount;
                        const meetsStd = assignedIds.length >= st.requiredCount;
                        return (
                          <div
                            key={st.id}
                            className={`rounded-lg border p-2 text-xs ${
                              meetsStd
                                ? 'border-emerald-200 bg-white'
                                : meetsMin
                                  ? 'border-teal-200 bg-white'
                                  : 'border-stone-200 bg-white/80'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-semibold text-stone-800">
                              <span className="truncate">
                                <span className="text-violet-700 mr-1">{st.code}</span>
                                <span className="text-stone-500 font-normal">
                                  {st.name.replace(/^.*?·\s*/, '')}
                                </span>
                              </span>
                              <span
                                className={`tabular-nums shrink-0 ${
                                  meetsStd
                                    ? 'text-emerald-700'
                                    : meetsMin
                                      ? 'text-teal-700'
                                      : 'text-amber-700'
                                }`}
                              >
                                {assignedIds.length}/{st.requiredCount}人
                                {st.minCount !== st.requiredCount ? `(低${st.minCount})` : ''}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {assignedIds.length > 0 ? (
                                assignedIds.map((sid) => (
                                  <span
                                    key={sid}
                                    className="rounded bg-violet-100 px-1.5 py-0.5 font-semibold text-violet-950 tabular-nums"
                                  >
                                    {sid}号{day.leaderId === sid ? '(领队)' : ''}
                                  </span>
                                ))
                              ) : (
                                <span className="text-stone-400">待领队分配</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {(() => {
                      const unassignedToStation = day.studentIds.filter(
                        (sid) => !day.stationAssignments[sid]
                      );
                      if (unassignedToStation.length === 0) return null;
                      return (
                        <div className="text-xs text-stone-500">
                          机动支援 / 未定岗：
                          <span className="font-medium text-stone-700 tabular-nums">
                            {unassignedToStation.map((id) => `${id}号`).join('、')}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Deferred / Unassigned Pool Card */}
      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
              <PauseCircle className="h-4 w-4 text-amber-600" />
              本轮请假 / 延后至下轮优先名单（{unassignedStudents.length} 人）
            </h3>
            <p className="text-xs text-amber-800/80 mt-0.5">
              本轮请假或暂未排入的在编同学，将在「生成下一轮排班」时自动排在最前面补班，保证长期公平。
            </p>
          </div>
        </div>

        {unassignedStudents.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {unassignedStudents.map((stu) => (
              <div
                key={stu.id}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-sm shadow-2xs"
              >
                <span className="font-bold text-amber-950 tabular-nums">
                  {studentDisplay(stu.id)}
                </span>
                {stu.note && (
                  <span className="text-xs text-amber-700">({stu.note})</span>
                )}
                <select
                  aria-label={`安排 ${stu.id}号 到某天`}
                  value=""
                  onChange={(e) => {
                    if (e.target.value) assignStudentFromPool(e.target.value, stu.id);
                  }}
                  className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900 cursor-pointer"
                >
                  <option value="">补排至...</option>
                  {activeRound.days.map((d) => (
                    <option key={d.date} value={d.date}>
                      {d.label}({getWeekdayCN(d.date)})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-2 text-xs text-emerald-700 font-medium">
            本轮全班 {activeCount} 位在编同学均已安排执勤，无轮空人员。
          </div>
        )}
      </div>

      {/* Swap / Move / Defer Modal */}
      {swapModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => setSwapModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl border border-stone-200 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-orange-600" />
                护校调换 / 延后申请助手
              </h3>
              <button
                type="button"
                onClick={() => setSwapModalOpen(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Type Selector */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'swap' as const, label: '两人互换日期' },
                { key: 'move' as const, label: '单方改到他日' },
                { key: 'defer' as const, label: '延至下轮补班' },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSwapType(item.key)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    swapType === item.key
                      ? 'border-orange-500 bg-orange-50 text-orange-800'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  发起调整的学号
                </label>
                <select
                  value={swapFromId}
                  onChange={(e) => setSwapFromId(Number(e.target.value))}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm tabular-nums"
                >
                  {activeRound.days.flatMap((d) =>
                    d.studentIds.map((sid) => (
                      <option key={`${d.date}-${sid}`} value={sid}>
                        {studentDisplay(sid)}（当前：{d.label} {getWeekdayCN(d.date)}
                        {d.leaderId === sid ? ' · 领队' : ''}）
                      </option>
                    ))
                  )}
                </select>
              </div>

              {swapType === 'swap' && (
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    互换对方的学号
                  </label>
                  <select
                    value={swapTargetId}
                    onChange={(e) => setSwapTargetId(Number(e.target.value))}
                    className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm tabular-nums"
                  >
                    {activeRound.days.flatMap((d) =>
                      d.studentIds
                        .filter((sid) => sid !== swapFromId)
                        .map((sid) => (
                          <option key={`t-${d.date}-${sid}`} value={sid}>
                            {studentDisplay(sid)}（当前：{d.label} {getWeekdayCN(d.date)}）
                          </option>
                        ))
                    )}
                  </select>
                </div>
              )}

              {swapType === 'move' && (
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    希望调整到的日期
                  </label>
                  <select
                    value={swapToDate}
                    onChange={(e) => setSwapToDate(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm"
                  >
                    {activeRound.days
                      .filter((d) => d.date !== fromDayForSwap?.date)
                      .map((d) => (
                        <option key={d.date} value={d.date}>
                          {d.label}（{getWeekdayCN(d.date)} · 现有 {d.studentIds.length} 人）
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  备注说明（选填）
                </label>
                <input
                  type="text"
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="例如：周三早上出差，已和12号家长商量好互换"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              {/* Generated WeChat Message Preview */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
                  <span>自动生成的微信群沟通话术</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedSwapText);
                      onToast('已复制调换话术，可直接粘贴到家长群');
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    复制话术
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-emerald-950 whitespace-pre-wrap">
                  {generatedSwapText}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => handleSubmitSwap(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {serverAvailable ? '提交给家委审批' : '加入待处理列表'}
              </button>
              <button
                type="button"
                onClick={() => handleSubmitSwap(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                家委直接生效并更新排班
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
