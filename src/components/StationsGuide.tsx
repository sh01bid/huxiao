import React, { useState } from 'react';
import {
  BookOpenCheck,
  Camera,
  CheckCircle2,
  Clock,
  Crown,
  ImagePlus,
  MapPin,
  Plus,
  Save,
  Shield,
  Trash2,
} from 'lucide-react';
import { OFFICIAL_DOC_INFO } from '../data/defaultState';
import { AppSettings, DutyDay, ScheduleRound, Station, Student } from '../types';
import { getMinRequiredDaily, getStandardDaily } from '../utils/scheduler';
import { StationMap } from './StationMap';

interface StationsGuideProps {
  settings: AppSettings;
  stations: Station[];
  activeRound: ScheduleRound;
  students: Student[];
  onUpdateStations: (next: Station[]) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onAutoAssignDay: (day: DutyDay) => void;
  onToast: (msg: string) => void;
}

const DUTY_STEPS = [
  {
    time: '07:35 - 07:40',
    title: '门卫处签到 & 领穿紫色背心',
    desc: '提前到校门口门卫/保安处签名签到，领取并穿着「家长义工紫色背心」，建议手部消毒、戴好口罩。',
  },
  {
    time: '07:40 - 07:45',
    title: '领队按 1~5号位 分配站位',
    desc: '当日首位学号为领队，确保 1号位(近公交站)2人、2号位1人、3号位1人、4号位1~2人、5号位校门口及对面弄堂各1人。',
  },
  {
    time: '07:45 - 08:10',
    title: '双闪接车 & 小区通道接力护送',
    desc: '1/3号位在距松山小区门口5—10米迎双闪车下车交2号位，2号位护过出口交4号位进人行通道，5号位守护校门与对面弄堂。',
  },
  {
    time: '08:10 - 08:15',
    title: '归还紫色背心 & 合影发家长群',
    desc: '8:15 护校结束后归还家长义工紫色背心，领队组织合影发至家长群打卡，随后即可离开。',
  },
];

