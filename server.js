const http = require('node:http')
const { createHash, randomBytes, randomUUID } = require('node:crypto')
const { mkdirSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const course = require('./course.json')

const folder = process.env.DATA_DIR || join(__dirname, 'data')
mkdirSync(folder, { recursive: true })
const db = new DatabaseSync(join(folder, 'planner.sqlite'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE, key_hash TEXT NOT NULL, start TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lectures (
    user_id TEXT NOT NULL REFERENCES users(id), item TEXT NOT NULL, PRIMARY KEY(user_id,item)
  );
  CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES users(id), item TEXT NOT NULL,
    reviewer TEXT REFERENCES users(id), file BLOB NOT NULL, submitted TEXT NOT NULL,
    score INTEGER CHECK(score BETWEEN 0 AND 100), feedback TEXT,
    UNIQUE(author,item), CHECK(author <> reviewer)
  );
`)

const items = new Map(course.flatMap(week => week.items.map(item => [item.id, item])))
const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']]
])
const hash = value => createHash('sha256').update(value).digest('hex')
const token = () => randomBytes(24).toString('base64url')
const sessionAge = 60 * 60 * 24 * 90
const cookie = (value, age) => `planner=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.SECURE_COOKIE === '1' ? '; Secure' : ''}`
const metadata = 'id, author, item, reviewer, submitted, score, feedback'

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

async function readBody(req, max) {
  if (Number(req.headers['content-length']) > max) fail(413, 'The file or form is too large.')
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > max) fail(413, 'The file or form is too large.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function jsonBody(req) {
  if (req.headers['content-type'] !== 'application/json') fail(415, 'Expected a JSON form.')
  const raw = await readBody(req, 8192)
  let value
  try { value = JSON.parse(raw) } catch { fail(400, 'Invalid form data.') }
  if (!value || Array.isArray(value) || typeof value !== 'object') fail(400, 'Invalid form data.')
  return value
}

function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(value))
}

function write(action) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = action()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function assignReviewers() {
  const waiting = db.prepare('SELECT id, author FROM submissions WHERE reviewer IS NULL ORDER BY submitted, id').all()
  const choose = db.prepare(`
    SELECT users.id FROM users LEFT JOIN submissions
      ON submissions.reviewer = users.id AND submissions.score IS NULL
    WHERE users.id <> ? GROUP BY users.id ORDER BY count(submissions.id), random() LIMIT 1
  `)
  const assign = db.prepare('UPDATE submissions SET reviewer = ? WHERE id = ?')
  for (const entry of waiting) {
    const peer = choose.get(entry.author)
    if (peer) assign.run(peer.id, entry.id)
  }
}

function setSession(res, id) {
  const secret = token()
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hash(secret), id, Date.now() + sessionAge * 1000)
  res.setHeader('Set-Cookie', cookie(secret, sessionAge))
}

function state(user) {
  const peers = db.prepare(`
    SELECT id, username,
      (SELECT count(*) FROM lectures WHERE user_id = users.id) AS lectures,
      (SELECT count(*) FROM submissions WHERE author = users.id) AS submitted,
      (SELECT count(*) FROM submissions WHERE reviewer = users.id AND score IS NOT NULL) AS reviewed
    FROM users ORDER BY lectures + submitted DESC, username COLLATE NOCASE
  `).all()
  const completed = db.prepare('SELECT item FROM lectures WHERE user_id = ?').all(user.id).map(row => row.item)
  const submissions = db.prepare(`SELECT ${metadata} FROM submissions WHERE author = ?`).all(user.id)
  const reviews = db.prepare(`SELECT ${metadata} FROM submissions WHERE reviewer = ? ORDER BY submitted`).all(user.id)
  return { user, completed, submissions, reviews, peers }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    const method = req.method
    if (method === 'GET' && assets.has(path)) {
      const [file, type] = assets.get(path)
      const content = readFileSync(join(__dirname, file))
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' })
      return res.end(content)
    }
    if (method === 'GET' && path === '/api/course') return json(res, course)
    if (method !== 'GET' && req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Open the planner to make changes.')

    const secret = req.headers.cookie?.match(/(?:^|; )planner=([\w-]{32})(?:;|$)/)?.[1]
    const user = secret && db.prepare(`
      SELECT users.id, username, start FROM users JOIN sessions ON sessions.user_id = users.id
      WHERE token = ? AND expires > ?
    `).get(hash(secret), Date.now())

    if (method === 'POST' && path === '/api/register') {
      const form = await jsonBody(req)
      const username = typeof form.username === 'string' ? form.username.trim() : ''
      const email = typeof form.email === 'string' ? form.email.trim().toLowerCase() : ''
      const start = typeof form.start === 'string' ? form.start : ''
      const date = new Date(start)
      if (!/^[a-z\d][a-z\d _-]{1,29}$/i.test(username)) fail(400, 'Use 2–30 letters, numbers, spaces, hyphens, or underscores for your username.')
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.')
      if (!/^20\d\d-\d\d-\d\d$/.test(start) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== start) fail(400, 'Invalid course start date.')
      const accessKey = token()
      const id = randomUUID()
      write(() => {
        if (db.prepare('SELECT 1 FROM users WHERE username = ? OR email = ?').get(username, email)) fail(409, 'That username or email is already registered.')
        db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(id, username, email, hash(accessKey), start)
        assignReviewers()
        setSession(res, id)
      })
      return json(res, { accessKey }, 201)
    }
    if (method === 'POST' && path === '/api/login') {
      const { username, accessKey } = await jsonBody(req)
      if (typeof username !== 'string' || typeof accessKey !== 'string') fail(400, 'Enter your username and access key.')
      const account = db.prepare('SELECT id FROM users WHERE username = ? AND key_hash = ?').get(username.trim(), hash(accessKey.trim()))
      if (!account) fail(401, 'Username or access key is incorrect.')
      setSession(res, account.id)
      return json(res, {})
    }
    if (method === 'GET' && path === '/api/state') return json(res, user ? state(user) : null)
    if (!user) fail(401, 'Sign in to continue.')

    if (method === 'POST' && path === '/api/logout') {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(hash(secret))
      res.setHeader('Set-Cookie', cookie('', 0))
      return json(res, {})
    }

    const itemRoute = /^\/api\/(lectures|submit)\/([\w-]+)$/.exec(path)
    if (method === 'POST' && itemRoute) {
      const [, action, id] = itemRoute
      const item = items.get(id)
      if (!item || (action === 'lectures') !== (item.type === 'Lecture')) fail(404, 'Course item not found.')
      if (action === 'lectures') {
        const { done } = await jsonBody(req)
        if (typeof done !== 'boolean') fail(400, 'Choose a completion status.')
        if (done) db.prepare('INSERT OR IGNORE INTO lectures VALUES (?, ?)').run(user.id, id)
        else db.prepare('DELETE FROM lectures WHERE user_id = ? AND item = ?').run(user.id, id)
        return json(res, {})
      }
      if (req.headers['content-type'] !== 'application/pdf') fail(415, 'Upload a PDF.')
      const bytes = await readBody(req, 10 * 1024 * 1024)
      if (bytes.subarray(0, 5).toString() !== '%PDF-') fail(400, 'Choose a valid PDF.')
      write(() => {
        if (db.prepare('SELECT 1 FROM submissions WHERE author = ? AND item = ?').get(user.id, id)) fail(409, 'Work has already been submitted for this item.')
        db.prepare('INSERT INTO submissions (id, author, item, file, submitted) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), user.id, id, bytes, new Date().toISOString())
        assignReviewers()
      })
      return json(res, {}, 201)
    }

    const reviewRoute = /^\/api\/(files|reviews)\/([\w-]+)$/.exec(path)
    if (reviewRoute) {
      const [, action, id] = reviewRoute
      if (action === 'files' && method === 'GET') {
        const entry = db.prepare('SELECT item, file FROM submissions WHERE id = ? AND (author = ? OR reviewer = ?)').get(id, user.id, user.id)
        if (!entry) fail(404, 'Submission not found.')
        res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${entry.item}.pdf"` })
        return res.end(entry.file)
      }
      if (action === 'reviews' && method === 'POST') {
        const { score, feedback } = await jsonBody(req)
        if (!Number.isInteger(score) || score < 0 || score > 100 || typeof feedback !== 'string' || !feedback.trim() || feedback.length > 2000) fail(400, 'Enter a whole-number score from 0 to 100 and feedback of up to 2,000 characters.')
        const result = db.prepare('UPDATE submissions SET score = ?, feedback = ? WHERE id = ? AND reviewer = ? AND author <> ? AND score IS NULL').run(score, feedback.trim(), id, user.id, user.id)
        if (!result.changes) fail(403, 'This submission is unavailable for review.')
        return json(res, {})
      }
    }
    fail(404, 'Page not found.')
  } catch (error) {
    if (!error.status) console.error(error)
    json(res, { error: error.status ? error.message : 'Something went wrong. Try again.' }, error.status || 500)
  }
})

const host = process.env.HOST || '127.0.0.1'
server.listen(Number(process.env.PORT || 3000), host, () => {
  console.log(`Study Planner listening at http://${host}:${server.address().port}`)
})
