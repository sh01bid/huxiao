export interface Student {
  id: number;
  active: boolean;
  note?: string;
  pastDutyCount: number;
  deferredPriority: boolean;
}

export interface Station {
  id: string;
  code: string;          // e.g., "1号位", "2号位", "5号位·校门口"
  name: string;          // 完整岗位名称
  requiredCount: number; // 官方标准人数（合计数 = 8人）
  minCount: number;      // 精简轮岗最低人数（合计数 = 7人）
  location: string;      // 准确地理位置（商城路 / 松山小区 / 瑞华校区）
  responsibility: string;// 官方职责原文
  handoverTo?: string;   // 接驳流向，如 "转交 2号位"
  leaderRecommended?: boolean;
  customPhotoUrl?: string; // 可选：家长自行上传的实景参考图
}

export interface DutyDay {
  id: string;
  date: string; // YYYY-MM-DD
  label: string; // e.g., "12月21号"
  studentIds: number[];
  leaderId: number | null;
  stationAssignments: Record<number, string>;
  checkedInIds: number[];
  vestReturnedIds: number[];
  photoPosted: boolean;
  note?: string;
}

export type ScheduleMode = 'fixed-7' | 'all-in' | 'custom';

export interface ScheduleRound {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
  mode: ScheduleMode;
  dailyTarget: number;
  days: DutyDay[];
  deferredIds: number[];
  status: 'active' | 'completed';
}

export interface SwapRequest {
  id: string;
  createdAt: string;
  type: 'swap' | 'move' | 'defer';
  fromStudentId: number;
  fromDate: string;
  toDate?: string;
  targetStudentId?: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface PreScheduleLeave {
  studentId: number;
  type: 'full-round' | 'dates';
  dates?: string[]; // YYYY-MM-DD dates the student cannot attend (when type === 'dates')
  reason?: string;  // optional short reason (e.g. 出差 / 开会, no personal names)
}

export interface AppSettings {
  classTitle: string;
  classShortName: string;
  schoolName: string;
  cohort: string;
  arrivalTime: string;
  dutyTimeRange: string;
  vestDescription: string;
  noticeFooter: string;
  leaderNote: string;
  graduationTargetRounds: number;
}

export interface AppState {
  schemaVersion: number;
  settings: AppSettings;
  students: Student[];
  stations: Station[];
  rounds: ScheduleRound[];
  activeRoundId: string;
  swapRequests: SwapRequest[];
  preScheduleLeaves?: PreScheduleLeave[];
}

export interface ValidationIssue {
  level: 'error' | 'warning' | 'info';
  code: 'duplicate' | 'understaffed' | 'below-standard' | 'missing-leader' | 'inactive-assigned' | 'unassigned';
  title: string;
  detail: string;
  studentIds?: number[];
  date?: string;
}

export interface ParsedWechatSchedule {
  title?: string;
  days: Array<{
    date: string;
    label: string;
    studentIds: number[];
    leaderId: number | null;
  }>;
  duplicates: Array<{ studentId: number; labels: string[] }>;
  missingActiveIds: number[];
  inactiveIds: number[];
  totalSlots: number;
  uniqueCount: number;
}
