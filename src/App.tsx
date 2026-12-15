import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Cloud,
  CloudOff,
  Lock,
  MapPin,
  Share2,
  Shield,
  SlidersHorizontal,
  Unlock,
  Users,
} from 'lucide-react';
import { createDefaultState } from './data/defaultState';
import {
  AppSettings,
  AppState,
  DutyDay,
  PreScheduleLeave,
  ScheduleMode,
  ScheduleRound,
  Station,
  Student,
  SwapRequest,
} from './types';
import { autoAssignStationsForDay } from './utils/scheduler';
import {
  checkServerCapabilities,
  clearShareHashFromUrl,
  decodeStateFromLocationHash,
  fetchServerState,
  getSavedAdminPin,
  loadLocalState,
  migrateState,
  pushServerState,
  saveAdminPin,
  saveLocalState,
  ServerCapabilities,
  submitServerSwapRequest,
} from './utils/storage';
import { formatWechatNotice } from './utils/wechatFormatter';
import { ScheduleBoard } from './components/ScheduleBoard';
import { SmartPlanner } from './components/SmartPlanner';
import { StationsGuide } from './components/StationsGuide';
import { RosterFairness } from './components/RosterFairness';
import { ShareExport } from './components/ShareExport';

type TabKey = 'schedule' | 'planner' | 'stations' | 'roster' | 'export';

function applySwapToRound(round: ScheduleRound, req: SwapRequest): ScheduleRound {
  if (req.type === 'swap' && req.targetStudentId && req.toDate) {
    return {
      ...round,
      version: round.version + 1,
      updatedAt: new Date().toISOString(),
      days: round.days.map((d) => {
        if (d.date === req.fromDate && d.date === req.toDate) return d;
        if (d.date === req.fromDate) {
          const nextIds = d.studentIds.map((id) =>
            id === req.fromStudentId ? req.targetStudentId! : id
          );
          return {
            ...d,
            studentIds: nextIds,
            leaderId:
              d.leaderId === req.fromStudentId ? req.targetStudentId! : d.leaderId,
          };
        }
        if (d.date === req.toDate) {
          const nextIds = d.studentIds.map((id) =>
            id === req.targetStudentId ? req.fromStudentId : id
          );
          return {
            ...d,
            studentIds: nextIds,
            leaderId:
              d.leaderId === req.targetStudentId ? req.fromStudentId : d.leaderId,
          };
        }
        return d;
      }),
    };
  }

  if (req.type === 'move' && req.toDate) {
    return {
      ...round,
      version: round.version + 1,
      updatedAt: new Date().toISOString(),
      deferredIds: round.deferredIds.filter((id) => id !== req.fromStudentId),
      days: round.days.map((d) => {
        if (d.date === req.fromDate) {
          const nextIds = d.studentIds.filter((id) => id !== req.fromStudentId);
          return {
            ...d,
            studentIds: nextIds,
            leaderId: d.leaderId === req.fromStudentId ? (nextIds[0] ?? null) : d.leaderId,
          };
        }
        if (d.date === req.toDate) {
          const nextIds = d.studentIds.includes(req.fromStudentId)
            ? d.studentIds
            : [...d.studentIds, req.fromStudentId];
          return {
            ...d,
            studentIds: nextIds,
            leaderId: d.leaderId ?? nextIds[0] ?? null,
          };
        }
        return d;
      }),
    };
  }

  // defer
  return {
    ...round,
    version: round.version + 1,
    updatedAt: new Date().toISOString(),
    deferredIds: [...new Set([...round.deferredIds, req.fromStudentId])].sort((a, b) => a - b),
    days: round.days.map((d) => {
      if (d.date !== req.fromDate) return d;
      const nextIds = d.studentIds.filter((id) => id !== req.fromStudentId);
      return {
        ...d,
        studentIds: nextIds,
        leaderId: d.leaderId === req.fromStudentId ? (nextIds[0] ?? null) : d.leaderId,
      };
    }),
  };
}

