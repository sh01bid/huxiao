import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  History,
  Plus,
  Star,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { AppState, ScheduleRound, Student } from '../types';
import { getStudentDutyCounts } from '../utils/scheduler';

interface RosterFairnessProps {
  state: AppState;
  activeRound: ScheduleRound;
  onUpdateStudents: (next: Student[]) => void;
  onSwitchRound: (roundId: string) => void;
  onToggleRoundStatus: (roundId: string) => void;
  onDeleteRound: (roundId: string) => void;
  onToast: (msg: string) => void;
}

export const RosterFairness: React.FC<RosterFairnessProps> = ({
  state,
  activeRound,
  onUpdateStudents,
  onSwitchRound,
  onToggleRoundStatus,
  onDeleteRound,
  onToast,
}) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive' | 'deferred'>('all');
  const [newStudentId, setNewStudentId] = useState('');

  const dutyCounts = useMemo(
    () => getStudentDutyCounts(state.students, state.rounds),
    [state.students, state.rounds]
  );

  const activeStudents = useMemo(
    () => state.students.filter((s) => s.active),
    [state.students]
  );

  // Fairness distribution across active students
  const fairnessDist = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const s of activeStudents) {
      const cnt = dutyCounts.get(s.id) ?? 0;
      const arr = map.get(cnt) ?? [];
      arr.push(s.id);
      map.set(cnt, arr);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [activeStudents, dutyCounts]);

  const minDuty = fairnessDist.length > 0 ? fairnessDist[0][0] : 0;
  const maxDuty = fairnessDist.length > 0 ? fairnessDist[fairnessDist.length - 1][0] : 0;

  const filteredStudents = useMemo(() => {
    return state.students.filter((s) => {
      if (filter === 'active') return s.active;
      if (filter === 'inactive') return !s.active;
      if (filter === 'deferred') return s.active && (s.deferredPriority || activeRound.deferredIds.includes(s.id));
      return true;
    });
  }, [state.students, filter, activeRound.deferredIds]);

  const patchStudent = (id: number, patch: Partial<Student>) => {
    onUpdateStudents(state.students.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleAddStudent = () => {
    const id = Number(newStudentId.trim());
    if (!id || Number.isNaN(id) || id < 1 || id > 120) {
      onToast('请输入有效学号（1 ~ 120）');
      return;
    }
    if (state.students.some((s) => s.id === id)) {
      onToast(`${id}号已在花名册中`);
      return;
    }
    const next = [
      ...state.students,
      {
        id,
        active: true,
        name: '',
        note: '新加入学号',
        pastDutyCount: 0,
        deferredPriority: false,
      },
    ].sort((a, b) => a.id - b.id);
    onUpdateStudents(next);
    setNewStudentId('');
    onToast(`已新增 ${id}号 至花名册`);
  };

  return (
    <div className="space-y-6">
      {/* Fairness Distribution Summary */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-teal-700" />
              全班累计执勤公平性统计（共 {state.rounds.length} 轮记录）
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              记录历次轮到本班护校时每位同学的累计执勤次数，当前最大差值：
              <strong className="text-teal-800"> {maxDuty - minDuty} 次</strong>（最少 {minDuty} 次 / 最多 {maxDuty} 次）。
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-800 tabular-nums">
              在编 {activeStudents.length} 人
            </span>
            <span className="rounded-lg bg-stone-100 border border-stone-200 px-2.5 py-1 font-medium text-stone-600 tabular-nums">
              空号/休学 {state.students.length - activeStudents.length} 个
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          {fairnessDist.map(([cnt, ids]) => {
            const pct = Math.round((ids.length / Math.max(1, activeStudents.length)) * 100);
            return (
              <div key={cnt} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-800 tabular-nums">
                    累计执勤 {cnt} 次
                  </span>
                  <span className="text-stone-500 tabular-nums">
                    {ids.length} 人（{pct}%）
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-stone-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      cnt === 0 ? 'bg-amber-400' : 'bg-teal-600'
                    }`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
                <div className="text-[11px] text-stone-500 tabular-nums leading-relaxed">
                  学号：{ids.join('、')}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multi-Round History Manager */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-3">
        <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
          <History className="h-5 w-5 text-orange-600" />
          历次护校轮次管理（{state.rounds.length} 轮）
        </h2>
        <div className="space-y-2">
          {state.rounds.map((r) => {
            const isCurrent = r.id === state.activeRoundId;
            const totalAssigned = new Set(r.days.flatMap((d) => d.studentIds)).size;
            return (
              <div
                key={r.id}
                className={`flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border p-3.5 text-sm ${
                  isCurrent
                    ? 'border-orange-400 bg-orange-50/60'
                    : 'border-stone-200 bg-stone-50/40'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-stone-900">{r.name}</span>
                    {isCurrent && (
                      <span className="rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                        当前查看
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        r.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {r.status === 'completed' ? '已归档' : '进行中'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-stone-500 tabular-nums">
                    v{r.version} · {r.days.length} 天 · 上岗 {totalAssigned} 人 · 延后/轮空{' '}
                    {r.deferredIds.length} 人
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => onSwitchRound(r.id)}
                      className="rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-50 cursor-pointer"
                    >
                      切换查看
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleRoundStatus(r.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {r.status === 'completed' ? '重新打开' : '标记完成归档'}
                  </button>
                  {state.rounds.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteRound(r.id)}
                      className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      title="删除此轮次"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Student Roster Editor */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <Users className="h-5 w-5 text-orange-600" />
              班级学号花名册（隐私友好：默认仅用学号，姓名选填）
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              已按四（18）班实际情况自动标记 27号、39号 为已休学，11号、38号 为本轮请假（当前共 {activeStudents.length} 位在编学生）。可备注家长称呼或不便日期。
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={120}
              value={newStudentId}
              onChange={(e) => setNewStudentId(e.target.value)}
              placeholder="新增学号"
              className="w-24 rounded-xl border border-stone-200 px-3 py-1.5 text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={handleAddStudent}
              className="inline-flex items-center gap-1 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              添加
            </button>
          </div>
        </div>

        {/* Filter pills */}
        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { key: 'all' as const, label: `全部 (${state.students.length})` },
            { key: 'active' as const, label: `在编 (${activeStudents.length})` },
            {
              key: 'deferred' as const,
              label: `下轮优先/延后 (${
                state.students.filter(
                  (s) => s.active && (s.deferredPriority || activeRound.deferredIds.includes(s.id))
                ).length
              })`,
            },
            {
              key: 'inactive' as const,
              label: `空号/休学 (${state.students.length - activeStudents.length})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
                filter === tab.key
                  ? 'bg-orange-600 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Responsive Roster Table */}
        <div className="overflow-x-auto rounded-xl border border-stone-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-stone-50 text-stone-500 border-b border-stone-200">
              <tr>
                <th className="px-3 py-2.5 font-semibold">学号</th>
                <th className="px-3 py-2.5 font-semibold">状态</th>
                <th className="px-3 py-2.5 font-semibold">学生/家长备注（选填）</th>
                <th className="px-3 py-2.5 font-semibold">备注说明</th>
                <th className="px-3 py-2.5 font-semibold text-center">累计执勤</th>
                <th className="px-3 py-2.5 font-semibold text-center">下轮优先</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredStudents.map((stu) => {
                const totalDuties = dutyCounts.get(stu.id) ?? 0;
                const isDeferredNow = activeRound.deferredIds.includes(stu.id);
                return (
                  <tr
                    key={stu.id}
                    className={stu.active ? 'bg-white hover:bg-orange-50/30' : 'bg-stone-50/80 text-stone-400'}
                  >
                    <td className="px-3 py-2 font-bold text-stone-900 tabular-nums whitespace-nowrap">
                      {stu.id} 号
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => patchStudent(stu.id, { active: !stu.active })}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold cursor-pointer ${
                          stu.active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {stu.active ? (
                          <>
                            <UserCheck className="h-3 w-3" />
                            在编
                          </>
                        ) : (
                          <>
                            <UserX className="h-3 w-3" />
                            {stu.note?.includes('休学') ? '休学' : '空号'}
                          </>
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={stu.name ?? ''}
                        onChange={(e) => patchStudent(stu.id, { name: e.target.value })}
                        placeholder="如：智皓妈妈"
                        className="w-28 sm:w-36 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs text-stone-800 focus:border-orange-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={stu.note ?? ''}
                        onChange={(e) => patchStudent(stu.id, { note: e.target.value })}
                        placeholder="如：周一早会不便"
                        className="w-36 sm:w-48 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs text-stone-700 focus:border-orange-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-center rounded-lg px-2 py-0.5 font-bold tabular-nums ${
                          totalDuties === 0
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-teal-50 text-teal-800 border border-teal-200'
                        }`}
                      >
                        {totalDuties} 次
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!stu.active}
                        onClick={() =>
                          patchStudent(stu.id, { deferredPriority: !stu.deferredPriority })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium cursor-pointer disabled:opacity-30 ${
                          stu.deferredPriority || isDeferredNow
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-stone-100 text-stone-500 hover:bg-stone-200'
                        }`}
                      >
                        <Star
                          className={`h-3 w-3 ${
                            stu.deferredPriority || isDeferredNow ? 'fill-amber-500 text-amber-500' : ''
                          }`}
                        />
                        {stu.deferredPriority || isDeferredNow ? '优先' : '常规'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
