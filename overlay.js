const $ = id => document.getElementById(id)
const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

const icons = new Map() // pid -> image, sent once per app
const shots = new Map() // window id -> latest picture, ready to show. Kept in memory only.
const missed = new Set() // windows that couldn't be photographed
let selection = null
let showing = false // on screen, maybe before there is anything to select
let last = null // the place in the row that was drawn last, to tell which way the person moved
let landing = false // Option was let go, and windows are gliding to their real place
const still = matchMedia('(prefers-reduced-motion: reduce)')
let drag = null // { win, ghost, target, over } while a window is being dragged. Over: the window of its Space it would swap with

// Where a window stands, by how far it is from the front one. Values from the Paper design.
const FRONT = { x: 0, k: 1, tilt: 0, z: 9, o: 1 }
const SIDE = [
  { x: 478, k: .409, tilt: 34, z: 5, o: 1 },
  { x: 522, k: .356, tilt: 34, z: 4, o: 1 },
  { x: 522, k: .32, tilt: 34, z: 3, o: 0 },
]

// Windows after the front one wait on the right, the rest on the left. With an odd one out, the left gets it.
function place(i, front, count) {
  const after = (i - front + count) % count
  if (!after) return FRONT
  const right = Math.max(1, Math.floor((count - 1) / 2))
  const side = after <= right ? 1 : -1
  const depth = (side > 0 ? after : count - after) - 1
  const s = SIDE[Math.min(depth, SIDE.length - 1)]
  return { ...s, x: s.x * side, tilt: -s.tilt * side }
}

const fit = ({ width, height }) => Math.min(680 / width, 440 / height)

// An app's windows stand around the one that is selected. A Space's are where they will be on the display, only smaller.
// Seat: whose place it has there. Its own, unless it is about to swap.
function spot(entry, i, front, seat) {
  const { area, frames, windows } = entry
  if (!frames) {
    const k = Math.min(1, fit(windows[i]))
    return { ...place(i, front, windows.length), y: 0, w: windows[i].width * k, h: windows[i].height * k, r: windows[i].corner * k }
  }
  const f = frames[seat], k = fit(area)
  return { x: (f.x + f.width / 2 - area.x - area.width / 2) * k, y: (f.y + f.height / 2 - area.y - area.height / 2) * k,
    w: f.width * k, h: f.height * k, r: windows[i].corner * k, k: 1, tilt: 0, z: i === entry.front ? windows.length + 1 : windows.length - seat, o: 1 }
}

const SLIDE = 480 // how far windows travel when another app or Space is selected

function stand(node, p) {
  node.at = p
  const values = { x: `${p.x}px`, y: `${p.y}px`, w: `${p.w}px`, h: `${p.h}px`, r: `${p.r}px`, k: p.k, tilt: `${p.tilt}deg`, z: p.z, o: p.o }
  for (const name in values) node.style.setProperty(`--${name}`, values[name])
}

function leave(node, slide) {
  node.classList.add('leaving')
  stand(node, { ...node.at, y: node.at.y - slide, z: 0, o: 0 })
  node.leaving = setTimeout(() => node.remove(), slide ? 300 : 0)
}

// Keeps the node for a key that is already there, so CSS can animate what changed.
function sync(parent, items, key, make) {
  const old = new Map([...parent.children].map(n => [n.dataset.key, n]))
  const keys = items.map(item => String(key(item)))
  for (const [k, node] of old) if (k !== undefined && !keys.includes(k)) node.remove()
  return items.map((item, i) => {
    const node = old.get(keys[i]) ?? make(item)
    node.dataset.key = keys[i]
    if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null)
    return node
  })
}

const iconOf = pid => el('img', { src: icons.get(pid) ?? '', alt: '' })

function spaceIcons(pids) {
  const more = pids.length > 3 ? [el('span', { className: 'more' }, el('i'), el('i'), el('i'))] : []
  return [...pids.slice(0, 3).map(iconOf), ...more]
}

