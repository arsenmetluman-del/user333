const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

const state = {
  coins: 0, freeSpins: 0, freeSpinTimer: 0, totalSpins: 0,
  inventory: [], current: null, took: false, filter: 'all',
  soundOn: true, lang: 'ru', dailyAvailableAt: 0, pendingAction: null,
  me: null, isAdmin: false, vip: false, marketSort: 'new',
};

const RARITY_LABEL = { ru:{common:'ОБЫЧНЫЙ',rare:'РЕДКИЙ',epic:'ЭПИЧЕСКИЙ',legendary:'ЛЕГЕНДАРНЫЙ'}, en:{common:'COMMON',rare:'RARE',epic:'EPIC',legendary:'LEGENDARY'} };
const RARITY_COLOR = { common:'#f5f2ec', rare:'#7cc4ff', epic:'#b99cff', legendary:'#f4d77a' };
const SELL_PRICE = { common:0, rare:10, epic:25, legendary:50 };

function getInitData(){ return window.Telegram?.WebApp?.initData || ''; }

async function api(path, options = {}) {
  const body = options.body ? JSON.parse(options.body) : {};
  body.initData = getInitData();
  const res = await fetch(path, {
    ...options,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Server error' }));
    throw new Error(err.detail || 'Error');
  }
  return res.json();
}

let audioCtx=null;
function ensureAudio(){ if(!audioCtx){ try{audioCtx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} } if(audioCtx&&audioCtx.state==='suspended') audioCtx.resume(); }
function playTick(){ if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return; const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type='sine'; o.frequency.value=700+Math.random()*200; g.gain.setValueAtTime(0.02,audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.04); o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+0.04); }
function playWin(rarity){ if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return; const base=rarity==='legendary'?880:rarity==='epic'?660:rarity==='rare'?520:420; const count=rarity==='legendary'?4:2; for(let i=0;i<count;i++){ const t=audioCtx.currentTime+i*0.08; const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type='sine'; o.frequency.value=base*(1+i*0.2); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.05,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+0.18); o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t+0.2); } }

const I18N = {
  ru:{ brand:'MONK USER', spinTitle:'Каждый юзернейм уникален.', spinSubtitle:'Крути, забирай, обменивай.', hintSpin:'Нажми «Крутить»', spinBtn:'Крутить', takeBtn:'Забрать', totalLabel:'Всего', chancesLabel:'Шансы', common:'Обычный', rare:'Редкий', epic:'Эпический', legendary:'Легендарный', invTitle:'Инвентарь.', invLabel:'ВСЕГО НИКОВ', filterAll:'Все', emptyInv:'Ничего не найдено', marketTitle:'Рынок.', marketSubtitle:'Покупай и продавай ники.', marketEmptyTitle:'Пусто', marketEmptyText:'Пока никто не выставил лоты. Будь первым!', topTitle:'Топ.', topSubtitle:'Лучшие игроки.', topEmptyTitle:'Пока никого', topEmptyText:'Рейтинг появится, когда игроков станет много.', bonusTitle:'Бонусы.', bonusSubtitle:'Ежедневный бонус, задания и VIP.', dailyBonus:'Ежедневный бонус', dailyTake:'Забрать 10 монков', tasksLabel:'Ежедневные задания', taskSpin:'Сделай 5 прокруток', taskTake:'Забери 3 ника', taskSell:'Обменяй 1 ник', refLabel:'Приглашай друзей', refDesc:'Вам +25 монков, другу +25 монков.', refBtn:'Пригласить', navSpin:'Крутить', navInv:'Склад', navMarket:'Рынок', navTop:'Топ', navBonus:'Бонусы', settingsTitle:'Настройки', soundLabel:'Звуки', notifLabel:'Уведомления', langLabel:'Язык', termsLink:'Соглашение пользователя', privacyLink:'Политика конфиденциальности', aboutLink:'О игре', helpTitle:'Пояснение', pinBtn:'Закрепить', unpinBtn:'Открепить', exchangeBtn:'Обменять', cantExchange:'Нельзя', marketBtn:'На рынок', deleteBtn:'Удалить', confirmTitle:'Подтверждение', yesBtn:'Да', noBtn:'Нет' },
  en:{ brand:'MONK USER', spinTitle:'Every username is unique.', spinSubtitle:'Spin, claim, exchange.', hintSpin:'Press "Spin"', spinBtn:'Spin', takeBtn:'Take', totalLabel:'Total', chancesLabel:'Chances', common:'Common', rare:'Rare', epic:'Epic', legendary:'Legendary', invTitle:'Inventory.', invLabel:'TOTAL NAMES', filterAll:'All', emptyInv:'Nothing found', marketTitle:'Market.', marketSubtitle:'Buy and sell names.', marketEmptyTitle:'Empty', marketEmptyText:'No lots yet. Be the first!', topTitle:'Top.', topSubtitle:'Best players.', topEmptyTitle:'Nobody yet', topEmptyText:'The rating will appear when there are many players.', bonusTitle:'Bonuses.', bonusSubtitle:'Daily bonus, tasks and VIP.', dailyBonus:'Daily bonus', dailyTake:'Claim 10 monks', tasksLabel:'Daily tasks', taskSpin:'Make 5 spins', taskTake:'Take 3 names', taskSell:'Exchange 1 name', refLabel:'Invite friends', refDesc:'You get +25 monks, your friend gets +25 monks.', refBtn:'Invite', navSpin:'Spin', navInv:'Storage', navMarket:'Market', navTop:'Top', navBonus:'Bonuses', settingsTitle:'Settings', soundLabel:'Sounds', notifLabel:'Notifications', langLabel:'Language', termsLink:'User Agreement', privacyLink:'Privacy Policy', aboutLink:'About the game', helpTitle:'Explanation', pinBtn:'Pin', unpinBtn:'Unpin', exchangeBtn:'Exchange', cantExchange:'Can’t', marketBtn:'To market', deleteBtn:'Delete', confirmTitle:'Confirmation', yesBtn:'Yes', noBtn:'No' }
};

