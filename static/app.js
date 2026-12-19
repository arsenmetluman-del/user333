const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

const state = {
  coins: 0, freeSpins: 0, freeSpinTimer: 0, totalSpins: 0,
  inventory: [], current: null, took: false, filter: 'all',
  soundOn: true, lang: 'ru', dailyAvailableAt: 0, pendingAction: null,
  me: null, isAdmin: false, vip: false, marketSort: 'new', topMode: 'coins',
  pubProfile: null,
};

const RARITY_LABEL = { ru:{common:'ОБЫЧНЫЙ',rare:'РЕДКИЙ',epic:'ЭПИЧЕСКИЙ',legendary:'ЛЕГЕНДАРНЫЙ'}, en:{common:'COMMON',rare:'RARE',epic:'EPIC',legendary:'LEGENDARY'} };
const RARITY_COLOR = { common:'#f7f4ee', rare:'#7cc4ff', epic:'#b99cff', legendary:'#f4d77a' };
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

/* ---------- МОДАЛКИ ---------- */
function showAlert(text){
  $('#confirmText').textContent = text;
  $('#confirmYes').style.display = 'none';
  $('#confirmNo').textContent = 'OK';
  state.pendingAction = null;
  $('#confirmModal').classList.add('open');
  $('#confirmNo').onclick = () => $('#confirmModal').classList.remove('open');
}
function showConfirm(text, cb){
  $('#confirmText').textContent = text;
  $('#confirmYes').style.display = '';
  $('#confirmNo').textContent = 'Нет';
  $('#confirmYes').textContent = 'Да';
  state.pendingAction = cb;
  $('#confirmModal').classList.add('open');
  $('#confirmNo').onclick = () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); };
  $('#confirmYes').onclick = () => { const fn = state.pendingAction; state.pendingAction = null; $('#confirmModal').classList.remove('open'); if(fn) fn(); };
}

/* ---------- ЗВУК ---------- */
let audioCtx=null;
function ensureAudio(){ if(!audioCtx){ try{audioCtx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} } if(audioCtx&&audioCtx.state==='suspended') audioCtx.resume(); }
function playTick(){ if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return; const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type='sine'; o.frequency.value=700+Math.random()*200; g.gain.setValueAtTime(0.02,audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.04); o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+0.04); }
function playWin(rarity){ if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return; const base=rarity==='legendary'?880:rarity==='epic'?660:rarity==='rare'?520:420; const count=rarity==='legendary'?4:2; for(let i=0;i<count;i++){ const t=audioCtx.currentTime+i*0.08; const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type='sine'; o.frequency.value=base*(1+i*0.2); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.05,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+0.18); o.connect(g).connect(audioCtx.destination); o.start(t); o.stop(t+0.2); } }

const HELP = {
  ru:{ spin:'Крути рулетку. Сначала бесплатные прокрутки (50 в час, у VIP — 100), потом монки.', chances:'Обычный — 95%, Редкий — 4%, Эпический — 0.9%, Легендарный — 0.1%.', inventory:'Тут хранятся ники. Редкие — 10 монков, эпические — 25, легендарные — 50.', market:'Рынок — покупай и продавай ники. Комиссия 15%.', top:'Топ — рейтинг лучших игроков.', bonuses:'Ежедневный бонус и задания. VIP — 100 прокруток в час.' },
  en:{ spin:'Spin the wheel. Free spins (50 per hour, VIP — 100) are used first.', chances:'Common — 95%, Rare — 4%, Epic — 0.9%, Legendary — 0.1%.', inventory:'Claimed names. Rare — 10 monks, epic — 25, legendary — 50.', market:'Market — buy and sell names. Fee 15%.', top:'Top — rating of the best players.', bonuses:'Daily bonus and tasks. VIP — 100 spins per hour.' }
};

function pluralMonk(n){ if(state.lang==='en') return n===1?'monk':'monks'; const mod10=n%10,mod100=n%100; if(mod10===1&&mod100!==11) return 'монк'; if(mod10>=2&&mod10<=4&&(mod100<10||mod100>=20)) return 'монка'; return 'монков'; }
function fmtTime(ms){ if(ms<0) ms=0; const s=Math.floor(ms/1000); return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }

