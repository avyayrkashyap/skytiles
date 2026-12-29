// npm test: checks the Option+Tab keys, Spaces, the tutorial and the skylight, and that SkyLight still delivers window events. Worth running after a macOS update.
const { app, BrowserWindow, ipcMain } = require('electron')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const assert = require('node:assert')
const { move, put, swap, places, rowOf } = require('./switcher.js')
const wait = ms => new Promise(done => setTimeout(done, ms))

function checkKeys() {
  const row = [{ windows: [1] }, { windows: [1, 2, 3] }, { windows: [] }, { pids: [1], windows: [1, 2] }]
  const after = keys => {
    const { at, win } = keys.split(' ').reduce(move, { row, at: 0, win: 0 })
    return `${at} ${win}`
  }
  assert.equal(after('tab'), '1 0')
  assert.equal(after('back'), '3 0')
  assert.equal(after('down down down down'), '0 0')
  assert.equal(after('up up'), '2 0')
  assert.equal(after('right'), '0 0') // its only window
  assert.equal(after('tab right'), '1 1')
  assert.equal(after('tab left'), '1 2')
  assert.equal(after('tab right right right'), '1 0')
  assert.equal(after('tab right down up'), '1 0') // starts at the first window again
  assert.equal(after('down down right'), '2 0') // no windows
  assert.equal(after('up right'), '3 0') // a Space is selected as a whole
}

function checkSpaces() {
  const w = (id, pid) => ({ id, pid })
  const ids = spaces => spaces.map(s => s.windows.map(m => m.id).join(',')).join(' | ')
  let spaces = put([], w(1, 10), 0)
  spaces = put(spaces, w(2, 20), 0)
  spaces = put(spaces, w(3, 10), spaces.length)
  assert.equal(ids(spaces), '1,2 | 3')
  assert.equal(ids(put(spaces, w(2, 20), 1)), '1 | 3,2') // moves, because a window is in one Space at most
  assert.equal(ids(put(spaces, w(3, 10), 0)), '1,2,3') // the emptied Space is gone
  assert.equal(ids(put(spaces, w(1, 10), null)), '2 | 3')
  // A Space is fresh from when it is made, also while windows come and go.
  assert.deepEqual(put(put([{ windows: [w(9, 90)] }], w(1, 10), 1), w(2, 20), 1).map(s => s.fresh), [undefined, true])
  // A chosen layout lasts until a window comes or goes, in that Space only.
  const chosen = spaces.map(s => ({ ...s, layout: 4 }))
  assert.deepEqual(put(chosen, w(5, 50), 1).map(s => s.layout), [4, undefined])
  assert.deepEqual(put(chosen, w(1, 10), 0).map(s => s.layout), [4, 4]) // it was there already
  // Two windows of a Space trade places, and the layout stays. Never with one that is somewhere else.
  assert.equal(ids(swap(put(chosen, w(5, 50), 0), 1, 5)), '5,2,1 | 3')
  assert.deepEqual(swap(chosen, 1, 2).map(s => s.layout), [4, 4])
  assert.equal(ids(swap(chosen, 1, 3)), '1,2 | 3')

  // Window 2 has closed, and id 3 now belongs to another app: neither is in a Space any more.
  spaces.forEach(s => delete s.fresh)
  const show = row => row.map(e => `${e.pid ?? 'space'}:${e.windows.map(m => m.id)}`).join(' ')
  const apps = [{ pid: 10, windows: [w(1, 10), w(4, 10)] }, { pid: 30, windows: [w(3, 30)] }, { pid: 40, windows: [] }]
  assert.equal(show(rowOf(apps, spaces, () => ({}))), 'space:1 30:3 40: 10:4')
  // Full screen, a window can't be beside the others.
  assert.equal(show(rowOf([{ pid: 10, windows: [{ ...w(1, 10), fullscreen: true }] }], spaces, () => ({}))), '10:1')
  // An app whose only window is in a Space shows only there, and comes back when it is taken out.
  spaces = put(spaces, w(3, 30), 0)
  assert.equal(show(rowOf(apps, spaces, () => ({}))), 'space:1,3 40: 10:4')
  assert.equal(show(rowOf(apps, put(spaces, w(3, 30), null), () => ({}))), 'space:1 30:3 40: 10:4')


  // The row is in order of use, Spaces too. The first app is the front one.
  const order = (used, ...members) => show(rowOf(used.map(([pid, ...windows]) => ({ pid, windows: windows.map(([id, used]) => ({ id, pid, used })) })),
    members.map(ids => ({ windows: ids.map(id => ({ id, pid: Math.floor(id / 10) * 10 })) })), () => ({})))
  assert.equal(order([[10, [11, 9]], [20, [21, 7]], [30, [31, 5]]], [21]), '10:11 space:21 30:31') // where its app was
  assert.equal(order([[10, [11, 9]], [20, [21, 8]], [30, [31, 5]]], [21, 11]), 'space:21,11 30:31') // in front, the next app follows
  assert.equal(order([[10, [11, 9], [12, 3]], [20, [21, 8]], [30, [31, 5]], [40, [41, 2]]], [11, 21]), 'space:11,21 30:31 10:12 40:41') // its other window is older
  assert.equal(order([[10, [12, 9], [11, 6]], [20, [21, 7]], [30, [31, 5]]], [11]), '10:12 20:21 space:11 30:31')
  // A fresh Space waits at the end, whatever is in it, and the app it took a window from stays where it was.
  const fresh = rowOf([{ pid: 10, windows: [{ ...w(1, 10), used: 9 }, w(2, 10)] }, { pid: 20, windows: [w(3, 20)] }], put([], w(1, 10), 0), () => ({}))
  assert.equal(show(fresh), '10:2 20:3 space:1')
  checkLayouts()
}

