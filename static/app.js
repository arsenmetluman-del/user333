const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

const state = {
  coins: 0,
  freeSpins: 0,
  freeSpinTimer: 0,
  totalSpins: 0,
  inventory: [],
  current: null,
  took: false,
  filter: 'all',
  soundOn: true,
  lang: 'ru',
  dailyAvailableAt: 0,
  pendingAction: null,
  tasks: { spins:{cur:0,goal:5,reward:10,done:false}, takes:{cur:0,goal:3,reward:15,done:false}, sells:{cur:0,goal:1,reward:20,done:false} },
};

const RARITY_LABEL = { ru:{common:'ОБЫЧНЫЙ',rare:'РЕДКИЙ',epic:'ЭПИЧЕСКИЙ',legendary:'ЛЕГЕНДАРНЫЙ'}, en:{common:'COMMON',rare:'RARE',epic:'EPIC',legendary:'LEGENDARY'} };
const RARITY_COLOR = { common:'#f5f2ec', rare:'#7cc4ff', epic:'#b99cff', legendary:'#f4d77a' };
const SELL_PRICE = { common:0, rare:10, epic:25, legendary:50 };

/* ---------- INIT DATA ---------- */
function getInitData() {
  return window.Telegram?.WebApp?.initData || '';
}
function authHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `tma ${getInitData()}`
  };
}
async function api(path, options = {}) {
  const res = await fetch(path, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Server error' }));
    throw new Error(err.detail || 'Error');
  }
  return res.json();
}

/* ---------- SOUND ---------- */
let audioCtx = null;
function ensureAudio(){ if(!audioCtx){ try{audioCtx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} } if(audioCtx&&audioCtx.state==='suspended') audioCtx.resume(); }
function playTick(){ if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return; const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type='sine'; o.frequency.value=700+Math.random()*200; g.gain.setValueAtTime(0.02,audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.04); o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+0.04); }
function playWin(rarity){ if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return; const base=rarity==='legendary'?880:rarity==='epic'?660:rarity==='rare'?520:420; const count=rarity==='legendary'?4:2; for(let i=0;i<count;i++){ const t=audioCtx.currentTime+i*0.08; const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type='sine'; o.frequency.value=base*(1+i*0.2); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.05,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+0.18); o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t+0.2); } }

