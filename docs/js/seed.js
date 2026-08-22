import * as storage from './storage.js'
import {
  SEIZURE_TYPE_TONIC,
  SEIZURE_TYPE_MYO,
  SEIZURE_TYPE_OTHER
} from './constants.js'

function applySeedData() {
  const clusters = [
    {
      id: 'cl_seed_1',
      startTime: '2025-07-18 10:10',
      endTime: '2025-07-18 10:11',
      seizures: [
        { id: 'sz_1', type: SEIZURE_TYPE_TONIC, count: 1, durationSec: 4, otherDetail: '' }
      ],
      context: {
        mealRelation: '餐后2小时+',
        wakeRelation: '醒后>2h',
        exercise: '<30m',
        exerciseAte: '否',
        scene: '户外/游乐场',
        sceneOther: '',
        triggers: ['惊吓'],
        fever: false,
        feverTemp: '',
        preSigns: [],
        postSigns: [],
        sleepMinutes: null,
        hasVideo: false,
        videos: []
      },
      note: '踩到井盖惊吓引起（演示数据）',
      source: 'seed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 'cl_seed_2',
      startTime: '2025-07-19 06:45',
      endTime: '',
      seizures: [
        { id: 'sz_2a', type: SEIZURE_TYPE_TONIC, count: 3, durationSec: 3, otherDetail: '' },
        { id: 'sz_2b', type: SEIZURE_TYPE_MYO, count: 6, durationSec: null, otherDetail: '' }
      ],
      context: {
        mealRelation: '空腹',
        wakeRelation: '刚醒(<30m)',
        exercise: '无',
        exerciseAte: '不适用',
        scene: '家中玩耍',
        sceneOther: '',
        triggers: ['疲劳'],
        fever: false,
        feverTemp: '',
        preSigns: ['表情异常'],
        postSigns: ['疲乏要抱'],
        sleepMinutes: null,
        hasVideo: true,
        videos: []
      },
      note: '出去玩比较累的一天（演示）',
      source: 'seed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 'cl_seed_3',
      startTime: '2025-07-25 03:30',
      endTime: '',
      seizures: [
        { id: 'sz_3', type: SEIZURE_TYPE_OTHER, count: 1, durationSec: null, otherDetail: '被吵醒后不断重复问话' }
      ],
      context: {
        mealRelation: '空腹',
        wakeRelation: '刚醒(<30m)',
        exercise: '无',
        exerciseAte: '不适用',
        scene: '其他',
        sceneOther: '睡眠中被吵醒',
        triggers: ['被叫醒', '哭闹后'],
        fever: false,
        feverTemp: '',
        preSigns: ['重复问话'],
        postSigns: ['睡觉'],
        sleepMinutes: 30,
        hasVideo: false,
        videos: []
      },
      note: '演示：其他类型需填写具体情况',
      source: 'seed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ]

  const regimens = [
    {
      id: 'rg_seed_1',
      effectiveAt: '2025-07-13 20:00',
      meds: [
        { name: '丙戊酸钠', unit: 'ml', morning: '2', noon: '', evening: '2', scheduleHint: '2-0-2' },
        { name: '左乙拉西坦', unit: 'ml', morning: '2', noon: '', evening: '2', scheduleHint: '2-0-2' }
      ],
      note: '加入丙戊酸钠',
      createdAt: new Date().toISOString()
    },
    {
      id: 'rg_seed_2',
      effectiveAt: '2025-07-17 08:00',
      meds: [
        { name: '丙戊酸钠', unit: 'ml', morning: '3', noon: '2', evening: '3', scheduleHint: '3-2-3' },
        { name: '布立西坦', unit: 'mg', morning: '12.5', noon: '', evening: '12.5', scheduleHint: '12.5×2' }
      ],
      note: '丙戊酸加至3ml；布立西坦 12.5mg×2',
      createdAt: new Date().toISOString()
    }
  ]

  storage.replaceAllData({ clusters, regimens, dailyDoses: {}, merge: false })
  storage.setSettings({ patientName: '芽宝', demoSeedOnLaunch: false, yearHint: 2025 })
  return { clusterCount: clusters.length, regimenCount: regimens.length }
}

export { applySeedData }