const HELP = {
  ru:{ spin:'Крути рулетку. Сначала бесплатные прокрутки (50 в час, у VIP — 100), потом монки.', chances:'Обычный — 95%, Редкий — 4%, Эпический — 0.9%, Легендарный — 0.1%.', inventory:'Тут хранятся ники. Редкие — 10 монков, эпические — 25, легендарные — 50.', market:'Рынок — покупай и продавай ники.', top:'Топ — рейтинг лучших игроков.', bonuses:'Ежедневный бонус и задания. VIP — 100 прокруток в час.' },
  en:{ spin:'Spin the wheel. Free spins (50 per hour, VIP — 100) are used first.', chances:'Common — 95%, Rare — 4%, Epic — 0.9%, Legendary — 0.1%.', inventory:'Claimed names. Rare — 10 monks, epic — 25, legendary — 50.', market:'Market — buy and sell names.', top:'Top — rating of the best players.', bonuses:'Daily bonus and tasks. VIP — 100 spins per hour.' }
};

function pluralMonk(n){ if(state.lang==='en') return n===1?'monk':'monks'; const mod10=n%10,mod100=n%100; if(mod10===1&&mod100!==11) return 'монк'; if(mod10>=2&&mod10<=4&&(mod100<10||mod100>=20)) return 'монка'; return 'монков'; }
function fmtTime(ms){ if(ms<0) ms=0; const s=Math.floor(ms/1000); return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }

function applyLang(){ const t=I18N[state.lang]; $$('[data-i18n]').forEach(el=>{const k=el.dataset.i18n; if(t[k]!==undefined) el.textContent=t[k];}); document.documentElement.lang=state.lang; if(state.current) renderCard(state.current.username,state.current.rarity); renderInventory(); updateInvStats(); updateSpinCost(); }
function updateCoins(){ $('#coins').textContent=state.coins; }
function updateSpinCost(){ const el=$('#spinCost'); if(!el) return; el.textContent=state.freeSpins>0?(state.lang==='ru'?`бесплатно (${state.freeSpins})`:`free (${state.freeSpins})`):(state.lang==='ru'?'1 монк':'1 monk'); }

function renderCard(username, rarity, pop=false){
  const badge=$('#rarityBadge'), nameEl=$('#usernameText'), glow=$('#stageGlow'), stage=document.querySelector('.spin-stage');
  nameEl.classList.remove('common','rare','epic','legendary'); nameEl.classList.add(rarity);
  nameEl.textContent='@'+username;
  badge.textContent=RARITY_LABEL[state.lang][rarity];
  badge.style.color=RARITY_COLOR[rarity]; badge.style.borderColor=RARITY_COLOR[rarity]+'55';
  const gc=rarity==='legendary'?'rgba(244,215,122,.28)':rarity==='epic'?'rgba(185,156,255,.26)':rarity==='rare'?'rgba(124,196,255,.24)':'rgba(245,242,236,.10)';
  glow.style.background=`radial-gradient(circle, ${gc} 0%, transparent 70%)`;
  if(pop){ stage.classList.remove('pop'); void stage.offsetWidth; stage.classList.add('pop'); }
}

