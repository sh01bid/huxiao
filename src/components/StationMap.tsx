import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Crown,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';
import { DutyDay, ScheduleRound, Station, Student } from '../types';
import { getWeekdayCN } from '../utils/scheduler';

interface StationMapProps {
  stations: Station[];
  activeRound?: ScheduleRound;
  students?: Student[];
  initialDayDate?: string;
  onAutoAssignDay?: (day: DutyDay) => void;
  selectedStationId?: string;
  onSelectStation?: (stationId: string) => void;
}

interface PinCoord {
  x: number;
  y: number;
  badgeDx?: number;
  badgeDy?: number;
  shortTag: string;
}

// Faithfully mapped to Page 2 of 《2026学年家长晨间护校工作提示》 (上海福山外国语小学瑞华校区)
const PIN_COORDS: Record<string, PinCoord> = {
  'pos-1': { x: 112, y: 274, shortTag: '1号位' },
  'pos-2': { x: 266, y: 204, shortTag: '2号位' },
  'pos-3': { x: 408, y: 150, shortTag: '3号位' },
  'pos-4': { x: 318, y: 278, shortTag: '4号位' },
  'pos-5a': { x: 446, y: 356, shortTag: '5号位·校门口' },
  'pos-5b': { x: 316, y: 374, shortTag: '5号位·弄堂' },
};

