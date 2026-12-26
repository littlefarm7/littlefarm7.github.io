/* Nossa Fazenda 💛 — camada de multiplayer/chat/recadinho injetada por cima do stardewplanner.com
 * Sincroniza o plano (localStorage spv2-save-<slot>) via MQTT (HiveMQ público, mensagem retida) + merge de itens. */
(function () {
'use strict';
if (window.__NFM_LOADED__) return; window.__NFM_LOADED__ = true;
function $(id) { return document.getElementById(id); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
function rid(n) { var c = 'abcdefghijkmnpqrstuvwxyz23456789', o = ''; for (var i = 0; i < (n || 10); i++) o += c.charAt(Math.floor(Math.random() * c.length)); return o; }
function clean(v, m) { return typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, m) : ''; }

var LOVE = [
 'Myrella, meu amor, minha Momolada <3: você é o meu lugar favorito no mundo. Em qualquer estação, com qualquer clima, eu escolho você — hoje, amanhã e em todas as fazendas que a gente ainda vai viver. 💛',
 'Se a vida fosse um Stardew Valley, eu plantaria um campo inteiro de flores só pra ver você sorrir. Te amo, Myrella. 🌷',
 'Oie, Momolada <3! Passando só pra lembrar: você é amada, é especial e é a minha pessoa favorita no mundo inteiro. 💌',
 'Toda fazenda precisa de sol, água e carinho — e a minha sorte é que eu tenho você, Myrella. Meu coração é todinho seu, Momolada <3. 🌻',
 'Contigo até dia de chuva na fazenda fica bonito. Você é a minha pessoa favorita, Myrella. Te amo demais, Momolada <3. 💛',
 'Se eu pudesse escolher de novo, escolheria você mil vezes: Myrella, a dona do meu coração e das minhas melhores aventuras. 💛',
 'Nossa fazenda vai ficar linda, mas nada vai ser mais bonito do que a sua risada, Momolada <3. Te amo, Myrella. 🌻✨',
 'Myrella, você é o meu sol, a minha colheita favorita e o meu final feliz. Te amo, minha Momolada <3. 💛'
];
var EMOTES = [['heart','💛','coração'],['happy','😄','feliz'],['laugh','😂','riso'],['sad','😢','triste'],['angry','😠','raiva'],['surprised','😲','surpresa'],['kiss','😘','beijo'],['wave','👋','oi'],['sunflower','🌻','girassol'],['sparkle','✨','brilho'],['idea','💡','ideia'],['music','🎵','música'],['sleep','😴','sono'],['question','❓','dúvida'],['yes','✔️','sim'],['no','✖️','não']];
var EMAP = {}; EMOTES.forEach(function (e) { EMAP[e[0]] = e; });
var CHAT_MAX = 60, BROKER = 'wss://broker.hivemq.com:8884/mqtt';
var profileName = clean(localStorage.getItem('nfm-name') || '', 20).trim();
var clientId = '';
try { clientId = sessionStorage.getItem('nfm-client') || ''; if (!/^[a-z0-9]{10,24}$/.test(clientId)) { clientId = rid(14); sessionStorage.setItem('nfm-client', clientId); } } catch (e) { clientId = rid(14); }
var me = 'nfm' + clientId;

/* ------------------------------ UI injetada ------------------------------ */
var root = document.createElement('div'); root.id = 'nfm-root';
root.innerHTML = [
'<div class="nfm-splash" id="nfmSplash"><div class="nfm-love">',
 '<div class="nfm-kicker">✨ uma mensagem do seu amor antes de começar ✨</div>',
 '<div class="nfm-flowers"><span>🌻</span><span>💛</span><span>🌻</span></div>',
 '<h1 class="nfm-for">Para a minha <em>Momolada &lt;3</em></h1><h2 class="nfm-name">Myrella</h2>',
 '<p class="nfm-lovetext" id="nfmLovetext"></p>',
 '<button type="button" class="nfm-btn primary" id="nfmSplashGo">Entrar no nosso cantinho 💛</button>',
 '<div class="nfm-sign">com todo o amor do seu namorado · feito só pra você 🌻</div></div></div>',
'<div class="nfm-dock" id="nfmDock">',
 '<button type="button" class="nfm-dbtn" id="nfmShareBtn" title="Multiplayer: compartilhar nosso plano">💌</button>',
 '<button type="button" class="nfm-dbtn" id="nfmChatBtn" title="Chat (T)">💬<span class="nfm-dot" id="nfmChatDot" hidden></span></button>',
 '<button type="button" class="nfm-dbtn" id="nfmNoteBtn" title="Recadinho da Momolada <3">💛</button>',
'</div>',
'<div class="nfm-modal" id="nfmShareModal" hidden><div class="nfm-mbg" data-nfm-close="nfmShareModal"></div><div class="nfm-card">',
 '<button type="button" class="nfm-x" data-nfm-close="nfmShareModal">✕</button><h2>Compartilhar nosso plano 💌</h2>',
 '<div class="nfm-field"><label>Seu nome (aparece no chat e para o amor)</label><input type="text" id="nfmNameInput" maxlength="20" placeholder="ex.: Myrella" autocomplete="off"></div>',
 '<div id="nfmShareEmpty"><p>Crie um <b>link mágico</b> para esta fazenda. Quem abrir o link entra no mesmo plano e edita junto com você, em tempo real (multiplayer).</p>',
 '<ul class="nfm-points"><li>💛 Vocês dois editam o mesmo mapa ao mesmo tempo.</li><li>📱 Funciona no computador e no celular.</li><li>💾 O plano fica salvo sozinho em cada aparelho.</li></ul>',
 '<button type="button" class="nfm-btn primary wide" id="nfmCreateRoom">Criar nosso link compartilhado</button></div>',
 '<div id="nfmShareLive" hidden><div class="nfm-status" id="nfmStatus">Conectando...</div>',
 '<label class="nfm-lab" for="nfmShareUrl">Link do nosso plano</label><div class="nfm-copyrow"><input type="text" id="nfmShareUrl" readonly><button type="button" class="nfm-btn primary" id="nfmCopy">🔗 Copiar</button></div>',
 '<div class="nfm-share-actions"><a class="nfm-btn wa" id="nfmWa" target="_blank" rel="noopener">🟢 Mandar no WhatsApp</a><button type="button" class="nfm-btn ghost" id="nfmWave">👋 Oi</button><button type="button" class="nfm-btn ghost" id="nfmKiss">💋 Beijinho</button></div>',
 '<div class="nfm-qr" id="nfmQr"></div><p class="nfm-mini">Quem tiver o link consegue ver e editar o plano — guardem só entre vocês. 🤫</p>',
 '<button type="button" class="nfm-linkbtn" id="nfmLeave">Sair desta sala (o plano continua salvo aqui)</button></div>',
'</div></div>',
'<div class="nfm-modal" id="nfmNoteModal" hidden><div class="nfm-mbg" data-nfm-close="nfmNoteModal"></div><div class="nfm-card"><button type="button" class="nfm-x" data-nfm-close="nfmNoteModal">✕</button>',
 '<h2>Recadinho da Momolada &lt;3</h2><p class="nfm-recado" id="nfmRecado"></p><button type="button" class="nfm-btn primary small" id="nfmRecadoNext">💌 Outro recadinho</button>',
 '<p class="nfm-mini" style="margin-top:14px!important">Para a minha Momolada &lt;3 — Myrella 💛</p></div></div>',
'<div class="nfm-chat" id="nfmChat"><div class="nfm-chat-log" id="nfmChatLog" aria-live="polite"></div>',
 '<form class="nfm-chat-box" id="nfmChatForm" autocomplete="off" hidden><button type="button" class="nfm-ebtn" id="nfmEmoteBtn" title="Emotes (/emote coração)">☺</button>',
 '<input type="text" id="nfmChatInput" maxlength="240" placeholder="Digite uma mensagem..." autocomplete="off" aria-label="Mensagem do chat"><button type="submit" class="nfm-send" title="Enviar (Enter)">➤</button></form>',
 '<div class="nfm-emotes" id="nfmEmotes" hidden></div></div>',
'<div class="nfm-bubble" id="nfmBubble" hidden></div>',
'<div class="nfm-toasts" id="nfmToasts" aria-live="polite"></div><div class="nfm-burst" id="nfmBurst" aria-hidden="true"></div>'
].join('');
document.body.appendChild(root);
root.insertAdjacentHTML('beforeend', [
 '<button type="button" class="nfm-dbtn nfm-reset" id="nfmResetBtn" title="Resetar o mapa (tirar tudo que foi colocado)"><span class="nfm-reset-ico">🧹</span><span class="nfm-reset-txt">Resetar 💖</span><i class="nfm-spark s1">✨</i><i class="nfm-spark s2">💖</i></button>',
 '<div class="nfm-modal" id="nfmResetModal" hidden><div class="nfm-mbg" data-nfm-close="nfmResetModal"></div><div class="nfm-card nfm-reset-card">',
 '<button type="button" class="nfm-x" data-nfm-close="nfmResetModal">✕</button>',
 '<div class="nfm-reset-emoji">🧹✨💖</div><h2>Resetar o mapinha?</h2>',
 '<p>Isso tira <b>tudo que vocês colocaram</b> no mapa e deixa a fazenda novinha em folha (casinha, estufa, caixa de envio e caixinha de correio continuam).</p>',
 '<p class="nfm-mini">Fica guardado um backuizinho por 10 minutos: se mudar de ideia, aparece um botãozinho <b>↩️ Desfazer reset</b>.</p>',
 '<div class="nfm-reset-actions"><button type="button" class="nfm-btn ghost" data-nfm-close="nfmResetModal">Deixa quieto 😅</button><button type="button" class="nfm-btn nfm-btn-frill" id="nfmResetConfirm">✨ Resetar tudo 💖</button></div>',
 '</div></div>',
 '<button type="button" class="nfm-undo-reset" id="nfmUndoReset" hidden>↩️ Desfazer reset</button>'
].join(''));
(function () {
 var b = $('nfmResetBtn'); var dock = $('nfmDock'); if (b && dock) dock.appendChild(b);
 root.insertAdjacentHTML('beforeend', '<button type="button" class="nfm-dbtn nfm-undo-pill" id="nfmUndoBtn" title="Desfazer (Ctrl+Z)"><span class="nfm-undo-ico">↩️</span><span class="nfm-undo-txt">Desfazer</span><kbd>Ctrl+Z</kbd></button><button type="button" class="nfm-dbtn nfm-redo-pill" id="nfmRedoBtn" title="Refazer (Ctrl+Y)"><span class="nfm-undo-ico">↪️</span><span class="nfm-undo-txt">Refazer</span><kbd>Ctrl+Y</kbd></button>');
 if (dock) { dock.appendChild($('nfmUndoBtn')); dock.appendChild($('nfmRedoBtn')); }
})();
var recadoIdx = Math.floor(Math.random() * LOVE.length);
function setRecado() { $('nfmRecado').textContent = '“' + LOVE[recadoIdx] + '”'; }
setRecado(); $('nfmRecadoNext').onclick = function () { recadoIdx = (recadoIdx + 1) % LOVE.length; setRecado(); };
$('nfmLovetext').textContent = LOVE[Math.floor(Math.random() * LOVE.length)];
var splashOpen = true, splashTimer = null;
function splashAlreadyDone() { try { return sessionStorage.getItem('nfm-splash-done') === '1'; } catch (e) { return false; } }
function markSplashDone() { try { sessionStorage.setItem('nfm-splash-done', '1'); } catch (e) {} }
function skipSplash() { splashOpen = false; var sp = $('nfmSplash'); if (sp) sp.style.display = 'none'; }
function closeSplash(skipFlag) {
 if (!splashOpen) return; splashOpen = false; clearTimeout(splashTimer); markSplashDone();
 $('nfmSplash').classList.add('leaving'); burst(12, ['💛', '🌻', '💕', '✨']);
 setTimeout(function () { $('nfmSplash').style.display = 'none'; }, 540);
 if (!skipFlag) onSplashDone();
}
$('nfmSplashGo').onclick = function (e) { e.preventDefault(); e.stopPropagation(); closeSplash(); };
$('nfmSplash').addEventListener('click', function (e) { if (e.target === $('nfmSplash')) closeSplash(); });
document.addEventListener('keydown', function (e) { if (!splashOpen) return; var t = ((e.target && e.target.tagName) || '').toLowerCase(); if (t === 'input' || t === 'textarea') return; if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSplash(); } }, true);
splashTimer = setTimeout(closeSplash, 11000);
function splashVisible() { return splashOpen; }
function onSplashDone() { if (pendingRoomJoin) { var id = pendingRoomJoin; pendingRoomJoin = null; joinRoom(id, false); } }

function toast(msg, type) {
 var w = $('nfmToasts'), el = document.createElement('div'); el.className = 'nfm-toast' + (type === 'love' ? ' love' : ''); el.textContent = msg; w.appendChild(el);
 while (w.children.length > 4) w.removeChild(w.firstChild);
 setTimeout(function () { el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260); }, 3600);
}
function burst(n, pool) {
 var box = $('nfmBurst'); pool = pool || ['💛', '💖', '🌻', '💕', '✨'];
 for (var i = 0; i < n; i++) { var s = document.createElement('span'); s.textContent = pool[Math.floor(Math.random() * pool.length)]; s.style.left = (6 + Math.random() * 88) + 'vw'; s.style.fontSize = (20 + Math.random() * 22) + 'px'; s.style.animationDelay = (Math.random() * .45) + 's'; box.appendChild(s); (function (nd) { setTimeout(function () { if (nd.parentNode) nd.parentNode.removeChild(nd); }, 3900); })(s); }
}
function openModal(id) { $(id).hidden = false; }
function closeModal(id) { $(id).hidden = true; }
root.querySelectorAll('[data-nfm-close]').forEach(function (b) { b.addEventListener('click', function () { closeModal(b.getAttribute('data-nfm-close')); }); });

