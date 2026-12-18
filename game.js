const $ = selector => document.querySelector(selector)
const room = location.hash.slice(1), host = !room
const cards = ['0','½','1','2','3','5','8','13','21','34','?','☕']
const players = new Map()
let peer, link, state, selected, timer, failed = false
let round = 1, revealed = false
if (!host) {
  $('h1').textContent = 'Join the table'
  $('#start').textContent = 'Join game'
  $('small').textContent = 'You’ll get a seat when you join.'
}
function fail(message) {
  failed = true
  clearTimeout(timer)
  $('p').textContent = message + ' '
  const retry = document.createElement('button')
  retry.textContent = 'Reload'
  retry.onclick = () => location.reload()
  $('p').append(retry)
  $('footer').hidden = $('#action').hidden = $('#copy').hidden = true
}
function publish() {
  const seats = Array.from(players, ([id,p]) => ({
    id, name:p.name, voted:!!p.vote, value:revealed ? p.vote : null
  }))
  const snapshot = {round, revealed, seats}
  for (const p of players.values()) if (p.conn?.open) p.conn.send(snapshot)
  draw(snapshot)
}
function accept(conn) {
  const id = conn.peer
  conn.on('data', data => {
    if (!conn.open || !data) return
    const p = players.get(id)
    if (!p && typeof data.name === 'string' && data.name.trim()) {
      players.set(id,{name:data.name.trim().slice(0,24),conn})
    } else if (p?.conn === conn && !revealed && data.round === round && cards.includes(data.vote)) {
      p.vote = data.vote
    } else return
    publish()
  })
  function leave() {
    if (players.get(id)?.conn === conn) {
      players.delete(id)
      publish()
    }
  }
  conn.on('close',leave)
  conn.on('error',leave)
}
$('form').onsubmit = event => {
  event.preventDefault()
  const name = $('input').value.trim()
  if (!name || failed) return
  $('#start').disabled = true
  $('p').textContent = 'Connecting…'
  timer = setTimeout(()=>fail('Couldn’t connect. Check your network and the invite link.'),25000)
  peer = new Peer()
  if (host) peer.on('connection',accept)
  peer.on('error', error => {
    if (host && state && error.type === 'webrtc') return
    fail(error.type === 'peer-unavailable' ? 'Table unavailable. Ask the host for a fresh link.' : 'Connection failed. Check your network.')
  })
  peer.on('disconnected',()=>{
    if (!peer.destroyed && !failed) peer.reconnect()
  })
  peer.on('open',id=>{
    if (failed || state || link) return
    if (host) {
      players.set(id,{name})
      publish()
    } else {
      link = peer.connect(room,{reliable:true})
      link.on('open',()=>link.send({name}))
      link.on('data',draw)
      link.on('close',()=>fail('The host disconnected.'))
      link.on('error',()=>fail('Lost connection to the table.'))
    }
  })
}
$('#copy').onclick = async () => {
  const url = location.href.split('#')[0]+'#'+(room || peer.id)
  try {
    await navigator.clipboard.writeText(url)
    $('#copy').textContent = 'Link copied!'
    setTimeout(()=>$('#copy').textContent='Copy invite link',1800)
  } catch { prompt('Copy this invite link', url) }
}
$('#action').onclick = () => {
  if (!host || failed) return
  if (revealed) {
    round++
    for (const p of players.values()) p.vote = null
  }
  revealed = !revealed
  publish()
}
for (const vote of cards) {
  const card = document.createElement('button')
  card.textContent = vote
  card.onclick = () => {
    if (state.revealed || failed) return
    selected = vote
    if (host) {
      players.get(peer.id).vote = vote
      publish()
    } else {
      link.send({round:state.round,vote})
      highlight()
    }
  }
  $('#deck').append(card)
}
function highlight() {
  for (const card of $('#deck').children) {
    card.disabled = state.revealed
    card.setAttribute('aria-pressed',String(card.textContent === selected))
  }
}
function draw(next) {
  if (failed) return
  clearTimeout(timer)
  if (!state) $('p').textContent = ''
  if (state?.round !== next.round) selected = null
  state = next
  const {seats,revealed,round} = state
  $('form').hidden = true
  $('article').hidden = $('footer').hidden = $('#copy').hidden = false
  $('#round').textContent = 'ROUND '+round
  const count = seats.filter(p=>p.voted).length
  $('h2').textContent = revealed ? 'Cards revealed' : count+' of '+seats.length+' voted'
  $('#action').hidden = !host
  $('#action').disabled = !count && !revealed
  $('#action').textContent = revealed ? 'Next round' : 'Reveal cards'
  $('#note').textContent = host ? (seats.length === 1 ? 'Copy the link to invite your team.' : '') :
    revealed ? 'Waiting for the next round' : 'The host reveals the cards.'
  $('#seats').replaceChildren()
  const curve = x => Math.sign(x)*Math.pow(Math.abs(x),.77)
  seats.forEach((p,i)=>{
    const a = 2*Math.PI*i/seats.length
    const seat = document.createElement('div')
    seat.className = p.id === peer.id ? 'player me' : 'player'
    seat.style.left = 50+49*curve(Math.sin(a))+'%'
    seat.style.top = 50+49*curve(Math.cos(a))+'%'
    const face = document.createElement('b'), name = document.createElement('span')
    if (p.voted && !revealed) face.className = 'back'
    else face.textContent = p.value || '–'
    name.textContent = p.name+(i===0?' ★':'')
    name.title = p.name+(i===0?' (host)':'')
    seat.append(face,name)
    $('#seats').append(seat)
  })
  highlight()
}
window.addEventListener('pagehide',()=>peer?.destroy())