async function doSpin(){
  const btn=$('#spinBtn'); btn.disabled=true; ensureAudio();
  const stage=document.querySelector('.spin-stage'); stage.classList.add('spinning');
  $('#hintText').innerHTML=`<span class="hint-dot"></span> ${state.lang==='ru'?'Крутим...':'Spinning...'}`;
  $('#takeBtn').disabled=true; $('#takeBtn').classList.remove('got');
  let ticksDone=0; const tickTimer=setInterval(()=>{ if(ticksDone++>12) return; playTick(); },60);
  try{
    const res=await api('/api/spin',{method:'POST'});
    await new Promise(r=>setTimeout(r,1200));
    clearInterval(tickTimer);
    stage.classList.remove('spinning'); state.current=res; state.took=false;
    renderCard(res.username,res.rarity,true); playWin(res.rarity);
    state.totalSpins++; $('#totalSpins').textContent=state.totalSpins;
    $('#hintText').innerHTML=`<span class="hint-dot"></span> ${state.lang==='ru'?'Выпал ник — нажми «Забрать»':'Got a name — press "Take"'}`;
    $('#takeBtn').disabled=false;
    await loadMe();
  }catch(e){ clearInterval(tickTimer); stage.classList.remove('spinning'); $('#hintText').innerHTML=`<span class="hint-dot"></span> ${e.message}`; }
  btn.disabled=false;
}

async function takeCurrent(){
  if(!state.current||state.took) return;
  try{ await api('/api/take',{method:'POST'}); state.took=true; $('#takeBtn').disabled=true; $('#takeBtn').classList.add('got');
    $('#hintText').innerHTML=`<span class="hint-dot"></span> ${state.lang==='ru'?'Ник забран в инвентарь ✅':'Name claimed ✅'}`;
    playWin('common'); await loadInventory();
  }catch(e){ $('#hintText').innerHTML=`<span class="hint-dot"></span> ${e.message}`; }
}

async function loadInventory(){
  try{
    const items=await api('/api/inventory');
    state.inventory=items.map(i=>({id:i.id,username:i.username,rarity:i.rarity,pinned:i.pinned,owner_public_id:i.owner_public_id}));
    renderInventory(); updateInvStats();
  }catch(e){}
}
function updateInvStats(){ const inv=state.inventory; $('#invCount').textContent=inv.length; $('#invCommon').textContent=inv.filter(i=>i.rarity==='common').length; $('#invRare').textContent=inv.filter(i=>i.rarity==='rare').length; $('#invEpic').textContent=inv.filter(i=>i.rarity==='epic').length; $('#invLegendary').textContent=inv.filter(i=>i.rarity==='legendary').length; }