/* ------------------------------ ponte com o app original ------------------------------ */
var busy = false, userPanelY = 25, panelIsSaves = false, pendingRemote = null;
function isSavesOpen() { var b = findBtn('Save Farm'); return !!(b && b.getClientRects().length); }
function findBtn(txt) { var bs = document.querySelectorAll('button'); for (var i = 0; i < bs.length; i++) if ((bs[i].textContent || '').trim() === txt && bs[i].getClientRects().length) return bs[i]; return null; }
var ICON_BY_Y = { 25: 'robin.png', 73: 'cobblestone_path-icon', 121: 'wood_fence-icon', 169: 'hammer.png', 217: 'quality_sprinkler', 264: 'parsnip-icon', 312: 'apple-icon', 360: 'oak-icon', 408: 'blue_armchair_down', 456: 'wall-icon', 504: 'floor-icon', 552: 'settings.svg', 600: 'saves.svg', 647: 'info_alert.svg' };
function findIcon(y) {
 var key = ICON_BY_Y[y]; if (!key) return null;
 var imgs = document.querySelectorAll('img');
 for (var i = 0; i < imgs.length; i++) {
   var im = imgs[i], src = im.getAttribute('src') || '';
   if (src.indexOf(key) !== -1 && im.getBoundingClientRect().width > 0) return im;
 }
 return null;
}
function clickToolbar(y) { var el = findIcon(y); if (el) { try { el.click(); } catch (e) { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); } } }
// rastreia qual painel o usuário estava vendo (para restaurar depois das automações)
window.addEventListener('click', function (e) {
 if (busy) return;
 var t = e.target; if (!t || !t.closest || t.closest('#nfm-root')) return;
 var im = t.tagName === 'IMG' ? t : (t.querySelector ? t.querySelector('img') : null);
 if (!im) return; var src = im.getAttribute('src') || '';
 for (var ky in ICON_BY_Y) {
   if (Object.prototype.hasOwnProperty.call(ICON_BY_Y, ky) && src.indexOf(ICON_BY_Y[ky]) !== -1) {
     var k = +ky;
     document.documentElement.classList.remove('nfm-panel-closed');
     if (k === 600) { panelIsSaves = !panelIsSaves; } else { panelIsSaves = false; userPanelY = k; }
     break;
   }
 }
}, true);
async function capturePlan() {
 if (busy) return null; busy = true;
 var wasSaves = isSavesOpen(), restoreY = userPanelY;
 try {
   if (!wasSaves) { clickToolbar(600); await sleep(140); }
   var b = findBtn('Save Farm'); if (b) b.click();
   await sleep(70);
   var slot = localStorage.getItem('spv2-save-slot') || '1';
   var raw = localStorage.getItem('spv2-save-' + slot);
   if (!wasSaves) { clickToolbar(600); await sleep(70); if (restoreY !== 600) { clickToolbar(restoreY); await sleep(80); } }
   return raw && raw !== 'null' && raw !== 'undefined' ? raw : null;
 } catch (e) { busy = false; return null; } finally { busy = false; }
}
async function applyPlan(planJson) {
 if (busy || !planJson) { if (planJson) pendingApply = planJson; return false; }
 busy = true;
 var wasSaves = isSavesOpen(), restoreY = userPanelY;
 try {
   if (!wasSaves) { clickToolbar(600); await sleep(160); }
   var imp = findBtn('Import Plan');
   if (!imp) { busy = false; return false; }
   var input = imp.parentElement.querySelector('input[type=file]');
   var dt = new DataTransfer(); dt.items.add(new File([planJson], 'nfm-plan.json', { type: 'application/json' }));
   input.files = dt.files; imp.click();
   await sleep(260);
   var slot = localStorage.getItem('spv2-save-slot') || '1';
   var loadBtn = findBtn('Save ' + slot); if (loadBtn) loadBtn.click();
   await sleep(700);
   if (!wasSaves) { clickToolbar(600); await sleep(70); if (restoreY !== 600) { clickToolbar(restoreY); await sleep(90); } }
   return true;
 } catch (e) { return false; } finally { busy = false; pendingApply = null; }
}
function canon(v) { return JSON.stringify(v); }
function keysCounts(arr) { var m = new Map(), objs = new Map(); (arr || []).forEach(function (it) { var k = canon(it); m.set(k, (m.get(k) || 0) + 1); if (!objs.has(k)) objs.set(k, it); }); return { m: m, o: objs }; }
function mergeArrays(base, local, remote) {
 var B = keysCounts(base), L = keysCounts(local), R = keysCounts(remote), out = [], keys = new Set();
 [B.m, L.m, R.m].forEach(function (m) { m.forEach(function (_, k) { keys.add(k); }); });
 keys.forEach(function (k) {
   var b = B.m.get(k) || 0, l = L.m.get(k) || 0, r = R.m.get(k) || 0, n = Math.max(0, r + (l - b));
   for (var i = 0; i < n; i++) out.push(L.o.get(k) || R.o.get(k) || B.o.get(k));
 });
 return out;
}
function mergePlan(baseS, localS, remoteS) {
 try {
   var B = JSON.parse(baseS), L = JSON.parse(localS), R = JSON.parse(remoteS), out = {};
   out.farm = (B.farm !== L.farm) ? L.farm : R.farm;
   out.items = mergeArrays(B.items, L.items, R.items);
   var bs = B.specialStates || {}, ls = L.specialStates || {}, rs = R.specialStates || {}, ss = {};
   Object.keys(Object.assign({}, bs, ls, rs)).forEach(function (k) { ss[k] = (ls[k] !== bs[k]) ? ls[k] : rs[k]; });
   out.specialStates = ss;
   Object.keys(Object.assign({}, R, L)).forEach(function (k) { if (k !== 'farm' && k !== 'items' && k !== 'specialStates') out[k] = (canon(L[k]) !== canon(B[k])) ? L[k] : R[k]; });
   return JSON.stringify(out);
 } catch (e) { return remoteS || localS || baseS; }
}

