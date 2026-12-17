const main = document.querySelector('#main')
const dialog = document.querySelector('#dialog')
const notice = document.querySelector('#notice')
const staticPreview = document.body.hasAttribute('data-static-preview')
const projectUrl = 'https://github.com/Eames-Smallwood-1516/studyPlanner#run'
const ocw = 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/'
const textbook = 'https://books.google.com/books/about/Introduction_to_Linear_Algebra.html?id=M19gPgAACAAJ'
const icons = {
  logo: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M10 4v16M14 14h3"/>',
  overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  modules: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  assignments: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7"/>',
  reviews: '<path d="M4 4h16v13H9l-5 4zM8 9h8m-8 4h5"/>',
  solutions: '<path d="M9 18h6m-5 3h4M8 15a6 6 0 1 1 8 0v1H8z"/>',
  book: '<path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15"/>',
  leaderboard: '<path d="M4 14h4v7H4zM10 4h4v17h-4zm6 5h4v12h-4z"/>',
  play: '<path d="m9 5 11 7-11 7z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external: '<path d="M13 5h6v6m0-6-9 9m8-1v6H5V6h6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  exit: '<path d="M10 4H4v16h6m5-12 4 4-4 4m4-4H8"/>'
}
const icon = name => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const link = (url, label, cls = '') => `<a class="${cls}" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${label} ${icon('external')}</a>`
const pages = { overview: 'Overview', modules: 'Modules', assignments: 'Assignments', reviews: 'Peer reviews', solutions: 'Solutions', leaderboard: 'Leaderboard', register: 'Create account', login: 'Sign in' }
let course, state, items
let openWeeks = new Set()
const today = () => new Date().toLocaleDateString('en-CA')
const addDays = (date, days) => {
  const result = new Date(date + 'T12:00:00Z')
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}
const format = date => new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const due = item => addDays(state?.user.start || today(), (item.week - 1) * 7 + item.day)
const submission = item => state?.submissions.find(entry => entry.item === item.id)
const done = item => item.type === 'Lecture' ? state?.completed.includes(item.id) : Boolean(submission(item))
const name = id => escape(state?.peers.find(peer => peer.id === id)?.username ?? 'Peer')
const itemIcon = item => item.type === 'Lecture' ? 'play' : 'assignments'
const currentWeek = () => Math.max(1, Math.min(10, 1 + Math.floor((Date.parse(today()) - Date.parse(state?.user.start || today())) / 604800000)))
const currentPage = () => {
  const page = location.hash.slice(1).split('/')[0] || 'overview'
  if (staticPreview && ['register', 'login', 'reviews', 'leaderboard'].includes(page)) return 'overview'
  return Object.hasOwn(pages, page) ? page : 'overview'
}