function renderInventory(){
  const list=$('#invList'); let items=state.inventory.slice();
  if(state.filter!=='all') items=items.filter(i=>i.rarity===state.filter);
  items.sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0));
  if(!items.length){ list.innerHTML=`<div class="empty">${I18N[state.lang].emptyInv}</div>`; return; }
  const labels=RARITY_LABEL[state.lang], t=I18N[state.lang];
  list.innerHTML=items.map(i=>{
    const price=SELL_PRICE[i.rarity]; const pinText=i.pinned?t.unpinBtn:t.pinBtn; const exText=price>0?`${t.exchangeBtn} ${price}`:t.cantExchange;
    return `<div class="inv-item" data-id="${i.id}">
      <div class="meta">
        <span class="r">${labels[i.rarity]}</span>
        <span class="name" style="color:${RARITY_COLOR[i.rarity]}">@${i.username}</span>
        ${i.owner_public_id ? `<span class="owner">Владелец: <a href="#" onclick="openPublicProfile('${i.owner_public_id}');return false;">#${i.owner_public_id}</a></span>` : ''}
      </div>
      <div class="actions">
        <button class="mini-btn pin ${i.pinned?'active':''}" data-action="pin" title="${pinText}"><svg viewBox="0 0 24 24"><path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z"/></svg>${pinText}</button>
        <button class="mini-btn sell" data-action="exchange" ${price===0?'disabled':''} title="${exText}"><svg viewBox="0 0 24 24"><path d="M12 3v14M8 13l4 4 4-4M4 21h16"/></svg>${price>0?`${t.exchangeBtn} ${price}`:t.cantExchange}</button>
        <button class="mini-btn market" data-action="market" title="${t.marketBtn}"><svg viewBox="0 0 24 24"><path d="M4 6h2l2 10h10l2-7H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/></svg>${t.marketBtn}</button>
        <button class="mini-btn del" data-action="delete" title="${t.deleteBtn}"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>${t.deleteBtn}</button>
      </div></div>`;
  }).join('');
  list.querySelectorAll('.mini-btn').forEach(btn=>{
    btn.addEventListener('click', async (e)=>{
      const itemEl=e.target.closest('.inv-item'), id=parseInt(itemEl.dataset.id,10), action=btn.dataset.action;
      const item=state.inventory.find(x=>x.id===id); if(!item) return;
      if(action==='pin'){ try{ await api('/api/pin',{method:'POST',body:JSON.stringify({item_id:id})}); await loadInventory(); }catch(err){ alert(err.message); } }
      else if(action==='exchange'){ state.pendingAction={type:'exchange',item}; $('#confirmText').textContent=state.lang==='ru'?`Обменять @${item.username} на ${SELL_PRICE[item.rarity]} ${pluralMonk(SELL_PRICE[item.rarity])}?`:`Exchange @${item.username} for ${SELL_PRICE[item.rarity]} ${pluralMonk(SELL_PRICE[item.rarity])}?`; $('#confirmModal').classList.add('open'); }
      else if(action==='market'){ const price=prompt(state.lang==='ru'?'Введите цену (монков):':'Enter price (monks):','100'); if(price && parseInt(price,10)>0){ try{ await api('/api/market/list',{method:'POST',body:JSON.stringify({item_id:id,price:parseInt(price,10)})}); await loadInventory(); playWin('rare'); alert(state.lang==='ru'?'Выставлено на рынок!':'Listed on market!'); }catch(err){ alert(err.message); } } }
      else if(action==='delete'){ state.pendingAction={type:'delete',item}; $('#confirmText').textContent=state.lang==='ru'?`Удалить @${item.username} из склада?`:`Delete @${item.username} from storage?`; $('#confirmModal').classList.add('open'); }
    });
  });
}

async function confirmAction(){
  const p=state.pendingAction; if(!p) return; const item=p.item;
  try{
    if(p.type==='exchange'){ const r=await api('/api/exchange',{method:'POST',body:JSON.stringify({item_id:item.id})}); state.coins+=r.price||0; updateCoins(); await loadInventory(); playWin(item.rarity); }
    else if(p.type==='delete'){ await api('/api/delete',{method:'POST',body:JSON.stringify({item_id:item.id})}); await loadInventory(); }
  }catch(e){ alert(e.message); }
  state.pendingAction=null; $('#confirmModal').classList.remove('open');
}

function switchTab(name){ $$('.tab').forEach(t=>t.classList.remove('active')); $('#tab-'+name).classList.add('active'); $$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.tab===name)); window.scrollTo({top:0,behavior:'smooth'}); if(name==='inventory') loadInventory(); if(name==='bonuses') loadMe(); if(name==='market') loadMarket(); if(name==='top') loadTop(); }

function tickTimers(){
  const now=Date.now();
  const maxFree = state.vip ? 100 : 50;
  if(state.freeSpins<maxFree){ if(state.freeSpinTimer===0) state.freeSpinTimer=now+3600000; const left=state.freeSpinTimer-now; $('#timer').textContent=fmtTime(left); if(left<=0){ state.freeSpins=maxFree; state.freeSpinTimer=0; updateSpinCost(); } } else { $('#timer').textContent=`${state.freeSpins}/${maxFree}`; }
  if(state.dailyAvailableAt>now){ $('#dailyTimer').textContent=fmtTime(state.dailyAvailableAt-now); $('#dailyBtn').disabled=true; } else { $('#dailyTimer').textContent='00:00:00'; $('#dailyBtn').disabled=false; }
}

function openDoc(key){
  const docs={ru:{terms:{title:'Соглашение',html:`<h3>1. Общие положения</h3><p>Monk User.</p>`},privacy:{title:'Политика конфиденциальности',html:`<h3>1. Данные</h3><p>Технические данные.</p>`},about:{title:'О игре',html:`<h3>Monk User</h3><p>Игра-рулетка.</p>`}},en:{terms:{title:'Terms',html:`<h3>1. General</h3><p>Monk User.</p>`},privacy:{title:'Privacy',html:`<h3>1. Data</h3><p>Technical data.</p>`},about:{title:'About',html:`<h3>Monk User</h3><p>Roulette game.</p>`}}};
  const d=docs[state.lang][key]; $('#docTitle').textContent=d.title; $('#docBody').innerHTML=d.html; $('#docModal').classList.add('open');
}

async function loadMe(){
  try{
    const me = await api('/api/me');
    state.me = me;
    state.coins = me.coins;
    state.freeSpins = me.free_spins;
    state.freeSpinTimer = me.free_spin_timer;
    state.totalSpins = me.total_spins;
    state.dailyAvailableAt = me.daily_available_at;
    state.isAdmin = me.is_admin;
    state.vip = me.vip;

    const tg = window.Telegram?.WebApp?.initDataUnsafe?.user || {};
    const avatar = tg.photo_url || '';
    $('#avatar').src = avatar || 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22%3E%3Ccircle cx=%2212%22 cy=%2212%22 r=%2212%22 fill=%22%2326231e%22/%3E%3Cpath d=%22M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2-7 5v1h14v-1c0-3-3-5-7-5z%22 fill=%22%239c958a%22/%3E%3C/svg%3E';
    $('#nickname').textContent = '@' + (me.username || tg.username || 'user');
    $('#playerId').textContent = '#' + (me.public_id || '00000');
    if(me.vip){ $('#vipCrown').classList.add('show'); } else { $('#vipCrown').classList.remove('show'); }

    updateCoins(); updateSpinCost();
    $('#totalSpins').textContent = me.total_spins;

    $('#vipStatus').textContent = me.vip ? 'Активен' : 'Не активен';
    $('#vipBtn').textContent = me.vip ? 'VIP активен' : 'Купить VIP';
    $('#vipBtn').disabled = me.vip;

    $('#profileAvatar').src = $('#avatar').src;
    $('#profileName').textContent = '@' + (me.username || tg.username || 'user');
    $('#profileId').textContent = '#' + me.public_id;
    $('#profileTgId').textContent = me.telegram_id;
    $('#profileVip').style.display = me.vip ? 'block' : 'none';
    $('#statCoins').textContent = me.coins;
    $('#statSpins').textContent = me.total_spins;
    $('#statBest').textContent = me.best_drop ? RARITY_LABEL[state.lang][me.best_drop] : '—';
    $('#statCommon').textContent = me.inventory_counts.common;
    $('#statRare').textContent = me.inventory_counts.rare;
    $('#statEpic').textContent = me.inventory_counts.epic;
    $('#statLegend').textContent = me.inventory_counts.legendary;
    $('#statVip').textContent = me.vip ? 'Да' : 'Нет';
    $('#adminOpenBtn').style.display = me.is_admin ? 'block' : 'none';
  }catch(e){
    console.error('me error:', e.message);
  }
}

async function openPublicProfile(publicId){
  try {
    const p = await api('/api/profile/' + publicId);
    $('#pubProfileId').textContent = '#' + p.public_id;
    $('#pubProfileVip').style.display = p.vip ? 'block' : 'none';
    $('#pubStatSpins').textContent = p.total_spins;
    $('#pubStatBest').textContent = p.best_drop ? RARITY_LABEL[state.lang][p.best_drop] : '—';
    $('#pubStatCommon').textContent = p.inventory_counts.common;
    $('#pubStatRare').textContent = p.inventory_counts.rare;
    $('#pubStatEpic').textContent = p.inventory_counts.epic;
    $('#pubStatLegend').textContent = p.inventory_counts.legendary;
    $('#pubProfileModal').classList.add('open');
  } catch (e) {
    alert(e.message);
  }
}
window.openPublicProfile = openPublicProfile;

/* ---------- MARKET ---------- */
async function loadMarket(){
  const list = $('#marketList');
  if(!list) return;
  try{
    const sort = state.marketSort || 'new';
    const items = await api('/api/market?sort=' + sort);
    if(!items.length){ list.innerHTML = `<div class="market-empty"><h3>Пусто</h3><p>Пока никто не выставил лоты. Будь первым!</p></div>`; return; }
    list.innerHTML = items.map(it => `
      <div class="inv-item">
        <div class="meta">
          <span class="r">${RARITY_LABEL[state.lang][it.rarity]}</span>
          <span class="name" style="color:${RARITY_COLOR[it.rarity]}">@${it.username}</span>
          <span class="owner">Цена: <b style="color:#f4d77a">${it.price} M</b></span>
        </div>
        <div class="actions">
          <button class="mini-btn" onclick="buyLot(${it.id})">Купить</button>
        </div>
      </div>
    `).join('');
  }catch(e){ list.innerHTML = `<div class="empty">${e.message}</div>`; }
}
window.buyLot = async function(lotId){
  try{ await api('/api/market/buy', {method:'POST', body: JSON.stringify({lot_id: lotId})}); alert('Куплено!'); await loadMe(); await loadMarket(); }
  catch(e){ alert(e.message); }
};

/* ---------- TOP ---------- */
async function loadTop(){
  const box = $('#tab-top');
  if(!box) return;
  try{
    const players = await api('/api/admin/players?limit=10');
    const top = players.filter(p => !p.banned).sort((a,b) => b.total_spins - a.total_spins).slice(0, 10);
    if(!top.length) return;
    box.innerHTML = `<div class="tab-head"><h1 data-i18n="topTitle">Топ.</h1><p class="subtitle" data-i18n="topSubtitle">Лучшие игроки.</p></div>
      <div class="inv-list">${top.map((p,i) => `
        <div class="inv-item">
          <div class="meta">
            <span class="r">#${i+1} · ID ${p.public_id}</span>
            <span class="name">@${p.username || p.first_name || 'player'}</span>
            <span class="owner">Круток: <b>${p.total_spins}</b> · Монет: <b>${p.coins}</b> ${p.vip?'👑':''}</span>
          </div>
        </div>`).join('')}</div>`;
  }catch(e){}
}

/* ---------- ADMIN ---------- */
window.toggleGlobalStats = async function(){
  const box = document.getElementById('globalStats');
  if(box.style.display === 'block'){ box.style.display = 'none'; return; }
  try{
    const d = await api('/api/admin/global-stats');
    const t = d.totals;
    box.innerHTML = `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px; margin-bottom:12px;">
        <div>👥 Игроков: <b>${t.players}</b></div>
        <div>🎁 Ников: <b>${t.items}</b></div>
        <div>💰 Монет: <b>${t.coins}</b></div>
        <div>🎯 Круток: <b>${t.spins}</b></div>
        <div>🚫 Бан: <b>${t.banned}</b></div>
        <div>⭐ VIP: <b>${t.vip}</b></div>
      </div>
      <h4 style="margin:8px 0;">Топ по круткам</h4>
      <table style="width:100%; font-size:11px; border-collapse:collapse;">
        <tr><th>#</th><th>ID</th><th>Ник</th><th>Круток</th></tr>
        ${d.top_spins.map((p,i) => `<tr><td>${i+1}</td><td>${p.public_id}</td><td>${p.username||p.first_name||'—'}</td><td>${p.total_spins}</td></tr>`).join('')}
      </table>
      <h4 style="margin:8px 0;">Последние</h4>
      <table style="width:100%; font-size:11px; border-collapse:collapse;">
        <tr><th>ID</th><th>Ник</th><th>Монет</th><th>Статус</th></tr>
        ${d.recent.map(p => `<tr><td>${p.public_id}</td><td>${p.username||p.first_name||'—'}</td><td>${p.coins}</td><td>${p.banned?'🚫':p.vip?'⭐':'—'}</td></tr>`).join('')}
      </table>
    `;
    box.style.display = 'block';
  }catch(e){ box.innerHTML = `<div style="color:#ff8a8a">${e.message}</div>`; box.style.display = 'block'; }
};

async function adminAction(endpoint, body){
  try{ await api(endpoint, {method:'POST', body: JSON.stringify(body)}); alert('Готово!'); await loadMe(); }
  catch(e){ alert(e.message); }
}
window.adminAction = adminAction;

/* ---------- SUPPORT / EXCLUSIVE ---------- */
window.openSupport = function(){
  const tgUser = (window.Telegram?.WebApp?.initDataUnsafe?.user?.username) || '';
  const bot = 'MONKUSERBOT';
  const url = `https://t.me/${bot}?start=support`;
  if (window.Telegram?.WebApp?.openTelegramLink) {
    window.Telegram.WebApp.openTelegramLink(url);
  } else {
    window.open(url, '_blank');
  }
  $('#settingsModal')?.classList.remove('open');
};

const EXCLUSIVE_NAMES = [
  { name: 'user', price: 150 },
  { name: 'monk', price: 150 },
  { name: 'durov', price: 150 },
];

function renderExclusiveWheel(){
  const track = document.getElementById('exclusiveTrack');
  if (!track) return;
  const cards = [...EXCLUSIVE_NAMES, ...EXCLUSIVE_NAMES].map(it => `
    <div class="exclusive-card">
      @${it.name}
      <div class="price">${it.price} ⭐</div>
    </div>
  `).join('');
  track.innerHTML = cards;
}

window.openBuyExclusive = async function(){
  try{
    const items = await api('/api/shop/exclusive');
    const available = items.filter(i => i.available);
    if(!available.length){
      alert('Все эксклюзивные ники уже проданы');
      return;
    }
    const list = available.map(i => `@${i.username} — ${i.price} ⭐`).join('\n');
    const chosen = prompt('Какой ник хотите купить?\n' + list + '\n\nВведите username:');
    if(!chosen) return;
    const found = available.find(i => i.username === chosen.trim().replace('@',''));
    if(!found){ alert('Такого ника нет'); return; }
    const ok = confirm(
      `Внимание! @${found.username} — виртуальный никнейм, существует только внутри игры MonkUser. ` +
      `Он не связан с реальным юзернеймом Telegram.\n\nКупить за ${found.price} ⭐?`
    );
    if(!ok) return;
    await api('/api/shop/exclusive/buy', { method:'POST', body: JSON.stringify({ username: found.username }) });
    alert(`@${found.username} куплен! Он в инвентаре.`);
    await loadInventory();
    await loadMe();
  }catch(e){ alert(e.message); }
};

document.addEventListener('DOMContentLoaded', async () => {
  if(window.Telegram?.WebApp){ window.Telegram.WebApp.ready(); window.Telegram.WebApp.expand(); }
  updateCoins(); updateSpinCost(); renderInventory(); updateInvStats();
  renderExclusiveWheel();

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
  $('#dailyBtn').addEventListener('click', async () => { try { await api('/api/daily', { method:'POST' }); state.coins += 10; updateCoins(); state.dailyAvailableAt = Date.now() + 86400000; $('#dailyTimer').textContent = fmtTime(86400000); $('#dailyBtn').disabled = true; playWin('rare'); } catch(e){ alert(e.message); } });
  $('#refBtn').addEventListener('click', () => alert(state.lang === 'ru' ? 'Скоро!' : 'Coming soon!'));
  $('#profileBtn').addEventListener('click', () => $('#profileModal').classList.add('open'));
  $('#closeProfile').addEventListener('click', () => $('#profileModal').classList.remove('open'));
  $('#adminOpenBtn').addEventListener('click', () => { $('#profileModal').classList.remove('open'); $('#adminModal').classList.add('open'); });
  $('#closeAdmin').addEventListener('click', () => $('#adminModal').classList.remove('open'));
  $('#adminGiveBtn').addEventListener('click', async () => {
    try {
      const tgId = parseInt($('#adminTargetId').value, 10);
      const amount = parseInt($('#adminCoins').value, 10);
      if (!tgId || !amount) return alert('Заполни поля');
      await api('/api/admin/give-coins', { method:'POST', body: JSON.stringify({ telegram_id: tgId, amount }) });
      alert('Выдано!');
      $('#adminModal').classList.remove('open');
    } catch(e){ alert(e.message); }
  });
  $('#closeConfirm').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmNo').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmYes').addEventListener('click', confirmAction);
  $$('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); }));

  const vipBtn = $('#vipBtn');
  if(vipBtn) vipBtn.addEventListener('click', async () => {
    try{ await api('/api/vip/buy', {method:'POST'}); alert('VIP активирован на 14 дней!'); await loadMe(); }
    catch(e){ alert(e.message); }
  });

  const marketSortEl = $('#marketSort');
  if(marketSortEl) marketSortEl.addEventListener('change', e => { state.marketSort = e.target.value; loadMarket(); });

  setInterval(tickTimers, 1000);
  tickTimers();
  loadMe();
  loadMarket();
});
