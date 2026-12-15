import { AppState, Station, Student } from '../types';

export const CURRENT_SCHEMA_VERSION = 7;
export const SUSPENDED_DEFAULT_IDS = new Set([27, 39]);
export const INACTIVE_DEFAULT_IDS = new Set([27, 39]);
export const LEAVE_ROUND1_IDS = new Set([11, 38]);
export const DEFERRED_ROUND1_IDS = [11, 38];

export const OFFICIAL_DOC_INFO = {
  docTitle: '2026学年家长晨间护校工作提示',
  issuer: '福山外国语小学家校联合会',
  campus: '上海福山外国语小学（瑞华校区）',
  date: '2026年8月',
  timeRange: '上午 7:40—8:15',
  standardHeadcount: 8,
  minHeadcount: 7,
  procedures: [
    '提前到校门口门卫/保安处签名签到，领取并穿着家长义工紫色背心。',
    '建议家长义工手部消毒，戴好口罩。',
    '按领队分工到 1号位—5号位 指定地点开展护校活动，结束后归还紫色背心并合影发家长群后即可离开。',
  ],
  requirements: [
    '能快速识别“双闪”的家长车辆，在距离松山小区门口 5—10 米处迎接学生下车，减少车辆停留时间。',
    '关注人行横道线的人流秩序，提醒注意出小区机动车，帮助学生安全过马路。',
    '引导入校学生走入小区内的人行通道，教育学生不奔跑、不推搡、有序进校，提醒送孩子的家长及时离开，避免门口拥堵。',
    '引导所有的非机动车将孩子送到小区门口，由义工家长护送进校。',
  ],
};

export function createDefaultStations(): Station[] {
  return [
    {
      id: 'pos-1',
      code: '1号位',
      name: '1号位 · 商城路西侧（近公交站）',
      requiredCount: 2,
      minCount: 2,
      location: '商城路 1178弄1号侧，距离松山小区门口 5—10 米（紫色遮阳棚/近公交站）',
      responsibility: '负责从“双闪”的家长车辆上，接小朋友下车并转交给 2号位。',
      handoverTo: '接下车 → 转交 2号位',
    },
    {
      id: 'pos-2',
      code: '2号位',
      name: '2号位 · 松山小区北门西侧',
      requiredCount: 1,
      minCount: 1,
      location: '松山小区北门/停车场出口西侧斑马线旁',
      responsibility: '负责提醒学生注意出小区的机动车，并将小朋友交给 4号位。',
      handoverTo: '护过出口 → 转交 4号位',
    },
    {
      id: 'pos-3',
      code: '3号位',
      name: '3号位 · 商城路东侧（城管中队门前）',
      requiredCount: 1,
      minCount: 1,
      location: '商城路东侧，浦东城管陆家嘴中队门前（紫色遮阳棚旁）',
      responsibility: '负责从“双闪”的家长车辆上，接小朋友下车并转交给 2号位。',
      handoverTo: '接下车 → 转交 2号位',
    },
    {
      id: 'pos-4',
      code: '4号位',
      name: '4号位 · 小区北门人行通道',
      requiredCount: 2,
      minCount: 1,
      location: '松山小区北门内紫色遮阳棚下人行通道入口',
      responsibility: '引导学生从小区人行通道进入，提醒学生注意安全，不奔跑、不推搡。',
      handoverTo: '引导通道 → 5号位',
    },
    {
      id: 'pos-5a',
      code: '5号位·校门口',
      name: '5号位（校门口）· 瑞华校区大门',
      requiredCount: 1,
      minCount: 1,
      location: '上海福山外国语小学（瑞华校区）学校大门口',
      responsibility: '帮助校门口的学生，提醒家长和非机动车送完后及时离开，避免拥堵；领队统筹站位并组织拍照发群。',
      handoverTo: '安全入校 + 领队统筹拍照',
      leaderRecommended: true,
    },
    {
      id: 'pos-5b',
      code: '5号位·对面弄堂',
      name: '5号位（对面弄堂）· 校门对面',
      requiredCount: 1,
      minCount: 1,
      location: '学校大门口对面弄堂口',
      responsibility: '提醒学生过路注意车辆，护送独自上学学生安全进入学校。',
      handoverTo: '护送独行学生安全过路',
    },
  ];
}

export function createDefaultStudents(): Student[] {
  const students: Student[] = [];
  for (let id = 1; id <= 44; id++) {
    const isSuspended = SUSPENDED_DEFAULT_IDS.has(id);
    const active = !INACTIVE_DEFAULT_IDS.has(id);
    const isLeave = LEAVE_ROUND1_IDS.has(id);
    const isDeferred = DEFERRED_ROUND1_IDS.includes(id);
    students.push({
      id,
      active,
      note: isSuspended
        ? '已休学'
        : !active
          ? '空号/未在编'
          : isLeave
            ? '本轮请假（下轮优先补班）'
            : isDeferred
              ? '暂未排入，下轮优先'
              : '',
      pastDutyCount: 0,
      deferredPriority: isDeferred,
    });
  }
  return students;
}