/* ------------------------------ transporte MQTT ------------------------------ */
var client = null, roomId = null, status = 'closed', connected = false, gotRetained = false, partner = null;
var rev = 0, basePlan = null, seededByMe = false, lastSelfPlan = null, firstRemoteHandled = false, pendingRoomJoin = null, pendingApply = null;
var undoStack = [], redoStack = [], lastCapturePlanSnapshot = null, HIST_MAX = 25;
var chatArr = [], chatSeen = {}, chatPrimed = false, chatOpen = false, chatEmotesOpen = false, chatHideTimer = null, emoteTimer = null, audioCtx = null, lastPresence = 0, lastReplyAt = 0, lastToastAt = 0, timerInit = null, timerPresence = null, timerPartner = null, timerSeed = null, lastQr = '';
function topics() { var b = 'nfm/v1/' + roomId; return { state: b + '/state', presence: b + '/presence', events: b + '/events' }; }
function myName() { return profileName || 'Você'; }
function partnerLabel() { return (partner && partner.name) || 'Amor'; }
function saveName() { profileName = clean($('nfmNameInput').value, 20).trim(); try { localStorage.setItem('nfm-name', profileName); } catch (e) {} if (client && connected) sendPresence(true); }
$('nfmNameInput').addEventListener('input', saveName);
function nextRev() { rev = Math.max(Date.now(), rev + 1); return rev; }
function statusUI() {
 var st = $('nfmStatus'); if (!st) return;
 st.classList.remove('live', 'offline');
 if (!roomId) { st.textContent = 'Plano solo'; return; }
 if (status === 'live') { st.classList.add('live'); st.textContent = partner ? ('Ao vivo — ' + partner.name + ' está por aqui agora 💛') : 'Ao vivo — abra o link no outro aparelho para editar junto 💛'; }
 else if (status === 'offline') { st.classList.add('offline'); st.textContent = 'Sem conexão com a sala. Suas mudanças ficam salvas e vão sozinhas quando voltar. 💾'; }
 else st.textContent = 'Conectando à sala...';
}
function roomUrl(id) { var u = new URL(location.href); u.hash = ''; u.search = '?p=' + encodeURIComponent(id); return u.toString(); }
function setUrlRoom(id) { try { var u = new URL(location.href); if (id) u.searchParams.set('p', id); else u.searchParams.delete('p'); u.hash = ''; history.replaceState(null, '', u.toString()); } catch (e) {} }
function roomFromUrl() { try { var p = new URL(location.href).searchParams.get('p'); return p ? p.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48) : null; } catch (e) { return null; } }
function connect() {
 if (!window.mqtt) { status = 'offline'; return; }
 status = 'connecting'; statusUI();
 var t = topics();
 client = window.mqtt.connect(BROKER, { clientId: me, clean: true, connectTimeout: 9000, reconnectPeriod: 3500, keepalive: 25, protocolVersion: 4, will: { topic: t.presence, payload: JSON.stringify({ id: me, name: myName(), ts: Date.now(), off: true }), qos: 0, retain: false } });
 client.on('connect', function () {
   var sub = {}; sub[t.state] = { qos: 1 }; sub[t.presence] = { qos: 0 }; sub[t.events] = { qos: 0 };
   client.subscribe(sub, function (err) {
     if (err) { status = 'offline'; statusUI(); return; }
     connected = true; gotRetained = false; status = 'live'; statusUI();
     clearTimeout(timerInit); timerInit = setTimeout(function () { if (!gotRetained) seedNow(); sendPresence(true); }, 2400);
     startTimers();
   });
 });
 client.on('reconnect', function () { connected = false; status = 'connecting'; statusUI(); });
 client.on('offline', function () { connected = false; status = 'offline'; statusUI(); });
 client.on('error', function () { status = 'offline'; statusUI(); });
 client.on('message', function (tp, payload) { var txt = payload ? payload.toString() : ''; var tt = topics(); if (tp === tt.state) onState(txt); else if (tp === tt.presence) onPresence(txt); else if (tp === tt.events) onEvent(txt); });
}
function stableJson(v) {
 if (v === null || typeof v !== 'object') return JSON.stringify(v);
 if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
 return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stableJson(v[k]); }).join(',') + '}';
}
function canonPlan(s) { if (!s) return s; try { return stableJson(typeof s === 'string' ? JSON.parse(s) : s); } catch (e) { return typeof s === 'string' ? s : JSON.stringify(s); } }
function saveHistory() { try { sessionStorage.setItem('nfm-undo', JSON.stringify(undoStack)); sessionStorage.setItem('nfm-redo', JSON.stringify(redoStack)); sessionStorage.setItem('nfm-lastplan', lastCapturePlanSnapshot || ''); } catch (e) {} }
function loadHistory() { try { undoStack = JSON.parse(sessionStorage.getItem('nfm-undo') || '[]') || []; redoStack = JSON.parse(sessionStorage.getItem('nfm-redo') || '[]') || []; } catch (e) { undoStack = []; redoStack = []; } lastCapturePlanSnapshot = sessionStorage.getItem('nfm-lastplan') || null; }
function histRoomGet() { try { return sessionStorage.getItem('nfm-hist-room') || ''; } catch (e) { return ''; } }
function histRoomSet(id) { try { sessionStorage.setItem('nfm-hist-room', id || ''); } catch (e) {} }
function clearHistory() { undoStack = []; redoStack = []; lastCapturePlanSnapshot = null; histRoomSet(roomId || ''); saveHistory(); updateUndoUI(); }
function updateUndoUI() {
 var u = $('nfmUndoBtn'), r = $('nfmRedoBtn');
 if (u) { u.classList.toggle('is-off', !undoStack.length); u.title = undoStack.length ? ('Desfazer (Ctrl+Z) · ' + undoStack.length + (undoStack.length > 1 ? ' passos' : ' passo') + ' para voltar') : 'Desfazer (Ctrl+Z)'; }
 if (r) { r.classList.toggle('is-off', !redoStack.length); r.title = redoStack.length ? 'Refazer (Ctrl+Y)' : 'Refazer (Ctrl+Y)'; }
}
async function restorePlan(plan, msg, pool) {
 plan = canonPlan(plan);
 lastCapturePlanSnapshot = plan; histRoomSet(roomId || ''); saveHistory(); updateUndoUI();
 if (roomId) publishState(plan, true);
 await applyPlan(plan);
 basePlan = plan; lastSelfPlan = plan;
 if (msg) { toast(msg, 'love'); burst(12, pool || ['✨', '💛', '💫']); }
}
async function undoNow() {
 if (busy) { toast('Calma que tô terminando uma coisinha... ⏳'); return; }
 if (!undoStack.length) { toast('Nada para desfazer por aqui. 🤷'); return; }
 var raw = await capturePlan(); if (!raw) { toast('Não consegui ler o plano agora. 😕'); return; }
 var cur = canonPlan(raw), prev;
 if (lastCapturePlanSnapshot && cur !== lastCapturePlanSnapshot) { prev = lastCapturePlanSnapshot; redoStack.push(cur); }
 else { prev = undoStack.pop(); if (!prev) { updateUndoUI(); return; } redoStack.push(cur); }
 if (redoStack.length > HIST_MAX) redoStack.shift();
 await restorePlan(prev, 'Prontinho, desfeito! ↩️✨');
}
async function redoNow() {
 if (busy) { toast('Calma que tô terminando uma coisinha... ⏳'); return; }
 if (!redoStack.length) { toast('Nada para refazer por aqui. 🤷'); return; }
 var raw = await capturePlan(); if (!raw) { toast('Não consegui ler o plano agora. 😕'); return; }
 var cur = canonPlan(raw);
 var next = redoStack.pop();
 undoStack.push(cur); if (undoStack.length > HIST_MAX) undoStack.shift();
 await restorePlan(next, 'Refeito! ↪️✨');
}
async function seedNow() { if (!client || !connected || !roomId) return;
 if (!seededByMe) { clearTimeout(timerSeed); timerSeed = setTimeout(function () { if (connected && !gotRetained) seedNow(); }, 3000); return; }
 var rawCur = await capturePlan();
 if (!rawCur) { clearTimeout(timerSeed); timerSeed = setTimeout(function () { if (connected && !gotRetained) seedNow(); }, 900); return; }
 var cur = canonPlan(rawCur);
 if (lastCapturePlanSnapshot === null) { lastCapturePlanSnapshot = cur; saveHistory(); updateUndoUI(); }
 basePlan = cur; publishState(cur, true);
}
function startTimers() {
 clearInterval(timerPresence); clearInterval(timerPartner);
 timerPresence = setInterval(function () { if (connected && document.visibilityState !== 'hidden') sendPresence(false); }, 15000);
 timerPartner = setInterval(function () { if (partner && Date.now() - partner.lastSeen > 46000) { partner = null; statusUI(); toast('O amor saiu da sala. 👋'); } }, 4000);
}
function sendPresence(force) {
 if (!connected || !client || !roomId) return; var now = Date.now(); if (!force && now - lastPresence < 14200) return; lastPresence = now;
 client.publish(topics().presence, JSON.stringify({ id: me, name: myName(), ts: now }), { qos: 0, retain: false });
}
function onPresence(txt) {
 var p; try { p = JSON.parse(txt); } catch (e) { return; } if (!p || !p.id || p.id === me) return;
 if (p.off) { if (partner && partner.id === p.id) { partner = null; statusUI(); } return; }
 var now = Date.now(), isNew = !partner || partner.id !== p.id || now - partner.lastSeen > 46000;
 partner = { id: p.id, name: clean(p.name, 24) || 'Amor', lastSeen: now }; statusUI();
 if (isNew || (typeof p.ts === 'number' && Math.abs(now - p.ts) < 3500 && now - lastReplyAt > 4000)) { lastReplyAt = now; sendPresence(true); }
}
function sendEvent(type) {
 if (!connected || !client || !roomId) return false;
 client.publish(topics().events, JSON.stringify({ type: type, id: me, name: myName(), ts: Date.now() }), { qos: 0, retain: false }); return true;
}
function onEvent(txt) {
 var ev; try { ev = JSON.parse(txt); } catch (e) { return; } if (!ev || ev.id === me || Math.abs(Date.now() - ev.ts) > 25000) return;
 var who = clean(ev.name, 24) || 'Amor';
 if (ev.type === 'wave') { toast('💛 ' + who + ' mandou um oi!', 'love'); burst(7); }
 else if (ev.type === 'kiss') { toast('💋 ' + who + ' mandou um beijinho!', 'love'); burst(9, ['💋', '💖', '💕']); }
 else if (ev.type === 'heart') { toast('🌷 ' + who + ' plantou um coração de flores!', 'love'); burst(8); }
}
function envelope(plan) { return { v: 1, rev: nextRev(), by: me, byName: myName(), updatedAt: Date.now(), plan: plan || lastSelfPlan || basePlan || null, chat: chatArr.slice(-CHAT_MAX) }; }
function publishState(plan, retain) {
 if (!connected || !client || !roomId) return;
 var env = envelope(plan); lastSelfPlan = env.plan;
 client.publish(topics().state, JSON.stringify(env), { qos: 1, retain: retain !== false });
}
function publishChatOnly() { if (!connected || !client || !roomId) return; var env = envelope(lastSelfPlan || basePlan); client.publish(topics().state, JSON.stringify(env), { qos: 1, retain: true }); }
async function onState(txt) {
 var remote; try { remote = JSON.parse(txt); } catch (e) { return; }
 if (!remote || remote.v !== 1 || typeof remote.by !== 'string') return;
 gotRetained = true; if (typeof remote.rev === 'number' && remote.rev > rev) rev = remote.rev;
 if (remote.by === me) return;
 if (remote.chat) mergeChat(remote.chat, remote.byName);
 if (!remote.plan) return;
 if (busy) { pendingRemote = remote; setTimeout(function () { if (pendingRemote && !busy) { var r = pendingRemote; pendingRemote = null; handleRemotePlan(r); } }, 350); return; }
 handleRemotePlan(remote);
}
async function handleRemotePlan(remote) {
 if (!remote || !remote.plan) return;
 if (busy) { pendingRemote = remote; return; }
 var who = clean(remote.byName, 24) || 'Amor';
 var rp = canonPlan(remote.plan);
 if (!firstRemoteHandled) {
   firstRemoteHandled = true;
   if (!seededByMe) { // quem entrou na sala aceita o plano do amor
     var cur0raw = await capturePlan();
     var cur0 = cur0raw ? canonPlan(cur0raw) : null;
     basePlan = cur0 || rp;
     if (rp !== cur0) {
       await applyPlan(rp); basePlan = rp;
       lastCapturePlanSnapshot = rp; undoStack = []; redoStack = []; saveHistory(); updateUndoUI();
       toast('💛 Plano do casal carregado!', 'love');
     } else { lastCapturePlanSnapshot = rp; saveHistory(); updateUndoUI(); }
     return;
   } else { var curS = await capturePlan(); basePlan = curS ? canonPlan(curS) : basePlan; }
 }
 if (rp === basePlan) return;
 var curRaw = await capturePlan(); if (curRaw === null) { pendingRemote = remote; return; }
 var cur = canonPlan(curRaw);
 if (cur === basePlan) {
   await applyPlan(rp); basePlan = rp; lastCapturePlanSnapshot = rp; saveHistory(); updateUndoUI();
   if (Date.now() - lastToastAt > 4500) { toast('💛 Plano atualizado por ' + who + '.', 'love'); lastToastAt = Date.now(); }
   return;
 }
 var merged = canonPlan(mergePlan(basePlan, cur, rp));
 if (merged !== cur) await applyPlan(merged);
 basePlan = merged; lastCapturePlanSnapshot = merged; saveHistory(); updateUndoUI();
 if (merged !== rp) publishState(merged, true);
 toast('💛 ' + who + ' estava editando junto — juntamos as mudanças de vocês!', 'love'); burst(8); lastToastAt = Date.now();
}

