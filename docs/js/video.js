import { VIDEO_MAX_DURATION, VIDEO_MAX_SIZE_MB } from './constants.js'
import { uid } from './storage.js'

const DB_NAME = 'ssd_videos_v1'
const STORE = 'videos'

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbPut(record) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(record)
    tx.oncomplete = () => resolve(record)
    tx.onerror = () => reject(tx.error)
  })
}

async function idbGet(id) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(id)
    req.onsuccess = () => resolve(req.result || null)
    req.onerror = () => reject(req.error)
  })
}

async function idbDelete(id) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/**
 * Save a File/Blob from <input type=file> into IndexedDB.
 * Returns metadata for cluster.context.videos[]
 */
export async function saveVideoFile(file) {
  if (!file) throw new Error('未选择视频')
  const sizeMb = (file.size || 0) / (1024 * 1024)
  if (sizeMb > VIDEO_MAX_SIZE_MB) {
    throw new Error(`视频过大（${sizeMb.toFixed(1)}MB），请控制在 ${VIDEO_MAX_SIZE_MB}MB 以内`)
  }
  const id = uid('vid').replace(/^vid_/, 'vid_')
  const blob = file
  await idbPut({ id, blob, mime: file.type || 'video/mp4', name: file.name || '' })
  return {
    id,
    localPath: `idb://${id}`,
    thumbPath: '',
    duration: 0,
    size: file.size || 0,
    width: 0,
    height: 0,
    createdAt: new Date().toISOString(),
    cloudFileID: '',
    uploaded: false,
    mime: file.type || 'video/mp4',
    name: file.name || ''
  }
}

export async function getVideoObjectURL(videoMeta) {
  if (!videoMeta || !videoMeta.id) return ''
  const rec = await idbGet(videoMeta.id)
  if (!rec || !rec.blob) return ''
  return URL.createObjectURL(rec.blob)
}

export async function removeLocalVideo(videoMeta) {
  if (!videoMeta || !videoMeta.id) return
  try { await idbDelete(videoMeta.id) } catch (e) { /* ignore */ }
}

export function exportVideoMeta(video) {
  if (!video) return null
  return {
    id: video.id,
    duration: video.duration,
    size: video.size,
    width: video.width,
    height: video.height,
    createdAt: video.createdAt,
    cloudFileID: video.cloudFileID || '',
    uploaded: !!video.uploaded,
    localPathHint: video.localPath || '',
    name: video.name || '',
    note: '视频文件保存在本机 IndexedDB，不在 JSON 导出中'
  }
}

export { VIDEO_MAX_DURATION, VIDEO_MAX_SIZE_MB }
