import { AppSettings, ScheduleRound, Station } from '../types';
import { getMinRequiredDaily, getStandardDaily, getWeekdayCN } from './scheduler';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function renderSchedulePosterDataUrl(
  settings: AppSettings,
  round: ScheduleRound,
  stations: Station[]
): string {
  const width = 760;
  const padding = 32;
  const cardWidth = width - padding * 2;
  const minRequired = getMinRequiredDaily(stations);
  const standardDaily = getStandardDaily(stations);

  // Measure height dynamically first
  const headerHeight = 184;
  const dayCardHeights = round.days.map((d) => {
    const rows = Math.max(1, Math.ceil(d.studentIds.length / 8));
    return 72 + rows * 44;
  });
  const totalDayHeight = dayCardHeights.reduce((sum, h) => sum + h + 14, 0);
  const deferredHeight = round.deferredIds.length > 0 ? 84 : 0;
  const footerHeight = 264;
  const height = headerHeight + 24 + totalDayHeight + deferredHeight + footerHeight + 28;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  const fontStack = '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", system-ui, sans-serif';

  // Background
  ctx.fillStyle = '#FBF9F5';
  ctx.fillRect(0, 0, width, height);

  // Top Header Gradient Banner (Purple volunteer vest x morning sunrise amber)
  const grad = ctx.createLinearGradient(0, 0, width, headerHeight);
  grad.addColorStop(0, '#5B21B6');
  grad.addColorStop(0.55, '#7C3AED');
  grad.addColorStop(1, '#EA580C');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerHeight);

  // Subtle decorative circles
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.arc(width - 60, 36, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - 150, 150, 50, 0, Math.PI * 2);
  ctx.fill();

  // Header Badge
  const badgeLabel = `${settings.schoolName} · 紫色背心 · v${round.version}`;
  ctx.font = `600 13px ${fontStack}`;
  const badgeWidth = Math.min(cardWidth, ctx.measureText(badgeLabel).width + 28);
  roundRect(ctx, padding, 24, badgeWidth, 28, 14);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(badgeLabel, padding + 14, 43);

  // Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 24px ${fontStack}`;
  const titleLines = wrapText(ctx, settings.classTitle, cardWidth - 20);
  titleLines.slice(0, 2).forEach((l, idx) => {
    ctx.fillText(l, padding, 86 + idx * 32);
  });

  // Subtitle stats bar
  const subY = titleLines.length > 1 ? 152 : 132;
  ctx.fillStyle = 'rgba(255, 247, 237, 0.96)';
  ctx.font = `500 14px ${fontStack}`;
  const assignedTotal = new Set(round.days.flatMap((d) => d.studentIds)).size;
  ctx.fillText(
    `护校时间：${settings.dutyTimeRange}   |   1~5号位（标准${standardDaily}人 / 最低${minRequired}人）   |   本轮${assignedTotal}人`,
    padding,
    subY
  );

  let y = headerHeight + 22;

  // Day cards
  round.days.forEach((day, idx) => {
    const h = dayCardHeights[idx];
    const ok = day.studentIds.length >= minRequired;

    // Card background
    roundRect(ctx, padding, y, cardWidth, h, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = ok ? '#E7E0D5' : '#FCA5A5';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Left accent bar
    roundRect(ctx, padding, y + 14, 5, h - 28, 3);
    ctx.fillStyle = ok ? '#7C3AED' : '#DC2626';
    ctx.fill();

    // Date label & weekday
    const wd = getWeekdayCN(day.date);
    ctx.fillStyle = '#1C1917';
    ctx.font = `700 18px ${fontStack}`;
    ctx.fillText(`${day.label}`, padding + 20, y + 34);

    const dateW = ctx.measureText(day.label).width;
    roundRect(ctx, padding + 28 + dateW, y + 16, 48, 24, 8);
    ctx.fillStyle = '#F5F3FF';
    ctx.fill();
    ctx.fillStyle = '#6D28D9';
    ctx.font = `600 12px ${fontStack}`;
    ctx.fillText(wd, padding + 40 + dateW, y + 32);

    // Headcount pill
    const full = day.studentIds.length >= standardDaily;
    const badgeText = `${day.studentIds.length}人${
      full ? ' · 满编达标' : ok ? ' · 6点位达标' : ' · 需补员'
    }`;
    ctx.font = `600 12px ${fontStack}`;
    const bw = ctx.measureText(badgeText).width + 20;
    roundRect(ctx, width - padding - bw - 16, y + 16, bw, 24, 12);
    ctx.fillStyle = full ? '#ECFDF5' : ok ? '#F0FDFA' : '#FEF2F2';
    ctx.fill();
    ctx.fillStyle = full ? '#15803D' : ok ? '#0F766E' : '#DC2626';
    ctx.fillText(badgeText, width - padding - bw - 6, y + 32);

    // Student chips
    let chipX = padding + 20;
    let chipY = y + 54;
    const chipGap = 8;
    const maxChipRight = width - padding - 16;

    day.studentIds.forEach((sid) => {
      const isLeader = day.leaderId === sid;
      const chipText = isLeader ? `${sid} 领队` : `${sid}号`;
      ctx.font = `${isLeader ? '700' : '600'} 14px ${fontStack}`;
      const cw = Math.max(isLeader ? 86 : 62, ctx.measureText(chipText).width + 24);

      if (chipX + cw > maxChipRight) {
        chipX = padding + 20;
        chipY += 42;
      }

      roundRect(ctx, chipX, chipY, cw, 34, 10);
      ctx.fillStyle = isLeader ? '#6D28D9' : '#F5F2EC';
      ctx.fill();
      if (!isLeader) {
        ctx.strokeStyle = '#E5DFD5';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.fillStyle = isLeader ? '#FFFFFF' : '#292524';
      const tw = ctx.measureText(chipText).width;
      ctx.fillText(chipText, chipX + (cw - tw) / 2, chipY + 22);

      chipX += cw + chipGap;
    });

    y += h + 14;
  });

  // Deferred section if any
  if (round.deferredIds.length > 0) {
    roundRect(ctx, padding, y, cardWidth, 68, 14);
    ctx.fillStyle = '#FFFBEB';
    ctx.fill();
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#92400E';
    ctx.font = `700 14px ${fontStack}`;
    ctx.fillText(`本轮轮空 / 延后学号（共 ${round.deferredIds.length} 人，下轮优先安排）：`, padding + 18, y + 27);
    ctx.fillStyle = '#78350F';
    ctx.font = `600 15px ${fontStack}`;
    ctx.fillText(round.deferredIds.map((id) => `${id}号`).join('、'), padding + 18, y + 52);
    y += 82;
  }

  // Footer Notice Box
  roundRect(ctx, padding, y, cardWidth, footerHeight - 10, 16);
  ctx.fillStyle = '#1E1B4B';
  ctx.fill();

  ctx.fillStyle = '#DDD6FE';
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillText(
    `${settings.schoolName} 晨间护校要点（${settings.dutyTimeRange} · 紫色背心）`,
    padding + 20,
    y + 32
  );

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `400 13px ${fontStack}`;
  const checklist = [
    `1. 提前至校门口门卫/保安处签名签到并领取穿着「家长义工紫色背心」，建议手部消毒、戴好口罩。`,
    `2. 1~5号位分工：1号位(2人·商城路西双闪接车/近公交站) → 2号位(1人·小区出口) ← 3号位(1人·城管中队前双闪接车)；2号位 → 4号位(1~2人·小区人行通道) → 5号位(校门口1人 + 对面弄堂1人)。`,
    `3. 首位学号任领队，负责安排站位与组织合影发家长群；结束后归还紫色背心即可离开。`,
  ];
  let fy = y + 58;
  checklist.forEach((line) => {
    const wrapped = wrapText(ctx, line, cardWidth - 40);
    wrapped.forEach((wl) => {
      ctx.fillText(wl, padding + 20, fy);
      fy += 21;
    });
    fy += 5;
  });

  // Bottom signature
  ctx.fillStyle = '#A5B4FC';
  ctx.font = `500 12px ${fontStack}`;
  ctx.fillText(
    `${settings.classShortName} 晨间护校排班助手 · 以此版本（v${round.version}）为准 · 依据福山外小家校联合会护校提示`,
    padding + 20,
    y + footerHeight - 26
  );

  return canvas.toDataURL('image/png');
}