/* ------------------------------ menu lateral perfeitinho ------------------------------ */
var CAT_META = {
 building: ['🏡', 'Construções'], path: ['🧱', 'Caminhos e pisos'], fence: ['🪵', 'Cercas e luzes'],
 machine: ['⚙️', 'Máquinas'], sprinkler: ['💧', 'Aspersores'], crop: ['🌱', 'Cultivos'], fruit: ['🍎', 'Frutas'],
 tree: ['🌳', 'Árvores e terreno'], furniture: ['🛋️', 'Móveis'], wall: ['🎨', 'Paredes'], floor: ['🟫', 'Pisos'],
 grass: ['🌿', 'Grama']
};
var DIR_KEY = { building: 'robin.png', path: 'cobblestone_path-icon', fence: 'wood_fence-icon', machine: 'hammer.png', sprinkler: 'quality_sprinkler', crop: 'parsnip-icon', fruit: 'apple-icon', tree: 'oak-icon', furniture: 'blue_armchair_down', wall: 'wall-icon', floor: 'floor-icon', grass: 'robin.png' };
function isMobileLayout() { try { return (window.screen && window.screen.width && window.screen.width < 900) || window.innerWidth < 900; } catch (e) { return false; } }
function countToolbarIcons(el) {
 var n = 0; Object.keys(ICON_BY_Y).forEach(function (y) { if (el.querySelector('img[src*="' + ICON_BY_Y[y] + '"]')) n++; }); return n;
}
function findCatalogPanel() {
 var inputs = document.querySelectorAll('input[type="text"]');
 for (var i = 0; i < inputs.length; i++) {
   var inp = inputs[i], r = inp.getBoundingClientRect();
   if (r.width < 80 || r.height < 10 || r.height > 80) continue;
   if (inp.closest && inp.closest('#nfm-root')) continue;
   var p = inp.parentElement, fallback = null;
   for (var d = 0; d < 9 && p && p !== document.body; d++) {
     var pr = p.getBoundingClientRect();
     if (pr.width >= 250 && pr.width <= 720 && pr.height >= 150) {
       if (countToolbarIcons(p) <= 1) { return { panel: p, input: inp }; }
       if (!fallback) fallback = p;
     }
     p = p.parentElement;
   }
   if (fallback) return { panel: fallback, input: inp };
 }
 return null;
}
function findToolbar() {
 var icons = [];
 Object.keys(ICON_BY_Y).forEach(function (y) { var el = findIcon(+y); if (el) icons.push(el); });
 if (icons.length < 8) return null;
 var common = icons[0];
 for (var i = 1; i < icons.length; i++) { var ic = icons[i]; while (common && !common.contains(ic)) common = common.parentElement; }
 return common && common !== document.body ? common : null;
}
function decorateSideMenu() {
 try {
   if (isMobileLayout()) document.documentElement.classList.add('nfm-mobile'); else document.documentElement.classList.remove('nfm-mobile');
   var tb = findToolbar(); if (tb && !tb.classList.contains('nfm-toolbar')) tb.classList.add('nfm-toolbar');
   var closed = document.documentElement.classList.contains('nfm-panel-closed');
   var found = findCatalogPanel();
   if (found && closed) { found = null; }
   if (tb) { var wrap = tb.parentElement; if (wrap && wrap !== document.body && found && wrap.contains(found.panel)) wrap.classList.add('nfm-sidewrap'); }
   if (!found) {
     if (!closed) {
       document.querySelectorAll('.nfm-cat-head').forEach(function (h) { if (h.parentNode) h.parentNode.removeChild(h); });
       document.querySelectorAll('.nfm-catalog').forEach(function (old) { old.classList.remove('nfm-catalog'); });
       document.querySelectorAll('.nfm-sidewrap').forEach(function (old) { old.classList.remove('nfm-sidewrap'); });
       decoratePlainPanels(tb);
     }
     return;
   }
   document.querySelectorAll('.nfm-plain-panel').forEach(function (el) { el.classList.remove('nfm-plain-panel'); var h = el.querySelector(':scope > .nfm-cat-head'); if (h) h.parentNode.removeChild(h); });
   document.querySelectorAll('.nfm-catalog').forEach(function (old) { if (old !== found.panel) old.classList.remove('nfm-catalog'); });
   var panel = found.panel, inp = found.input;
   if (!panel.classList.contains('nfm-catalog')) panel.classList.add('nfm-catalog');
   if (inp.placeholder !== 'Buscar item...') inp.placeholder = 'Buscar item...';
   if (!inp.classList.contains('nfm-search')) inp.classList.add('nfm-search');
   // título do cabeçalho a partir do primeiro item
   var firstImg = null, imgs = panel.querySelectorAll('img');
   for (var k = 0; k < imgs.length; k++) { if ((imgs[k].getAttribute('src') || '').indexOf('/') !== -1) { firstImg = imgs[k]; break; } }
   var dir = 'building'; if (firstImg) { var m = (firstImg.getAttribute('src') || '').match(/\/([a-z]+)\/[^\/]+$/); if (m && CAT_META[m[1]]) dir = m[1]; }
   var meta = CAT_META[dir] || ['📦', 'Itens'];
   var head = panel.querySelector(':scope > .nfm-cat-head');
   if (!head) {
     head = document.createElement('div'); head.className = 'nfm-cat-head';
     head.innerHTML = '<b>' + meta[0] + ' ' + meta[1] + '</b><button type="button" class="nfm-cat-close" title="Fechar">✕</button>';
     panel.insertBefore(head, panel.firstChild);
     head.querySelector('.nfm-cat-close').addEventListener('click', function (e) {
       e.preventDefault(); e.stopPropagation();
       document.documentElement.classList.add('nfm-panel-closed');
     });
   } else {
     var b = head.querySelector('b'); if (b && b.textContent !== meta[0] + ' ' + meta[1]) b.textContent = meta[0] + ' ' + meta[1];
   }
   // títulos (tooltips) nos itens
   for (var j = 0; j < imgs.length; j++) {
     var im = imgs[j]; if (im.closest('.nfm-cat-head')) continue;
     if (im.title) continue;
     var src = (im.getAttribute('src') || ''); var base = src.split('/').pop().split('?')[0].replace(/\.png$/i, '').replace(/-icon$/, '').replace(/-spring$|-summer$|-fall$|-winter$/i, '').replace(/[_-]+/g, ' ').trim();
     if (base) im.title = base.charAt(0).toUpperCase() + base.slice(1);
   }
 } catch (e) {}
}

