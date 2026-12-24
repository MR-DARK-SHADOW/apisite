const http = require('http')
const crypto = require('crypto')

const API_KEY = process.env.API_KEY || 'x7Kp29qLm4'
const PORT = process.env.PORT || 8000
const CDN_API = process.env.CDN_API || 'https://media.savetube.vip/api/random-cdn'
const SCHEME = process.env.CDN_SCHEME || 'https'
// savetube's response key; update it here (or with ST_KEY) if the site changes it
const ST_KEY = Buffer.from(process.env.ST_KEY || 'C5D58EF67A7584E4A29F6C35BBC4EB12', 'hex')
const YT_REGEX = /(?:youtube\.com\/(?:watch\?\S*v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/
if (!API_KEY) throw new Error('API_KEY environment variable is required')

async function call(url, body) {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      origin: 'https://ytsave.savetube.me',
      referer: 'https://ytsave.savetube.me/',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36'
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(60000)
  })
  if (!res.ok) throw new Error(`${url} returned ${res.status}`)
  return res.json()
}

function decrypt(text) {
  const raw = Buffer.from(text.replace(/\s/g, ''), 'base64')
  const decipher = crypto.createDecipheriv('aes-128-cbc', ST_KEY, raw.subarray(0, 16))
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(16)), decipher.final()]).toString())
}

async function savetube(id, type, quality) {
  const { cdn } = await call(CDN_API)
  const info = await call(`${SCHEME}://${cdn}/v2/info`, { url: `https://www.youtube.com/watch?v=${id}` })
  if (!info.status) throw new Error(info.message || 'Video info failed')
  const video = decrypt(info.data)
  const res = await call(`${SCHEME}://${cdn}/download`, { id, key: video.key, downloadType: type, quality })
  const link = res.data?.downloadUrl
  if (!link) throw new Error(res.message || 'No download link')
  return {
    title: video.title,
    duration: video.duration,
    quality: type === 'audio' ? `${quality}kbps` : `${quality}p`,
    thumbnail: video.thumbnail,
    download: link
  }
}

function json(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body, null, 2))
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname !== '/ytdl') return json(res, 200, { status: true })
  if (url.searchParams.get('key') !== API_KEY) return json(res, 403, { status: false, error: 'Invalid key' })
  const id = (url.searchParams.get('url') || '').match(YT_REGEX)?.[1]
  if (!id) return json(res, 400, { status: false, error: 'Invalid YouTube url' })

  const type = url.searchParams.get('type') === 'audio' ? 'audio' : 'video'
  const quality = url.searchParams.get('quality') || (type === 'audio' ? '128' : '360')
  try {
    json(res, 200, { status: true, data: await savetube(id, type, quality) })
  } catch (e) {
    console.error(e.message)
    json(res, 502, { status: false, error: e.message })
  }
}).listen(PORT, () => console.log(`API running on ${PORT}`))
