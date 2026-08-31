import * as storage from '../storage.js'
import * as dateUtil from '../date.js'
import { topbar, bindNav, escapeHtml, toast } from '../ui.js'
import * as cloud from '../cloud-sync.js'

function compactDateLabel(isoDate, emptyLabel) {
  const s = String(isoDate || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return emptyLabel
  const y = +s.slice(0, 4)
  const mo = +s.slice(5, 7)
  const d = +s.slice(8, 10)
  if (y === new Date().getFullYear()) return mo + '/' + d
  return String(y).slice(-2) + '/' + mo + '/' + d
}

function emptyMed() {
  return { name: '', unit: 'ml', morning: '', noon: '', evening: '' }
}

export function renderRegimenForm(query = {}) {
  let state
  if (query.id) {
    const r = storage.getRegimens().find((x) => x.id === query.id)
    if (r) {
      state = {
        id: r.id,
        date: dateUtil.toPickerDate(r.effectiveAt),
        time: dateUtil.toPickerTime(r.effectiveAt),
        meds: (r.meds || []).map((m) => Object.assign(emptyMed(), m)),
        note: r.note || ''
      }
    }
  }
  if (!state) {
    state = {
      id: '',
      date: dateUtil.formatDate(new Date()),
      time: '08:00',
      meds: [
        { name: '丙戊酸钠', unit: 'ml', morning: '3', noon: '2', evening: '3' },
        { name: '布立西坦', unit: 'mg', morning: '12.5', noon: '', evening: '12.5' }
      ],
      note: ''
    }
  }

  function paint() {
    return `
      ${topbar(state.id ? '编辑调药' : '新增调药', { back: true, backHash: state.id ? '#/record?sub=regimens' : '#/' })}
      <div class="page" data-page="regimen-form">
        <div class="card">
          <div class="field-inline">
            <div class="field" style="flex:1;margin:0">
              <label>生效日期</label>
              <label class="dt-date">
                <span class="dt-date-text">${escapeHtml(compactDateLabel(state.date, '日期'))}</span>
                <input type="date" id="rg-date" value="${escapeHtml(state.date)}" />
              </label>
            </div>
            <div class="field" style="flex:1;margin:0">
              <label>时间</label>
              <input type="time" id="rg-time" value="${escapeHtml(state.time)}" />
            </div>
          </div>
        </div>
        ${state.meds.map((m, idx) => `
          <div class="card">
            <div class="row-between mb-8">
              <strong>药品 ${idx + 1}</strong>
              ${state.meds.length > 1 ? `<button type="button" class="btn sm danger" data-rm-med="${idx}">移除</button>` : ''}
            </div>
            <div class="field"><label>药名</label><input type="text" data-m="${idx}" data-f="name" value="${escapeHtml(m.name)}" /></div>
            <div class="field"><label>单位</label><input type="text" data-m="${idx}" data-f="unit" value="${escapeHtml(m.unit)}" placeholder="ml / mg" /></div>
            <div class="field-inline">
              <div class="field" style="flex:1;margin:0"><label>早</label><input type="text" data-m="${idx}" data-f="morning" value="${escapeHtml(m.morning)}" /></div>
              <div class="field" style="flex:1;margin:0"><label>中</label><input type="text" data-m="${idx}" data-f="noon" value="${escapeHtml(m.noon)}" /></div>
              <div class="field" style="flex:1;margin:0"><label>晚</label><input type="text" data-m="${idx}" data-f="evening" value="${escapeHtml(m.evening)}" /></div>
            </div>
          </div>
        `).join('')}
        <button type="button" class="btn secondary mb-8" id="add-med">+ 添加药品</button>
        <div class="card">
          <div class="field"><label>备注</label><textarea id="rg-note">${escapeHtml(state.note)}</textarea></div>
        </div>
        <button type="button" class="btn" id="save-rg">保存</button>
      </div>`
  }

  const html = paint()
  queueMicrotask(() => {
    const root = document.getElementById('app')
    const remount = () => { root.innerHTML = paint(); bind() }
    function read() {
      state.date = root.querySelector('#rg-date')?.value || state.date
      state.time = root.querySelector('#rg-time')?.value || state.time
      state.note = root.querySelector('#rg-note')?.value || ''
      root.querySelectorAll('[data-m]').forEach((el) => {
        const i = +el.dataset.m
        const f = el.dataset.f
        if (state.meds[i]) state.meds[i][f] = el.value
      })
    }
    function bind() {
      bindNav(root)
      const rgDate = root.querySelector('#rg-date')
      rgDate?.addEventListener('change', () => {
        const textEl = rgDate.closest('.dt-date') && rgDate.closest('.dt-date').querySelector('.dt-date-text')
        if (textEl) textEl.textContent = compactDateLabel(rgDate.value, '日期')
      })
      root.querySelector('#add-med')?.addEventListener('click', () => {
        read(); state.meds.push(emptyMed()); remount()
      })
      root.querySelectorAll('[data-rm-med]').forEach((btn) => {
        btn.addEventListener('click', () => {
          read(); state.meds.splice(+btn.dataset.rmMed, 1); remount()
        })
      })
      root.querySelector('#save-rg')?.addEventListener('click', () => {
        read()
        const meds = state.meds.filter((m) => (m.name || '').trim())
        if (!meds.length) { toast('请填写药品'); return }
        const effectiveAt = dateUtil.combineDateTime(state.date, state.time)
        const existing = state.id ? storage.getRegimens().find((x) => x.id === state.id) : null
        const regimen = {
          id: state.id || storage.uid('rg'),
          effectiveAt,
          meds: meds.map((m) => ({
            name: m.name.trim(),
            unit: m.unit || '',
            morning: m.morning,
            noon: m.noon,
            evening: m.evening,
            scheduleHint: [m.morning, m.noon, m.evening].map((x) => (x === '' || x == null ? '0' : x)).join('-')
          })),
          note: state.note || '',
          createdAt: existing?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
        storage.upsertRegimen(regimen)
        try { cloud.schedulePush() } catch (e) { /* ignore */ }
        toast('已保存')
        setTimeout(() => { location.hash = '#/' }, 350)
      })
    }
    bind()
  })
  return html
}