async function api(path, method = 'GET', value) {
  const headers = {}
  let body
  if (value instanceof File) {
    headers['Content-Type'] = 'application/pdf'
    body = value
  } else if (value !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(value)
  }
  const response = await fetch('/api/' + path, { method, headers, body })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function frame(page) {
  const nav = key => `<a href="#${key}" ${page === key ? 'aria-current="page"' : ''}>${icon(key)}<span>${pages[key]}</span>${key === 'reviews' && state?.reviews.some(entry => entry.score === null) ? '<i></i>' : ''}</a>`
  document.querySelector('#sidebar').innerHTML = `
    <a class="brand" href="#overview"><span>${icon('logo')}</span> Study Planner</a>
    <nav aria-label="Course navigation"><p>COURSE</p>
      ${['overview', 'modules', 'assignments', ...(staticPreview ? [] : ['reviews'])].map(nav).join('')}
      <p>RESOURCES</p>${nav('solutions')}
      <a href="${textbook}" target="_blank" rel="noopener noreferrer">${icon('book')}<span>Textbook</span>${icon('external')}</a>
      ${staticPreview ? '' : nav('leaderboard')}
    </nav>
    <div class="sidebar-bottom"><span class="avatar">${state ? escape(state.user.username[0].toUpperCase()) : '18'}</span>
      <span><strong>${state ? escape(state.user.username) : 'Course preview'}</strong><small>${state ? 'Course member' : 'MIT OpenCourseWare'}</small></span>
      ${state ? `<button class="icon-button" data-action="logout" aria-label="Sign out" title="Sign out">${icon('exit')}</button>` : ''}
    </div>`
  document.querySelector('#topbar').innerHTML = `<div class="crumb"><span>MIT 18.06</span> <span class="slash">/</span> <strong>${pages[page]}</strong></div>
    ${staticPreview ? link(projectUrl, 'Run the full app', 'text-link') : state ? `<span class="week-tag">${icon('calendar')} Week ${currentWeek()} of 10</span>`
      : '<div class="auth-links"><a href="#login">Sign in</a><a class="button primary small" href="#register">Create account</a></div>'}`
}

function panel(title, content, extra = '') {
  return `<section class="panel"><div class="panel-header"><h2>${title}</h2>${extra}</div>${content}</section>`
}

function status(item) {
  const entry = submission(item)
  if (entry?.score != null) return [`Graded · ${entry.score}%`, 'success']
  if (entry?.reviewer) return ['In peer review', 'violet']
  if (entry) return ['Waiting for a peer', 'violet']
  if (state && due(item) < today()) return ['Overdue', 'late']
  return ['To submit', '']
}

function itemRow(item) {
  const isLecture = item.type === 'Lecture'
  const [label, tone] = isLecture ? [] : status(item)
  return `<div class="item-row">
    <span class="tile ${isLecture ? 'lavender' : item.type === 'Exam' ? 'peach' : 'mint'}">${icon(itemIcon(item))}</span>
    <div class="item-title"><span>${isLecture ? 'Lecture ' + item.number : item.type + (staticPreview ? ' · Week ' + item.week : ' · Due ' + format(due(item)))}</span>
      <strong>${escape(item.title)}</strong></div>
    ${isLecture ? `${link(item.url, 'Watch', 'text-link')}
      ${staticPreview ? '' : `<button class="lecture-check ${done(item) ? 'checked' : ''}" data-action="lecture" data-id="${item.id}" aria-pressed="${Boolean(done(item))}" aria-label="Mark ${escape(item.title)} ${done(item) ? 'incomplete' : 'complete'}" title="Mark ${done(item) ? 'incomplete' : 'complete'}">${icon('check')}</button>`}`
      : `${staticPreview ? '' : `<span class="pill ${tone}">${label}</span>`}<button class="button small" data-action="assignment" data-id="${item.id}">Open</button>`}
  </div>`
}

function weekCard(week) {
  const group = week.items.map(item => items.get(item.id))
  const count = group.filter(done).length
  return `<details class="module" data-week="${week.number}" ${openWeeks.has(week.number) ? 'open' : ''}>
    <summary><span class="week-number">${String(week.number).padStart(2, '0')}</span>
      <span class="module-title"><small>Week ${week.number}</small><strong>${week.title}</strong></span>
      <span class="module-count">${count} / ${group.length}</span>${icon('chevron')}</summary>
    <div class="module-items">${group.map(itemRow).join('')}</div>
  </details>`
}

function overview() {
  const completed = [...items.values()].filter(done).length
  const percent = Math.round(completed / items.size * 100)
  const upcoming = [...items.values()].filter(item => item.type !== 'Lecture' && !done(item))
    .sort((a, b) => due(a).localeCompare(due(b))).slice(0, 4)
  const week = course[currentWeek() - 1]
  const stat = (glyph, tone, label, value, detail) => `<div class="stat"><span class="tile ${tone}">${icon(glyph)}</span><span>${label}</span><strong>${value}</strong><small>${detail}</small></div>`
  return `<section class="hero">
    <div class="hero-copy"><div class="eyebrow"><span></span> MIT OPENCOURSEWARE</div>
      <h1>Linear Algebra</h1><p>Follow Gilbert Strang’s 18.06 course in 10 weeks, from solving linear systems to singular value decomposition.</p>
      <a class="button hero-button" href="#${state || staticPreview ? 'modules' : 'register'}">${state || staticPreview ? 'View course modules' : 'Start learning'} ${icon('arrow')}</a>
    </div><div class="hero-art" aria-hidden="true"><div class="matrix"><span>1</span><span>0</span><span>λ</span><span>0</span><span>1</span><span>0</span><span>α</span><span>0</span><span>1</span></div></div>
    </section>
    <div class="dashboard">
      <div class="primary-column">
        ${staticPreview ? '' : `<section class="progress"><div class="section-heading"><h2>Your progress</h2><span>${percent}% complete</span></div>
          <progress aria-label="Course completion" max="${items.size}" value="${completed}"></progress>
          <div class="stats">
            ${stat('play', 'lavender', 'Lectures watched', state?.completed.length || 0, 'of 35 lectures')}
            ${stat('assignments', 'mint', 'Work submitted', state?.submissions.length || 0, 'of 14 assignments')}
            ${stat('reviews', 'peach', 'Peer reviews', state?.reviews.filter(r => r.score !== null).length || 0, 'reviews completed')}
          </div></section>`}
        <section><div class="section-heading"><h2>Course modules</h2><a class="text-link" href="#modules">View all ${icon('arrow')}</a></div>
        ${course.slice(week.number - 1, week.number + 2).map(weekCard).join('')}</section>
      </div>
      <div class="secondary-column">
        ${staticPreview ? '' : panel('Upcoming work', upcoming.length ? `<div class="agenda">${upcoming.map(item => `
          <button class="agenda-row" data-action="assignment" data-id="${item.id}">
            <span class="date-tile"><small>${format(due(item)).split(' ')[0]}</small><strong>${due(item).slice(-2)}</strong></span>
            <span><strong>${item.title}</strong><small>Week ${item.week} · ${status(item)[0] === 'Overdue' ? 'Overdue' : item.type}</small></span>${icon('arrow')}
          </button>`).join('')}</div>` : '<p class="empty">All homework and exams submitted.</p>', `<span class="muted">${icon('calendar')}</span>`)}
        ${panel('Course resources', `<div class="resource-links">
          ${link(textbook, icon('book') + '<span>Introduction to Linear Algebra<small>Strang · 4th edition for homework</small></span>')}
          <a href="#solutions">${icon('solutions')}<span>Official solutions<small>Problem sets and exams</small></span>${icon('arrow')}</a>
        </div>`)}
      </div>
    </div>`
}

function heading(title, description) {
  return `<div class="page-heading"><h1>${title}</h1><p>${description}</p></div>`
}

function assignments() {
  return heading('Assignments', staticPreview ? 'Browse the official MIT problem sets and exams.' : 'Submit one PDF per problem set or exam. It will be assigned to a classmate for feedback.') +
    ['Homework', 'Exam'].map(type => panel(type === 'Homework' ? 'Problem sets' : 'Exams',
      [...items.values()].filter(item => item.type === type).map(itemRow).join(''))).join('')
}

function solutions() {
  return heading('Solutions', 'Official MIT OpenCourseWare answer keys for checking submitted work and completing peer reviews.') +
    ['Homework', 'Exam'].map(type => panel(type === 'Homework' ? 'Problem set solutions' : 'Exam solutions',
      [...items.values()].filter(item => item.type === type).map(item => `
        <div class="item-row"><span class="tile lavender">${icon('solutions')}</span><div class="item-title"><strong>${item.title}</strong></div>${link(item.solution, 'View solution', 'text-link')}</div>`).join(''))).join('')
}

function reviews() {
  const entries = state?.reviews || []
  return heading('Peer reviews', 'Download assigned work, compare it with the official solutions, and send your score and feedback.') +
    (!entries.length ? `<div class="panel empty">${state ? 'No peer reviews assigned yet.' : '<a href="#login">Sign in</a> to see your assigned peer reviews.'}</div>` :
      [...entries].sort((a, b) => (a.score !== null) - (b.score !== null)).map(entry => {
        const item = items.get(entry.item)
        return panel(item.title, `<div class="review-body">
          <p>Submitted by <strong>${name(entry.author)}</strong></p>
          <div class="inline-links"><a class="button small" href="/api/files/${entry.id}">Download submission</a>${link(item.solution, 'Official solution', 'text-link')}</div>
          ${entry.score === null ? `<form data-form="review" data-id="${entry.id}" class="review-form">
            <label>Score out of 100<input name="score" type="number" min="0" max="100" step="1" required></label>
            <label>Feedback<textarea name="feedback" rows="3" maxlength="2000" required></textarea></label>
            <button class="button primary">Send review</button></form>` :
            `<p><strong>${entry.score}%</strong> · Review sent</p><p class="feedback">${escape(entry.feedback)}</p>`}
          </div>`)
      }).join(''))
}

function leaderboard() {
  const peerId = location.hash.split('/')[1]
  const peer = state?.peers.find(person => person.id === peerId)
  if (peer) return `<a class="text-link" href="#leaderboard">← Leaderboard</a>` +
    heading(escape(peer.username), 'Course progress') +
    panel('Completion', `<div class="review-body">
      <progress aria-label="Course completion" max="${items.size}" value="${peer.lectures + peer.submitted}"></progress>
      <p>${peer.lectures} of 35 lectures watched</p><p>${peer.submitted} of 14 assignments submitted</p>
      <p>${peer.reviewed} peer reviews completed</p></div>`)
  return heading('Leaderboard', 'Classmates are ranked by lectures watched and assignments submitted.') +
    (state ? panel('Class progress', `<div class="table-wrap"><table><thead><tr><th scope="col">Rank</th><th scope="col">Classmate</th><th scope="col">Lectures</th><th scope="col">Submitted</th><th scope="col">Progress</th></tr></thead>
      <tbody>${state.peers.map((person, i) => `<tr><td>${i + 1}</td><td><a href="#leaderboard/${person.id}">${escape(person.username)}</a>${person.id === state.user.id ? ' (you)' : ''}</td>
        <td>${person.lectures} / 35</td><td>${person.submitted} / 14</td><td>${Math.round((person.lectures + person.submitted) / items.size * 100)}%</td></tr>`).join('')}</tbody></table></div>`) :
      '<div class="panel empty"><a href="#login">Sign in</a> to see how your classmates are doing.</div>')
}

function auth(page) {
  const create = page === 'register'
  return `<section class="panel auth-panel">${heading(pages[page], create ? 'Your 10-week schedule starts today.' : 'Use the access key you received when you created your account.')}
    <form data-form="${page}">
      <label>Username<input name="username" autocomplete="username" minlength="2" maxlength="30" required></label>
      ${create ? '<label>Email<input type="email" name="email" autocomplete="email" maxlength="254" required></label>' :
      '<label>Access key<input type="password" name="accessKey" autocomplete="current-password" required></label>'}
      <button class="button primary">${pages[page]}</button>
    </form><p>${create ? 'Already registered? <a href="#login">Sign in</a>' : 'New here? <a href="#register">Create an account</a>'}</p>
  </section>`
}

function render() {
  const page = currentPage()
  frame(page)
  const views = { overview, assignments, solutions, reviews, leaderboard,
    modules: () => heading('Modules', staticPreview ? 'Browse the full 10-week study plan.' : 'Work through the course week by week. Mark each lecture complete after watching.') +
      '<div class="all-modules">' + course.map(weekCard).join('') + '</div>',
    register: () => auth('register'), login: () => auth('login') }
  main.innerHTML = views[page]()
  for (const detail of main.querySelectorAll('details')) {
    detail.querySelector('summary').addEventListener('click', () => {
      if (detail.open) openWeeks.delete(Number(detail.dataset.week))
      else openWeeks.add(Number(detail.dataset.week))
    })
  }
}

function showDialog(content) {
  dialog.innerHTML = content
  if (!dialog.open) dialog.showModal()
}

function openAssignment(item) {
  const entry = submission(item)
  const [label, tone] = status(item)
  showDialog(`<div class="dialog-top"><div><p class="muted">Week ${item.week}${staticPreview ? '' : ' · Due ' + format(due(item))}</p><h2 id="dialog-title">${item.title}</h2></div>
    <form method="dialog"><button class="icon-button" aria-label="Close">×</button></form></div>
    ${item.problems ? `<p>Exercise numbers for <em>Introduction to Linear Algebra</em>, 4th edition.</p><ul class="problems">${item.problems.map(problem => `<li>${escape(problem)}</li>`).join('')}</ul>` :
      `<p>${item.id === 'exam-4' ? 'Cumulative final exam.' : 'Set aside one hour for this exam.'}${staticPreview ? '' : ' Upload your written work as a PDF.'}</p>`}
    ${link(item.url, item.problems ? 'MIT assignment instructions' : 'Open exam', 'text-link')}
    ${staticPreview ? '' : `<div class="submission-box">
      ${entry ? `<span class="pill ${tone}">${label}</span><p>${entry.reviewer ? 'Reviewer · ' + name(entry.reviewer) : 'A reviewer will be assigned when another classmate joins.'}</p>
        ${entry.score === null ? '' : `<p class="feedback">${escape(entry.feedback)}</p>`}<a class="text-link" href="/api/files/${entry.id}">Download your submission</a>`
        : state ? `<form data-form="submit" data-id="${item.id}"><label>Your work <small>One PDF, up to 10 MB</small><input type="file" name="file" accept=".pdf,application/pdf" required></label><button class="button primary">Submit for peer review</button></form>`
        : '<p><a href="#login">Sign in</a> or <a href="#register">create an account</a> to submit work.</p>'}
    </div>`}<p class="form-error" role="alert"></p>`)
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]')
  if (!button || button.disabled) return
  const { action, id } = button.dataset
  if (action === 'assignment') return openAssignment(items.get(id))
  if (action === 'lecture' && !state) {
    location.hash = 'register'
    return
  }
  button.disabled = true
  notice.textContent = ''
  try {
    if (action === 'lecture') await api('lectures/' + id, 'POST', { done: !done(items.get(id)) })
    if (action === 'logout') await api('logout', 'POST')
    state = await api('state')
    if (action === 'logout') location.hash = 'overview'
    render()
    if (action === 'lecture') main.querySelector(`[data-action="lecture"][data-id="${id}"]`)?.focus()
  } catch (error) {
    notice.textContent = error.message
  } finally {
    button.disabled = false
  }
})