/* ---------- I18N ---------- */
const I18N = {
  ru: { brand:'MONK USER', spinTitle:'Каждый юзернейм уникален.', spinSubtitle:'Крути, забирай, обменивай.', hintSpin:'Нажми «Крутить»', spinBtn:'Крутить', takeBtn:'Забрать', totalLabel:'Всего', chancesLabel:'Шансы', common:'Обычный', rare:'Редкий', epic:'Эпический', legendary:'Легендарный', invTitle:'Инвентарь.', invLabel:'ВСЕГО НИКОВ', filterAll:'Все', emptyInv:'Ничего не найдено', marketTitle:'Рынок.', marketSubtitle:'Покупай и продавай ники.', marketEmptyTitle:'Пусто', marketEmptyText:'Пока никто не выставил лоты. Будь первым!', topTitle:'Топ.', topSubtitle:'Лучшие игроки.', topEmptyTitle:'Пока никого', topEmptyText:'Рейтинг появится, когда игроков станет много.', bonusTitle:'Бонусы.', bonusSubtitle:'Ежедневный бонус, задания и рефералка.', dailyBonus:'Ежедневный бонус', dailyTake:'Забрать 10 монков', tasksLabel:'Ежедневные задания', taskSpin:'Сделай 5 прокруток', taskTake:'Забери 3 ника', taskSell:'Обменяй 1 ник', refLabel:'Приглашай друзей', refDesc:'Вам +25 монков, другу +25 монков.', refBtn:'Пригласить', navSpin:'Крутить', navInv:'Склад', navMarket:'Рынок', navTop:'Топ', navBonus:'Бонусы', settingsTitle:'Настройки', soundLabel:'Звуки', notifLabel:'Уведомления', langLabel:'Язык', termsLink:'Соглашение пользователя', privacyLink:'Политика конфиденциальности', aboutLink:'О игре', helpTitle:'Пояснение', pinBtn:'Закрепить', unpinBtn:'Открепить', exchangeBtn:'Обменять', cantExchange:'Нельзя', marketBtn:'На рынок', deleteBtn:'Удалить', confirmTitle:'Подтверждение', yesBtn:'Да', noBtn:'Нет' },
  en: { brand:'MONK USER', spinTitle:'Every username is unique.', spinSubtitle:'Spin, claim, exchange.', hintSpin:'Press "Spin"', spinBtn:'Spin', takeBtn:'Take', totalLabel:'Total', chancesLabel:'Chances', common:'Common', rare:'Rare', epic:'Epic', legendary:'Legendary', invTitle:'Inventory.', invLabel:'TOTAL NAMES', filterAll:'All', emptyInv:'Nothing found', marketTitle:'Market.', marketSubtitle:'Buy and sell names.', marketEmptyTitle:'Empty', marketEmptyText:'No lots yet. Be the first!', topTitle:'Top.', topSubtitle:'Best players.', topEmptyTitle:'Nobody yet', topEmptyText:'The rating will appear when there are many players.', bonusTitle:'Bonuses.', bonusSubtitle:'Daily bonus, tasks and referral.', dailyBonus:'Daily bonus', dailyTake:'Claim 10 monks', tasksLabel:'Daily tasks', taskSpin:'Make 5 spins', taskTake:'Take 3 names', taskSell:'Exchange 1 name', refLabel:'Invite friends', refDesc:'You get +25 monks, your friend gets +25 monks.', refBtn:'Invite', navSpin:'Spin', navInv:'Storage', navMarket:'Market', navTop:'Top', navBonus:'Bonuses', settingsTitle:'Settings', soundLabel:'Sounds', notifLabel:'Notifications', langLabel:'Language', termsLink:'User Agreement', privacyLink:'Privacy Policy', aboutLink:'About the game', helpTitle:'Explanation', pinBtn:'Pin', unpinBtn:'Unpin', exchangeBtn:'Exchange', cantExchange:'Can’t', marketBtn:'To market', deleteBtn:'Delete', confirmTitle:'Confirmation', yesBtn:'Yes', noBtn:'No' }
};

const HELP = {
  ru: { spin:'Крути рулетку. Сначала тратятся бесплатные прокрутки (50 в час), потом монки.', chances:'Шансы: Обычный — 95%, Редкий — 4%, Эпический — 0.9%, Легендарный — 0.1%.', inventory:'Тут хранятся ники. Редкие — 10 монков, эпические — 25, легендарные — 50. Обычные нельзя обменять.', market:'Рынок — покупай и продавай ники за монки.', top:'Топ — рейтинг лучших игроков.', bonuses:'Ежедневный бонус (+10 монков раз в 24 часа) и задания.' },
  en: { spin:'Spin the wheel. Free spins (50 per hour) are used first, then monks.', chances:'Chances: Common — 95%, Rare — 4%, Epic — 0.9%, Legendary — 0.1%.', inventory:'All claimed names. Rare — 10 monks, epic — 25, legendary — 50. Common cannot be exchanged.', market:'Market — buy and sell names for monks.', top:'Top — rating of the best players.', bonuses:'Daily bonus (+10 monks every 24h) and tasks.' }
};

/* ---------- HELPERS ---------- */
function pluralMonk(n){ if(state.lang==='en') return n===1?'monk':'monks'; const mod10=n%10,mod100=n%100; if(mod10===1&&mod100!==11) return 'монк'; if(mod10>=2&&mod10<=4&&(mod100<10||mod100>=20)) return 'монка'; return 'монков'; }
function fmtTime(ms){ if(ms<0) ms=0; const s=Math.floor(ms/1000); return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }

function applyLang(){ const t=I18N[state.lang]; $$('[data-i18n]').forEach(el=>{const k=el.dataset.i18n; if(t[k]!==undefined) el.textContent=t[k];}); document.documentElement.lang=state.lang; if(state.current) renderCard(state.current.username,state.current.rarity); renderInventory(); updateInvStats(); updateSpinCost(); }
function updateCoins(){ $('#coins').textContent=state.coins; }
function updateSpinCost(){ const el=$('#spinCost'); if(!el) return; el.textContent=state.freeSpins>0?(state.lang==='ru'?`бесплатно (${state.freeSpins})`:`free (${state.freeSpins})`):(state.lang==='ru'?'1 монк':'1 monk'); }

