// The activity editor stores China Standard Time (UTC+08:00), independent of device time zone.
const encoder = new TextEncoder()
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function singleLine(value) {
  if (typeof value !== 'string') throw new TypeError('日历主题和地点须为文字。')
  const safe = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim()
  if (!safe) throw new RangeError('请填写活动主题和地点。')
  return safe
}

function period({when,minutes}) {
  if (typeof when !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when))
    throw new RangeError('请使用武汉时间，格式为 YYYY-MM-DDTHH:mm。')
  const start = Date.parse(when + ':00+08:00')
  // Date.parse otherwise carries invalid dates such as February 30 into the next month.
  if (!Number.isFinite(start) || new Date(start + 8*3600000).toISOString().slice(0,16) !== when)
    throw new RangeError('活动日期或时间无效。')
  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440)
    throw new RangeError('每个时段须为 1 至 1440 分钟的整数。')
  const end = start + minutes * 60000
  if (start < Date.parse('0001-01-01T00:00:00Z') || end >= Date.parse('9999-12-31T23:59:59Z'))
    throw new RangeError('活动时间超出日历支持范围。')
  return {when,minutes,start,end}
}

// Parse once per consumer using Wuhan time. Never sort invalid input silently.
export function calendarSessions({when,minutes,extraSessions=[],reminderMinutes=30}) {
  if (!Array.isArray(extraSessions) || extraSessions.length>365)
    throw new RangeError('活动最多包含 366 个时段。')
  if (!Number.isInteger(reminderMinutes) || reminderMinutes<0 || reminderMinutes>525600)
    throw new RangeError('提醒提前量须为 0 至 525600 分钟的整数。')
  const sessions=[period({when,minutes})]
  for (const item of extraSessions) {
    if (!item || typeof item!=='object' || Array.isArray(item) || Object.keys(item).length!==2 ||
        !Object.hasOwn(item,'when') || !Object.hasOwn(item,'minutes'))
      throw new TypeError('每个后续时段只需填写开始时间和分钟数。')
    const next=period(item)
    if (next.start<sessions.at(-1).end)
      throw new RangeError('请按时间先后排列，时段不能重叠。')
    sessions.push(next)
  }
  return sessions
}

const stamp = ms => new Date(ms).toISOString().slice(0,19).replace(/[-:]/g,'') + 'Z'
const escapeText = text => text.replace(/[\\;,]/g, '\\$&')

// RFC 5545 §3.1. Continuation lines spend one octet on the leading space.
function fold(line) {
  let bytes = 0
  let result = ''
  for (const char of line) {
    const width = encoder.encode(char).length
    if (bytes + width > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += char
    bytes += width
  }
  return result
}

export function makeCalendar(event) {
  const {id} = event
  if (typeof id !== 'string' || !uuid.test(id)) throw new TypeError('请使用日历专用的 UUID。')
  const sessions=calendarSessions(event)
  const {reminderMinutes=30}=event
  const summary='SUMMARY:'+escapeText(singleLine(event.theme))
  const location='LOCATION:'+escapeText(singleLine(event.venue))
  const trigger=reminderMinutes===0?'PT0M':'-PT'+reminderMinutes+'M'
  const description=reminderMinutes===0?'活动现在开始。':'活动将在 '+reminderMinutes+' 分钟后开始。'
  const created=stamp(Date.now())
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//JiangAn//Workshop//ZH','CALSCALE:GREGORIAN']
  for (const [i,{start,end}] of sessions.entries()) {
    lines.push('BEGIN:VEVENT','UID:'+(i===0?id:id+'-'+(i+1)),'DTSTAMP:'+created,
      'DTSTART:'+stamp(start),'DTEND:'+stamp(end),summary,location,
      'BEGIN:VALARM','TRIGGER:'+trigger,'ACTION:DISPLAY',
      'DESCRIPTION:'+description,'END:VALARM','END:VEVENT')
  }
  lines.push('END:VCALENDAR','')
  return lines.map(fold).join('\r\n')
}