export const StationsGuide: React.FC<StationsGuideProps> = ({
  settings,
  stations,
  activeRound,
  students,
  onUpdateStations,
  onUpdateSettings,
  onAutoAssignDay,
  onToast,
}) => {
  const [draftSettings, setDraftSettings] = useState<AppSettings>(settings);
  const [selectedMapStationId, setSelectedMapStationId] = useState<string>(
    stations[0]?.id ?? 'pos-1'
  );
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCount, setNewCount] = useState(1);
  const [newLocation, setNewLocation] = useState('');
  const [newResp, setNewResp] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});

  const standardTotal = getStandardDaily(stations);
  const minTotal = getMinRequiredDaily(stations);

  const handleStationChange = (id: string, patch: Partial<Station>) => {
    onUpdateStations(stations.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleDeleteStation = (id: string) => {
    if (stations.length <= 1) {
      onToast('至少保留 1 个执勤岗位');
      return;
    }
    onUpdateStations(stations.filter((s) => s.id !== id));
    onToast('已删除岗位');
  };

  const handleAddStation = () => {
    if (!newName.trim()) {
      onToast('请输入岗位名称');
      return;
    }
    const created: Station = {
      id: `st-${Date.now()}`,
      code: newCode.trim() || `${stations.length + 1}号位`,
      name: newName.trim(),
      requiredCount: Math.max(1, newCount),
      minCount: Math.max(1, newCount),
      location: newLocation.trim() || '商城路/松山小区指定区域',
      responsibility: newResp.trim() || '维护晨间入校交通安全秩序',
    };
    onUpdateStations([...stations, created]);
    setNewCode('');
    setNewName('');
    setNewCount(1);
    setNewLocation('');
    setNewResp('');
    onToast(`已新增岗位「${created.name}」`);
  };

  const handleUploadPhoto = (stationId: string, file?: File) => {
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      onToast('为保证保存顺畅，请上传小于 1.5MB 的实景参考图');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      handleStationChange(stationId, { customPhotoUrl: String(reader.result) });
      onToast('已为该点位附上实景参考图');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = () => {
    onUpdateSettings(draftSettings);
    onToast('已保存学校信息与微信群公告模板设置');
  };

  return (
    <div className="space-y-6">
      {/* Interactive Official Campus Station Map */}
      <StationMap
        stations={stations}
        activeRound={activeRound}
        students={students}
        onAutoAssignDay={onAutoAssignDay}
        selectedStationId={selectedMapStationId}
        onSelectStation={setSelectedMapStationId}
      />

      {/* Official School Guidance Card (from the 5-page PDF) */}
      <div className="rounded-2xl border border-violet-200/80 bg-gradient-to-br from-violet-50/70 via-white to-orange-50/40 p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <BookOpenCheck className="h-5 w-5 text-violet-700" />
              {OFFICIAL_DOC_INFO.docTitle}（官方规范要点）
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              发布单位：{OFFICIAL_DOC_INFO.issuer}（{OFFICIAL_DOC_INFO.date}） · 校区：
              {OFFICIAL_DOC_INFO.campus}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full bg-violet-100 px-3 py-1 font-semibold text-violet-900">
              护校时间：{OFFICIAL_DOC_INFO.timeRange}
            </span>
            <span className="rounded-full bg-orange-100 px-3 py-1 font-semibold text-orange-900">
              标准 {standardTotal} 人 / 精简底线 {minTotal} 人
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="rounded-xl border border-violet-200/70 bg-white p-4 space-y-2">
            <div className="font-bold text-violet-900 text-sm">三、护校程序</div>
            <ol className="space-y-1.5 text-stone-700 list-decimal pl-4 leading-relaxed">
              {OFFICIAL_DOC_INFO.procedures.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ol>
          </div>
          <div className="rounded-xl border border-orange-200/70 bg-white p-4 space-y-2">
            <div className="font-bold text-orange-900 text-sm">四、护校要求（4 项核心）</div>
            <ol className="space-y-1.5 text-stone-700 list-decimal pl-4 leading-relaxed">
              {OFFICIAL_DOC_INFO.requirements.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Morning Workflow Timeline Checklist */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <Clock className="h-5 w-5 text-orange-600" />
              晨间护校执行打卡清单（{settings.dutyTimeRange}）
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              执勤当天可逐项点击打勾确认，确保紫色背心领还与合影不遗漏。
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
            <Crown className="h-3.5 w-3.5" />
            首位学号任领队 · 统筹 1~5号位 与合影
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {DUTY_STEPS.map((step, idx) => {
            const done = Boolean(checkedSteps[idx]);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setCheckedSteps((p) => ({ ...p, [idx]: !p[idx] }))}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  done
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : 'border-stone-200/80 bg-[#faf8f4] hover:border-violet-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-violet-700 tabular-nums">{step.time}</span>
                  <CheckCircle2
                    className={`h-4 w-4 ${done ? 'text-emerald-600' : 'text-stone-300'}`}
                  />
                </div>
                <div className="mt-1.5 text-sm font-bold text-stone-900">{step.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">{step.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-violet-950 px-4 py-3 text-xs text-violet-100">
          <Camera className="h-4 w-4 text-amber-300 shrink-0" />
          <span>
            <strong className="text-amber-300">官方满编 8 人（优先执行）与 7 人备用底线说明：</strong>
            本班优先严格按照官方《工作提示》满编 8 人执行（1号位2人、2号位1人、3号位1人、4号位2人、5号位校门口1人+对面弄堂1人）；如遇多人请假等人手紧张情况，可启用 7 人备用底线（4号位由 1 人值守，仍可覆盖全部 6 处点位且 1号位保持 2 人）。
          </span>
        </div>
      </div>

      {/* 6 Stations Configurator */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <MapPin className="h-5 w-5 text-violet-700" />
              1~5号位（{stations.length} 个实操点位）分工配置 · 满编 {standardTotal} 人 / 最低 {minTotal} 人
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              已按《2026学年家长晨间护校工作提示》预置精准分工，支持自定义修改人数或附带实景参考图。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {stations.map((st) => (
            <div
              key={st.id}
              onClick={() => setSelectedMapStationId(st.id)}
              className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                selectedMapStationId === st.id
                  ? 'border-violet-400 bg-violet-50/40'
                  : 'border-stone-200 bg-[#faf8f4]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center justify-center rounded-lg bg-violet-700 px-2 py-1 text-xs font-bold text-white shrink-0">
                  {st.code}
                </span>
                <input
                  type="text"
                  value={st.name}
                  onChange={(e) => handleStationChange(st.id, { name: e.target.value })}
                  className="flex-1 min-w-[140px] rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-sm font-bold text-stone-900 focus:border-violet-500 focus:outline-none"
                />
                <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs">
                  <span className="text-stone-500">标准</span>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={st.requiredCount}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value));
                      handleStationChange(st.id, {
                        requiredCount: val,
                        minCount: Math.min(st.minCount, val),
                      });
                    }}
                    className="w-9 text-center font-bold text-violet-700 tabular-nums focus:outline-none"
                  />
                  <span className="text-stone-400">/最低</span>
                  <input
                    type="number"
                    min={1}
                    max={st.requiredCount}
                    value={st.minCount}
                    onChange={(e) =>
                      handleStationChange(st.id, {
                        minCount: Math.min(st.requiredCount, Math.max(1, Number(e.target.value))),
                      })
                    }
                    className="w-9 text-center font-bold text-orange-700 tabular-nums focus:outline-none"
                  />
                </div>
                <label
                  title="上传该点位实景参考图"
                  className="rounded-lg p-1.5 text-stone-500 hover:bg-violet-100 hover:text-violet-700 cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleUploadPhoto(st.id, e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleDeleteStation(st.id)}
                  title="删除岗位"
                  className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <input
                type="text"
                value={st.location}
                onChange={(e) => handleStationChange(st.id, { location: e.target.value })}
                placeholder="站位位置说明"
                className="w-full rounded-lg border border-stone-200/80 bg-white px-2.5 py-1.5 text-xs text-stone-700 focus:border-violet-500 focus:outline-none"
              />
              <input
                type="text"
                value={st.responsibility}
                onChange={(e) => handleStationChange(st.id, { responsibility: e.target.value })}
                placeholder="岗位职责说明"
                className="w-full rounded-lg border border-stone-200/80 bg-white px-2.5 py-1.5 text-xs text-stone-600 focus:border-violet-500 focus:outline-none"
              />
            </div>
          ))}
        </div>

        {/* Add Station Row */}
        <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-stone-700 flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            新增自定义点位
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="编号(如6号位)"
              className="sm:col-span-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="岗位名称"
              className="sm:col-span-3 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="number"
              min={1}
              max={5}
              value={newCount}
              onChange={(e) => setNewCount(Math.max(1, Number(e.target.value)))}
              className="sm:col-span-1 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs text-center tabular-nums"
              title="所需人数"
            />
            <input
              type="text"
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="位置说明"
              className="sm:col-span-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newResp}
              onChange={(e) => setNewResp(e.target.value)}
              placeholder="岗位职责"
              className="sm:col-span-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={handleAddStation}
              className="sm:col-span-2 rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800 cursor-pointer"
            >
              添加点位
            </button>
          </div>
        </div>
      </div>

      {/* Notice Template Settings */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <Shield className="h-5 w-5 text-orange-600" />
            学校班级信息与微信群公告模板设置
          </h2>
          <button
            type="button"
            onClick={handleSaveSettings}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            保存设置
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-stone-600 mb-1">排班总标题</label>
            <input
              type="text"
              value={draftSettings.classTitle}
              onChange={(e) =>
                setDraftSettings((p) => ({ ...p, classTitle: e.target.value }))
              }
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">学校与校区名称</label>
            <input
              type="text"
              value={draftSettings.schoolName}
              onChange={(e) =>
                setDraftSettings((p) => ({ ...p, schoolName: e.target.value }))
              }
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">到校时间提示</label>
            <input
              type="text"
              value={draftSettings.arrivalTime}
              onChange={(e) =>
                setDraftSettings((p) => ({ ...p, arrivalTime: e.target.value }))
              }
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">护校时段</label>
            <input
              type="text"
              value={draftSettings.dutyTimeRange}
              onChange={(e) =>
                setDraftSettings((p) => ({ ...p, dutyTimeRange: e.target.value }))
              }
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">义工马甲描述</label>
            <input
              type="text"
              value={draftSettings.vestDescription}
              onChange={(e) =>
                setDraftSettings((p) => ({ ...p, vestDescription: e.target.value }))
              }
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">群公告底部说明</label>
            <textarea
              rows={3}
              value={draftSettings.noticeFooter}
              onChange={(e) =>
                setDraftSettings((p) => ({ ...p, noticeFooter: e.target.value }))
              }
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs leading-relaxed"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">领队职责补充说明</label>
            <input
              type="text"
              value={draftSettings.leaderNote}
              onChange={(e) =>
                setDraftSettings((p) => ({ ...p, leaderNote: e.target.value }))
              }
              className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