function renderCard(username, rarity, pop=false){
  const badge=$('#rarityBadge'), nameEl=$('#usernameText'), glow=$('#stageGlow'), stage=document.querySelector('.spin-stage');
  nameEl.classList.remove('common','rare','epic','legendary');
  nameEl.classList.add(rarity);
  nameEl.textContent='@'+username;
  badge.textContent=RARITY_LABEL[state.lang][rarity];
  badge.style.color=RARITY_COLOR[rarity];
  badge.style.borderColor=RARITY_COLOR[rarity]+'55';
  const gc=rarity==='legendary'?'rgba(244,215,122,.28)':rarity==='epic'?'rgba(185,156,255,.26)':rarity==='rare'?'rgba(124,196,255,.24)':'rgba(245,242,236,.10)';
  glow.style.background=`radial-gradient(circle, ${gc} 0%, transparent 70%)`;
  if(pop){ stage.classList.remove('pop'); void stage.offsetWidth; stage.classList.add('pop'); }
}

/* ---------- SPIN ---------- */
async function doSpin(){
  const btn=$('#spinBtn'); btn.disabled=true;
  ensureAudio();
  const stage=document.querySelector('.spin-stage');
  stage.classList.add('spinning');
  $('#hintText').innerHTML=`<span class="hint-dot"></span> ${state.lang==='ru'?'Крутим...':'Spinning...'}`;
  $('#takeBtn').disabled=true; $('#takeBtn').classList.remove('got');

  let ticksDone = 0;
  const tickTimer = setInterval(()=>{ if(ticksDone++ > 8) return; playTick(); }, 70);

  try {
    const res = await api('/api/spin', { method: 'POST' });
    await new Promise(r => setTimeout(r, 500)); // небольшая пауза для анимации
    clearInterval(tickTimer);
    stage.classList.remove('spinning');
    state.current = res;
    state.took = false;
    renderCard(res.username, res.rarity, true);
    playWin(res.rarity);
    state.totalSpins++;
    $('#totalSpins').textContent = state.totalSpins;
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang==='ru'?'Выпал ник — нажми «Забрать»':'Got a name — press "Take"'}`;
    $('#takeBtn').disabled = false;
  } catch (e) {
    clearInterval(tickTimer);
    stage.classList.remove('spinning');
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${e.message}`;
  }
  btn.disabled = false;
}

/* ---------- TAKE ---------- */
async function takeCurrent(){
  if (!state.current || state.took) return;
  try {
    await api('/api/take', { method: 'POST' });
    state.took = true;
    $('#takeBtn').disabled = true;
    $('#takeBtn').classList.add('got');
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang==='ru'?'Ник забран в инвентарь ✅':'Name claimed ✅'}`;
    playWin('common');
    await loadInventory();
  } catch (e) {
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${e.message}`;
  }
}

/* ---------- INVENTORY ---------- */
async function loadInventory(){
  try {
    const items = await api('/api/inventory');
    state.inventory = items.map(i => ({ id: i.id, username: i.username, rarity: i.rarity, pinned: i.pinned }));
    renderInventory();
    updateInvStats();
  } catch (e) { /* ignore */ }
}

function updateInvStats(){
  const inv = state.inventory;
  $('#invCount').textContent = inv.length;
  $('#invCommon').textContent = inv.filter(i => i.rarity === 'common').length;
  $('#invRare').textContent = inv.filter(i => i.rarity === 'rare').length;
  $('#invEpic').textContent = inv.filter(i => i.rarity === 'epic').length;
  $('#invLegendary').textContent = inv.filter(i => i.rarity === 'legendary').length;
}

