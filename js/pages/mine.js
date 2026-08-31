import * as storage from '../storage.js'
import { applySeedData } from '../seed.js'
import * as importers from '../importers.js'
import sampleMd from '../../sample/diary-sample.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'
import * as cloud from '../cloud-sync.js'
import { getConfigStatus } from '../config.js'

export function renderMine() {
  const s = storage.getSettings()
  let patientName = s.patientName || '芽宝'
  let yearHint = s.yearHint || 2025
  const gender = s.gender || '女'
  const ageText = s.ageText || ''
  const diagnosedAt = (s.diagnosedAt || '').slice(0, 10)
  const cloudStatus = getConfigStatus()
  const session = cloud.getSessionSummary()
  const family = storage.getFamily()
  const inviteCode = (family && family.joinPassword) || ''
  const loggedIn = !!(session.userId && cloudStatus.configured)
  const currentId = storage.getCurrentMemberId()
  const me = family && (family.members || []).find((m) => m.id === currentId)
  const isAdmin = !!(me && me.role === 'admin')
  const displayName = storage.getDisplayName() || (session.email && session.email.split('@')[0]) || patientName || '用户'
  const avatarLetter = String(displayName).charAt(0) || '我'
  const roleText = isAdmin ? '管理员' : '成员'

  const cloudInner = !cloudStatus.configured ? `
          <p class="muted">本机包已含配置则不会看到此项</p>
          <details class="mt-8">
            <summary class="muted">高级：手动填入密钥</summary>
            <div class="field mt-8"><label>Project URL</label><input type="url" id="sb-url" placeholder="https://xxxx.supabase.co" /></div>
            <div class="field"><label>anon public key</label><input type="text" id="sb-anon" placeholder="eyJ..." /></div>
            <button type="button" class="btn secondary" id="save-sb-config">保存到本机并启用</button>
          </details>
        ` : loggedIn ? `
          <p class="muted mb-8">已同步 · ${escapeHtml(session.email || '')}</p>
          <div class="invite-code" id="cloud-invite-display">${escapeHtml(inviteCode || '——')}</div>
          <p class="fab-hint mb-8">邀请码（给家人）</p>
          <div class="btn-row">
            <button type="button" class="btn" id="cloud-copy-invite">复制邀请码</button>
            <button type="button" class="btn secondary" id="cloud-signout">退出同步</button>
          </div>
          <details class="mt-12">
            <summary class="muted">加入其他家庭</summary>
            <div class="field mt-8">
              <label>邀请码</label>
              <input type="text" id="cloud-switch-invite" placeholder="6 位邀请码" inputmode="numeric" autocomplete="off" />
            </div>
            <button type="button" class="btn secondary" id="cloud-switch-join">加入家庭</button>
          </details>
        ` : `
          <div class="field"><label>邮箱</label><input type="email" id="cloud-email" value="${escapeHtml(session.email || '')}" placeholder="常用邮箱" autocomplete="username" /></div>
          <div class="field"><label>密码</label><input type="password" id="cloud-password" autocomplete="new-password" placeholder="自己设，至少 6 位" /></div>
          <div class="field"><label>邀请码（选填）</label><input type="text" id="cloud-invite" placeholder="家人填写" inputmode="numeric" autocomplete="off" /></div>
          <div class="field"><label>昵称（选填）</label><input type="text" id="cloud-nickname" placeholder="${escapeHtml(patientName || '你的昵称')}" autocomplete="nickname" /></div>
          <div class="btn-row mb-8">
            <button type="button" class="btn" id="cloud-register">注册</button>
            <button type="button" class="btn secondary" id="cloud-login">登录</button>
            <button type="button" class="btn ghost" id="cloud-forgot">忘记密码</button>
          </div>
          <div class="mb-8" id="cloud-join-wrap" hidden>
            <button type="button" class="btn" id="cloud-join-family">加入家庭</button>
          </div>
          <p class="fab-hint">第一个人不用填邀请码，点「注册」。家人填邀请码后点「加入家庭」。</p>
        `

  const html = `
    ${topbar('我的')}
    <div class="page" data-page="mine">
      <div class="card">
        <div class="profile-card">
          <div class="avatar">${escapeHtml(avatarLetter)}</div>
          <div>
            <div class="patient-name">
              ${escapeHtml(displayName)}
              <span class="role-badge">${escapeHtml(roleText)}</span>
            </div>
            <div class="patient-meta">所属家庭 ${escapeHtml(patientName)}</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">家庭管理</div>
        <button type="button" class="menu-item" data-nav="#/family">
          <span>家庭管理</span>
          <span class="chevron muted">›</span>
        </button>
        <details class="sync-details" ${loggedIn ? '' : 'open'}>
          <summary class="menu-item">
            <span>家人同步</span>
            <span class="chevron muted">${loggedIn ? '已同步' : '登录 / 注册'} ›</span>
          </summary>
          <div class="sync-body">
            ${cloudInner}
          </div>
        </details>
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
        <div class="card-title">关于</div>
        <div class="menu-item">
          <span>芽宝发作日记 v1.0</span>
        </div>
        <div class="menu-item muted">
          <span>家庭共用 · 云端同步 · 数据可导出</span>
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

    // If logged in but invite missing, try fetch
    if (loggedIn && !inviteCode) {
      cloud.getCloudInviteCode().then((code) => {
        const el = root.querySelector('#cloud-invite-display')
        if (el && code) el.textContent = code
      }).catch(() => {})
    }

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
    root.querySelector('#save-sb-config')?.addEventListener('click', () => {
      const url = root.querySelector('#sb-url')?.value?.trim() || ''
      const anonKey = root.querySelector('#sb-anon')?.value?.trim() || ''
      if (!url || !anonKey) { toast('请填写完整'); return }
      cloud.saveLocalConfig({ url, anonKey })
      toast('已保存，刷新后生效')
      setTimeout(() => location.reload(), 600)
    })
    function authOpts() {
      return {
        inviteCode: (root.querySelector('#cloud-invite')?.value || '').trim(),
        nickname: (root.querySelector('#cloud-nickname')?.value || '').trim()
      }
    }
    function syncJoinBtn() {
      const invite = (root.querySelector('#cloud-invite')?.value || '').trim()
      const wrap = root.querySelector('#cloud-join-wrap')
      const regBtn = root.querySelector('#cloud-register')
      if (wrap) wrap.hidden = !invite
      if (regBtn) regBtn.className = invite ? 'btn secondary' : 'btn'
    }
    root.querySelector('#cloud-invite')?.addEventListener('input', syncJoinBtn)
    syncJoinBtn()
    async function runAuth(mode) {
      const email = root.querySelector('#cloud-email')?.value
      const password = root.querySelector('#cloud-password')?.value
      const opts = authOpts()
      if (mode === 'join' && !opts.inviteCode) { toast('请输入邀请码'); return }
      const btns = [
        root.querySelector('#cloud-register'),
        root.querySelector('#cloud-login'),
        root.querySelector('#cloud-join-family')
      ]
      btns.forEach((b) => { if (b) b.disabled = true })
      try {
        if (mode === 'join') {
          try {
            await cloud.login(email, password, opts)
          } catch (err) {
            if (!cloud.looksLikeNoAccountOrInvalidLogin(err)) throw err
            try {
              await cloud.register(email, password, opts)
            } catch (e2) {
              const m = String(e2?.message || e2 || '')
              if (/already|registered|exists|已注册/i.test(m)) {
                throw new Error('邮箱已注册，请核对密码')
              }
              throw e2
            }
          }
          toast('已加入家庭，同步已开启')
        } else if (mode === 'register') {
          await cloud.register(email, password, opts)
          toast(opts.inviteCode ? '已加入家庭，同步已开启' : '注册成功，同步已开启')
        } else {
          await cloud.login(email, password, opts)
          toast(opts.inviteCode ? '已加入家庭，同步已开启' : '已登录，同步已开启')
        }
        remountMine()
      } catch (err) {
        toast((err.message || '失败').slice(0, 60))
      } finally {
        btns.forEach((b) => { if (b) b.disabled = false })
      }
    }
    root.querySelector('#cloud-register')?.addEventListener('click', () => { runAuth('register') })
    root.querySelector('#cloud-login')?.addEventListener('click', () => { runAuth('login') })
    root.querySelector('#cloud-forgot')?.addEventListener('click', async () => {
      const email = (root.querySelector('#cloud-email')?.value || '').trim()
      if (!email) { toast('请先填写邮箱'); return }
      const btn = root.querySelector('#cloud-forgot')
      if (btn) btn.disabled = true
      try {
        await cloud.sendPasswordRecovery(email)
        toast('已发送，请检查邮箱')
      } catch (err) {
        toast((err.message || '发送失败').slice(0, 60))
      } finally {
        if (btn) btn.disabled = false
      }
    })
    root.querySelector('#cloud-join-family')?.addEventListener('click', () => { runAuth('join') })
    root.querySelector('#cloud-copy-invite')?.addEventListener('click', async () => {
      let code = root.querySelector('#cloud-invite-display')?.textContent?.trim() || ''
      if (!code || code === '——') {
        try { code = await cloud.getCloudInviteCode() } catch (e) { /* ignore */ }
      }
      if (!code) { toast('暂无邀请码'); return }
      try {
        await navigator.clipboard.writeText(code)
        toast('已复制邀请码')
      } catch (e) {
        toast('复制失败，请长按选择')
      }
    })
    root.querySelector('#cloud-signout')?.addEventListener('click', async () => {
      await cloud.signOut()
      toast('已退出同步')
      remountMine()
    })
    root.querySelector('#cloud-switch-join')?.addEventListener('click', async () => {
      const invite = (root.querySelector('#cloud-switch-invite')?.value || '').trim()
      if (!invite) { toast('请输入邀请码'); return }
      const btn = root.querySelector('#cloud-switch-join')
      if (btn) btn.disabled = true
      try {
        await cloud.joinCloudFamily({ inviteCode: invite })
        toast('已加入家庭')
        remountMine()
      } catch (err) {
        toast((err.message || '失败').slice(0, 60))
      } finally {
        if (btn) btn.disabled = false
      }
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

function remountMine() {
  location.hash = '#/mine'
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}
