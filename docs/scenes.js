// The three animations. Positions, sizes and layouts are the switcher's own: see place() in overlay.js and places() in switcher.js.
const $ = (sel, from = document) => from.querySelector(sel)
const svg = id => `<svg><use href="#${id}" /></svg>`
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
let paused = still

// ---- Things in a scene ----

function set(node, to) {
  node.at = { x: 0, y: 0, w: 680, h: 440, s: 1, tilt: 0, z: 1, o: 1, ...node.at, ...to }
  for (const name in node.at) node.style.setProperty(`--${name}`, node.at[name])
}

function jump(node, to) {
  node.style.transition = 'none'
  set(node, to)
  node.offsetWidth // draw it there first, so the next change animates
  node.style.transition = ''
}

function scene(id) {
  const root = $(id), world = $('.world', root), s = { root, world, on: false, stopped: false }
  const add = (name, html) => {
    const node = document.createElement('div')
    node.className = name
    node.innerHTML = html
    jump(node, { o: 0 })
    world.append(node)
    return node
  }
  s.win = (name, app = name) => Object.assign(add('win', name === 'note' ? '<div class="note"><b>Beach house</b><i style="width: 88%"></i><i style="width: 74%"></i><i style="width: 82%"></i><i style="width: 40%"></i></div>' : svg(name)), { app })
  s.site = (name, url) => add('win web', `<b>${url}</b><img data-site="${name}" alt="">`)
  s.hand = add('hand', svg('hand'))
  for (const tile of root.querySelectorAll('[data-app]')) tile.innerHTML = svg(`i-${tile.dataset.app}`)
  s.key = name => $(`[data-key=${name}]`, root)
  s.space = $('.space', world)
  s.plus = $('.plus', world)
  s.desk = $('.desk', world)
  if (s.desk) jump(s.desk, { o: 0 })
  new IntersectionObserver(([e]) => { s.on = e.isIntersecting }, { threshold: .15 }).observe($('.scene', root))
  // Time only passes while the scene is in sight and nothing is paused, so a loop carries on where it was.
  s.wait = ms => new Promise(done => {
    let last
    requestAnimationFrame(function tick(now) {
      if (s.stopped) return
      if (s.on && !paused) ms -= Math.min(50, now - (last ?? now))
      last = now
      ms > 0 ? requestAnimationFrame(tick) : done()
    })
  })
  s.press = async name => { s.key(name).classList.add('down'); await s.wait(170); s.key(name).classList.remove('down') }
  // Where something is, in the scene's own measure.
  s.middle = node => {
    const r = node.getBoundingClientRect(), o = world.getBoundingClientRect()
    return { x: (r.left + r.width / 2 - o.left) / k, y: (r.top + r.height / 2 - o.top) / k }
  }
  s.icons = wins => {
    s.space.classList.toggle('gone', !wins.length)
    s.space.innerHTML = wins.map(w => svg(`i-${w.app}`)).join('')
  }
  s.point = async (to, ms) => { set(s.hand, { ...to, o: 1, z: 40 }); await s.wait(ms) }
  // Drags a window onto the plus, or onto the Space once there is one.
  s.drag = async (win, wins) => {
    const { x, y } = win.at
    if (!s.hand.at.o) jump(s.hand, { x: x + 180, y: y + 200, s: 1 })
    await s.point({ x: x + 6, y: y + 10 }, 520)
    set(s.hand, { s: .86 })
    set(win, { s: Math.min(win.at.s, .34), z: 30, tilt: 0 })
    await s.wait(300)
    const tile = wins.length ? s.space : s.plus, to = s.middle(tile)
    set(win, { ...to, s: .13 })
    set(s.hand, { x: to.x + 6, y: to.y + 10 })
    await s.wait(260)
    tile.classList.add('over')
    await s.wait(330)
    set(s.hand, { s: 1 })
    set(win, { o: 0, s: .05 })
    tile.classList.remove('over')
    wins.push(win)
    s.icons(wins)
  }
  // Puts things in place without showing how they got there.
  s.cut = place => { root.classList.add('cut'); place(); root.offsetWidth; root.classList.remove('cut') }
  return s
}