export function App() {
  const [state, setState] = useState<AppState>(() => {
    const shared = decodeStateFromLocationHash();
    if (shared) return shared;
    return loadLocalState();
  });
  const [isViewingSharedSnapshot, setIsViewingSharedSnapshot] = useState<boolean>(() =>
    Boolean(decodeStateFromLocationHash())
  );
  const [tab, setTab] = useState<TabKey>('schedule');
  const [toast, setToast] = useState<string | null>(null);
  const [serverCaps, setServerCaps] = useState<ServerCapabilities>({
    available: false,
    requiresPin: false,
  });
  const [adminPin, setAdminPin] = useState<string>(() => getSavedAdminPin());
  const [syncStatus, setSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const toastTimer = useRef<number | null>(null);
  const syncTimer = useRef<number | null>(null);
  const hasLoadedServer = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Probe optional lightweight Node sync server on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const caps = await checkServerCapabilities();
      if (!active) return;
      setServerCaps(caps);
      if (caps.available && !isViewingSharedSnapshot) {
        const remote = await fetchServerState();
        if (active && remote) {
          setState(remote);
          saveLocalState(remote);
        }
        hasLoadedServer.current = true;
      }
    })();
    return () => {
      active = false;
    };
  }, [isViewingSharedSnapshot]);

  // Persist to localStorage (and optional server) whenever state updates
  const commitState = useCallback(
    (updater: (prev: AppState) => AppState) => {
      setState((prev) => {
        const next = updater(prev);
        if (!isViewingSharedSnapshot) {
          saveLocalState(next);
        }
        if (serverCaps.available && hasLoadedServer.current && !isViewingSharedSnapshot) {
          setSyncStatus('saving');
          if (syncTimer.current) window.clearTimeout(syncTimer.current);
          syncTimer.current = window.setTimeout(async () => {
            const res = await pushServerState(next, adminPin);
            if (res.ok) {
              setSyncStatus('saved');
            } else {
              setSyncStatus('error');
              if (res.status === 401) {
                showToast('服务器开启了家委管理口令，请点击右上角「解锁编辑」输入口令');
              }
            }
          }, 350);
        }
        return next;
      });
    },
    [serverCaps.available, adminPin, isViewingSharedSnapshot, showToast]
  );

  const activeRound = useMemo(
    () => state.rounds.find((r) => r.id === state.activeRoundId) ?? state.rounds[0],
    [state.rounds, state.activeRoundId]
  );

  const handleUpdateRound = useCallback(
    (updater: (round: ScheduleRound) => ScheduleRound, bumpVersion = true) => {
      commitState((prev) => ({
        ...prev,
        rounds: prev.rounds.map((r) => {
          if (r.id !== prev.activeRoundId) return r;
          const updated = updater(r);
          return {
            ...updated,
            version: bumpVersion ? r.version + 1 : r.version,
            updatedAt: new Date().toISOString(),
          };
        }),
      }));
    },
    [commitState]
  );

  const handleReplaceActiveRound = useCallback(
    (
      nextDays: ScheduleRound['days'],
      deferredIds: number[],
      meta: { mode: ScheduleMode; dailyTarget: number; name?: string }
    ) => {
      commitState((prev) => ({
        ...prev,
        rounds: prev.rounds.map((r) =>
          r.id === prev.activeRoundId
            ? {
                ...r,
                name: meta.name ?? r.name,
                mode: meta.mode,
                dailyTarget: meta.dailyTarget,
                days: nextDays,
                deferredIds,
                version: r.version + 1,
                updatedAt: new Date().toISOString(),
              }
            : r
        ),
      }));
    },
    [commitState]
  );

  const handleCreateNextRound = useCallback(
    (newRound: ScheduleRound, markCurrentCompleted: boolean) => {
      commitState((prev) => ({
        ...prev,
        activeRoundId: newRound.id,
        students: prev.students.map((s) => ({
          ...s,
          deferredPriority: newRound.deferredIds.includes(s.id),
        })),
        rounds: [
          ...prev.rounds.map((r) =>
            markCurrentCompleted && r.id === prev.activeRoundId
              ? { ...r, status: 'completed' as const }
              : r
          ),
          newRound,
        ],
      }));
    },
    [commitState]
  );

  const handleAddSwapRequest = useCallback(
    async (req: SwapRequest, applyImmediately = false) => {
      if (!applyImmediately && serverCaps.available) {
        const res = await submitServerSwapRequest(req);
        if (res.ok) {
          const remote = await fetchServerState();
          if (remote) setState(remote);
          showToast('已提交调换申请给家委审核');
          return;
        }
      }

      commitState((prev) => {
        const nextRounds = applyImmediately
          ? prev.rounds.map((r) => (r.id === prev.activeRoundId ? applySwapToRound(r, req) : r))
          : prev.rounds;
        return {
          ...prev,
          rounds: nextRounds,
          swapRequests: [req, ...prev.swapRequests],
        };
      });

      showToast(
        applyImmediately ? '调换已直接生效，排班版本已更新' : '已加入待处理调换列表'
      );
    },
    [commitState, serverCaps.available, showToast]
  );

  const handleResolveSwapRequest = useCallback(
    (id: string, decision: 'approved' | 'rejected') => {
      commitState((prev) => {
        const target = prev.swapRequests.find((r) => r.id === id);
        if (!target) return prev;
        const nextRounds =
          decision === 'approved'
            ? prev.rounds.map((r) =>
                r.id === prev.activeRoundId ? applySwapToRound(r, target) : r
              )
            : prev.rounds;
        return {
          ...prev,
          rounds: nextRounds,
          swapRequests: prev.swapRequests.map((r) =>
            r.id === id ? { ...r, status: decision } : r
          ),
        };
      });
      showToast(decision === 'approved' ? '已批准调换并自动更新排班' : '已忽略该申请');
    },
    [commitState, showToast]
  );

  const handleUpdateStations = useCallback(
    (next: Station[]) => {
      commitState((prev) => ({ ...prev, stations: next }));
    },
    [commitState]
  );

  const handleUpdateSettings = useCallback(
    (next: AppSettings) => {
      commitState((prev) => ({ ...prev, settings: next }));
    },
    [commitState]
  );

  const handleUpdateStudents = useCallback(
    (next: Student[]) => {
      commitState((prev) => ({ ...prev, students: next }));
    },
    [commitState]
  );

  const handleUpdatePreScheduleLeaves = useCallback(
    (next: PreScheduleLeave[]) => {
      commitState((prev) => ({ ...prev, preScheduleLeaves: next }));
    },
    [commitState]
  );

  const handleAutoAssignDay = useCallback(
    (day: DutyDay) => {
      const assigned = autoAssignStationsForDay(day, state.stations);
      handleUpdateRound(
        (round) => ({
          ...round,
          days: round.days.map((d) =>
            d.date === day.date ? { ...d, stationAssignments: assigned } : d
          ),
        }),
        false
      );
      showToast(`已按 1~5号位规范为 ${day.label} 智能分配站位`);
    },
    [state.stations, handleUpdateRound, showToast]
  );

  const handleQuickCopyNotice = useCallback(async () => {
    const text = formatWechatNotice(state.settings, activeRound, state.stations, {
      includeWeekday: true,
      includeVersionBanner: true,
      includeDeferredNote: true,
      includeStationsGuide: false,
    });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast('已一键复制微信群护校公告（含最新版本标识）');
  }, [state.settings, activeRound, state.stations, showToast]);

  const handlePromptAdminPin = () => {
    const entered = window.prompt(
      '请输入家委管理口令（由服务端 ADMIN_PIN 环境变量设置，留空清除）：',
      adminPin
    );
    if (entered === null) return;
    setAdminPin(entered.trim());
    saveAdminPin(entered.trim());
    showToast(entered.trim() ? '已保存管理口令，下次保存将同步至服务端' : '已清除管理口令');
  };

  const handleAdoptSharedSnapshot = () => {
    saveLocalState(state);
    clearShareHashFromUrl();
    setIsViewingSharedSnapshot(false);
    showToast('已将分享排班保存到本机，现在可以自由编辑了');
  };

  const pendingReqCount = state.swapRequests.filter((r) => r.status === 'pending').length;

  const navItems: Array<{
    key: TabKey;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      key: 'schedule',
      label: '本周排班看板',
      shortLabel: '本周排班',
      icon: <CalendarDays className="h-4 w-4" />,
      badge: pendingReqCount || undefined,
    },
    {
      key: 'planner',
      label: '智能排班 & 方案对比',
      shortLabel: '智能排班',
      icon: <SlidersHorizontal className="h-4 w-4" />,
    },
    {
      key: 'stations',
      label: '站位地图与官方指引',
      shortLabel: '站位地图',
      icon: <MapPin className="h-4 w-4" />,
    },
    {
      key: 'roster',
      label: '花名册与公平统计',
      shortLabel: '花名册',
      icon: <Users className="h-4 w-4" />,
    },
    {
      key: 'export',
      label: '群公告与海报导出',
      shortLabel: '公告/海报',
      icon: <Share2 className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex h-15 items-center justify-between gap-3">
            {/* Brand */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-700 via-purple-600 to-orange-500 text-white shadow-xs">
                <Shield className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm sm:text-base font-bold text-stone-900">
                  {state.settings.classShortName} 晨间护校排班助手
                </h1>
                <p className="truncate text-[11px] text-stone-500">
                  {state.settings.schoolName} · {state.settings.dutyTimeRange} · 紫色背心
                </p>
              </div>
            </div>

            {/* Right Sync Status Pill */}
            <div className="flex items-center gap-2 shrink-0">
              {serverCaps.available ? (
                <>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      syncStatus === 'error'
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {syncStatus === 'saving'
                        ? '同步中...'
                        : syncStatus === 'error'
                          ? '需口令同步'
                          : '在线同步'}
                    </span>
                  </span>
                  {serverCaps.requiresPin && (
                    <button
                      type="button"
                      onClick={handlePromptAdminPin}
                      className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                    >
                      {adminPin ? (
                        <Unlock className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      <span>{adminPin ? '已解锁' : '家委解锁'}</span>
                    </button>
                  )}
                </>
              ) : (
                <span
                  title="静态部署模式：修改保存在当前浏览器，点击「公告/海报」可生成链接或长图发至家长群"
                  className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-600"
                >
                  <CloudOff className="h-3.5 w-3.5 text-stone-400" />
                  <span className="hidden sm:inline">轻量免服务器模式</span>
                </span>
              )}
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav className="flex items-center gap-1 overflow-x-auto pb-2.5 -mx-1 px-1 no-scrollbar">
            {navItems.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`relative shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-orange-600 text-white shadow-xs'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  {item.icon}
                  <span className="hidden md:inline">{item.label}</span>
                  <span className="md:hidden">{item.shortLabel}</span>
                  {item.badge && (
                    <span
                      className={`ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                        active ? 'bg-white text-orange-700' : 'bg-red-500 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Shared Snapshot Banner (when opened via #share=... URL) */}
      {isViewingSharedSnapshot && (
        <div className="bg-amber-100 border-b border-amber-300 px-4 py-2.5">
          <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <span>
              <strong>📌 正在查看家委分享的最新排班快照：</strong>
              您可以直接输入学号查询执勤日期与岗位指引。
            </span>
            <button
              type="button"
              onClick={handleAdoptSharedSnapshot}
              className="rounded-lg bg-amber-700 px-3 py-1 font-semibold text-white hover:bg-amber-800 cursor-pointer"
            >
              保存到本机并开启编辑
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:py-6">
        {tab === 'schedule' && (
          <ScheduleBoard
            state={state}
            activeRound={activeRound}
            serverAvailable={serverCaps.available}
            onUpdateRound={handleUpdateRound}
            onAddSwapRequest={handleAddSwapRequest}
            onResolveSwapRequest={handleResolveSwapRequest}
            onGoToTab={setTab}
            onQuickCopyNotice={handleQuickCopyNotice}
            onToast={showToast}
          />
        )}

        {tab === 'planner' && (
          <SmartPlanner
            state={state}
            activeRound={activeRound}
            onReplaceActiveRound={handleReplaceActiveRound}
            onCreateNextRound={handleCreateNextRound}
            onUpdatePreScheduleLeaves={handleUpdatePreScheduleLeaves}
            onGoToSchedule={() => setTab('schedule')}
            onToast={showToast}
          />
        )}

        {tab === 'stations' && (
          <StationsGuide
            settings={state.settings}
            stations={state.stations}
            activeRound={activeRound}
            onUpdateStations={handleUpdateStations}
            onUpdateSettings={handleUpdateSettings}
            onAutoAssignDay={handleAutoAssignDay}
            onToast={showToast}
          />
        )}

        {tab === 'roster' && (
          <RosterFairness
            state={state}
            activeRound={activeRound}
            onUpdateStudents={handleUpdateStudents}
            onSwitchRound={(roundId) => {
              commitState((prev) => ({ ...prev, activeRoundId: roundId }));
              showToast('已切换查看该轮次排班');
              setTab('schedule');
            }}
            onToggleRoundStatus={(roundId) => {
              commitState((prev) => ({
                ...prev,
                rounds: prev.rounds.map((r) =>
                  r.id === roundId
                    ? { ...r, status: r.status === 'completed' ? 'active' : 'completed' }
                    : r
                ),
              }));
              showToast('已更新轮次归档状态');
            }}
            onDeleteRound={(roundId) => {
              if (!window.confirm('确定删除该轮次记录吗？')) return;
              commitState((prev) => {
                const remaining = prev.rounds.filter((r) => r.id !== roundId);
                return {
                  ...prev,
                  rounds: remaining,
                  activeRoundId:
                    prev.activeRoundId === roundId ? remaining[0].id : prev.activeRoundId,
                };
              });
              showToast('已删除该轮次');
            }}
            onToast={showToast}
          />
        )}

        {tab === 'export' && (
          <ShareExport
            state={state}
            activeRound={activeRound}
            serverAvailable={serverCaps.available}
            onImportState={(next) => {
              commitState(() => migrateState(next));
            }}
            onResetDefault={() => {
              const fresh = createDefaultState();
              commitState(() => fresh);
              showToast('已重置为四（18）班 12:04 默认排班数据');
            }}
            onToast={showToast}
          />
        )}
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-stone-200/80 bg-white/70 py-4 text-center text-xs text-stone-400">
        {state.settings.classTitle} · 辛苦各位家长为福娃们早校保驾护航
      </footer>

      {/* Floating Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2.5 text-xs sm:text-sm font-medium text-white shadow-lg flex items-center gap-2 max-w-[92vw]">
          <span className="h-2 w-2 rounded-full bg-orange-400 shrink-0" />
          <span className="truncate">{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