function checkLayouts() {
  const area = { x: 0, y: 40, width: 1000, height: 800 }
  const show = frames => frames.map(f => [f.x, f.y, f.width, f.height].join(',')).join(' ')
  assert.equal(show(places(2, area)), '8,48,488,784 504,48,488,784')
  assert.equal(show(places(3, area)), '8,48,322,784 338,48,322,784 668,48,322,784')
  assert.equal(show(places(4, area)), '8,48,488,388 504,48,488,388 8,444,488,388 504,444,488,388')

  assert.equal(show(places('1+2', area)), '8,48,488,784 504,48,488,388 504,444,488,388')

  const windows = [1, 2, 3, 4, 5].map(id => ({ id, pid: 1, x: id, y: id, width: 9, height: 9, used: id === 2 ? 7 : id === 1 ? 5 : 0 }))
  const space = (n, layout) => rowOf([{ pid: 1, windows }], [{ windows: windows.slice(0, n), layout }], () => area).find(e => e.pids)
  assert.deepEqual([1, 2, 3, 4, 5].map(n => space(n).layout), [1, 2, 3, 4, 4]) // by the number of windows
  assert.equal(show(space(1).frames), '8,48,984,784') // alone, it has the display to itself
  assert.equal(space(3, 2).layout, 2) // unless the person chose
  assert.deepEqual(space(3, 2).frames[2], space(3, 2).frames[0]) // no place left: behind the first
  assert.deepEqual(space(4, '1+2').frames[3], space(4, '1+2').frames[0])
  assert.equal(space(3).front, 1) // the one used last gets focus
}