export const StationMap: React.FC<StationMapProps> = ({
  stations,
  activeRound,
  students = [],
  initialDayDate,
  onAutoAssignDay,
  selectedStationId: controlledSelectedId,
  onSelectStation,
}) => {
  const [internalSelectedId, setInternalSelectedId] = useState<string>(
    stations[0]?.id ?? 'pos-1'
  );
  const selectedId = controlledSelectedId ?? internalSelectedId;
  const setSelectedId = (id: string) => {
    setInternalSelectedId(id);
    onSelectStation?.(id);
  };

  const [selectedDayDate, setSelectedDayDate] = useState<string>(
    initialDayDate ?? activeRound?.days[0]?.date ?? ''
  );

  const activeDay = useMemo(
    () =>
      activeRound?.days.find((d) => d.date === selectedDayDate) ?? activeRound?.days[0],
    [activeRound, selectedDayDate]
  );

  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const stationAssignMap = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const st of stations) map.set(st.id, []);
    if (activeDay) {
      for (const sid of activeDay.studentIds) {
        const stId = activeDay.stationAssignments[sid];
        if (stId && map.has(stId)) {
          map.get(stId)!.push(sid);
        }
      }
    }
    return map;
  }, [stations, activeDay]);

  const selectedStation =
    stations.find((s) => s.id === selectedId) ?? stations[0];
  const selectedAssignedIds = selectedStation
    ? stationAssignMap.get(selectedStation.id) ?? []
    : [];

  const hasAnyAssignment = activeDay
    ? Object.keys(activeDay.stationAssignments).length > 0
    : false;

  return (
    <div className="rounded-2xl border border-violet-200/80 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
      {/* Header + Day Picker */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-700 px-2.5 py-0.5 text-xs font-semibold text-white">
              <MapPin className="h-3.5 w-3.5" />
              福山外小（瑞华校区）站位示意图
            </span>
            <span className="text-xs font-medium text-stone-500">
              商城路 · 松山小区北门 · 1~5号位（6点位联动）
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-500">
            点击地图上任意点位查看官方职责与接驳动线；切换日期可实时预览当日各站位执勤学号。
          </p>
        </div>

        {activeRound && activeRound.days.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeRound.days.map((d) => {
              const active = d.date === activeDay?.date;
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setSelectedDayDate(d.date)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer tabular-nums ${
                    active
                      ? 'bg-violet-700 text-white shadow-2xs'
                      : 'bg-stone-100 text-stone-600 hover:bg-violet-50 hover:text-violet-800'
                  }`}
                >
                  {d.label}({getWeekdayCN(d.date)})
                </button>
              );
            })}
            {activeDay && onAutoAssignDay && (
              <button
                type="button"
                onClick={() => onAutoAssignDay(activeDay)}
                className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-orange-700 transition cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                {hasAnyAssignment ? '重排站位' : '一键分配站位'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Layout: Interactive Vector Map + Selected Station Detail */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* Interactive SVG Campus Map */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-700/20 bg-[#1e293b] overflow-hidden shadow-inner">
          <svg
            viewBox="0 0 640 440"
            className="w-full h-auto block select-none"
            role="img"
            aria-label="上海福山外国语小学瑞华校区护校1至5号位站位示意图"
          >
            <defs>
              <marker
                id="flowArrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#FBBF24" />
              </marker>
              <linearGradient id="campusBg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1e3a5f" />
                <stop offset="100%" stopColor="#172554" />
              </linearGradient>
              <linearGradient id="roadFill" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="100%" stopColor="#475569" />
              </linearGradient>
            </defs>

            {/* Map Base */}
            <rect width="640" height="440" fill="url(#campusBg)" />

            {/* Subtle Residential / School Block Zones */}
            {/* North-west block */}
            <polygon points="0,0 500,0 0,220" fill="#1e293b" opacity="0.55" />
            {/* 松山小区 block (south-west) */}
            <polygon
              points="0,335 280,222 365,440 0,440"
              fill="#0f172a"
              opacity="0.45"
            />
            {/* 上海福山外国语小学（瑞华校区）campus block (south-east) */}
            <polygon
              points="365,245 640,145 640,440 410,440"
              fill="#312e81"
              opacity="0.55"
              stroke="#6366f1"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />

            {/* Main Road: 商城路 (diagonal SW -> NE matching Page 2!) */}
            <path
              d="M -20 315 L 660 55"
              stroke="url(#roadFill)"
              strokeWidth="54"
              strokeLinecap="butt"
            />
            {/* Road lane dashed centerline */}
            <path
              d="M -20 315 L 660 55"
              stroke="#94a3b8"
              strokeWidth="2"
              strokeDasharray="12 10"
              opacity="0.65"
            />

            {/* Crosswalk markings near 2号位 / 小区北门 */}
            <g transform="translate(278, 198) rotate(-21)">
              {[-18, -10, -2, 6, 14].map((dy) => (
                <rect
                  key={dy}
                  x="-16"
                  y={dy}
                  width="32"
                  height="4.5"
                  rx="1"
                  fill="#e2e8f0"
                  opacity="0.75"
                />
              ))}
            </g>

            {/* Residential Entry Lane: 小区北门 -> 4号位 -> 5号位学校门口 */}
            <path
              d="M 295 215 L 385 445"
              stroke="#334155"
              strokeWidth="44"
              strokeLinecap="round"
            />
            <path
              d="M 295 215 L 385 445"
              stroke="#64748b"
              strokeWidth="1.5"
              strokeDasharray="6 6"
              opacity="0.6"
            />

            {/* Pedestrian safe corridor along 4号位 */}
            <path
              d="M 310 250 L 350 350"
              stroke="#a78bfa"
              strokeWidth="6"
              strokeLinecap="round"
              opacity="0.55"
            />

            {/* Road & Landmark Labels */}
            <text
              x="510"
              y="98"
              fill="#f8fafc"
              fontSize="16"
              fontWeight="700"
              transform="rotate(-21, 510, 98)"
            >
              商城路
            </text>
            <text
              x="28"
              y="222"
              fill="#94a3b8"
              fontSize="11"
              fontWeight="600"
              transform="rotate(-21, 28, 222)"
            >
              ← 公交站方向
            </text>

            {/* 浦东城管陆家嘴中队 */}
            <g transform="translate(445, 168)">
              <rect
                x="0"
                y="0"
                width="146"
                height="34"
                rx="6"
                fill="#0f172a"
                opacity="0.72"
                stroke="#475569"
              />
              <text x="10" y="15" fill="#cbd5e1" fontSize="10" fontWeight="600">
                ★ 浦东城管执法支队
              </text>
              <text x="20" y="28" fill="#94a3b8" fontSize="9.5">
                陆家嘴中队
              </text>
            </g>

            {/* 小区门口 Highlight Badge */}
            <g transform="translate(316, 184)">
              <rect
                x="0"
                y="0"
                width="82"
                height="24"
                rx="6"
                fill="#fef08a"
                opacity="0.92"
              />
              <text
                x="41"
                y="16"
                textAnchor="middle"
                fill="#1e293b"
                fontSize="12"
                fontWeight="800"
              >
                小区门口
              </text>
            </g>

            {/* 松山小区 Labels */}
            <text x="58" y="346" fill="#94a3b8" fontSize="11" fontWeight="600">
              松山小区 1178弄1号
            </text>
            <text x="120" y="422" fill="#94a3b8" fontSize="11" fontWeight="600">
              松山小区 1178弄7号
            </text>
            <text x="218" y="246" fill="#cbd5e1" fontSize="10">
              停车场出口
            </text>

            {/* 上海福山外国语小学（瑞华校区）Label & 学校门口 Badge */}
            <text
              x="538"
              y="286"
              textAnchor="middle"
              fill="#fbbf24"
              fontSize="12.5"
              fontWeight="800"
            >
              上海福山外国语小学
            </text>
            <text
              x="538"
              y="304"
              textAnchor="middle"
              fill="#fde68a"
              fontSize="11"
              fontWeight="600"
            >
              （瑞华校区）
            </text>
            <g transform="translate(476, 336)">
              <rect
                x="0"
                y="0"
                width="84"
                height="26"
                rx="6"
                fill="#86efac"
                opacity="0.95"
              />
              <text
                x="42"
                y="17"
                textAnchor="middle"
                fill="#064e3b"
                fontSize="12.5"
                fontWeight="800"
              >
                学校门口
              </text>
            </g>

            {/* Handover Flow Arrows (福娃护送接驳动线) */}
            {/* 1号位 -> 2号位 */}
            <path
              d="M 134 264 Q 192 238 242 214"
              fill="none"
              stroke="#FBBF24"
              strokeWidth="2.5"
              strokeDasharray="6 4"
              markerEnd="url(#flowArrow)"
            />
            {/* 3号位 -> 2号位 */}
            <path
              d="M 384 158 Q 338 176 290 194"
              fill="none"
              stroke="#FBBF24"
              strokeWidth="2.5"
              strokeDasharray="6 4"
              markerEnd="url(#flowArrow)"
            />
            {/* 2号位 -> 4号位 */}
            <path
              d="M 278 222 Q 294 246 306 262"
              fill="none"
              stroke="#FBBF24"
              strokeWidth="2.5"
              strokeDasharray="6 4"
              markerEnd="url(#flowArrow)"
            />
            {/* 4号位 -> 5号位校门口 */}
            <path
              d="M 336 292 Q 380 326 422 348"
              fill="none"
              stroke="#FBBF24"
              strokeWidth="2.5"
              strokeDasharray="6 4"
              markerEnd="url(#flowArrow)"
            />
            {/* 5号位对面弄堂 -> 5号位校门口 */}
            <path
              d="M 340 374 Q 382 370 420 362"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.2"
              strokeDasharray="5 4"
              markerEnd="url(#flowArrow)"
            />

            {/* Purple Canopy Icons at 1号位, 3号位, 4号位, 5号位 */}
            {[
              { x: 96, y: 298 },
              { x: 432, y: 124 },
              { x: 288, y: 292 },
              { x: 512, y: 378 },
            ].map((tent, i) => (
              <g key={i} transform={`translate(${tent.x}, ${tent.y})`} opacity="0.85">
                <polygon points="0,8 11,0 22,8" fill="#8b5cf6" stroke="#ddd6fe" strokeWidth="1" />
                <line x1="3" y1="8" x2="3" y2="15" stroke="#c4b5fd" strokeWidth="1.2" />
                <line x1="19" y1="8" x2="19" y2="15" stroke="#c4b5fd" strokeWidth="1.2" />
              </g>
            ))}

            {/* Interactive Station Pins */}
            {stations.map((st, idx) => {
              const coord = PIN_COORDS[st.id] ?? {
                x: 90 + (idx % 3) * 180,
                y: 90 + Math.floor(idx / 3) * 280,
                shortTag: st.code,
              };
              const isSelected = selectedStation?.id === st.id;
              const assignedIds = stationAssignMap.get(st.id) ?? [];
              const cntText =
                st.minCount !== st.requiredCount
                  ? `${st.minCount}~${st.requiredCount}人`
                  : `${st.requiredCount}人`;
              const assignedLabel =
                assignedIds.length > 0
                  ? assignedIds
                      .map((id) =>
                        activeDay?.leaderId === id ? `${id}号👑` : `${id}号`
                      )
                      .join('、')
                  : cntText;

              const topText = `${coord.shortTag} (${cntText})`;
              const estWidth = (str: string) =>
                [...str].reduce((acc, ch) => acc + (/[\u4e00-\u9fa5]/.test(ch) ? 10.5 : 6.5), 0);
              const pillW = Math.max(88, Math.ceil(Math.max(estWidth(topText), estWidth(assignedLabel))) + 20);

              return (
                <g
                  key={st.id}
                  transform={`translate(${coord.x}, ${coord.y})`}
                  onClick={() => setSelectedId(st.id)}
                  className="cursor-pointer"
                >
                  {/* Selection pulse ring */}
                  {isSelected && (
                    <circle
                      r="26"
                      fill="#a855f7"
                      opacity="0.28"
                      stroke="#facc15"
                      strokeWidth="2"
                    />
                  )}

                  {/* Main Pin Circle */}
                  <circle
                    r={isSelected ? '18' : '15'}
                    fill={isSelected ? '#7c3aed' : '#ea580c'}
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <text
                    y="4.5"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={st.code.length > 3 ? '9.5' : '11'}
                    fontWeight="800"
                  >
                    {st.code.replace('号位', '').replace('·校门口', '门').replace('·对面弄堂', '弄')}
                  </text>

                  {/* Station Code + Assigned Students Floating Tag */}
                  <g transform={`translate(${-pillW / 2}, ${coord.y > 330 ? 22 : -44})`}>
                    <rect
                      width={pillW}
                      height="32"
                      rx="8"
                      fill={isSelected ? '#fef08a' : '#ffffff'}
                      stroke={isSelected ? '#7c3aed' : '#cbd5e1'}
                      strokeWidth={isSelected ? '2' : '1'}
                    />
                    <text
                      x={pillW / 2}
                      y="13"
                      textAnchor="middle"
                      fill="#1e293b"
                      fontSize="10"
                      fontWeight="800"
                    >
                      {topText}
                    </text>
                    <text
                      x={pillW / 2}
                      y="26"
                      textAnchor="middle"
                      fill={assignedIds.length > 0 ? '#6d28d9' : '#64748b'}
                      fontSize="10"
                      fontWeight="700"
                    >
                      {assignedLabel}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Map Legend Bottom-Left */}
            <g transform="translate(14, 14)">
              <rect
                width="204"
                height="46"
                rx="8"
                fill="#0f172a"
                opacity="0.78"
                stroke="#334155"
              />
              <circle cx="16" cy="16" r="5" fill="#ea580c" stroke="#fff" strokeWidth="1.2" />
              <text x="27" y="20" fill="#e2e8f0" fontSize="10">
                点击圆点查看点位职责与执勤学号
              </text>
              <line
                x1="12"
                y1="34"
                x2="32"
                y2="34"
                stroke="#FBBF24"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
              <text x="38" y="38" fill="#fde68a" fontSize="10">
                福娃安全接驳动线（双闪→通道→入校）
              </text>
            </g>
          </svg>
        </div>

        {/* Right: Selected Station Detail & Handover Flow */}
        {selectedStation && (
          <div className="lg:col-span-5 space-y-3">
            <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/70 via-white to-orange-50/40 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-lg bg-violet-700 px-2.5 py-0.5 text-xs font-bold text-white">
                      {selectedStation.code}
                    </span>
                    <span className="rounded-lg bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800 tabular-nums">
                      标准 {selectedStation.requiredCount} 人
                      {selectedStation.minCount !== selectedStation.requiredCount
                        ? ` · 精简最低 ${selectedStation.minCount} 人`
                        : ''}
                    </span>
                    {selectedStation.leaderRecommended && (
                      <span className="inline-flex items-center gap-0.5 rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                        <Crown className="h-3 w-3" />
                        建议领队
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-sm sm:text-base font-bold text-stone-900">
                    {selectedStation.name}
                  </h3>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="rounded-xl bg-white border border-stone-200/80 p-2.5">
                  <div className="font-semibold text-stone-500">精确站位</div>
                  <div className="mt-0.5 text-stone-800 leading-relaxed">
                    {selectedStation.location}
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-violet-200/80 p-2.5">
                  <div className="font-semibold text-violet-700">官方护校职责</div>
                  <div className="mt-0.5 text-stone-900 font-medium leading-relaxed">
                    {selectedStation.responsibility}
                  </div>
                </div>

                {selectedStation.handoverTo && (
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-900">
                    <ArrowRight className="h-3.5 w-3.5 text-amber-600" />
                    接驳分工：{selectedStation.handoverTo}
                  </div>
                )}
              </div>

              {/* Assigned Parents for Selected Day */}
              {activeDay && (
                <div className="rounded-xl border border-stone-200 bg-white p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-700 flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-violet-600" />
                      {activeDay.label}（{getWeekdayCN(activeDay.date)}）本点位执勤家长
                    </span>
                    <span className="text-stone-400 tabular-nums">
                      {selectedAssignedIds.length}/{selectedStation.requiredCount}人
                    </span>
                  </div>
                  {selectedAssignedIds.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selectedAssignedIds.map((sid) => {
                        const stu = studentMap.get(sid);
                        const isLeader = activeDay.leaderId === sid;
                        return (
                          <span
                            key={sid}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${
                              isLeader
                                ? 'bg-violet-700 text-white'
                                : 'bg-violet-50 text-violet-900 border border-violet-200'
                            }`}
                          >
                            {isLeader && <Crown className="h-3 w-3" />}
                            {sid}号{stu?.name ? ` ${stu.name}` : ''}
                            {isLeader ? ' (领队)' : ''}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-stone-400">
                      当日尚未细化站位，点击上方「一键分配站位」即可自动填入领队及队员学号。
                    </p>
                  )}
                </div>
              )}

              {/* Optional Custom Site Photo */}
              {selectedStation.customPhotoUrl && (
                <div className="rounded-xl overflow-hidden border border-stone-200">
                  <img
                    src={selectedStation.customPhotoUrl}
                    alt={`${selectedStation.code} 实景参考图`}
                    className="w-full max-h-44 object-cover"
                  />
                </div>
              )}
            </div>

            {/* Quick Station Switch Pills */}
            <div className="flex flex-wrap gap-1.5">
              {stations.map((st) => {
                const active = st.id === selectedStation.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedId(st.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-violet-700 text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-violet-50 hover:text-violet-800'
                    }`}
                  >
                    {st.code}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
