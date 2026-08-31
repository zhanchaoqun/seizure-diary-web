import * as storage from '../storage.js'
import * as dateUtil from '../date.js'
import { PERIODS } from '../constants.js'
import { topbar, bindNav, escapeHtml, toast } from '../ui.js'
import * as cloud from '../cloud-sync.js'

function buildItemsFromRegimen(regimen) {
  const items = []
  if (!regimen || !regimen.meds) return items
  regimen.meds.forEach((m) => {
    PERIODS.forEach((p) => {
      const dose = m[p.key]
      if (dose === '' || dose == null) return
      items.push({
        id: storage.uid('dose'),
        period: p.key,
        name: m.name,
        dose: String(dose),
        unit: m.unit || '',
        takenAt: '',
        takenTimeOnly: '',
        taken: false
      })
    })
  })
  return items
}

function normalizeItems(items) {
  return (items || []).map((i) => Object.assign({}, i, {
    taken: !!(i.takenAt || i.taken),
    takenTimeOnly: i.takenTimeOnly || (i.takenAt ? dateUtil.toPickerTime(i.takenAt) : '')
  }))
}

export function renderMedsDaily(query = {}) {
  let date = query.date || storage.formatToday()
  let regimen = storage.getCurrentRegimen(date)
  let record = storage.getDailyDoses(date)
  let items = record && record.items && record.items.length
    ? normalizeItems(record.items)
    : buildItemsFromRegimen(regimen)

  function sectionsOf(list) {
    return PERIODS.map((p) => ({
      key: p.key,
      label: p.label,
      items: list.filter((i) => i.period === p.key)
    })).filter((s) => s.items.length)
  }

  function paint() {
    const sections = sectionsOf(items)
    return `
      ${topbar('每日用药', { back: true, backHash: '#/record?sub=meds' })}
      <div class="page" data-page="meds-daily">
        <div class="card">
          <div class="field">
            <label>日期</label>
            <input type="date" id="med-date" value="${escapeHtml(date)}" />
          </div>
          <p class="muted">${regimen ? '当前方案生效：' + escapeHtml((regimen.effectiveAt || '').slice(0, 16)) : '本日尚无生效调药方案，请先在「调药记录」添加'}</p>
        </div>
        ${sections.length ? sections.map((sec) => `
          <div class="card">
            <div class="card-title">${escapeHtml(sec.label)}</div>
            ${sec.items.map((it) => `
              <div class="checkbox-row">
                <input type="checkbox" data-toggle="${escapeHtml(it.id)}" ${it.taken ? 'checked' : ''} />
                <div style="flex:1">
                  <div><strong>${escapeHtml(it.name)}</strong> ${escapeHtml(it.dose)}${escapeHtml(it.unit)}</div>
                  ${it.taken ? `
                    <div class="field mt-8" style="margin-bottom:0">
                      <label>服用时间</label>
                      <input type="time" data-time="${escapeHtml(it.id)}" value="${escapeHtml(it.takenTimeOnly)}" />
                    </div>` : '<div class="muted">未服</div>'}
                </div>
              </div>
            `).join('')}
          </div>
        `).join('') : '<div class="card"><div class="empty">无剂量项</div></div>'}
        <button type="button" class="btn" id="save-meds">保存</button>
      </div>`
  }

  const html = paint()

  queueMicrotask(() => {
    const root = document.getElementById('app')
    const remount = () => {
      root.innerHTML = paint()
      bind()
    }
    function bind() {
      bindNav(root)
      root.querySelector('#med-date')?.addEventListener('change', (e) => {
        date = e.target.value
        regimen = storage.getCurrentRegimen(date)
        record = storage.getDailyDoses(date)
        items = record && record.items && record.items.length
          ? normalizeItems(record.items)
          : buildItemsFromRegimen(regimen)
        remount()
      })
      root.querySelectorAll('[data-toggle]').forEach((el) => {
        el.addEventListener('change', () => {
          const id = el.dataset.toggle
          items = items.map((i) => {
            if (i.id !== id) return i
            if (i.taken) return Object.assign({}, i, { taken: false, takenAt: '', takenTimeOnly: '' })
            const now = dateUtil.nowDateTime()
            return Object.assign({}, i, {
              taken: true,
              takenAt: now,
              takenTimeOnly: dateUtil.toPickerTime(now)
            })
          })
          remount()
        })
      })
      root.querySelectorAll('[data-time]').forEach((el) => {
        el.addEventListener('change', () => {
          const id = el.dataset.time
          const t = el.value
          items = items.map((i) => {
            if (i.id !== id) return i
            return Object.assign({}, i, { taken: true, takenAt: date + ' ' + t, takenTimeOnly: t })
          })
        })
      })
      root.querySelector('#save-meds')?.addEventListener('click', () => {
        storage.saveDailyDoses(date, {
          date,
          regimenId: regimen ? regimen.id : '',
          items,
          updatedAt: new Date().toISOString()
        })
        try { cloud.schedulePush() } catch (e) { /* ignore */ }
        toast('已保存')
      })
    }
    bind()
  })

  return html
}