// Every step shows the right words and buttons, and pressing the main button asks for the right thing.
async function checkTutorial() {
  const page = new BrowserWindow({ show: false, webPreferences: { preload: `${__dirname}/preload.js` } })
  await page.loadFile('tutorial.html')
  await page.webContents.executeJavaScript('window.seen = 0; window.skytiles.onTutorial(() => { seen++ }); 0')
  let sent = 0
  const at = async (step, state) => {
    page.webContents.send('tutorial', { step, did: [], allowed: false, pictures: false, hideOthers: false, ...state })
    sent++
    const asked = new Promise(done => ipcMain.once('tutorial', (_, action, value) => done(`${action} ${value}`)))
    const shown = await page.webContents.executeJavaScript(`(async () => {
      while (seen < ${sent}) await new Promise(done => setTimeout(done, 5)) // the message can come after this script
      const now = [...document.querySelectorAll('section')].filter(s => !s.hidden), buttons = [...now[0].querySelectorAll('button')]
      ;(buttons.find(b => b.className === 'main') ?? buttons[0]).click()
      return now.map(s => s.id) + ' | ' + buttons.map(b => b.textContent) + ' | ' + document.querySelectorAll('#progress .lit').length
    })()`)
    return `${shown} | ${await asked}`
  }
  assert.equal(await at(0), 'welcome | Get started | 0 | step 1')
  assert.equal(await at(1), 'access | Open System Settings | 1 | allow false')
  assert.equal(await at(1, { allowed: true }), 'access-on | Continue | 1 | step 2')
  assert.equal(await at(2), 'pictures | Allow pictures,Use icons | 2 | pictures false')
  assert.equal(await at(2, { pictures: true }), 'pictures-on | Continue | 2 | step 3')
  assert.equal(await at(3), 'switch | Skip | 3 | step 4')
  assert.equal(await at(3, { did: ['switch'] }), 'switch | Continue | 3 | step 4')
  assert.equal(await at(4, { did: ['switch'] }), 'space | Skip | 4 | step 5')
  assert.equal(await at(4, { did: ['space', 'switch'] }), 'space | Continue | 4 | step 5')
  assert.equal(await at(5), 'focus | Turn on,Not now | 5 | finish true')
  assert.equal(await at(5, { hideOthers: true }), 'focus | Keep on,Turn off | 5 | finish true')
  page.destroy()
}

// The skylight stands in for what is on its way, and never stays: not for a picture that can't be taken, and not once the overlay is gone.
async function checkSkylight() {
  const page = new BrowserWindow({ show: false, webPreferences: { preload: `${__dirname}/preload.js`, backgroundThrottling: false } })
  await page.loadFile('overlay.html')
  const after = async (channel, value, expected) => {
    page.webContents.send(channel, value)
    let found
    for (let i = 0; i < 10 && found !== expected; i++) { // once is enough for every fade, unless the Mac is busy
      await wait(400)
      found = await page.webContents.executeJavaScript(`[...document.querySelectorAll('#waiting > *, .picture > *')].map(n => n.className)
        + ' | ' + (document.getAnimations().length ? 'moving' : 'still')`)
    }
    assert.equal(found, expected)
  }
  const windows = [{ id: 7, pid: 1, app: 'A', title: '', width: 800, height: 600, corner: 16 }]
  const selection = { row: [{ pid: 1, name: 'A', windows }], at: 0, win: 0 }
  const image = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
  await after('open', 'skylight | moving') // the app list is late
  await after('select', selection, 'skylight | moving') // now the window's own
  await after('shot', { shot: 7 }, 'icon | still')
  await after('shot', { shot: 7, image }, 'shot | still')
  await after('select', null, ' | still')
  windows[0].id = 8
  await after('select', selection, 'skylight | moving')
  await after('select', null, ' | still')
  page.destroy()
}

app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  checkKeys()
  checkSpaces()
  await checkTutorial()
  await checkSkylight()
  const seen = []
  const listener = spawn(`${__dirname}/listener`)
  createInterface({ input: listener.stdout }).on('line', line => seen.push(JSON.parse(line)))
  await wait(700)
  const win = new BrowserWindow({ x: 60, y: 60, width: 200, height: 150, show: false })
  const id = Number(win.getMediaSourceId().split(':')[1])
  win.showInactive(); await wait(500)
  win.destroy(); await wait(1000)
  listener.kill()
  const mine = seen.filter(e => e.window === id)
  assert(mine.some(e => e.id === 1325), 'nothing arrived when the window opened')
  assert(mine.some(e => e.id === 811), 'nothing arrived before the window opened')
  // On the visible Space a closing window fades out (816); elsewhere it is destroyed straight away (1326).
  assert(mine.some(e => e.id === 816 || e.id === 1326), 'nothing arrived when the window closed')
  console.log(`ok, ${mine.length} events for the test window:`, mine.map(e => e.id).join(' '))
  app.exit(0)
}).catch(err => { console.error(err.message); app.exit(1) })