document.addEventListener('submit', async event => {
  const form = event.target
  const { form: action, id } = form.dataset
  if (!action) return
  event.preventDefault()
  const button = form.querySelector('button')
  if (button.disabled) return
  button.disabled = true
  const output = dialog.open ? dialog.querySelector('.form-error') : notice
  output.textContent = ''
  const fields = Object.fromEntries(new FormData(form))
  try {
    let key
    if (action === 'register') key = (await api('register', 'POST', { ...fields, start: today() })).accessKey
    if (action === 'login') await api('login', 'POST', fields)
    if (action === 'submit') await api('submit/' + id, 'POST', fields.file)
    if (action === 'review') await api('reviews/' + id, 'POST', { score: Number(fields.score), feedback: fields.feedback })
    state = await api('state')
    if (action === 'register' || action === 'login') {
      location.hash = 'overview'
      if (key) showDialog(`<h2 id="dialog-title">Save your access key</h2><p>Store this key somewhere safe. Use it with your username to sign in again.</p>
        <input readonly aria-label="Your access key" value="${escape(key)}">
        <form method="dialog"><button class="button primary">Continue to course</button></form>`)
    }
    render()
    if (action === 'submit') openAssignment(items.get(id))
    if (action === 'review') notice.textContent = 'Review sent.'
  } catch (error) {
    output.textContent = error.message
  } finally {
    button.disabled = false
  }
})

window.addEventListener('hashchange', () => {
  if (!course) return
  if (dialog.open && !dialog.querySelector('input[readonly]')) dialog.close()
  if (!staticPreview) notice.textContent = ''
  render()
  window.scrollTo(0, 0)
})

const initialData = staticPreview
  ? fetch('./course.json').then(response => {
    if (!response.ok) throw new Error('Could not load the course.')
    return response.json()
  }).then(data => [data, null])
  : Promise.all([api('course'), api('state')])

initialData.then(([data, account]) => {
  course = data
  state = account
  items = new Map(course.flatMap(week => week.items.map(item => [item.id, { ...item, week: week.number }])))
  openWeeks.add(currentWeek())
  if (staticPreview) notice.textContent = 'Course preview. Accounts, progress tracking, uploads, and peer grading are available in the full app.'
  render()
}).catch(error => { main.textContent = error.message })