function updateCoins(){ $('#coins').textContent=state.coins; }
function updateSpinCost(){ const el=$('#spinCost'); if(!el) return; el.textContent=state.freeSpins>0?`бесплатно (${state.freeSpins})`:'1 монк'; }

function renderCard(username, rarity, pop=false){
  const badge=$('#rarityBadge'), nameEl=$('#usernameText'), glow=$('#stageGlow'), stage=document.querySelector('.spin-stage');
  nameEl.classList.remove('common','rare','epic','legendary'); nameEl.classList.add(rarity);
  nameEl.textContent='@'+username;
  badge.textContent=RARITY_LABEL[state.lang][rarity];
  badge.style.color=RARITY_COLOR[rarity]; badge.style.borderColor=RARITY_COLOR[rarity]+'55';
  const gc=rarity==='legendary'?'rgba(244,215,122,.28)':rarity==='epic'?'rgba(185,156,255,.26)':rarity==='rare'?'rgba(124,196,255,.24)':'rgba(247,244,238,.10)';
  glow.style.background=`radial-gradient(circle, ${gc} 0%, transparent 70%)`;
  if(pop){ stage.classList.remove('pop'); void stage.offsetWidth; stage.classList.add('pop'); }
}

/* ---------- КРУТКА ---------- */
async function doSpin(){
  const btn=$('#spinBtn'); btn.disabled=true; ensureAudio();
  const stage=document.querySelector('.spin-stage'); stage.classList.add('spinning');
  $('#hintText').innerHTML=`<span class="hint-dot"></span> Крутим...`;
  $('#takeBtn').disabled=true; $('#takeBtn').classList.remove('got');

  const nameEl=$('#usernameText');
  const fakes=['@dragon77','@monk111','@tesla99','@wolf888','@user777','@crow000','@durov','@sqal','@neon','@zero','@alpha','@prime'];
  let idx=0;
  const spinInterval=setInterval(()=>{
    nameEl.textContent=fakes[idx%fakes.length];
    idx++; playTick();
  },70);

  try{
    const res=await api('/api/spin',{method:'POST'});
    await new Promise(r=>setTimeout(r,650));
    clearInterval(spinInterval);
    stage.classList.remove('spinning'); state.current=res; state.took=false;
    renderCard(res.username,res.rarity,true); playWin(res.rarity);
    state.totalSpins++; $('#totalSpins').textContent=state.totalSpins;
    $('#hintText').innerHTML=`<span class="hint-dot"></span> Выпал ник — нажми «Забрать»`;
    $('#takeBtn').disabled=false;
    await loadMe(true);
  }catch(e){
    clearInterval(spinInterval);
    stage.classList.remove('spinning');
    $('#hintText').innerHTML=`<span class="hint-dot"></span> ${e.message}`;
  }
  btn.disabled=false;
}

async function takeCurrent(){
  if(!state.current||state.took) return;
  try{
    await api('/api/take',{method:'POST'});
    state.took=true; $('#takeBtn').disabled=true; $('#takeBtn').classList.add('got');
    $('#hintText').innerHTML=`<span class="hint-dot"></span> Ник забран в инвентарь ✅`;
    playWin('common'); await loadInventory();
  }catch(e){ $('#hintText').innerHTML=`<span class="hint-dot"></span> ${e.message}`; }
}

