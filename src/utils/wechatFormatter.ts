import { AppSettings, DutyDay, ScheduleRound, Station } from '../types';
import { getMinRequiredDaily, getStandardDaily, getWeekdayCN } from './scheduler';

export interface FormatNoticeOptions {
  includeWeekday: boolean;
  includeVersionBanner: boolean;
  includeDeferredNote: boolean;
  includeStationsGuide: boolean;
  shareUrl?: string;
}

export function formatDayStudentsLine(day: DutyDay): string {
  return day.studentIds
    .map((id) => (day.leaderId === id ? `${id}（领队）` : String(id)))
    .join('、');
}

export function formatWechatNotice(
  settings: AppSettings,
  round: ScheduleRound,
  stations: Station[],
  options: FormatNoticeOptions
): string {
  const lines: string[] = [];

  lines.push(`${settings.classTitle}：（按照学生学号）`);

  for (const day of round.days) {
    const weekday = options.includeWeekday ? `（${getWeekdayCN(day.date)}）` : '';
    lines.push(`${day.label}${weekday}:`);
    lines.push(formatDayStudentsLine(day) || '（暂未安排）');
  }

  lines.push('');

  if (options.includeDeferredNote && round.deferredIds.length > 0) {
    lines.push(
      `📌 本轮轮空/延后学号（下轮优先安排）：${round.deferredIds.join('、')}`
    );
    lines.push('');
  }

  if (options.includeStationsGuide && stations.length > 0) {
    const stdTotal = getStandardDaily(stations);
    const minTotal = getMinRequiredDaily(stations);
    const stationDesc = stations
      .map((st) => {
        const cntLabel =
          st.minCount !== st.requiredCount
            ? `${st.minCount}~${st.requiredCount}人`
            : `${st.requiredCount}人`;
        return `${st.code}(${cntLabel})`;
      })
      .join('、');
    lines.push(
      `📍 ${settings.schoolName}站位参考（${stations.length}个点位，标准${stdTotal}人/最低${minTotal}人，穿紫色背心）：${stationDesc}`
    );
    lines.push('');
  }

  lines.push(settings.noticeFooter);
  lines.push(settings.leaderNote);

  if (options.includeVersionBanner) {
    const updated = new Date(round.updatedAt);
    const timeLabel = Number.isNaN(updated.getTime())
      ? ''
      : ` · ${String(updated.getMonth() + 1).padStart(2, '0')}-${String(updated.getDate()).padStart(2, '0')} ${String(updated.getHours()).padStart(2, '0')}:${String(updated.getMinutes()).padStart(2, '0')}更新`;
    lines.push('');
    lines.push(`⬆️以这个为准（v${round.version}${timeLabel}）`);
    lines.push('大家看看有需要调整的可在群内自行调换，辛苦各位家长们为福娃们早校保驾护航[呲牙][抱拳][抱拳][抱拳]');
  }

  if (options.shareUrl) {
    lines.push('');
    lines.push(`🔗 在线查排班/岗位指引：${options.shareUrl}`);
  }

  return lines.join('\n');
}

export function formatSwapWechatMessage(params: {
  type: 'swap' | 'move' | 'defer';
  fromStudentId: number;
  fromLabel: string;
  toLabel?: string;
  targetStudentId?: number;
  reason?: string;
}): string {
  const { type, fromStudentId, fromLabel, toLabel, targetStudentId, reason } = params;
  const reasonSuffix = reason?.trim() ? `（原因：${reason.trim()}）` : '';

  if (type === 'swap' && targetStudentId && toLabel) {
    return `@家委 您好，${fromStudentId}号家长（原定${fromLabel}）已与${targetStudentId}号家长（原定${toLabel}）协商好互换护校时间${reasonSuffix}，辛苦更新一下排班，谢谢[抱拳]`;
  }
  if (type === 'move' && toLabel) {
    return `各位家长好，我是${fromStudentId}号家长，原定${fromLabel}晨间护校时间不太方便${reasonSuffix}，请问有${toLabel}执勤的家长方便和我调换一下吗？非常感谢[抱拳][玫瑰]`;
  }
  return `@家委 您好，我是${fromStudentId}号家长，原定${fromLabel}晨间护校因故无法参加${reasonSuffix}，申请延后到下一轮优先补班，辛苦家委记录一下，非常感谢[抱拳]`;
}