function renderInventory(){
  const list = $('#invList');
  let items = state.inventory.slice();
  if (state.filter !== 'all') items = items.filter(i => i.rarity === state.filter);
  items.sort((a,b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  if (!items.length) { list.innerHTML = `<div class="empty">${I18N[state.lang].emptyInv}</div>`; return; }
  const labels = RARITY_LABEL[state.lang], t = I18N[state.lang];
  list.innerHTML = items.map(i => {
    const price = SELL_PRICE[i.rarity];
    const pinText = i.pinned ? t.unpinBtn : t.pinBtn;
    const exText = price > 0 ? `${t.exchangeBtn} ${price}` : t.cantExchange;
    return `<div class="inv-item" data-id="${i.id}">
      <div class="meta"><span class="r">${labels[i.rarity]}</span><span class="name" style="color:${RARITY_COLOR[i.rarity]}">@${i.username}</span></div>
      <div class="actions">
        <button class="mini-btn pin ${i.pinned ? 'active' : ''}" data-action="pin" title="${pinText}"><svg viewBox="0 0 24 24"><path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z"/></svg>${pinText}</button>
        <button class="mini-btn sell" data-action="exchange" ${price === 0 ? 'disabled' : ''} title="${exText}"><svg viewBox="0 0 24 24"><path d="M12 3v14M8 13l4 4 4-4M4 21h16"/></svg>${price > 0 ? `${t.exchangeBtn} ${price}` : t.cantExchange}</button>
        <button class="mini-btn market" data-action="market" title="${t.marketBtn}"><svg viewBox="0 0 24 24"><path d="M4 6h2l2 10h10l2-7H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/></svg>${t.marketBtn}</button>
        <button class="mini-btn del" data-action="delete" title="${t.deleteBtn}"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>${t.deleteBtn}</button>
      </div></div>`;
  }).join('');

  list.querySelectorAll('.mini-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const itemEl = e.target.closest('.inv-item'), id = parseInt(itemEl.dataset.id, 10), action = btn.dataset.action;
      const item = state.inventory.find(x => x.id === id);
      if (!item) return;
      if (action === 'pin') {
        try { await api('/api/pin', { method:'POST', body: JSON.stringify({ item_id: id }) }); await loadInventory(); } catch(err){ alert(err.message); }
      } else if (action === 'exchange') {
        state.pendingAction = { type:'exchange', item };
        $('#confirmText').textContent = state.lang === 'ru' ? `Обменять @${item.username} на ${SELL_PRICE[item.rarity]} ${pluralMonk(SELL_PRICE[item.rarity])}?` : `Exchange @${item.username} for ${SELL_PRICE[item.rarity]} ${pluralMonk(SELL_PRICE[item.rarity])}?`;
        $('#confirmModal').classList.add('open');
      } else if (action === 'market') {
        state.pendingAction = { type:'market', item };
        $('#confirmText').textContent = state.lang === 'ru' ? `Выставить @${item.username} на рынок?` : `List @${item.username} on the market?`;
        $('#confirmModal').classList.add('open');
      } else if (action === 'delete') {
        state.pendingAction = { type:'delete', item };
        $('#confirmText').textContent = state.lang === 'ru' ? `Удалить @${item.username} из склада?` : `Delete @${item.username} from storage?`;
        $('#confirmModal').classList.add('open');
      }
    });
  });
}

async function confirmAction(){
  const p = state.pendingAction; if (!p) return;
  const item = p.item;
  try {
    if (p.type === 'exchange') {
      const r = await api('/api/exchange', { method:'POST', body: JSON.stringify({ item_id: item.id }) });
      state.coins += r.price || 0;
      updateCoins();
      await loadInventory();
      playWin(item.rarity);
    } else if (p.type === 'market') {
      const price = 100; // временно фиксированная цена (можно сделать поле)
      await api('/api/market/list', { method:'POST', body: JSON.stringify({ item_id: item.id, price }) });
      await loadInventory();
      playWin('rare');
    } else if (p.type === 'delete') {
      await api('/api/delete', { method:'POST', body: JSON.stringify({ item_id: item.id }) });
      await loadInventory();
    }
  } catch (e) { alert(e.message); }
  state.pendingAction = null;
  $('#confirmModal').classList.remove('open');
}

/* ---------- TABS ---------- */
function switchTab(name){
  $$('.tab').forEach(t => t.classList.remove('active'));
  $('#tab-' + name).classList.add('active');
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (name === 'inventory') loadInventory();
}

