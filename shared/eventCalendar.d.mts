export type CalendarSession = {
  /** 武汉时间 YYYY-MM-DDTHH:mm */
  when: string
  /** 1 至 1440 分钟，允许跨午夜。 */
  minutes: number
}

export type CalendarSchedule = CalendarSession & {
  /** 按时间排列的后续时段，最多 365 段，不包含首段。 */
  extraSessions?: CalendarSession[]
  /** 所有时段的提前提醒分钟数，默认 30，0 表示开场时。 */
  reminderMinutes?: number
}

export type CalendarDetails = CalendarSchedule & {
  theme: string
  venue: string
}

/** 校验整个日程，返回各段起止时间的 Unix 毫秒值。 */
export function calendarSessions(schedule: CalendarSchedule): (CalendarSession & {start:number,end:number})[]

/** id 为此日历的专用 UUID，勿传报名票号。 */
export function makeCalendar(event: CalendarDetails & {id: string}): string