function decoratePlainPanels(tb) {
 try {
   if (!tb) return;
   var wrap = tb.parentElement; if (!wrap || wrap === document.body) return;
   var kids = [];
   for (var i = 0; i < wrap.children.length; i++) {
     var el = wrap.children[i]; if (el === tb) continue;
     var r = el.getBoundingClientRect(); if (r.width >= 150 && r.height >= 100) kids.push(el);
   }
   if (!kids.length) return;
   document.querySelectorAll('.nfm-plain-panel').forEach(function (old) { if (kids.indexOf(old) === -1) old.classList.remove('nfm-plain-panel'); });
   kids.forEach(function (panel) {
     if (!panel.classList.contains('nfm-plain-panel')) panel.classList.add('nfm-plain-panel');
     var txt = panel.innerText || '';
     var meta = null;
     if (txt.indexOf('Save Farm') !== -1 || txt.indexOf('Export Plan') !== -1) meta = ['💾', 'Salvos & Backup'];
     else if (txt.indexOf('Contact/Donate') !== -1 || txt.indexOf('Patreon') !== -1) meta = ['ℹ️', 'Informações'];
     else if (txt.indexOf('Farm:') !== -1 || txt.indexOf('Season:') !== -1 || txt.indexOf('Zoom:') !== -1) meta = ['⚙️', 'Configurações'];
     if (!meta) return;
     var head = panel.querySelector(':scope > .nfm-cat-head');
     if (!head) {
       head = document.createElement('div'); head.className = 'nfm-cat-head';
       head.innerHTML = '<b>' + meta[0] + ' ' + meta[1] + '</b><button type="button" class="nfm-cat-close" title="Fechar">✕</button>';
       panel.insertBefore(head, panel.firstChild);
       head.querySelector('.nfm-cat-close').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); document.documentElement.classList.add('nfm-panel-closed'); });
     } else {
       var b = head.querySelector('b'); if (b) b.textContent = meta[0] + ' ' + meta[1];
     }
   });
 } catch (e) {}
}
function findIconByKey(key) {
 var imgs = document.querySelectorAll('img');
 for (var i = 0; i < imgs.length; i++) { var src = imgs[i].getAttribute('src') || ''; if (src.indexOf(key) !== -1 && imgs[i].getBoundingClientRect().width > 0) return imgs[i]; }
 return null;
}
var decoTimer = null;
function scheduleDeco() { if (decoTimer) return; decoTimer = setTimeout(function () { decoTimer = null; decorateSideMenu(); }, 140); }
try { var mo = new MutationObserver(scheduleDeco); mo.observe(document.body, { childList: true, subtree: true }); } catch (e) {}
setInterval(decorateSideMenu, 500);
decorateSideMenu();