// Where the windows of a Space go, from its middle. One without a place waits behind the first.
const GAP = 8
function frames(layout, w, h) {
  if (layout === '1+2') return [frames(2, w, h)[0], frames(4, w, h)[1], frames(4, w, h)[3]]
  const columns = layout === 4 ? 2 : layout, rows = layout / columns
  const fw = (w - GAP * (columns - 1)) / columns, fh = (h - GAP * (rows - 1)) / rows
  return Array.from({ length: layout }, (_, i) => ({ x: (i % columns) * (fw + GAP) + fw / 2 - w / 2, y: Math.floor(i / columns) * (fh + GAP) + fh / 2 - h / 2, w: fw, h: fh }))
}

function arrange(wins, layout, w, h, y) {
  const spots = frames(layout, w, h)
  wins.forEach((win, i) => {
    const f = spots[i] ?? spots[0]
    set(win, { ...f, y: f.y + y, s: 1, tilt: 0, o: 1, z: 10 - i })
  })
}

// ---- 1. Option+Tab, then two windows become a Space ----

function first() {
  const s = scene('#hero'), row = $('.row', s.root), FRONT = { y: 380, w: 680, h: 440, s: 1, z: 5 }
  const wins = { cal: s.win('cal'), note: s.win('note'), pics: s.win('coast', 'pics'), plan: s.win('plan') }
  const tiles = Object.fromEntries(Object.keys(wins).map(app => [app, $(`[data-app=${app}]`, s.root)]))
  let now = 'cal', together = []

  const option = on => { s.key('option').classList.toggle('down', on); row.classList.toggle('on', on) }
  const mark = tile => { for (const t of [...Object.values(tiles), s.space]) t.classList.toggle('picked', t === tile) }
  const go = (app, side) => {
    if (now && !together.includes(wins[now])) set(wins[now], { x: -480 * side, o: 0 })
    if (app) { jump(wins[app], { ...FRONT, x: 480 * side, o: 0 }); set(wins[app], { x: 0, o: 1 }) }
    mark(app ? tiles[app] : s.space)
    now = app
  }
  const area = () => Math.min(1010, half * 2 - 36)

  function reset() {
    together = []
    s.icons([])
    set(s.desk, { o: 0 })
    set(s.hand, { o: 0 })
    for (const app in wins) { tiles[app].classList.remove('gone'); jump(wins[app], { ...FRONT, x: 0, o: 0 }) }
    now = 'cal'
    mark(tiles.cal)
    set(wins.cal, { o: 1 })
  }

  async function play() {
    reset()
    await s.wait(1000)
    option(true)
    await s.wait(500)
    for (const app of ['note', 'pics', 'plan']) {
      s.press('tab')
      go(app, 1)
      await s.wait(950)
    }
    for (const [app, next] of [['plan', 'pics'], ['pics', 'note']]) {
      await s.drag(wins[app], together)
      tiles[app].classList.add('gone')
      go(next, -1)
      await s.wait(420)
    }
    set(s.hand, { o: 0 })
    await s.wait(350)
    s.press('tab')
    go(null, 1)
    const w = Math.min(760, half * 2 - 60)
    jump(s.desk, { y: 380, w: w + 24, h: 464, x: 480, o: 0 })
    set(s.desk, { x: 0, o: 1 })
    for (const win of together) jump(win, { x: 480, y: 380, s: 1, o: 0 })
    arrange(together, 2, w, 440, 380)
    await s.wait(1300)
    option(false) // let go, and they glide to their real places
    set(s.desk, { o: 0 })
    arrange(together, 2, area(), 560, 320)
    await s.wait(2400)
    for (const win of together) set(win, { o: 0 })
    await s.wait(300)
  }
  return { play, still() { reset(); option(true); go('pics', 1) } }
}

// ---- 2. The arrow keys move between one app's windows ----

function second() {
  const s = scene('#exact'), wins = [s.site('avyayrk', 'avyayrk.com'), s.site('skytiles', 'avyayrk.com/skytiles'), s.site('sip', 'drinksisip.com')]
  const option = on => { s.key('option').classList.toggle('down', on); $('.row', s.root).classList.toggle('on', on) }
  const stand = front => wins.forEach((win, i) => {
    const after = (i - front + 3) % 3, side = after === 1 ? 1 : -1, x = Math.min(522, half - 40)
    set(win, { y: 380, o: 1, ...after ? { x: x * side, s: .409, tilt: -34 * side, z: 4 } : { x: 0, s: 1, tilt: 0, z: 5 } })
    win.classList.remove('ring')
  })
  const ring = front => { stand(front); wins[front].classList.add('ring') }
  let front = 0
  const open = () => { stand(front); wins.forEach((win, i) => set(win, i === front ? { s: 1.12 } : { o: 0 })) }
  s.cut(open)
  async function play() {
    await s.wait(1600)
    option(true)
    stand(front) // the window in use stays in front, and only the arrow changes it
    await s.wait(1100)
    s.press('down')
    ring(front)
    await s.wait(900)
    for (let n = 0; n < 2; n++) { front = (front + 1) % 3; s.press('right'); ring(front); await s.wait(1000) }
    option(false)
    open()
  }
  return { play, still() { option(true); ring(1) } }
}