function windowNode(w) {
  const node = el('div', { className: 'window' }, el('div', { className: 'picture' }), el('p', {}, w.title || w.app),
    el('button', { className: 'remove' }, 'Remove from Space'))
  node.dataset.id = w.id
  return node
}

const FADE = 220

// This app's icon, playing with the icon of the one whose window is expected.
function skylight(pid) {
  const node = $('skylight').content.firstElementChild.cloneNode(true)
  node.style.setProperty('--wait', `${.12 + Math.random() * .2}s`) // or those of several windows would move as one
  if (icons.has(pid)) node.lastChild.replaceChildren(iconOf(pid))
  return node
}

// A window's picture, or the skylight while that is on its way, or its app's icon if it won't come. What was there makes way softly.
function fillPicture(node, w) {
  const shot = shots.get(w.id), kind = shot ? 'shot' : w.parked || missed.has(w.id) ? 'icon' : 'skylight'
  const picture = node.querySelector('.picture'), old = picture.lastChild
  if (shot ? old === shot : old?.className === kind) return
  const next = shot ?? (kind === 'skylight' ? skylight(w.pid) : Object.assign(iconOf(w.pid), { className: kind }))
  picture.append(next)
  if (!old) return
  if (old.className === 'skylight') old.animate({ opacity: 0, transform: still.matches ? 'none' : 'scale(1.4)' }, FADE)
  next.animate({ opacity: [0, 1] }, FADE).onfinish = () => { while (next.previousSibling) next.previousSibling.remove() }
}