var dirtyTimer = null;
function markDirty() { if (splashOpen || busy) return; clearTimeout(dirtyTimer); dirtyTimer = setTimeout(localChanged, 650); }
async function localChanged() {
 if (busy || splashOpen) return;
 var raw = await capturePlan(); if (!raw) return;
 var cur = canonPlan(raw);
 if (lastCapturePlanSnapshot === null) { lastCapturePlanSnapshot = cur; saveHistory(); updateUndoUI(); }
 else if (cur !== lastCapturePlanSnapshot) {
   undoStack.push(lastCapturePlanSnapshot); if (undoStack.length > HIST_MAX) undoStack.shift();
   redoStack = []; lastCapturePlanSnapshot = cur; saveHistory(); updateUndoUI();
 }
 if (!roomId) return;
 if (cur === basePlan) return;
 if (basePlan === null) basePlan = cur;
 basePlan = cur; publishState(cur, true);
}
['pointerup', 'keydown', 'input', 'change'].forEach(function (ev) {
 window.addEventListener(ev, function (e) {
   var t = e.target; if (!t || !t.closest) return;
   if (t.closest('#nfm-root')) return;
   var inPanel = !!(t.closest('.nfm-toolbar') || t.closest('.nfm-catalog') || t.closest('.nfm-plain-panel'));
   if (inPanel && !(ev === 'change' && t.tagName === 'SELECT')) return; // nos painéis, só mudanças de <select> contam (fazenda, estação, estufa...)
   var tag = (t.tagName || '').toLowerCase();
   if (tag === 'input' || tag === 'textarea' || t.isContentEditable) return;
   if (e.ctrlKey || e.metaKey || e.altKey) return;
   markDirty();
 }, true);
});
function joinRoom(id, seedCurrent) {
 id = String(id || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 48); if (!id) return;
 if (client) { try { client.end(true); } catch (e) {} }
 if (histRoomGet() !== id) { undoStack = []; redoStack = []; lastCapturePlanSnapshot = null; saveHistory(); histRoomSet(id); updateUndoUI(); }
 roomId = id; partner = null; basePlan = null; lastSelfPlan = null; firstRemoteHandled = false; gotRetained = false; seededByMe = !!seedCurrent; rev = 0; lastQr = ''; status = 'closed';
 try { sessionStorage.setItem('nfm-room', id); } catch (e) {}
 setUrlRoom(id); connect(); updateShareUI();
}
function leaveRoom() {
 if (!roomId) return;
 try { if (client) { sendPresence(true); var t = topics(); client.publish(t.presence, JSON.stringify({ id: me, name: myName(), ts: Date.now(), off: true }), { qos: 0, retain: false }); setTimeout(function () { try { client.end(true); } catch (e) {} }, 150); } } catch (e) {}
 client = null; roomId = null; partner = null; connected = false; status = 'closed'; basePlan = null; lastSelfPlan = null; seededByMe = false;
 try { sessionStorage.removeItem('nfm-room'); } catch (e) {}
 undoStack = []; redoStack = []; lastCapturePlanSnapshot = null; histRoomSet(''); saveHistory(); updateUndoUI();
 setUrlRoom(null); statusUI(); updateShareUI(); toast('Você saiu da sala. O plano continua salvo aqui. 💾');
}