// ---- 3. A Space grows, and its layouts ----

function third() {
  const s = scene('#spaces'), wins = [s.win('note'), s.win('coast', 'pics'), s.win('plan'), s.win('cal')], presets = [...document.querySelectorAll('.preset')]
  let together = []
  const button = layout => presets.find(b => b.dataset.layout === String(layout))
  const show = layout => {
    const w = Math.min(760, half * 2 - 60)
    set(s.desk, { y: 380, w: w + 24, h: 484, o: 1 })
    arrange(together, layout, w, 460, 380)
    for (const b of presets) b.ariaPressed = b === button(layout)
  }
  // Windows wait at the sides until they are dragged into the Space.
  const aside = () => wins.forEach((win, i) => set(win, { x: (i % 2 ? 1 : -1) * 560, y: i < 2 ? 270 : 470, w: 680, h: 440, s: .27, tilt: 0, z: 2, o: 1 }))
  const all = () => { together = [...wins]; s.icons(together) }

  const rest = () => { together = []; s.icons([]); aside(); show(1) }
  s.cut(rest)
  async function play() {
    rest()
    await s.wait(900)
    for (const win of wins) {
      await s.drag(win, together)
      set(win, { s: .13, o: 1 })
      show(together.length)
      await s.wait(together.length === 1 ? 500 : 950)
      if (together.length !== 3) continue
      const to = s.middle(button('1+2'))
      await s.point({ x: to.x - 4, y: to.y }, 560)
      set(s.hand, { s: .86 })
      show('1+2')
      await s.wait(160)
      set(s.hand, { s: 1 })
      await s.wait(1300)
    }
    set(s.hand, { o: 0 })
    await s.wait(1800)
  }
  // From the first click on, the layouts are the visitor's.
  for (const b of presets) b.onclick = () => {
    s.stopped = true
    set(s.hand, { o: 0 })
    all()
    show(Number(b.dataset.layout) || b.dataset.layout)
  }
  return { play, still() { all(); together.pop(); s.icons(together); aside(); show('1+2') } }
}

// ---- Start ----

const button = $('#pause')
function draw() {
  $('path', button).setAttribute('d', paused ? 'M4 2l10 6-10 6z' : 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z')
  button.ariaLabel = paused ? 'Play animations' : 'Pause animations'
}
const scenes = [first(), second(), third()]
let started = false
function start() {
  if (started) return
  started = true
  for (const { play } of scenes) (async () => { for (;;) await play() })()
}
button.onclick = () => { paused = !paused; draw(); start() }
draw()
if (still) scenes.forEach(s => s.still())
else start()

// ---- Light or dark: follows the system until the visitor picks the other one ----

const toggle = $('#theme'), chosen = document.documentElement.dataset, system = matchMedia('(prefers-color-scheme: dark)')
const dark = () => chosen.theme ? chosen.theme === 'dark' : system.matches
function shade() {
  toggle.ariaPressed = dark()
  for (const page of document.querySelectorAll('[data-site]')) page.src = `sites/${page.dataset.site}${dark() && page.dataset.site !== 'sip' ? '-dark' : ''}.webp` // Drinks I Sip has one look
  // A sun to go light, a moon to go dark.
  $('path', toggle).setAttribute('d', dark() ? 'M10 6a4 4 0 0 1 0 8 4 4 0 0 1 0-8M10 1.5v1M10 17.5v1M1.5 10h1M17.5 10h1M4 4l.7.7M15.3 15.3l.7.7M4 16l.7-.7M15.3 4.7L16 4' : 'M17 11.6A7.3 7.3 0 0 1 8.4 3a7.3 7.3 0 1 0 8.6 8.6z')
}
toggle.onclick = () => {
  const next = dark() ? 'light' : 'dark'
  chosen.theme = next === (system.matches ? 'dark' : 'light') ? '' : next
  try { localStorage['skytiles-theme'] = chosen.theme } catch {}
  shade()
}
system.onchange = shade
shade()