// When the overlay opens, or when the app list is late and comes after that.
function arrive(late) {
  $('switcher').animate({ transform: [still.matches ? 'none' : 'scale(.97)', 'none'], opacity: [late ? 0 : 1, 1] }, { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' })
}

function render() {
  $('switcher').hidden = !selection
  landing = false
  if (!selection) {
    endDrag()
    last = null
    $('stage').replaceChildren()
    return
  }
  const { row, at, win } = selection
  const current = row[at], { windows } = current
  $('switcher').className = ''
  $('switcher').classList.toggle('dragging', !!drag)
  $('switcher').classList.toggle('in-space', !!current.pids)
  if (current.pids) {
    const k = fit(current.area)
    $('desk').style.setProperty('--w', `${current.area.width * k}px`)
    $('desk').style.setProperty('--h', `${current.area.height * k}px`)
    for (const node of $('layouts').children) {
      const picked = node.dataset.layout === String(current.layout)
      node.classList.toggle('picked', picked)
      node.ariaPressed = picked
    }
  }

  const tiles = (parent, entries) => sync(parent, entries, e => e.pid ?? `${e.space}:${e.pids}`,
    e => el('div', { ariaLabel: e.name ?? 'Space' }, ...e.pid ? [iconOf(e.pid)] : spaceIcons(e.pids))).forEach((node, i) => {
    const { pids, space, windows } = entries[i]
    node.className = ['tile', pids && 'space', pids?.length === 1 && 'one', entries[i] === current && 'picked', !windows.length && 'bare'].filter(Boolean).join(' ')
    node.dataset.at = row.indexOf(entries[i])
    if (pids) node.dataset.to = space
  })
  tiles($('apps'), row.filter(e => !e.fresh))
  tiles($('making'), row.filter(e => e.fresh)) // a new Space takes the plus's place, and the plus moves over

  const name = current.name ?? [...new Set(windows.map(w => w.app))].join(', ')
  if ($('name').textContent !== name) $('name').replaceChildren(el('span', {}, name)) // a new node, so it fades in

  const steps = last === null ? 0 : (at - last + row.length) % row.length
  // Down the row, windows come in from below. One step can wrap round the end, and still counts as going that way.
  const slide = SLIDE * (steps === 1 ? 1 : steps === row.length - 1 ? -1 : Math.sign(steps && at - last))
  last = at

  $('none')?.remove()
  const onStage = new Map([...$('stage').children].map(node => [Number(node.dataset.id), node]))
  for (const [id, node] of onStage) if (!node.leaving && !windows.some(w => w.id === id)) leave(node, slide)
  const from = drag ? windows.findIndex(w => w.id === drag.win.id) : -1
  const seat = i => from < 0 || drag.over === null ? i : i === from ? drag.over : i === drag.over ? from : i
  windows.forEach((w, i) => {
    const p = spot(current, i, win, seat(i))
    const known = onStage.get(w.id) // still here, or on its way out: it turns around from where it is
    const node = known ?? windowNode(w)
    clearTimeout(node.leaving)
    node.leaving = null
    node.className = `window${p.k === 1 ? ' front' : p.z < 5 ? ' behind' : ''}${drag?.win.id === w.id ? ' lifted' : ''}`
    node.dataset.win = i
    fillPicture(node, w)
    if (!known) {
      stand(node, { ...p, y: p.y + slide, o: slide ? 0 : p.o })
      $('stage').append(node)
      node.offsetWidth // draw it there first, so the next line animates
    }
    stand(node, p)
  })
  if (!windows.length) {
    $('stage').append(el('p', { id: 'none' }, el('strong', {}, `${current.name} has no open windows`), 'Let go of Option to switch to it anyway.'))
  }
}

// Dragging a window onto the plus or a Space. From a Space also back onto the apps, or onto another of its windows.
let pressed = null // where the button went down, until it moves far enough to be a drag

function targetAt(x, y) {
  const node = document.elementFromPoint(x, y)
  const tile = node?.closest('[data-to]')
  if (tile) return drag.win.fullscreen ? null : tile
  return selection.row[selection.at].pids ? node?.closest('#apps') : null
}

// The window that the dragged one would swap with. By the places in the layout, because the windows themselves are moving.
function overAt(x, y) {
  const { windows, frames, area, front } = selection.row[selection.at]
  const from = windows.findIndex(w => w.id === drag.win.id)
  if (!frames || from < 0) return null
  const desk = $('desk').getBoundingClientRect(), k = fit(area)
  const dx = (x - desk.x - desk.width / 2) / k + area.x + area.width / 2, dy = (y - desk.y - desk.height / 2) / k + area.y + area.height / 2
  const edge = 4 // half the gap between places, so that crossing it doesn't count as leaving
  const inside = f => dx > f.x - edge && dx < f.x + f.width + edge && dy > f.y - edge && dy < f.y + f.height + edge
  if (inside(frames[from])) return null
  const here = windows.map((_, i) => i).filter(i => inside(frames[i]))
  return here.includes(front) ? front : here[0] ?? null // the one on top
}

function startDrag(node, win) {
  const ghost = el('div', { id: 'ghost' }, node.querySelector('.picture').cloneNode(true))
  ghost.style.cssText = node.style.cssText
  document.body.append(ghost)
  drag = { win, ghost, target: null, over: null }
  window.skytiles.drag(true)
  const { pids, windows } = selection.row[selection.at]
  $('note').textContent = win.fullscreen ? `${win.title || win.app} is full screen, so it can't join a Space. Take it out of full screen first.`
    : !pids ? '' : windows.length > 1 ? 'Drop it on another window to swap them, or on your apps to take it out of this Space.' : 'Drop it on your apps to take it out of this Space.'
  render()
}

function endDrag() {
  if (!drag) return
  drag.ghost.remove()
  drag.target?.classList.remove('over')
  drag = null
  $('note').textContent = ''
}

addEventListener('pointerdown', e => {
  if (e.button || !selection) return
  const node = e.target.closest('.window')
  pressed = { x: e.clientX, y: e.clientY, node, win: node && selection.row[selection.at].windows[node.dataset.win] }
})
addEventListener('pointermove', e => {
  if (!drag && pressed?.win && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 4) startDrag(pressed.node, pressed.win)
  if (!drag) return
  drag.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
  const over = overAt(e.clientX, e.clientY)
  if (over !== drag.over) { drag.over = over; render() } // before the target lights up: drawing puts that out
  const target = targetAt(e.clientX, e.clientY)
  drag.target?.classList.remove('over')
  target?.classList.add('over')
  drag.target = target
  drag.ghost.classList.toggle('small', !!target)
})
addEventListener('pointerup', e => {
  const wasPressed = pressed
  pressed = null
  if (drag) {
    const target = targetAt(e.clientX, e.clientY), over = overAt(e.clientX, e.clientY)
    if (over !== null) window.skytiles.swap(drag.win.id, selection.row[selection.at].windows[over].id)
    else if (target) window.skytiles.drop(drag.win.id, target.dataset.to === 'new' ? 'new' : target.dataset.to ? Number(target.dataset.to) : null)
    endDrag()
    window.skytiles.drag(false)
    if (over === null) render() // after a swap, the answer does it. Until then they would start to go back
  } else if (wasPressed && selection) {
    const tile = e.target.closest('.tile')
    const layout = e.target.closest('.layout')
    const current = selection.row[selection.at]
    const front = current.pids ? null : current.windows[selection.win] // the plus takes one window, not a whole Space
    if (e.target.closest('.remove')) window.skytiles.drop(wasPressed.win.id, null)
    else if (layout) window.skytiles.arrange(layout.dataset.layout)
    else if (tile?.id === 'new') { if (front && !front.fullscreen) window.skytiles.drop(front.id, 'new') }
    else if (tile) window.skytiles.pick(Number(tile.dataset.at))
    else if (wasPressed.win && !current.pids) window.skytiles.pick(selection.at, Number(wasPressed.node.dataset.win))
  }
})
addEventListener('pointercancel', () => {
  pressed = null
  if (!drag) return
  endDrag()
  window.skytiles.drag(false)
  render()
})

window.skytiles.onApps(apps => {
  for (const a of apps) if (a.icon) icons.set(a.pid, a.icon)
  const open = new Set(apps.flatMap(a => a.windows.map(w => w.id)))
  for (const id of shots.keys()) if (!open.has(id)) shots.delete(id)
})
window.skytiles.onOpen(() => {
  showing = true
  if (selection) arrive()
  else document.body.append(el('div', { id: 'waiting' }, skylight()))
})
window.skytiles.onSelect(next => {
  const late = showing && next && !selection
  selection = next
  showing &&= !!next
  render()
  const waiting = $('waiting')
  if (!next) waiting?.remove()
  if (!late) return
  arrive(true)
  waiting.animate({ opacity: 0 }, FADE).onfinish = () => waiting.remove()
})
window.skytiles.onShot(async ({ shot, image }) => {
  const img = el('img', { className: 'shot', src: image ?? '', alt: '' })
  // Decoded first, or it could hold up a frame in the middle of a slide. That fails if there is no image.
  try { await img.decode(); shots.set(shot, img) } catch { missed.add(shot) }
  const node = $('stage').querySelector(`[data-id="${shot}"]`)
  const w = selection?.row[selection.at].windows.find(w => w.id === shot)
  if (node && w) fillPicture(node, w)
})
window.skytiles.onLand(({ going, bounds }) => {
  if (!selection) return
  landing = true
  $('switcher').className = 'landing'
  const zoom = bounds.width / innerWidth // screen points per CSS pixel
  // The point that windows stand around. Not from getBoundingClientRect: the sheet may still be growing as it opens.
  const stage = { x: (innerWidth - $('switcher').offsetWidth) / 2 + $('stage').offsetLeft, y: (innerHeight - $('switcher').offsetHeight) / 2 + $('stage').offsetTop }
  const to = new Map(going) // window id -> where it is on the display
  for (const node of $('stage').querySelectorAll('.window')) {
    const f = to.get(Number(node.dataset.id))
    if (node.leaving) continue
    if (!f) { stand(node, { ...node.at, o: 0 }); continue }
    stand(node, {
      ...node.at, tilt: 0, o: 1,
      x: (f.x + f.width / 2 - bounds.x) / zoom - stage.x,
      y: (f.y + f.height / 2 - bounds.y) / zoom - stage.y,
      k: f.width / zoom / node.at.w,
    })
  }
})
