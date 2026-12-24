/* To-Do Focus Board - Configuration & Demo Data (Strict ES5) */
window.TODO_CONFIG = {
  TIMEZONE_OFFSET_HOURS: 8,
  REFRESH_TASKS_MS: 60000,
  API_TIMEOUT_MS: 12000,

  /* Auto night mode window in HKT minutes since midnight (22:30 - 06:30) */
  AUTO_NIGHT_START: 22 * 60 + 30,
  AUTO_NIGHT_END: 6 * 60 + 30,

  /* Daily memory safeguard reload time (HKT 04:00) */
  AUTO_RELOAD_HOUR: 4,
  AUTO_RELOAD_MINUTE: 0,

  /* Subtle anti burn-in pixel shift interval (15 min) */
  PIXEL_SHIFT_MS: 15 * 60 * 1000,

  /* Optional hardcoded defaults (can be overridden via Settings UI or #gasUrl=...&token=...) */
  DEFAULT_GAS_URL: '',
  DEFAULT_API_TOKEN: '',
  DEFAULT_LIST_ID: 'ALL',

  /* Verified 2026 & 2027 HK Gazetted Public Holidays from 1823 open data */
  HK_HOLIDAYS: {
    '2026-01-01': '一月一日',
    '2026-02-17': '農曆年初一',
    '2026-02-18': '農曆年初二',
    '2026-02-19': '農曆年初三',
    '2026-04-03': '耶穌受難節',
    '2026-04-04': '耶穌受難節翌日',
    '2026-04-06': '清明節翌日',
    '2026-04-07': '復活節星期一翌日',
    '2026-05-01': '勞動節',
    '2026-05-25': '佛誕翌日',
    '2026-06-19': '端午節',
    '2026-07-01': '香港特別行政區成立紀念日',
    '2026-09-26': '中秋節翌日',
    '2026-10-01': '國慶日',
    '2026-10-19': '重陽節翌日',
    '2026-12-25': '聖誕節',
    '2026-12-26': '聖誕節後第一個周日',

    '2027-01-01': '一月一日',
    '2027-02-06': '農曆年初一',
    '2027-02-08': '農曆年初三',
    '2027-02-09': '農曆年初四',
    '2027-03-26': '耶穌受難節',
    '2027-03-27': '耶穌受難節翌日',
    '2027-03-29': '復活節星期一',
    '2027-04-05': '清明節',
    '2027-05-01': '勞動節',
    '2027-05-13': '佛誕',
    '2027-06-09': '端午節',
    '2027-07-01': '香港特別行政區成立紀念日',
    '2027-09-16': '中秋節翌日',
    '2027-10-01': '國慶日',
    '2027-10-08': '重陽節',
    '2027-12-25': '聖誕節',
    '2027-12-27': '聖誕節後第一個周日'
  },

  DEMO_LISTS: [
    { id: 'demo-work', title: '工作' },
    { id: 'demo-home', title: '屋企' },
    { id: 'demo-personal', title: '個人' }
  ],

  /* Dynamic dueOffsetDays is expanded relative to current HKT date on load */
  DEMO_TASKS: [
    {
      id: 'd1',
      listId: 'demo-work',
      listTitle: '工作',
      title: '[P0] 提交季度報告及財務摘要',
      notes: '先核對 Q4 成本表，再匯出 PDF 寄畀團隊',
      dueOffsetDays: 0,
      status: 'needsAction',
      position: '00001'
    },
    {
      id: 'd1-s1',
      listId: 'demo-work',
      listTitle: '工作',
      parent: 'd1',
      title: '核對 Q4 支出明細',
      notes: '',
      status: 'completed',
      completedHoursAgo: 2,
      position: '00001a'
    },
    {
      id: 'd1-s2',
      listId: 'demo-work',
      listTitle: '工作',
      parent: 'd1',
      title: '更新封面圖表並匯出 PDF',
      notes: '',
      status: 'needsAction',
      position: '00001b'
    },
    {
      id: 'd2',
      listId: 'demo-home',
      listTitle: '屋企',
      title: '繳交管理費及水電煤賬單',
      notes: '自動轉賬失敗通知，今日內要補交',
      dueOffsetDays: -1,
      status: 'needsAction',
      position: '00002'
    },
    {
      id: 'd3',
      listId: 'demo-home',
      listTitle: '屋企',
      title: '[P1] 訂購下週家庭日常用品',
      notes: '濕紙巾、廚房紙、洗手液',
      dueOffsetDays: 1,
      status: 'needsAction',
      position: '00003'
    },
    {
      id: 'd4',
      listId: 'demo-work',
      listTitle: '工作',
      title: '準備下週例會簡報重點',
      notes: '整理 3 項風險與下月目標',
      dueOffsetDays: 2,
      status: 'needsAction',
      position: '00004'
    },
    {
      id: 'd5',
      listId: 'demo-personal',
      listTitle: '個人',
      title: '預約下週牙科檢查',
      notes: '',
      dueOffsetDays: 5,
      status: 'needsAction',
      position: '00005'
    },
    {
      id: 'd6',
      listId: 'demo-home',
      listTitle: '屋企',
      title: '整理書枱線材及備份硬碟',
      notes: '',
      dueOffsetDays: 6,
      status: 'needsAction',
      position: '00006'
    },
    {
      id: 'd7',
      listId: 'demo-personal',
      listTitle: '個人',
      title: '[P3] 研究旅行攝影腳架比較',
      notes: '睇輕便碳纖維款',
      dueOffsetDays: null,
      status: 'needsAction',
      position: '00007'
    },
    {
      id: 'd8',
      listId: 'demo-personal',
      listTitle: '個人',
      title: '續借圖書館預約書籍',
      notes: '',
      dueOffsetDays: 0,
      status: 'completed',
      completedHoursAgo: 1,
      position: '00008'
    },
    {
      id: 'd9',
      listId: 'demo-home',
      listTitle: '屋企',
      title: '清空客廳回收紙箱',
      notes: '',
      dueOffsetDays: 0,
      status: 'completed',
      completedHoursAgo: 3,
      position: '00009'
    }
  ]
};