/* ------------------------------ compartilhar ------------------------------ */
function updateShareUI() {
 var empty = $('nfmShareEmpty'), live = $('nfmShareLive'); if (!empty) return;
 if (!roomId) { empty.hidden = false; live.hidden = true; return; }
 empty.hidden = true; live.hidden = false;
 var url = roomUrl(roomId); if ($('nfmShareUrl').value !== url) $('nfmShareUrl').value = url;
 $('nfmWa').href = 'https://wa.me/?text=' + encodeURIComponent('Bora planejar nossa fazenda no Stardew Valley, Momolada? 💛\n' + url);
 if (lastQr !== url) { lastQr = url; try { var qr = window.qrcode(0, 'M'); qr.addData(url); qr.make(); $('nfmQr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true }); } catch (e) { $('nfmQr').innerHTML = ''; } }
 statusUI();
}
function openShare() { $('nfmNameInput').value = profileName; updateShareUI(); openModal('nfmShareModal'); }
$('nfmShareBtn').onclick = openShare;
$('nfmNoteBtn').onclick = function () { openModal('nfmNoteModal'); };
$('nfmCreateRoom').onclick = function () {
 if (roomId) return;
 joinRoom('amor-' + rid(12), true);
 toast('Link criado! Mande para o amor 💌', 'love'); burst(10);
};
$('nfmCopy').onclick = function () {
 if (!roomId) return; var url = roomUrl(roomId); $('nfmShareUrl').value = url;
 function fb() { try { $('nfmShareUrl').select(); var ok = document.execCommand('copy'); toast(ok ? 'Link copiado! Agora é só mandar pro amor 💌' : 'Selecione o link e copie. 🙈'); } catch (e) { toast('Selecione o link e copie. 🙈'); } }
 if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { toast('Link copiado! Agora é só mandar pro amor 💌'); }, fb); else fb();
};
$('nfmLeave').onclick = function () { leaveRoom(); };
function loveSend(type) {
 if (!roomId) return;
 if (!connected) { toast('Ainda conectando à sala... ⏳'); return; }
 sendEvent(type);
 if (type === 'wave') toast(partner ? 'Você mandou um oi! 👋' : 'Oi enviado! Se o amor estiver com o plano aberto, ele recebe agora. 💌'); else toast(partner ? 'Beijinho enviado! 💋' : 'Beijinho enviado! 💌');
 burst(4);
}
$('nfmWave').onclick = function () { loveSend('wave'); }; $('nfmKiss').onclick = function () { loveSend('kiss'); };

/* ------------------------------ chat ------------------------------ */
function chatColor(name) {
 if (name === myName()) return '#ffd75e';
 if (partner && name === partner.name) return '#ff9fb2';
 var pal = ['#ff9fb2', '#8fd3ff', '#9be38f', '#ffb86b', '#d7a8ff', '#ffe066'], h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return pal[h % pal.length];
}
function blip() {
 try { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; if (!audioCtx) audioCtx = new AC(); if (audioCtx.state === 'suspended') audioCtx.resume(); var t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(740, t); o.frequency.setValueAtTime(988, t + 0.055); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14); o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.16); } catch (e) {}
}
function bubble(key, mine) { var el = $('nfmBubble'), e = EMAP[key]; if (!el || !e) return; el.textContent = e[1]; el.classList.remove('at-partner', 'at-me'); el.classList.add(mine ? 'at-me' : 'at-partner'); el.hidden = false; clearTimeout(emoteTimer); emoteTimer = setTimeout(function () { el.hidden = true; }, 2600); }
function peekChat() { var log = $('nfmChatLog'); log.classList.add('show'); clearTimeout(chatHideTimer); if (!chatOpen) chatHideTimer = setTimeout(function () { if (!chatOpen) log.classList.remove('show'); }, 9000); }
function scrollChat() { var l = $('nfmChatLog'); l.scrollTop = l.scrollHeight; }
function updateDot() { $('nfmChatDot').hidden = chatOpen || !chatArr.length; }
function renderChat() {
 var log = $('nfmChatLog'), prev = log.scrollTop, near = (log.scrollHeight - log.scrollTop - log.clientHeight) < 40;
 log.innerHTML = '';
 if (!chatArr.length) { var e = document.createElement('div'); e.className = 'nfm-line sys'; e.textContent = roomId ? 'Diga um oi para o amor! 💛  (/emote coração · /ajuda)' : 'Abra o 💌 e crie o link para conversar com o amor. 💌'; log.appendChild(e); }
 chatArr.forEach(function (m) {
   var l = document.createElement('div'); l.className = 'nfm-line'; var n = document.createElement('span'); n.className = 'nfm-nm'; n.style.color = chatColor(m.from); n.textContent = m.from; l.appendChild(n); l.appendChild(document.createTextNode(': '));
   var b = document.createElement('span'); if (m.emote) { b.className = 'nfm-em'; b.textContent = EMAP[m.emote] ? EMAP[m.emote][1] : '💬'; } else b.textContent = m.text; l.appendChild(b); log.appendChild(l);
 });
 if (near || chatOpen) scrollChat(); else log.scrollTop = prev; updateDot();
}
function mergeChat(remoteChat, fromName) {
 if (!Array.isArray(remoteChat)) return;
 var have = {}; chatArr.forEach(function (m) { have[m.id] = 1; });
 var unseen = false;
 remoteChat.forEach(function (m) {
   if (!m || !m.id || have[m.id] || !/^[a-zA-Z0-9_-]{1,24}$/.test(m.id)) return;
   var cleanM = { id: m.id, from: clean(m.from, 20) || 'Amor', ts: (typeof m.ts === 'number' && isFinite(m.ts)) ? m.ts : 0 };
   if (typeof m.emote === 'string' && EMAP[m.emote]) cleanM.emote = m.emote; else { cleanM.text = clean(m.text, 240); if (!cleanM.text.trim()) return; }
   chatArr.push(cleanM); have[m.id] = 1;
   if (chatPrimed) {
     unseen = true; var mine = cleanM.from === myName();
     if (cleanM.emote) { bubble(cleanM.emote, mine); if (cleanM.emote === 'heart') burst(6, ['💛', '💖']); else if (cleanM.emote === 'kiss') burst(6, ['💋', '💖']); else if (cleanM.emote === 'sunflower') burst(6, ['🌻', '✨']); }
     if (!mine) blip();
   }
 });
 chatArr.sort(function (a, b) { return a.ts - b.ts; }); if (chatArr.length > CHAT_MAX) chatArr = chatArr.slice(chatArr.length - CHAT_MAX);
 chatPrimed = true; renderChat();
 if (unseen) { peekChat(); }
}
function pushChat(part) {
 var m = { id: rid(10), from: myName(), ts: Date.now() }; if (part.emote) m.emote = part.emote; else m.text = part.text;
 chatArr.push(m); if (chatArr.length > CHAT_MAX) chatArr = chatArr.slice(chatArr.length - CHAT_MAX);
 if (m.emote) { bubble(m.emote, true); if (m.emote === 'heart') burst(5, ['💛', '💖']); else if (m.emote === 'kiss') burst(5, ['💋', '💖']); else if (m.emote === 'sunflower') burst(5, ['🌻', '✨']); }
 renderChat(); peekChat(); publishChatOnly();
 if (!roomId && !window.__nfmHint) { window.__nfmHint = 1; toast('Dica: toque no 💌 para criar o link e conversar com o amor em tempo real.'); }
}
function resolveEmote(w) { w = String(w || '').toLowerCase().trim(); var f = null; EMOTES.forEach(function (e) { if (e[0] === w || e[2] === w) f = e[0]; }); if (!f && (w === 'amor' || w.indexOf('cora') === 0)) f = 'heart'; if (!f && w === 'beijinho') f = 'kiss'; return f; }
function sendChatText(raw) {
 var text = clean(raw, 240).replace(/\s+/g, ' ').trim(); if (!text) return; var low = text.toLowerCase();
 if (low === '/ajuda' || low === '/help') { toast('Chat: T abre, Enter envia, Esc fecha. /emote <coração|feliz|riso|beijo|girassol|...> manda um emoticon. /limpar limpa o chat.'); return; }
 if (low === '/limpar' || low === '/clear') { chatArr = []; renderChat(); publishChatOnly(); toast('Chat limpo. 🧹'); return; }
 var em = text.match(/^\/emote\s+(.+)$/i); if (em) { var k = resolveEmote(em[1]); if (!k) { toast('Emote não encontrado. Tente: coração, feliz, riso, triste, raiva, surpresa, beijo, oi, girassol…'); return; } pushChat({ emote: k }); return; }
 pushChat({ text: text });
}
function hideEmotes() { chatEmotesOpen = false; $('nfmEmotes').hidden = true; }
function toggleEmotes() {
 var p = $('nfmEmotes'); if (chatEmotesOpen) { hideEmotes(); return; }
 p.innerHTML = ''; EMOTES.forEach(function (e) { var b = document.createElement('button'); b.type = 'button'; b.textContent = e[1]; b.title = '/emote ' + e[2]; b.onclick = function (ev) { ev.preventDefault(); pushChat({ emote: e[0] }); hideEmotes(); if (chatOpen) $('nfmChatInput').focus(); }; p.appendChild(b); });
 p.hidden = false; chatEmotesOpen = true;
}
function openChat() { if (splashVisible()) return; chatOpen = true; $('nfmChat').classList.add('open'); $('nfmChatForm').hidden = false; $('nfmChatLog').classList.add('show'); clearTimeout(chatHideTimer); renderChat(); scrollChat(); updateDot(); setTimeout(function () { try { $('nfmChatInput').focus(); } catch (e) {} }, 30); }
function closeChat() { if (!chatOpen) return; chatOpen = false; hideEmotes(); $('nfmChat').classList.remove('open'); $('nfmChatForm').hidden = true; try { $('nfmChatInput').blur(); } catch (e) {} clearTimeout(chatHideTimer); chatHideTimer = setTimeout(function () { if (!chatOpen) $('nfmChatLog').classList.remove('show'); }, 4500); updateDot(); }
$('nfmChatBtn').onclick = function () { if (chatOpen) closeChat(); else openChat(); };
$('nfmChatForm').onsubmit = function (e) { e.preventDefault(); var v = $('nfmChatInput').value; $('nfmChatInput').value = ''; sendChatText(v); };
$('nfmEmoteBtn').onclick = function (e) { e.preventDefault(); toggleEmotes(); };
document.addEventListener('keydown', function (e) {
 var t = e.target || {}, tag = (t.tagName || '').toLowerCase(), typing = tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable, key = e.key || '';
 if (!typing && e.target && e.target.closest && e.target.closest('#nfm-root')) { if (key === 'Escape') { if (!$('nfmShareModal').hidden) closeModal('nfmShareModal'); if (!$('nfmNoteModal').hidden) closeModal('nfmNoteModal'); } return; }
 if (typing) { if (t.id === 'nfmChatInput' && key === 'Escape') { e.preventDefault(); closeChat(); } return; }
 if (splashVisible()) return;
 if (e.ctrlKey || e.metaKey || e.altKey) return;
 if (key === 't' || key === 'T' || (key === 'Enter' && !chatOpen && !$('nfmShareModal').hidden === false && !document.activeElement.closest('#nfm-root'))) {
   if (key === 'Enter' && (document.activeElement && document.activeElement.closest && document.activeElement.closest('#nfm-root'))) return;
   if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
   if (key === 't' || key === 'T') { e.preventDefault(); e.stopPropagation(); if (chatOpen) closeChat(); else openChat(); return; }
 }
 if ((key === 'PageUp' || key === 'PageDown') && (chatOpen || $('nfmChatLog').classList.contains('show'))) { var l = $('nfmChatLog'); e.preventDefault(); l.scrollTop += (key === 'PageUp' ? -1 : 1) * Math.max(44, l.clientHeight * 0.6); }
}, true);
renderChat();