/* ---------- TIMERS ---------- */
function tickTimers(){
  const now = Date.now();
  if (state.freeSpins < 50) {
    if (state.freeSpinTimer === 0) state.freeSpinTimer = now + 3600000;
    const left = state.freeSpinTimer - now;
    $('#timer').textContent = fmtTime(left);
    if (left <= 0) { state.freeSpins = 50; state.freeSpinTimer = 0; updateSpinCost(); }
  } else {
    $('#timer').textContent = '50/50';
  }
  if (state.dailyAvailableAt > now) {
    $('#dailyTimer').textContent = fmtTime(state.dailyAvailableAt - now);
    $('#dailyBtn').disabled = true;
  } else {
    $('#dailyTimer').textContent = '00:00:00';
    $('#dailyBtn').disabled = false;
  }
}

/* ---------- DOCS ---------- */
function openDoc(key){
  const docs = { ru:{ terms:{title:'Соглашение',html:`<h3>1. Общие положения</h3><p>Игра Monk User. Начиная игру, вы соглашаетесь с условиями.</p><h3>2. Игровой процесс</h3><p>Внутриигровые ценности не являются реальной валютой.</p>`}, privacy:{title:'Политика конфиденциальности',html:`<h3>1. Данные</h3><p>Технические данные, статистика действий.</p>`}, about:{title:'О игре',html:`<h3>Monk User</h3><p>Игра-рулетка. Крути, забирай, обменивай.</p>`} }, en:{ terms:{title:'Terms',html:`<h3>1. General</h3><p>Monk User game.</p>`}, privacy:{title:'Privacy',html:`<h3>1. Data</h3><p>Technical data.</p>`}, about:{title:'About',html:`<h3>Monk User</h3><p>Roulette game.</p>`} } };
  const d = docs[state.lang][key];
  $('#docTitle').textContent = d.title;
  $('#docBody').innerHTML = d.html;
  $('#docModal').classList.add('open');
}

/* ---------- INIT ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  updateCoins(); updateSpinCost(); renderInventory(); updateInvStats();

  // 3D-монета в бонусах
  const bonusTab = $('#tab-bonuses');
  if (bonusTab && !bonusTab.querySelector('.bonus-coin')) {
    const coinHTML = `<div class="bonus-coin" aria-hidden="true"><div class="face"><span class="m">M</span></div></div>`;
    const refCard = bonusTab.querySelector('.ref-card');
    if (refCard) refCard.insertAdjacentHTML('afterbegin', coinHTML);
  }

  $('#spinBtn').addEventListener('click', doSpin);
  $('#takeBtn').addEventListener('click', takeCurrent);
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $$('.chip').forEach(c => c.addEventListener('click', () => { $$('.chip').forEach(x => x.classList.remove('active')); c.classList.add('active'); state.filter = c.dataset.filter; renderInventory(); }));
  $('#settingsBtn').addEventListener('click', () => $('#settingsModal').classList.add('open'));
  $('#closeSettings').addEventListener('click', () => $('#settingsModal').classList.remove('open'));
  $('#soundToggle').addEventListener('change', e => { state.soundOn = e.target.checked; });
  $('#langSelect').addEventListener('change', e => { state.lang = e.target.value; applyLang(); });
  $$('.settings-links a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); openDoc(a.dataset.doc); }));
  $('#closeDoc').addEventListener('click', () => $('#docModal').classList.remove('open'));
  $$('.help-btn').forEach(btn => btn.addEventListener('click', () => { $('#helpText').textContent = HELP[state.lang][btn.dataset.help] || ''; $('#helpModal').classList.add('open'); }));
  $('#closeHelp').addEventListener('click', () => $('#helpModal').classList.remove('open'));
  $('#dailyBtn').addEventListener('click', async () => {
    try { await api('/api/daily', { method:'POST' }); state.coins += 10; updateCoins(); state.dailyAvailableAt = Date.now() + 86400000; $('#dailyTimer').textContent = fmtTime(86400000); $('#dailyBtn').disabled = true; playWin('rare'); } catch(e){ alert(e.message); }
  });
  $('#refBtn').addEventListener('click', () => alert(state.lang === 'ru' ? 'Скоро!' : 'Coming soon!'));
  $('#closeConfirm').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmNo').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmYes').addEventListener('click', confirmAction);
  $$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); }));
  setInterval(tickTimers, 1000); tickTimers();
});
