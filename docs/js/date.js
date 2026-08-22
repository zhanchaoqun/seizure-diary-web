export function pad(n) {
  return n.toString().padStart(2, '0')
}

export function formatDate(d) {
  if (!(d instanceof Date)) d = new Date(d)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatDateTime(d) {
  if (!(d instanceof Date)) d = new Date(d)
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function nowDateTime() {
  return formatDateTime(new Date())
}

export function parseDateTime(str) {
  if (!str) return null
  const s = str.replace('T', ' ').trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2}))?/)
  if (!m) return null
  const h = parseInt(m[4] || '0', 10)
  const min = parseInt(m[5] || '0', 10)
  return new Date(+m[1], +m[2] - 1, +m[3], h, min)
}

export function toPickerDate(str) {
  if (!str) return formatDate(new Date())
  return str.slice(0, 10)
}

export function toPickerTime(str) {
  if (!str || str.length < 16) {
    const n = new Date()
    return `${pad(n.getHours())}:${pad(n.getMinutes())}`
  }
  return str.slice(11, 16)
}

export function combineDateTime(dateStr, timeStr) {
  return `${dateStr} ${timeStr}`
}

export function hourOf(dateTimeStr) {
  const d = parseDateTime(dateTimeStr)
  return d ? d.getHours() : null
}

export function dateRange(startStr, endStr) {
  const out = []
  const cur = parseDateTime(startStr + ' 00:00')
  const end = parseDateTime(endStr + ' 00:00')
  if (!cur || !end) return out
  while (cur <= end) {
    out.push(formatDate(cur))
    cur.setDate(cur.getDate() + 1)
  }
  return out
}
