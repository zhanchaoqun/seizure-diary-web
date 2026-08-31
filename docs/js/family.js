/**
 * Local-first family group helpers. Cloud sync can plug in later.
 */
import * as storage from './storage.js'

function getFamily() {
  return storage.getFamily()
}

function getCurrentMemberId() {
  return storage.getCurrentMemberId()
}

function getDisplayName() {
  return storage.getDisplayName()
}

async function createFamily({ name, joinPassword, adminName }) {
  const memberId = storage.uid('mem')
  const family = {
    id: storage.uid('fam'),
    name: (name || '').trim() || '我的家庭',
    joinPassword: (joinPassword || '').trim(),
    members: [{
      id: memberId,
      name: (adminName || '').trim() || '管理员',
      role: 'admin',
      joinedAt: new Date().toISOString()
    }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
  storage.setFamily(family)
  storage.setCurrentMemberId(memberId)
  storage.setDisplayName(family.members[0].name)
  return family
}

async function resetJoinPassword(newPassword) {
  const family = getFamily()
  if (!family) throw new Error('尚未创建家庭')
  const me = family.members.find(m => m.id === getCurrentMemberId())
  if (!me || me.role !== 'admin') throw new Error('仅管理员可重置密码')
  family.joinPassword = (newPassword || '').trim()
  family.updatedAt = new Date().toISOString()
  storage.setFamily(family)
  return family
}

function removeMember(memberId) {
  const family = getFamily()
  if (!family) throw new Error('尚未创建家庭')
  const me = family.members.find(m => m.id === getCurrentMemberId())
  if (!me || me.role !== 'admin') throw new Error('仅管理员可移除成员')
  if (memberId === me.id) throw new Error('不能移除自己')
  const target = family.members.find(m => m.id === memberId)
  if (target && target.role === 'admin') throw new Error('不能移除管理员')
  family.members = family.members.filter(m => m.id !== memberId)
  family.updatedAt = new Date().toISOString()
  storage.setFamily(family)
  return family
}

/**
 * Join local family with password + nickname.
 * On a single device this adds another member slot (for multi-role testing).
 * Cross-device sync requires cloud later.
 */
function joinFamily({ password, nickname }) {
  const family = getFamily()
  if (!family) throw new Error('本机尚无家庭，请先创建或导入')
  if ((password || '').trim() !== (family.joinPassword || '')) {
    throw new Error('加入密码不正确')
  }
  const name = (nickname || '').trim() || '成员'
  const existing = family.members.find(m => m.name === name)
  if (existing) {
    storage.setCurrentMemberId(existing.id)
    storage.setDisplayName(existing.name)
    return { family, member: existing, rejoined: true }
  }
  const member = {
    id: storage.uid('mem'),
    name,
    role: 'member',
    joinedAt: new Date().toISOString()
  }
  family.members.push(member)
  family.updatedAt = new Date().toISOString()
  storage.setFamily(family)
  storage.setCurrentMemberId(member.id)
  storage.setDisplayName(member.name)
  return { family, member, rejoined: false }
}

function isAdmin() {
  const family = getFamily()
  if (!family) return false
  const me = family.members.find(m => m.id === getCurrentMemberId())
  return !!(me && me.role === 'admin')
}

function buildInviteText() {
  const family = getFamily()
  if (!family) return ''
  const patient = (storage.getSettings().patientName || '患者')
  return [
    `【芽宝恢复日记 · 家庭邀请】`,
    `家庭名称：${family.name}`,
    `患者：${patient}`,
    `邀请码：${family.joinPassword || '（未设置）'}`,
    ``,
    `说明：打开网址 → 我的 → 填邮箱密码，第一个人点注册；家人填邀请码后点「加入家庭」`
  ].join('\n')
}

function clearFamily() {
  storage.setFamily(null)
  storage.setCurrentMemberId('')
  storage.setDisplayName('')
}

export {
  getFamily,
  getCurrentMemberId,
  getDisplayName,
  createFamily,
  resetJoinPassword,
  removeMember,
  joinFamily,
  isAdmin,
  buildInviteText,
  clearFamily
}