/* ---------- ИНВЕНТАРЬ ---------- */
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
  if(!items.length){ list.innerHTML=`<div class="empty">Ничего не найдено</div>`; return; }
  const labels=RARITY_LABEL[state.lang];
  list.innerHTML=items.map(i=>{
    const price=SELL_PRICE[i.rarity];
    return `<div class="inv-item" data-id="${i.id}">
      <div class="meta">
        <span class="r">${labels[i.rarity]}</span>
        <span class="name" style="color:${RARITY_COLOR[i.rarity]}">@${i.username}</span>
        ${i.owner_public_id ? `<span class="owner">Владелец: <a href="#" onclick="openPublicProfile('${i.owner_public_id}');return false;">#${i.owner_public_id}</a></span>` : ''}
      </div>
      <div class="actions">
        <button class="mini-btn pin ${i.pinned?'active':''}" data-action="pin">${i.pinned?'Открепить':'Закрепить'}</button>
        <button class="mini-btn sell" data-action="exchange" ${price===0?'disabled':''}>${price>0?`Обменять ${price}`:'Нельзя'}</button>
        <button class="mini-btn market" data-action="market">На рынок</button>
        <button class="mini-btn del" data-action="delete">Удалить</button>
      </div></div>`;
  }).join('');
  list.querySelectorAll('.mini-btn').forEach(btn=>{
    btn.addEventListener('click', async (e)=>{
      const itemEl=e.target.closest('.inv-item'), id=parseInt(itemEl.dataset.id,10), action=btn.dataset.action;
      const item=state.inventory.find(x=>x.id===id); if(!item) return;
      if(action==='pin'){ try{ await api('/api/pin',{method:'POST',body:JSON.stringify({item_id:id})}); await loadInventory(); }catch(err){ showAlert(err.message); } }
      else if(action==='exchange'){ showConfirm(`Обменять @${item.username} на ${SELL_PRICE[item.rarity]} ${pluralMonk(SELL_PRICE[item.rarity])}?`, async ()=>{ try{ const r=await api('/api/exchange',{method:'POST',body:JSON.stringify({item_id:id})}); state.coins+=r.price||0; updateCoins(); await loadInventory(); playWin(item.rarity); }catch(err){ showAlert(err.message); } }); }
      else if(action==='market'){ openInput('Выставить на рынок', [
          {id:'price', placeholder:'Цена (монков)', type:'number'}
        ], async (vals)=>{
          if(!vals.price || parseInt(vals.price,10)<=0) return showAlert('Введи цену');
          try{ await api('/api/market/list',{method:'POST',body:JSON.stringify({item_id:id,price:parseInt(vals.price,10)})}); await loadInventory(); playWin('rare'); showAlert('Выставлено на рынок!'); }catch(err){ showAlert(err.message); }
        }); }
      else if(action==='delete'){ showConfirm(`Удалить @${item.username} из склада?`, async ()=>{ try{ await api('/api/delete',{method:'POST',body:JSON.stringify({item_id:id})}); await loadInventory(); }catch(err){ showAlert(err.message); } }); }
    });
  });
}

/* ---------- МОДАЛКА ВВОДА ---------- */
function openInput(title, fields, onOk){
  $('#inputTitle').textContent=title;
  $('#inputBody').innerHTML=fields.map(f=>{
    if(f.type==='select') return `<select id="inp_${f.id}">${f.options.map(o=>`<option value="${o.value}">${o.label}</option>`).join('')}</select>`;
    return `<input id="inp_${f.id}" type="${f.type||'text'}" placeholder="${f.placeholder||''}">`;
  }).join('');
  state.inputCallback=onOk;
  $('#inputModal').classList.add('open');
}
function closeInput(){ $('#inputModal').classList.remove('open'); state.inputCallback=null; }
function submitInput(){
  const cb=state.inputCallback; if(!cb) return closeInput();
  const vals={};
  $('#inputBody').querySelectorAll('input,select').forEach(el=>{ const id=el.id.replace('inp_',''); vals[id]=el.value; });
  closeInput();
  cb(vals);
}

/* ---------- РЫНОК ---------- */
async function loadMarket(){
  const list=$('#marketList'); if(!list) return;
  try{
    const items=await api('/api/market?sort='+(state.marketSort||'new'));
    if(!items.length){ list.innerHTML=`<div class="market-empty"><h3>Пусто</h3><p>Пока никто не выставил лоты. Будь первым!</p></div>`; return; }
    list.innerHTML=items.map(it=>`
      <div class="inv-item">
        <div class="meta">
          <span class="r">${RARITY_LABEL[state.lang][it.rarity]}</span>
          <span class="name" style="color:${RARITY_COLOR[it.rarity]}">@${it.username}</span>
          <span class="owner">Цена: <b style="color:#f4d77a">${it.price} M</b></span>
        </div>
        <div class="actions">
          <button class="mini-btn" onclick="buyLot(${it.id})">Купить</button>
        </div>
      </div>`).join('');
  }catch(e){ list.innerHTML=`<div class="empty">${e.message}</div>`; }
}
window.buyLot = async function(lotId){
  showConfirm('Купить лот?', async ()=>{
    try{ await api('/api/market/buy',{method:'POST',body:JSON.stringify({lot_id:lotId})}); showAlert('Куплено!'); await loadMe(true); await loadMarket(); }
    catch(e){ showAlert(e.message); }
  });
};

/* ---------- ТОП ---------- */
async function loadTop(){
  const list=$('#topList'); if(!list) return;
  try{
    const players=await api('/api/top?mode='+state.topMode);
    if(!players.length){ list.innerHTML=`<div class="market-empty"><h3>Пока никого</h3><p>Рейтинг появится, когда игроков станет много.</p></div>`; return; }
    list.innerHTML=players.map((p,i)=>`
      <div class="inv-item" onclick="openPublicProfile('${p.public_id}')" style="cursor:pointer">
        <div class="meta">
          <span class="r">#${i+1} · ID ${p.public_id} ${p.vip?'👑':''}</span>
          <span class="name">${p.first_name||'—'}</span>
          <span class="owner">${state.topMode==='coins'?`Монет: <b>${p.coins}</b>`:state.topMode==='usernames'?`Ник: <b>@${p.best_username||'—'}</b>`:`Круток: <b>${p.total_spins}</b>`}</span>
        </div>
      </div>`).join('');
  }catch(e){ list.innerHTML=`<div class="empty">${e.message}</div>`; }
}

/* ---------- ПРОФИЛЬ (СВЕРХУ) ---------- */
async function openMyProfile(){
  await loadMe(true);
  const me = state.me;
  if(!me) return showAlert('Профиль не загружен');
  const avatar = me.photo_url || 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22%3E%3Ccircle cx=%2212%22 cy=%2212%22 r=%2212%22 fill=%22%2326231e%22/%3E%3Cpath d=%22M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2-7 5v1h14v-1c0-3-3-5-7-5z%22 fill=%22%239c958a%22/%3E%3C/svg%3E';
  const bestUsername = me.best_username ? '@' + me.best_username : '—';
  const bestDrop = me.best_drop ? RARITY_LABEL[state.lang][me.best_drop] : '—';
  $('#profileModal').innerHTML = `
    <div class="modal-content profile-modal-content">
      <div class="modal-head"><h2>Профиль</h2><button class="close-btn" onclick="document.getElementById('profileModal').classList.remove('open')">✕</button></div>
      <div class="profile-head">
        <img src="${avatar}" alt="">
        <div>
          <div class="profile-name">${me.first_name || '—'} ${me.vip ? '👑' : ''}</div>
          <div class="profile-sub">ID: #${me.public_id} · Telegram: ${me.telegram_id}</div>
        </div>
      </div>
      ${me.vip ? '<p class="profile-vip">👑 VIP активен</p>' : ''}
      <div class="profile-stats">
        <div class="stat"><span>Монет</span><b>${me.coins}</b></div>
        <div class="stat"><span>Круток</span><b>${me.total_spins}</b></div>
        <div class="stat"><span>Лучший дроп</span><b>${bestDrop}</b></div>
        <div class="stat"><span>Лучший ник</span><b>${bestUsername}</b></div>
        <div class="stat"><span>Обычных</span><b>${me.inventory_counts.common}</b></div>
        <div class="stat"><span>Редких</span><b>${me.inventory_counts.rare}</b></div>
        <div class="stat"><span>Эпиков</span><b>${me.inventory_counts.epic}</b></div>
        <div class="stat"><span>Легендарных</span><b>${me.inventory_counts.legendary}</b></div>
      </div>
      ${me.is_admin ? '<button class="btn btn-primary small" style="width:100%;margin-top:10px;" onclick="document.getElementById(\\'profileModal\\').classList.remove(\\'open\\');openAdmin()">Админ-панель</button>' : ''}
      <p class="vip-note" style="margin-top:10px;">Все никнеймы виртуальные и существуют только внутри игры MonkUser.</p>
    </div>`;
  $('#profileModal').classList.add('open');
}
window.openMyProfile = openMyProfile;

async function openPublicProfile(publicId){
  try{
    const p=await api('/api/profile/'+publicId);
    state.pubProfile=p;
    $('#pubProfileId').textContent='#'+p.public_id;
    $('#pubProfileVip').style.display=p.vip?'block':'none';
    $('#pubStatSpins').textContent=p.total_spins;
    $('#pubStatBest').textContent=p.best_drop?RARITY_LABEL[state.lang][p.best_drop]:'—';
    $('#pubStatBestUsername').textContent=p.best_username?('@'+p.best_username):'—';
    $('#pubStatCommon').textContent=p.inventory_counts.common;
    $('#pubStatRare').textContent=p.inventory_counts.rare;
    $('#pubStatEpic').textContent=p.inventory_counts.epic;
    $('#pubStatLegend').textContent=p.inventory_counts.legendary;
    $('#pubProfileModal').classList.add('open');
  }catch(e){ showAlert(e.message); }
}
window.openPublicProfile=openPublicProfile;

/* ---------- ПЕРЕДАЧА / ОБМЕН ---------- */
function openTransfer(){
  const p=state.pubProfile; if(!p) return;
  const fields=[{id:'to',placeholder:'ID игрока (кому передать)',type:'text'},{id:'item',type:'select',options:state.inventory.map(i=>({value:i.id,label:'@'+i.username}))}];
  openInput('Передать ник', fields, async vals=>{
    if(!vals.to||!vals.item) return showAlert('Заполни поля');
    try{ await api('/api/transfer',{method:'POST',body:JSON.stringify({item_id:parseInt(vals.item,10),to_public_id:vals.to.trim()})}); showAlert('Передано!'); await loadInventory(); await loadMe(true); }
    catch(e){ showAlert(e.message); }
  });
}
function openExchange(){
  const p=state.pubProfile; if(!p) return;
  openInput('Предложить обмен (25 M)', [
    {id:'myitem',type:'select',options:state.inventory.map(i=>({value:i.id,label:'Мой @'+i.username}))},
    {id:'to',placeholder:'ID игрока (public_id)',type:'text'},
    {id:'his',placeholder:'ID его ника (item_id)',type:'text'}
  ], async vals=>{
    if(!vals.myitem||!vals.to||!vals.his) return showAlert('Заполни поля');
    try{ await api('/api/exchange/offer',{method:'POST',body:JSON.stringify({to_public_id:vals.to.trim(),from_item_id:parseInt(vals.myitem,10),to_item_id:parseInt(vals.his,10)})}); showAlert('Предложение отправлено!'); }
    catch(e){ showAlert(e.message); }
  });
}

/* ---------- УВЕДОМЛЕНИЯ ---------- */
async function loadNotifications(){
  try{
    const items=await api('/api/notifications');
    const list=$('#notifList');
    if(!items.length){ list.innerHTML='<div class="empty">Уведомлений нет</div>'; return; }
    list.innerHTML=items.map(n=>`<div class="notif-item ${n.read?'':'unread'}">${n.text}</div>`).join('');
    $('#bellDot').style.display= items.some(n=>!n.read)?'block':'none';
  }catch(e){}
}
async function markRead(){
  try{ await api('/api/notifications/read',{method:'POST'}); $('#bellDot').style.display='none'; }catch(e){}
}

/* ---------- VIP ---------- */
const VIP_FEATURES = [
  '100 прокруток в час вместо 50',
  'Корона в профиле и топе',
  '+10% к обмену ников',
  'Приоритет в топе',
  'Золотая рамка в профиле',
  'Скидка 10% на рынке',
  'Доступ к эксклюзивным никам раньше',
  'Ускоренное восстановление прокруток',
  'Особый значок VIP в уведомлениях',
  'Приоритет в поддержке'
];
function toggleVipFeatures(){
  const box=$('#vipFeatures');
  if(box.style.display==='block'){ box.style.display='none'; return; }
  box.innerHTML=VIP_FEATURES.map(f=>`• ${f}`).join('<br>');
  box.style.display='block';
}

/* ---------- ЭКСКЛЮЗИВ ---------- */
async function loadExclusive(){
  try{
    const items=await api('/api/shop/exclusive');
    $('#exclusiveList').innerHTML=items.map(it=>`
      <div class="exclusive-item">
        <div><div class="exclusive-name">@${it.username}</div><div class="exclusive-price">500 ⭐</div></div>
        <button class="exclusive-buy" ${it.available?'':'disabled'} onclick="buyExclusive('${it.username}')">${it.available?'Купить':'Продано'}</button>
      </div>`).join('');
  }catch(e){}
}
window.buyExclusive=function(name){
  showConfirm(`Купить @${name} за 500 ⭐? Это виртуальный ник только для игры MonkUser.`, async ()=>{
    try{ await api('/api/shop/exclusive/buy',{method:'POST',body:JSON.stringify({username:name})}); showAlert('Куплено!'); await loadExclusive(); await loadMe(true); await loadInventory(); }
    catch(e){ showAlert(e.message); }
  });
};

/* ---------- ЗАГРУЗКА ME ---------- */
async function loadMe(silent=false){
  try{
    const me=await api('/api/me');
    state.me=me;
    state.coins=me.coins; state.freeSpins=me.free_spins; state.freeSpinTimer=me.free_spin_timer;
    state.totalSpins=me.total_spins; state.dailyAvailableAt=me.daily_available_at;
    state.isAdmin=me.is_admin; state.vip=me.vip;

    const avatar=me.photo_url||'';
    $('#userAvatar').src = avatar || 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22%3E%3Ccircle cx=%2212%22 cy=%2212%22 r=%2212%22 fill=%22%2326231e%22/%3E%3Cpath d=%22M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2-7 5v1h14v-1c0-3-3-5-7-5z%22 fill=%22%239c958a%22/%3E%3C/svg%3E';
    $('#profileVip').style.display=me.vip?'block':'none';
    $('#statCoins').textContent=me.coins;
    $('#statSpins').textContent=me.total_spins;
    $('#statBest').textContent=me.best_drop?RARITY_LABEL[state.lang][me.best_drop]:'—';
    $('#statBestUsername').textContent=me.best_username?('@'+me.best_username):'—';
    $('#statVip').textContent=me.vip?'Да':'Нет';
    $('#statCommon').textContent=me.inventory_counts.common;
    $('#statRare').textContent=me.inventory_counts.rare;
    $('#statEpic').textContent=me.inventory_counts.epic;
    $('#statLegend').textContent=me.inventory_counts.legendary;
    $('#adminOpenBtn').style.display=me.is_admin?'block':'none';
    $('#vipStatus').textContent=me.vip?'Активен':'Не активен';
    $('#vipBuyBtn').textContent=me.vip?'VIP активен':'Купить VIP — 150 ⭐';
    $('#vipBuyBtn').disabled=me.vip;
    updateCoins(); updateSpinCost();
    $('#totalSpins').textContent=me.total_spins;
    if(me.unread_notifications>0){ $('#bellDot').style.display='block'; }
    return true;
  }catch(e){ console.error('me error:', e.message); return false; }
}

/* ---------- АДМИНКА ---------- */
function openAdmin(){ renderAdminMenu(); $('#adminModal').classList.add('open'); }
window.openAdmin = openAdmin;

function renderAdminMenu(){
  const menu=$('#adminMenu');
  const items=[
    ['Забанить','ban',[{id:'id',placeholder:'Telegram ID'}]],
    ['Разбанить','unban',[{id:'id',placeholder:'Telegram ID'}]],
    ['Выдать монеты','give-coins',[{id:'id',placeholder:'Telegram ID'},{id:'amount',placeholder:'Сколько',type:'number'}]],
    ['Забрать монеты','take-coins',[{id:'id',placeholder:'Telegram ID'},{id:'amount',placeholder:'Сколько',type:'number'}]],
    ['Установить монеты','set-coins',[{id:'id',placeholder:'Telegram ID'},{id:'amount',placeholder:'Сколько',type:'number'}]],
    ['Выдать VIP','give-vip',[{id:'id',placeholder:'Telegram ID'}]],
    ['Снять VIP','remove-vip',[{id:'id',placeholder:'Telegram ID'}]],
    ['Сбросить прокрутки','reset-spins',[{id:'id',placeholder:'Telegram ID'}]],
    ['Выдать ник','give-item',[{id:'id',placeholder:'Telegram ID'},{id:'username',placeholder:'Ник'},{id:'rarity',type:'select',options:[{value:'common',label:'common'},{value:'rare',label:'rare'},{value:'epic',label:'epic'},{value:'legendary',label:'legendary'}]}]],
    ['Удалить ник','delete-item',[{id:'id',placeholder:'Telegram ID'},{id:'username',placeholder:'Ник'}]],
    ['Очистить рынок','clear-market',[]],
    ['Добавить админа','add-admin',[{id:'id',placeholder:'Telegram ID'}]],
    ['Убрать админа','remove-admin',[{id:'id',placeholder:'Telegram ID'}]],
    ['Сбросить бонус','reset-daily',[{id:'id',placeholder:'Telegram ID'}]],
  ];
  menu.innerHTML = items.map(([label,ep])=>`<button class="btn btn-ghost" data-ep="${ep}" data-label="${label}" style="width:100%;justify-content:flex-start;">${label}</button>`).join('') +
    `<button class="btn btn-primary" id="adminStatsBtn" style="width:100%;">📊 Статистика всех игроков</button><div id="globalStats" style="display:none;"></div>`;
  menu.querySelectorAll('button[data-ep]').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const ep=btn.dataset.ep;
      const item=items.find(i=>i[1]===ep);
      if(!item) return;
      const fields=item[2];
      const form=$('#adminForm'); form.style.display='flex'; form.innerHTML='';
      fields.forEach(f=>{
        const el=document.createElement('input');
        el.id='af_'+f.id; el.placeholder=f.placeholder||''; el.type=f.type||'text';
        form.appendChild(el);
      });
      const ok=document.createElement('button'); ok.className='btn btn-primary'; ok.textContent='OK';
      ok.onclick=async ()=>{
        const body={}; fields.forEach(f=>{ const v=$('#af_'+f.id).value; body[f.id]=f.type==='number'?parseInt(v,10):v; });
        try{ await api('/api/admin/'+ep,{method:'POST',body:JSON.stringify(body)}); showAlert('Готово!'); form.style.display='none'; }
        catch(e){ showAlert(e.message); }
      };
      form.appendChild(ok);
    });
  });
  $('#adminStatsBtn').onclick=async ()=>{
    const box=$('#globalStats'); if(box.style.display==='block'){ box.style.display='none'; return; }
    try{
      const d=await api('/api/admin/global-stats');
      const t=d.totals;
      box.innerHTML=`<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:12px;">
        <div>👥 Игроков: <b>${t.players}</b></div><div>🎁 Ников: <b>${t.items}</b></div>
        <div>💰 Монет: <b>${t.coins}</b></div><div>🎯 Круток: <b>${t.spins}</b></div>
        <div>🚫 Бан: <b>${t.banned}</b></div><div>⭐ VIP: <b>${t.vip}</b></div>
      </div>`;
      box.style.display='block';
    }catch(e){ box.innerHTML=`<div style="color:#ff8a8a">${e.message}</div>`; box.style.display='block'; }
  };
}

/* ---------- ВКЛАДКИ ---------- */
function switchTab(name){
  $$('.tab').forEach(t=>t.classList.remove('active'));
  const tab=$('#tab-'+name); if(tab) tab.classList.add('active');
  $$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));
  if(name==='inventory') loadInventory();
  if(name==='market') loadMarket();
  if(name==='top') loadTop();
  if(name==='bonuses'){ loadMe(true); loadExclusive(); }
}

/* ---------- ТАЙМЕРЫ ---------- */
function tickTimers(){
  const now=Date.now();
  const maxFree=state.vip?100:50;
  if(state.freeSpins<maxFree){ if(state.freeSpinTimer===0) state.freeSpinTimer=now+3600000; const left=state.freeSpinTimer-now; $('#timer').textContent=fmtTime(left); if(left<=0){ state.freeSpins=maxFree; state.freeSpinTimer=0; updateSpinCost(); } } else { $('#timer').textContent=`${state.freeSpins}/${maxFree}`; }
  if(state.dailyAvailableAt>now){ $('#dailyTimer').textContent=fmtTime(state.dailyAvailableAt-now); $('#dailyBtn').disabled=true; } else { $('#dailyTimer').textContent='00:00:00'; $('#dailyBtn').disabled=false; }
}

/* ---------- СТАРТ (БЕЗ ЗАГРУЗЧИКА) ---------- */
document.addEventListener('DOMContentLoaded', async ()=>{
  if(window.Telegram?.WebApp){ window.Telegram.WebApp.ready(); window.Telegram.WebApp.expand(); }

  $('#app').style.display='flex';
  $('#app').style.flexDirection='column';

  // подтягиваем данные сразу (без экрана загрузки)
  loadMe(true).then(()=>{
    if(state.me){
      const avatar = state.me.photo_url || '';
      $('#userAvatar').src = avatar || 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22%3E%3Ccircle cx=%2212%22 cy=%2212%22 r=%2212%22 fill=%22%2326231e%22/%3E%3Cpath d=%22M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2-7 5v1h14v-1c0-3-3-5-7-5z%22 fill=%22%239c958a%22/%3E%3C/svg%3E';
    }
  });
  loadInventory();
  loadNotifications();

  $('#spinBtn').addEventListener('click', doSpin);
  $('#takeBtn').addEventListener('click', takeCurrent);
  $('#profileBtn').addEventListener('click', openMyProfile);

  $$('.nav-btn').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
  $$('.chip[data-filter]').forEach(c=>c.addEventListener('click',()=>{ $$('.chip[data-filter]').forEach(x=>x.classList.remove('active')); c.classList.add('active'); state.filter=c.dataset.filter; renderInventory(); }));
  $$('.chip[data-msort]').forEach(c=>c.addEventListener('click',()=>{ $$('.chip[data-msort]').forEach(x=>x.classList.remove('active')); c.classList.add('active'); state.marketSort=c.dataset.msort; loadMarket(); }));
  $$('.chip[data-top]').forEach(c=>c.addEventListener('click',()=>{ $$('.chip[data-top]').forEach(x=>x.classList.remove('active')); c.classList.add('active'); state.topMode=c.dataset.top; loadTop(); }));

  $('#settingsBtn').addEventListener('click',()=>$('#settingsModal').classList.add('open'));
  $('#closeSettings').addEventListener('click',()=>$('#settingsModal').classList.remove('open'));
  $('#soundToggle').addEventListener('change',e=>{ state.soundOn=e.target.checked; });
  $$('.help-btn').forEach(btn=>btn.addEventListener('click',()=>{ $('#helpText').textContent=HELP[state.lang][btn.dataset.help]||''; $('#helpModal').classList.add('open'); }));
  $('#closeHelp').addEventListener('click',()=>$('#helpModal').classList.remove('open'));
  $('#closeNotif').addEventListener('click',()=>$('#notifModal').classList.remove('open'));
  $('#bellBtn').addEventListener('click',async ()=>{ await loadNotifications(); $('#notifModal').classList.add('open'); await markRead(); });
  $('#supportLink').addEventListener('click',e=>{ e.preventDefault(); window.Telegram.WebApp.openTelegramLink(`https://t.me/${'MONKUSERBOT'}?start=support`); });
  $('#dailyBtn').addEventListener('click',async ()=>{ try{ await api('/api/daily',{method:'POST'}); state.coins+=10; updateCoins(); state.dailyAvailableAt=Date.now()+86400000; $('#dailyTimer').textContent=fmtTime(86400000); $('#dailyBtn').disabled=true; playWin('rare'); }catch(e){ showAlert(e.message); } });
  $('#vipBuyBtn').addEventListener('click',async ()=>{ try{ await api('/api/vip/buy',{method:'POST'}); showAlert('VIP активирован на 14 дней!'); await loadMe(true); }catch(e){ showAlert(e.message); } });
  $('#vipDetailsBtn').addEventListener('click',toggleVipFeatures);
  $('#refBtn').addEventListener('click',()=>showAlert('Скоро!'));
  $('#closeAdmin').addEventListener('click',()=>$('#adminModal').classList.remove('open'));
  $('#closeInput').addEventListener('click',closeInput);
  $('#inputCancel').addEventListener('click',closeInput);
  $('#inputOk').addEventListener('click',submitInput);
  $('#pubTransferBtn').addEventListener('click',openTransfer);
  $('#pubExchangeBtn').addEventListener('click',openExchange);
  $$('.modal').forEach(m=>m.addEventListener('click',e=>{ if(e.target===m) m.classList.remove('open'); }));
  $('#closeDoc').addEventListener('click',()=>$('#docModal').classList.remove('open'));

  setInterval(tickTimers,1000); tickTimers();
});
