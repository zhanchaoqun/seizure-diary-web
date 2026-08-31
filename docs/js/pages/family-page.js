import * as familyUtil from '../family.js'
import * as storage from '../storage.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'
import * as cloud from '../cloud-sync.js'
import { isCloudConfigured } from '../config.js'

export function renderFamily() {
  let family = familyUtil.getFamily()
  let isAdmin = familyUtil.isAdmin()
  let currentMemberId = familyUtil.getCurrentMemberId()
  const settings = storage.getSettings()
  let createName = ''
  let createPassword = ''
  let createAdminName = familyUtil.getDisplayName() || settings.patientName || '管理员'
  let joinPassword = ''
  let joinNickname = familyUtil.getDisplayName() || ''
  let newPassword = ''
  let showPassword = false
  let cloudJoinCode = ''
  let cloudJoinNick = familyUtil.getDisplayName() || settings.patientName || ''

  const cloudOn = isCloudConfigured()

  function paint() {
    family = familyUtil.getFamily()
    isAdmin = familyUtil.isAdmin()
    currentMemberId = familyUtil.getCurrentMemberId()
    const sess = cloud.getSessionSummary()
    const loggedIn = !!(isCloudConfigured() && sess.userId)
    const cloudFam = !!(family && family.cloud && cloud.getCloudFamilyId())

    let cloudBlock = ''
    if (isCloudConfigured() && loggedIn) {
      if (cloudFam && family) {
        cloudBlock = `
          <div class="card">
            <div class="card-title">${escapeHtml(family.name || '我的家庭')} <span class="tag">已同步</span></div>
            <div class="invite-code">${escapeHtml(family.joinPassword || '——')}</div>
            <p class="fab-hint mb-8">邀请码（给家人）</p>
            <button type="button" class="btn mb-8" id="cloud-copy-code">复制邀请码</button>
            ${(family.members || []).map((m) => `
              <div class="list-item">
                <div class="main">
                  <div class="title">${escapeHtml(m.name)} ${m.id === currentMemberId ? '<span class="tag">我</span>' : ''}
                    ${m.role === 'admin' ? '<span class="tag">管理员</span>' : ''}
                  </div>
                  <div class="sub">${escapeHtml((m.joinedAt || '').slice(0, 10))}</div>
                </div>
              </div>
            `).join('')}
          </div>`
      } else {
        cloudBlock = `
          <div class="card">
            <div class="card-title">加入家人同步</div>
            <div class="field"><label>邀请码</label><input type="text" id="cloud-join-code" value="${escapeHtml(cloudJoinCode)}" placeholder="6 位邀请码" inputmode="numeric" /></div>
            <div class="field"><label>昵称</label><input type="text" id="cloud-join-nick" value="${escapeHtml(cloudJoinNick)}" placeholder="你的昵称" /></div>
            <button type="button" class="btn" id="cloud-join-fam">加入家人同步</button>
            <p class="mt-12"><a href="#" id="cloud-create-auto" class="link-action">我来创建新家庭</a></p>
          </div>`
      }
    } else if (isCloudConfigured() && !loggedIn) {
      cloudBlock = `
          <div class="card">
            <p class="muted">请先到「我的」注册或登录；家人可填邀请码后点「加入家庭」。</p>
          </div>`
    }

    // Local-only family UI — soft-deprioritize when cloud configured
    let localBlock = ''
    if (cloudOn) {
      localBlock = `
        <details class="card mt-12">
          <summary class="card-title" style="cursor:pointer">仅本机家庭</summary>
          ${localFamilyInner()}
        </details>`
    } else {
      localBlock = localFamilyInner()
    }

    return `
      ${topbar('家庭成员', { back: true, backHash: '#/mine' })}
      <div class="page" data-page="family">
        ${cloudBlock}
        ${localBlock}
        ${!cloudOn ? `<div class="card mt-12"><p class="muted">未开启家人同步时仅本机家庭可用。见「我的」。</p></div>` : ''}
      </div>`
  }

  function localFamilyInner() {
    if (family && !family.cloud) {
      return `
          <div class="${cloudOn ? '' : 'card'}">
            ${cloudOn
              ? `<p class="muted mb-8">${escapeHtml(family.name)}</p>`
              : `<div class="card-title">${escapeHtml(family.name)}</div>`}
            <p class="muted">加入密码：${showPassword ? escapeHtml(family.joinPassword || '（未设置）') : '••••••'}
              <button type="button" class="btn sm ghost" id="toggle-pw" style="width:auto;display:inline-flex;margin-left:8px">${showPassword ? '隐藏' : '显示'}</button>
            </p>
            <button type="button" class="btn secondary mb-8" id="copy-invite">复制邀请说明</button>
            ${(family.members || []).map((m) => `
              <div class="list-item">
                <div class="main">
                  <div class="title">${escapeHtml(m.name)} ${m.id === currentMemberId ? '<span class="tag">我</span>' : ''}
                    ${m.role === 'admin' ? '<span class="tag">管理员</span>' : ''}
                  </div>
                  <div class="sub">${escapeHtml((m.joinedAt || '').slice(0, 10))}</div>
                </div>
                ${isAdmin && m.id !== currentMemberId && m.role !== 'admin'
                  ? `<button type="button" class="btn sm danger" data-rm-mem="${escapeHtml(m.id)}">移除</button>` : ''}
              </div>
            `).join('')}
          </div>
          ${isAdmin ? `
            <div class="card">
              <div class="card-title">重置加入密码</div>
              <div class="field"><input type="text" id="new-pw" value="${escapeHtml(newPassword)}" placeholder="新密码" /></div>
              <button type="button" class="btn secondary" id="reset-pw">更新密码</button>
            </div>
            <button type="button" class="btn danger" id="dissolve">解散本机家庭</button>
          ` : ''}
          <div class="card mt-12">
            <div class="card-title">以另一身份加入（本机）</div>
            <div class="field"><label>加入密码</label><input type="text" id="join-pw" value="${escapeHtml(joinPassword)}" /></div>
            <div class="field"><label>昵称</label><input type="text" id="join-nick" value="${escapeHtml(joinNickname)}" /></div>
            <button type="button" class="btn" id="join-fam">加入 / 切换</button>
          </div>`
    }
    if (family && family.cloud) {
      // Cloud family already shown above; local create still available under details
      return `
          <p class="muted mb-8">当前已使用云家庭。以下仅本机备用。</p>
          <div class="field"><label>家庭名称</label><input type="text" id="create-name" value="${escapeHtml(createName)}" placeholder="我的家庭" /></div>
          <div class="field"><label>加入密码</label><input type="text" id="create-pw" value="${escapeHtml(createPassword)}" /></div>
          <div class="field"><label>管理员昵称</label><input type="text" id="create-admin" value="${escapeHtml(createAdminName)}" /></div>
          <button type="button" class="btn secondary" id="create-fam">创建本机家庭</button>`
    }
    // No family
    return `
          <div class="${cloudOn ? '' : 'card'}">
            ${cloudOn ? '' : '<div class="card-title">创建家庭（本机）</div>'}
            <div class="field"><label>家庭名称</label><input type="text" id="create-name" value="${escapeHtml(createName)}" placeholder="我的家庭" /></div>
            <div class="field"><label>加入密码</label><input type="text" id="create-pw" value="${escapeHtml(createPassword)}" /></div>
            <div class="field"><label>管理员昵称</label><input type="text" id="create-admin" value="${escapeHtml(createAdminName)}" /></div>
            <button type="button" class="btn${cloudOn ? ' secondary' : ''}" id="create-fam">创建</button>
            ${cloudOn ? '' : '<p class="fab-hint">本机家庭始终可用。</p>'}
          </div>`
  }

  const html = paint()
  queueMicrotask(() => {
    const root = document.getElementById('app')
    const remount = () => { root.innerHTML = paint(); bind() }
    function readCreate() {
      createName = root.querySelector('#create-name')?.value || ''
      createPassword = root.querySelector('#create-pw')?.value || ''
      createAdminName = root.querySelector('#create-admin')?.value || ''
      joinPassword = root.querySelector('#join-pw')?.value || ''
      joinNickname = root.querySelector('#join-nick')?.value || ''
      newPassword = root.querySelector('#new-pw')?.value || ''
      cloudJoinCode = root.querySelector('#cloud-join-code')?.value || cloudJoinCode
      cloudJoinNick = root.querySelector('#cloud-join-nick')?.value || cloudJoinNick
    }
    function bind() {
      bindNav(root)
      root.querySelector('#cloud-join-fam')?.addEventListener('click', async () => {
        readCreate()
        const invite = root.querySelector('#cloud-join-code')?.value || ''
        const nick = root.querySelector('#cloud-join-nick')?.value || ''
        if (!invite.trim()) { toast('请输入邀请码'); return }
        if (!nick.trim()) { toast('请填写昵称'); return }
        try {
          await cloud.joinCloudFamily({ inviteCode: invite, nickname: nick })
          toast('已加入'); remount()
        } catch (err) { toast((err.message || '失败').slice(0, 48)) }
      })
      root.querySelector('#cloud-create-auto')?.addEventListener('click', async (e) => {
        e.preventDefault()
        const nick = root.querySelector('#cloud-join-nick')?.value || settings.patientName || '管理员'
        try {
          await cloud.createCloudFamily({
            name: '我的家庭',
            inviteCode: String(Math.floor(100000 + Math.random() * 900000)),
            adminName: nick
          })
          try { await cloud.pushAll() } catch (e2) { /* ignore */ }
          try { await cloud.startRealtime(() => {
            const h = location.hash || ''
            if (
              h === '#/' || h === '#/home' || h === '#/record' || h.startsWith('#/record?') ||
              h === '#/report' || h.startsWith('#/report?') ||
              h === '#/meds' || h.startsWith('#/meds')
            ) {
              window.dispatchEvent(new HashChangeEvent('hashchange'))
            }
          }) } catch (e3) { /* ignore */ }
          toast('家庭已创建'); remount()
        } catch (err) { toast((err.message || '失败').slice(0, 48)) }
      })
      root.querySelector('#cloud-copy-code')?.addEventListener('click', async () => {
        let code = family?.joinPassword || ''
        if (!code) {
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
      root.querySelector('#create-fam')?.addEventListener('click', async () => {
        readCreate()
        if (!createName.trim()) { toast('请填写家庭名称'); return }
        if (!createPassword.trim()) { toast('请设置加入密码'); return }
        try {
          await familyUtil.createFamily({ name: createName, joinPassword: createPassword, adminName: createAdminName })
          toast('已创建'); remount()
        } catch (err) { toast((err.message || '失败').slice(0, 40)) }
      })
      root.querySelector('#join-fam')?.addEventListener('click', () => {
        readCreate()
        if (!joinPassword.trim()) { toast('请输入加入密码'); return }
        if (!joinNickname.trim()) { toast('请填写昵称'); return }
        try {
          const r = familyUtil.joinFamily({ password: joinPassword, nickname: joinNickname })
          toast(r.rejoined ? '已切换身份' : '已加入')
          joinPassword = ''
          remount()
        } catch (err) { toast((err.message || '失败').slice(0, 40)) }
      })
      root.querySelector('#toggle-pw')?.addEventListener('click', () => {
        showPassword = !showPassword; remount()
      })
      root.querySelector('#copy-invite')?.addEventListener('click', async () => {
        const text = familyUtil.buildInviteText()
        try {
          await navigator.clipboard.writeText(text)
          toast('已复制邀请说明')
        } catch (e) {
          toast('复制失败，请手动选择')
        }
      })
      root.querySelector('#reset-pw')?.addEventListener('click', async () => {
        readCreate()
        if (!newPassword.trim()) { toast('请输入新密码'); return }
        try {
          await familyUtil.resetJoinPassword(newPassword)
          toast('密码已更新'); newPassword = ''; remount()
        } catch (err) { toast((err.message || '失败').slice(0, 40)) }
      })
      root.querySelectorAll('[data-rm-mem]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: '移除成员？', danger: true })
          if (!ok) return
          try {
            familyUtil.removeMember(btn.dataset.rmMem)
            toast('已移除'); remount()
          } catch (err) { toast((err.message || '失败').slice(0, 40)) }
        })
      })
      root.querySelector('#dissolve')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '解散本机家庭？',
          content: '仅清除本机家庭组信息，不影响发作/用药数据',
          danger: true
        })
        if (!ok) return
        familyUtil.clearFamily()
        toast('已解散'); remount()
      })
    }
    bind()
  })
  return html
}
