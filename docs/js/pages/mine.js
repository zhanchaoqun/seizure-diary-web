import * as storage from '../storage.js'
import { applySeedData } from '../seed.js'
import * as importers from '../importers.js'
import sampleMd from '../../sample/diary-sample.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'
import * as cloud from '../cloud-sync.js'
import { getConfigStatus } from '../config.js'
import { clearDeviceSession } from '../auth-gate.js'

export function renderMine() {
  const s = storage.getSettings()
  let patientName = s.patientName || '芽宝'
  let yearHint = s.yearHint || 2025
  const gender = s.gender || '女'
  const ageText = s.ageText || ''
  const diagnosedAt = (s.diagnosedAt || '').slice(0, 10)
  const cloudStatus = getConfigStatus()
  const session = cloud.getSessionSummary()
  const loggedIn = !!(session.userId && cloudStatus.configured)
  const displayName = patientName

  const html = `
    ${topbar('我的')}
    <div class="page" data-page="mine">
      <div class="card">
        <div class="profile-card">
          <div class="avatar">${escapeHtml(String(displayName).charAt(0) || '芽')}</div>
          <div>
            <div class="patient-name">${escapeHtml(displayName)}</div>
            <div class="patient-meta">芽宝恢复日记 · 本机已解锁</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">数据</div>
        <button type="button" class="menu-item" data-nav="#/import-export">
          <span>导入历史日记</span>
          <span class="chevron muted">›</span>
        </button>
        <button type="button" class="menu-item" data-nav="#/import-export">
          <span>导出全部数据</span>
          <span class="chevron muted">›</span>
        </button>
      </div>

      <div class="card">
        <div class="card-title">本机</div>
        ${loggedIn ? `<p class="muted mb-8">已登录云端</p>` : (cloudStatus.configured ? `<p class="muted mb-8">云端已配置</p>` : '')}
        <button type="button" class="btn secondary" id="leave-device">退出本机</button>
      </div>

      <div class="card">
        <div class="card-title">关于</div>
        <div class="menu-item">
          <span>芽宝恢复日记 v1.0</span>
        </div>
        <div class="menu-item muted">
          <span>本机记住设备 · 数据可导出</span>
        </div>
      </div>

      <details class="card">
        <summary class="card-title" style="cursor:pointer">患者设置</summary>
        <div class="field">
          <label>姓名</label>
          <input type="text" id="patientName" value="${escapeHtml(patientName)}" />
        </div>
        <div class="field">
          <label>性别</label>
          <select id="gender">
            <option value="女" ${gender === '女' ? 'selected' : ''}>女</option>
            <option value="男" ${gender === '男' ? 'selected' : ''}>男</option>
          </select>
        </div>
        <div class="field">
          <label>年龄</label>
          <input type="text" id="ageText" value="${escapeHtml(ageText)}" placeholder="如 3岁2月" />
        </div>
        <div class="field">
          <label>确诊日期</label>
          <input type="date" id="diagnosedAt" value="${escapeHtml(diagnosedAt)}" />
        </div>
        <div class="field">
          <label>日记年份提示（Markdown 无年份时）</label>
          <input type="number" id="yearHint" value="${escapeHtml(yearHint)}" />
        </div>
        <button type="button" class="btn" id="save-settings">保存设置</button>
      </details>

      <details class="card">
        <summary class="card-title" style="cursor:pointer">高级</summary>
        <button type="button" class="btn secondary mb-8" id="load-seed">加载演示数据</button>
        <button type="button" class="btn secondary mb-8" id="import-sample-md">导入样例 Markdown 日记</button>
        <button type="button" class="btn danger" id="clear-all">清空全部数据</button>
      </details>
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)

    root.querySelector('#save-settings')?.addEventListener('click', () => {
      patientName = root.querySelector('#patientName').value
      yearHint = parseInt(root.querySelector('#yearHint').value, 10) || 2025
      storage.setSettings({
        patientName,
        yearHint,
        gender: root.querySelector('#gender')?.value || '女',
        ageText: root.querySelector('#ageText')?.value || '',
        diagnosedAt: root.querySelector('#diagnosedAt')?.value || ''
      })
      toast('已保存')
    })
    root.querySelector('#leave-device')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '退出本机？',
        content: '下次打开需重新输入密码。日记数据仍保留在本机。'
      })
      if (!ok) return
      try { await cloud.signOut() } catch (e) { /* ignore */ }
      clearDeviceSession()
      toast('已退出本机')
      location.hash = '#/'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    root.querySelector('#load-seed')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '加载演示数据？',
        content: '将覆盖当前发作串次与调药记录'
      })
      if (!ok) return
      const r = applySeedData()
      storage.setMeta('seedApplied', true)
      toast(`已加载${r.clusterCount}串`)
    })
    root.querySelector('#import-sample-md')?.addEventListener('click', async () => {
      const year = parseInt(root.querySelector('#yearHint').value, 10) || storage.getSettings().yearHint || 2025
      const result = importers.importMarkdownDiary(sampleMd, { year })
      const ok = await confirmDialog({
        title: '导入样例日记',
        content: `解析到 ${result.stats.clusterCount} 串次、${result.stats.regimenCount} 条调药。合并到现有数据？`
      })
      if (!ok) return
      storage.replaceAllData({
        clusters: result.clusters,
        regimens: result.regimens,
        merge: true
      })
      toast('导入完成')
    })
    root.querySelector('#clear-all')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '清空全部数据？',
        content: '不可恢复（IndexedDB 视频需自行清理）',
        danger: true
      })
      if (!ok) return
      storage.clearAll()
      toast('已清空')
      location.hash = '#/mine'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
  })

  return html
}