/* ------------------------------ utilidades ------------------------------ */
function focusOurInput(e) { return e.target && e.target.closest && e.target.closest('#nfm-root'); }
$('nfmBubble').hidden = true; $('nfmChatDot').hidden = true;


/* ------------------------------ resetar o mapa (frufruzeto) ------------------------------ */
var undoResetTimer = null;
function showUndoReset() {
 var el = $('nfmUndoReset'); if (!el) return; el.hidden = false;
 el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
 clearTimeout(undoResetTimer); undoResetTimer = setTimeout(function () { el.hidden = true; }, 600000);
}
function hideUndoReset() { var el = $('nfmUndoReset'); if (el) el.hidden = true; clearTimeout(undoResetTimer); }
async function doResetMap() {
 if (busy) { toast('Calma que tô terminando uma coisinha... ⏳'); return; }
 var cur = await capturePlan(); if (!cur) { toast('Não consegui ler o plano agora. 😕'); return; }
 var p = null; try { p = JSON.parse(cur); } catch (e) {}
 var farm = (p && p.farm) || 'standard';
 var special = (p && p.specialStates) || { farmhouse: '0', greenhouse: '0' };
 var def = { farm: farm, items: [
   { type: 'building', name: 'shipping_bin', x: 71, y: 13 },
   { type: 'building', name: 'greenhouse', x: 25, y: 6, items: [] },
   { type: 'building', name: 'farmhouse', x: 59, y: 8, items: [] },
   { type: 'building', name: 'mailbox', x: 68, y: 15 }
 ], specialStates: special };
 var defStr = canonPlan(def);
 var curC = canonPlan(cur);
 try { localStorage.setItem('nfm-undo-reset', JSON.stringify({ ts: Date.now(), plan: curC })); } catch (e2) {}
 undoStack.push(curC); if (undoStack.length > HIST_MAX) undoStack.shift(); redoStack = []; saveHistory();
 closeModal('nfmResetModal');
 await restorePlan(defStr, 'Mapa resetadinho, novinho em folha! 💖✨', ['💖', '✨', '💕', '🌸', '💛']);
 showUndoReset();
}
async function undoResetMap() {
 var rb = null; try { rb = JSON.parse(localStorage.getItem('nfm-undo-reset') || 'null'); } catch (e) {}
 if (!rb || !rb.plan) { hideUndoReset(); return; }
 if (busy) { toast('Calma que tô terminando uma coisinha... ⏳'); return; }
 hideUndoReset(); try { localStorage.removeItem('nfm-undo-reset'); } catch (e2) {}
 var rawNow = await capturePlan(); if (rawNow) { undoStack.push(canonPlan(rawNow)); if (undoStack.length > HIST_MAX) undoStack.shift(); redoStack = []; }
 await restorePlan(canonPlan(rb.plan), 'Prontinho, o mapinha voltou! 💖', ['💖', '✨', '💛']);
}
$('nfmUndoBtn').onclick = function (e) { e.preventDefault(); undoNow(); };
$('nfmRedoBtn').onclick = function (e) { e.preventDefault(); redoNow(); };
window.addEventListener('keydown', function (e) {
 var mod = e.ctrlKey || e.metaKey; if (!mod || e.altKey) return;
 var k = (e.key || '').toLowerCase(); var t = e.target || {}, tag = (t.tagName || '').toLowerCase();
 if (tag === 'input' || tag === 'textarea' || t.isContentEditable) return;
 if (k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undoNow(); }
 else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); e.stopPropagation(); redoNow(); }
}, true);
$('nfmResetBtn').onclick = function (e) { e.preventDefault(); if (chatOpen) closeChat(); openModal('nfmResetModal'); };
$('nfmResetConfirm').onclick = function (e) { e.preventDefault(); doResetMap(); };
$('nfmUndoReset').onclick = function (e) { e.preventDefault(); undoResetMap(); };

/* ------------------------------ início ------------------------------ */
function boot() {
 var p = roomFromUrl();
 if (!p) { try { p = sessionStorage.getItem('nfm-room') || null; } catch (e) {} if (p) setUrlRoom(p); }
 if (p) { pendingRoomJoin = p; /* espera o splash fechar para entrar */ }
 else if (window.mqtt) { /* solo */ }
 // se a sala já estava na URL e o usuário não interage com o splash, fecha sozinho em 11s e entra
 if (p) { setTimeout(function () { if (splashOpen) closeSplash(); }, 12000); }
 if (splashAlreadyDone()) { skipSplash(); onSplashDone(); }
 loadHistory(); updateUndoUI();
 (function ensureBaseline(tries) {
   if (lastCapturePlanSnapshot || busy || tries > 8) return;
   localChanged().then(function () { if (!lastCapturePlanSnapshot) setTimeout(function () { ensureBaseline((tries || 0) + 1); }, 1400); });
 })(0);
 try {
   var rb = JSON.parse(localStorage.getItem('nfm-undo-reset') || 'null');
   if (rb && rb.plan && rb.ts && (Date.now() - rb.ts) < 600000) showUndoReset();
   else if (rb) localStorage.removeItem('nfm-undo-reset');
 } catch (e2) {}
}
window.NFM = {
 capturePlan: capturePlan, applyPlan: applyPlan, mergePlan: mergePlan, joinRoom: joinRoom, leaveRoom: leaveRoom,
 sendChat: sendChatText, openChat: openChat, closeChat: closeChat, openShare: openShare,
 splashVisible: splashVisible, closeSplash: closeSplash, sendEvent: sendEvent,
 getRoomId: function () { return roomId; }, getStatus: function () { return status; }, getPartner: function () { return partner; },
 getChat: function () { return clone(chatArr); }, getBasePlan: function () { return basePlan; },
 undo: undoNow, redo: redoNow, canUndo: function () { return undoStack.length; }, canRedo: function () { return redoStack.length; }
};
boot();
})();
