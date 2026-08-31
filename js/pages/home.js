import * as storage from '../storage.js'
import * as reports from '../reports.js'
import * as dateUtil from '../date.js'
import { PERIODS } from '../constants.js'
import { topbar, bindNav, escapeHtml, patientCardHtml } from '../ui.js'
import * as cloud from '../cloud-sync.js'
import { getConfigStatus } from '../config.js'

function doseItemsForToday(date, regimen, record) {
  if (record?.items?.length) return record.items.map((item) => Object.assign({}, item))
  const items = []
  ;(regimen?.meds || []).forEach((med) => {
    PERIODS.forEach((period) => {
      const dose = med[period.key]
      if (dose === '' || dose == null) return
      items.push({
        id: storage.uid('dose'),
        period: period.key,
        name: med.name,
        dose: String(dose),
        unit: med.unit || '',
        taken: false,
        takenAt: '',
        takenTimeOnly: ''
      })
    })
  })
  return items
}

export function renderHome() {
  const settings = storage.getSettings()
  const todayFlag = reports.hasSeizureToday()
  const allClusters = storage.getClusters()
  const regimens = storage.getRegimens()
  const today = storage.formatToday()
  const todayClusters = allClusters.filter((c) => (c.startTime || '').slice(0, 10) === today)
  const stats = {
    clusters: allClusters.length,
    seizures: allClusters.reduce((sum, c) => sum + reports.clusterTotalCount(c), 0),
    regimens: regimens.length
  }
  const recent = allClusters.slice(0, 3).map((c) => {
    const typeTags = []
    const seen = {}
    ;(c.seizures || []).forEach((s) => {
      if (!seen[s.type]) { seen[s.type] = 1; typeTags.push(s.type) }
    })
    const total = reports.clusterTotalCount(c)
    const scene = c.context?.sceneOther || c.context?.scene || '未填情境'
    return {
      id: c.id,
      startTime: c.startTime,
      total,
      typeTags,
      scene
    }
  })
  const latest = regimens[0] || null
  const currentMeds = latest ? (latest.meds || []).filter((m) => m && m.name) : []
  const regimen = storage.getCurrentRegimen(today)
  let doseItems = doseItemsForToday(today, regimen, storage.getDailyDoses(today))
  const takenCount = doseItems.filter((item) => item.taken || item.takenAt).length
  let sleep = Object.assign(
    { date: today, bedtime: '', wakeTime: '', naps: [] },
    storage.getDailySleep(today) || {}
  )
  const cloudStatus = getConfigStatus()
  const session = cloud.getSessionSummary()
  const loggedIn = !!(session.userId && cloudStatus.configured)
  const showCloudHint = cloudStatus.configured && !loggedIn

  const html = `
    ${topbar('发作记录')}
    <div class="page" data-page="home">
      <div class="card diary-header">
        ${patientCardHtml(settings, { hasSeizureToday: todayFlag })}
        <div class="diary-subtitle">${escapeHtml(settings.patientName || '芽宝')}的日记</div>
        <div class="muted">家庭照护 · 发作串次记录</div>
        <div class="home-stats">
          <div><strong>${stats.clusters}</strong><span>串次</span></div>
          <div><strong>${stats.seizures}</strong><span>总次数</span></div>
          <div><strong>${stats.regimens}</strong><span>调药</span></div>
        </div>
      </div>
      ${showCloudHint ? `<p class="muted mb-8 cloud-hint" data-nav="#/mine">未登录云端，点此到「我的」开启家人同步</p>` : ''}

      <div class="card">
        <div class="card-title">快捷记录</div>
        <div class="quick-grid">
          <button type="button" class="quick-item" data-nav="#/cluster-form">
            <span class="quick-icon">⚡</span>
            <span class="quick-label">发作串次</span>
          </button>
          <button type="button" class="quick-item" data-nav="#/regimen-form">
            <span class="quick-icon">▣</span>
            <span class="quick-label">调药记录</span>
          </button>
          <button type="button" class="quick-item" data-nav="#/other-form">
            <span class="quick-icon">📝</span>
            <span class="quick-label">其他</span>
          </button>
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">用药</div>
          <span class="muted">已服 ${takenCount}/${doseItems.length}</span>
        </div>
        <div class="dose-periods">
          ${PERIODS.map((period) => {
            const periodItems = doseItems.filter((item) => item.period === period.key)
            const checked = periodItems.length > 0 && periodItems.every((item) => item.taken || item.takenAt)
            return `<button type="button" class="dose-period ${checked ? 'active' : ''}" data-dose-period="${period.key}" ${periodItems.length ? '' : 'disabled'}>
              <span>${period.label}</span><i aria-hidden="true"></i>
            </button>`
          }).join('')}
        </div>
        ${doseItems.length ? '<p class="fab-hint">点早 / 中 / 晚即可记录或取消本时段全部药物</p>' : '<p class="fab-hint">暂无今日剂量，请先添加调药记录</p>'}
      </div>

      <div class="card">
        <div class="card-title">睡眠记录</div>
        <div class="sleep-row">
          <label>昨晚入睡</label><input type="time" id="sleep-bedtime" value="${escapeHtml(sleep.bedtime)}" />
          <label>今早起床</label><input type="time" id="sleep-wake" value="${escapeHtml(sleep.wakeTime)}" />
        </div>
        <div class="sleep-nap-head"><span>白天小睡</span><button type="button" class="nap-add" id="add-nap">＋</button></div>
        <div id="nap-list">
          ${(sleep.naps || []).map((nap, index) => `
            <div class="nap-row">
              <input type="time" data-nap-start="${index}" value="${escapeHtml(nap.start || '')}" aria-label="小睡开始" />
              <span>至</span>
              <input type="time" data-nap-end="${index}" value="${escapeHtml(nap.end || '')}" aria-label="小睡结束" />
              <button type="button" data-remove-nap="${index}" aria-label="删除小睡">×</button>
            </div>
          `).join('') || '<p class="muted">点击 ＋ 添加小睡</p>'}
        </div>
      </div>

      <div class="card today-card">
        <div class="card-title">今日</div>
        <div class="section-head">
          <strong>发作</strong>
          <span>${todayClusters.length} 串 · ${todayClusters.reduce((sum, c) => sum + reports.clusterTotalCount(c), 0)} 次</span>
        </div>
        ${todayClusters.length ? '' : '<div class="muted">今日暂无发作</div>'}
      </div>

      <div class="card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">最近串次</div>
          <button type="button" class="section-link" data-nav="#/record?sub=clusters">全部</button>
        </div>
        ${recent.length ? recent.map((r) => `
          <div class="list-row" data-nav="#/cluster-form?id=${encodeURIComponent(r.id)}">
            <div>
              <div class="list-title">${escapeHtml(r.startTime)} ${r.typeTags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>
              <div class="list-sub">共 ${r.total} 次 · ${escapeHtml(r.scene)}</div>
            </div>
          </div>
        `).join('') : '<div class="muted">暂无记录</div>'}
      </div>

      <div class="card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">当前用药</div>
          <button type="button" class="section-link" data-nav="#/record?sub=regimens">查看全部</button>
        </div>
        ${currentMeds.length ? currentMeds.map((m) => `
          <div class="list-row">
            <div class="list-title">${escapeHtml(m.name)}</div>
            <div class="list-sub">${escapeHtml(reports.formatMedDose(m))}</div>
          </div>
        `).join('') : '<div class="muted">暂无，可在调药记录中添加</div>'}
      </div>
    </div>`
  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
    const saveSleep = () => {
      storage.saveDailySleep(today, Object.assign({}, sleep, {
        date: today,
        updatedAt: new Date().toISOString()
      }))
    }
    root.querySelectorAll('[data-dose-period]').forEach((button) => {
      button.addEventListener('click', () => {
        const period = button.dataset.dosePeriod
        const periodItems = doseItems.filter((item) => item.period === period)
        const markTaken = !periodItems.every((item) => item.taken || item.takenAt)
        const now = dateUtil.nowDateTime()
        doseItems = doseItems.map((item) => item.period !== period ? item : Object.assign({}, item, {
          taken: markTaken,
          takenAt: markTaken ? now : '',
          takenTimeOnly: markTaken ? now.slice(11, 16) : ''
        }))
        storage.saveDailyDoses(today, {
          date: today,
          regimenId: regimen?.id || '',
          items: doseItems,
          updatedAt: new Date().toISOString()
        })
        try { cloud.schedulePush() } catch (e) { /* local-first */ }
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    })
    root.querySelector('#sleep-bedtime')?.addEventListener('change', (event) => {
      sleep.bedtime = event.target.value
      saveSleep()
    })
    root.querySelector('#sleep-wake')?.addEventListener('change', (event) => {
      sleep.wakeTime = event.target.value
      saveSleep()
    })
    root.querySelectorAll('[data-nap-start]').forEach((input) => {
      input.addEventListener('change', () => {
        sleep.naps[+input.dataset.napStart].start = input.value
        saveSleep()
      })
    })
    root.querySelectorAll('[data-nap-end]').forEach((input) => {
      input.addEventListener('change', () => {
        sleep.naps[+input.dataset.napEnd].end = input.value
        saveSleep()
      })
    })
    root.querySelector('#add-nap')?.addEventListener('click', () => {
      sleep.naps = (sleep.naps || []).concat([{ start: '', end: '' }])
      saveSleep()
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    root.querySelectorAll('[data-remove-nap]').forEach((button) => {
      button.addEventListener('click', () => {
        sleep.naps.splice(+button.dataset.removeNap, 1)
        saveSleep()
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    })
  })
  return html
}