export const SAMPLE_WECHAT_1139 = `2023届第一学期四（18）家长义工晨间护校安排：（按照学生学号）
12月21号:
1（领队）、2、3、4、5、6、7、8
12月22号:
9（领队）、10、12、13、14、15、16、17
12月23号:
18（领队）、19、20、21、22、23、24、25
12月24号:
26（领队）、27、28、29、30、31、32、33、37

12月25号:
34（领队）、35、36、37、38、40、41、42、44`;

export const SAMPLE_WECHAT_1144 = `2023届第一学期四（18）家长义工晨间护校安排：（按照学生学号）
12月21号:
1（领队）、2、3、4、5、6、7、8
12月22号:
9（领队）、10、12、13、14、15、16、17
12月23号:
18（领队）、19、20、21、22、23、24、25
12月24号:
26（领队）、27、28、29、30、31、32、33、37

12月25号:
34（领队）、35、36、38、40、41、42、43、44`;

export const SAMPLE_WECHAT_1204 = `2023届第一学期四（18）家长义工晨间护校安排：（按照学生学号）
12月21号:
1（领队）、2、3、4、5、6、7、8
12月22号:
9（领队）、10、12、13、14、15、16、17
12月23号:
18（领队）、19、20、21、22、23、24、25
12月24号:
26（领队）、28、29、30、31、32、33、37

12月25号:
34（领队）、35、36、40、41、42、43、44`;

export function createDefaultState(): AppState {
  const stations = createDefaultStations();
  const students = createDefaultStudents();

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: {
      classTitle: '2023届第一学期四（18）家长义工晨间护校安排',
      classShortName: '四（18）班',
      schoolName: '上海福山外国语小学（瑞华校区）',
      cohort: '2023届',
      arrivalTime: '早上7:40左右',
      dutyTimeRange: '上午 7:40—8:15',
      vestDescription: '家长义工紫色背心',
      noticeFooter:
        '以上为执勤的时间安排，请家长仔细对照孩子学号于当日早上7:40左右到校（护校时间7:40—8:15），先至校门口保安处签名（签到）并领取家长义工紫色背心，并于结束后归还，并拍照。谢谢，辛苦大家了[抱拳][玫瑰][玫瑰][玫瑰]',
      leaderNote: '（注：请首位学号作为领队，对照1~5号位示意图安排站位和组织拍照发至家长群，感谢🙏）',
      graduationTargetRounds: 6,
    },
    students,
    stations,
    activeRoundId: 'round-1',
    rounds: [
      {
        id: 'round-1',
        name: '第1轮 · 12月21日-25日（12:04发布版）',
        version: 3,
        updatedAt: '2026-12-15T12:04:00+08:00',
        mode: 'custom',
        dailyTarget: 8,
        status: 'active',
        deferredIds: [...DEFERRED_ROUND1_IDS],
        days: [
          {
            id: '2026-12-21',
            date: '2026-12-21',
            label: '12月21号',
            studentIds: [1, 2, 3, 4, 5, 6, 7, 8],
            leaderId: 1,
            stationAssignments: {},
            checkedInIds: [],
            vestReturnedIds: [],
            photoPosted: false,
          },
          {
            id: '2026-12-22',
            date: '2026-12-22',
            label: '12月22号',
            studentIds: [9, 10, 12, 13, 14, 15, 16, 17],
            leaderId: 9,
            stationAssignments: {},
            checkedInIds: [],
            vestReturnedIds: [],
            photoPosted: false,
          },
          {
            id: '2026-12-23',
            date: '2026-12-23',
            label: '12月23号',
            studentIds: [18, 19, 20, 21, 22, 23, 24, 25],
            leaderId: 18,
            stationAssignments: {},
            checkedInIds: [],
            vestReturnedIds: [],
            photoPosted: false,
          },
          {
            id: '2026-12-24',
            date: '2026-12-24',
            label: '12月24号',
            studentIds: [26, 28, 29, 30, 31, 32, 33, 37],
            leaderId: 26,
            stationAssignments: {},
            checkedInIds: [],
            vestReturnedIds: [],
            photoPosted: false,
          },
          {
            id: '2026-12-25',
            date: '2026-12-25',
            label: '12月25号',
            studentIds: [34, 35, 36, 40, 41, 42, 43, 44],
            leaderId: 34,
            stationAssignments: {},
            checkedInIds: [],
            vestReturnedIds: [],
            photoPosted: false,
          },
        ],
      },
    ],
    swapRequests: [],
    preScheduleLeaves: DEFERRED_ROUND1_IDS.map((studentId) => ({
      studentId,
      type: 'full-round',
      reason: '本轮请假',
    })),
  };
}
