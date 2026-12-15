import { ParsedWechatSchedule, Student } from '../types';

const DATE_LINE_RE =
  /^\s*(?:(\d{4})[-/.年])?\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})\s*(?:号|日)?(?:[（(][^）)]*[）)])?\s*[:：]?\s*(.*)$/;

export function parseWechatScheduleText(
  rawText: string,
  students: Student[],
  defaultYear = 2026
): ParsedWechatSchedule {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  let title: string | undefined;

  const days: ParsedWechatSchedule['days'] = [];
  let currentDay: ParsedWechatSchedule['days'][number] | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Stop parsing when hitting footer notice lines
    if (
      line.startsWith('以上为') ||
      line.startsWith('（注') ||
      line.startsWith('(注') ||
      line.startsWith('⬆️') ||
      line.startsWith('大家看看')
    ) {
      break;
    }

    const dateMatch = line.match(DATE_LINE_RE);
    if (dateMatch) {
      const year = dateMatch[1] ? Number(dateMatch[1]) : defaultYear;
      const month = Number(dateMatch[2]);
      const dayNum = Number(dateMatch[3]);
      if (month >= 1 && month <= 12 && dayNum >= 1 && dayNum <= 31) {
        const date = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        const label = `${month}月${dayNum}号`;
        currentDay = { date, label, studentIds: [], leaderId: null };
        days.push(currentDay);

        const trailing = dateMatch[4]?.trim();
        if (trailing) {
          extractStudentsIntoDay(trailing, currentDay);
        }
        continue;
      }
    }

    if (!currentDay && !title && (line.includes('护校') || line.includes('义工') || line.includes('安排'))) {
      title = line.replace(/[：:]\s*（按照学生学号）\s*$/, '').replace(/[：:]\s*$/, '').trim();
      continue;
    }

    if (currentDay) {
      extractStudentsIntoDay(line, currentDay);
    }
  }

  for (const d of days) {
    if (d.leaderId === null && d.studentIds.length > 0) {
      d.leaderId = d.studentIds[0];
    }
  }

  // Audit duplicates, missing active IDs, inactive IDs
  const occurrences = new Map<number, string[]>();
  let totalSlots = 0;
  for (const d of days) {
    for (const sid of d.studentIds) {
      totalSlots++;
      const list = occurrences.get(sid) ?? [];
      list.push(d.label);
      occurrences.set(sid, list);
    }
  }

  const duplicates: ParsedWechatSchedule['duplicates'] = [];
  for (const [studentId, labels] of occurrences.entries()) {
    if (labels.length > 1) {
      duplicates.push({ studentId, labels });
    }
  }

  const activeSet = new Set(students.filter((s) => s.active).map((s) => s.id));
  const missingActiveIds = [...activeSet]
    .filter((id) => !occurrences.has(id))
    .sort((a, b) => a - b);

  const inactiveIds = [...occurrences.keys()]
    .filter((id) => !activeSet.has(id))
    .sort((a, b) => a - b);

  return {
    title,
    days,
    duplicates,
    missingActiveIds,
    inactiveIds,
    totalSlots,
    uniqueCount: occurrences.size,
  };
}

function extractStudentsIntoDay(
  text: string,
  day: ParsedWechatSchedule['days'][number]
): void {
  // Match numbers optionally followed by (领队) or （领队）
  const tokenRe = /(\d{1,3})\s*(?:[（(]\s*领队\s*[）)])?/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(text)) !== null) {
    const id = Number(match[1]);
    if (id >= 1 && id <= 120) {
      day.studentIds.push(id);
      if (match[0].includes('领队')) {
        day.leaderId = id;
      }
    }
  }
}
