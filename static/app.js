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

let audioCtx = null;
function ensureAudio(){
  if(!audioCtx){ try{ audioCtx = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} }
  if(audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function playTick(){
  if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type='sine'; o.frequency.value = 600 + Math.random()*250;
  g.gain.setValueAtTime(0.03, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.05);
  o.connect(g).connect(audioCtx.destination);
  o.start(); o.stop(audioCtx.currentTime + 0.05);
}
function playWin(rarity){
  if(!state.soundOn) return; ensureAudio(); if(!audioCtx) return;
  const base = rarity==='legendary'?880:rarity==='epic'?660:rarity==='rare'?520:420;
  const count = rarity==='legendary'?4:2;
  for(let i=0;i<count;i++){
    const t = audioCtx.currentTime + i*0.08;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type='sine'; o.frequency.value = base*(1+i*0.2);
    g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(0.05,t+0.01);
    g.gain.exponentialRampToValueAtTime(0.0001,t+0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t+0.2);
  }
}

const I18N = {
  ru:{ spinTitle:'Каждый юзернейм уникален.', spinSubtitle:'Крути, забирай, обменивай.', spinBtn:'Крутить', takeBtn:'Забрать', totalLabel:'Всего', chancesLabel:'Шансы', invTitle:'Инвентарь.', invLabel:'ВСЕГО НИКОВ', filterAll:'Все', marketTitle:'Рынок.', bonusTitle:'Бонусы.', bonusSubtitle:'Ежедневный бонус, задания и VIP.', topTitle:'Топ.' },
  en:{ spinTitle:'Every username is unique.', spinSubtitle:'Spin, claim, exchange.', spinBtn:'Spin', takeBtn:'Take', totalLabel:'Total', chancesLabel:'Chances', invTitle:'Inventory.', invLabel:'TOTAL NAMES', filterAll:'All', marketTitle:'Market.', bonusTitle:'Bonuses.', bonusSubtitle:'Daily bonus, tasks and VIP.', topTitle:'Top.' }
};

function pluralMonk(n){ const m10=n%10,m100=n%100; if(m10===1&&m100!==11) return 'монк'; if(m10>=2&&m10<=4&&(m100<10||m100>=20)) return 'монка'; return 'монков'; }
function fmtTime(ms){ if(ms<0) ms=0; const s=Math.floor(ms/1000); return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }

function updateCoins(){ $('#coins').textContent = state.coins; }
function updateSpinCost(){ const el=$('#spinCost'); if(!el) return; el.textContent = state.freeSpins>0 ? `бесплатно (${state.freeSpins})` : '1 монк'; }

function renderCard(username, rarity, pop=false){
  const badge=$('#rarityBadge'), nameEl=$('#usernameText'), glow=$('#stageGlow'), stage=document.querySelector('.spin-stage');
  nameEl.classList.remove('common','rare','epic','legendary'); nameEl.classList.add(rarity);
  nameEl.textContent='@'+username;
  badge.textContent=RARITY_LABEL[state.lang][rarity];
  badge.style.color=RARITY_COLOR[rarity]; badge.style.borderColor=RARITY_COLOR[rarity]+'55';
  const gc = rarity==='legendary'?'rgba(244,215,122,.28)':rarity==='epic'?'rgba(185,156,255,.26)':rarity==='rare'?'rgba(124,196,255,.24)':'rgba(245,242,236,.10)';
  glow.style.background = `radial-gradient(circle, ${gc} 0%, transparent 70%)`;
  if(pop){ stage.classList.remove('pop'); void stage.offsetWidth; stage.classList.add('pop'); }
}

let spinning = false;
async function doSpin(){
  if(spinning) return;
  const btn=$('#spinBtn'); spinning=true; btn.disabled=true; ensureAudio();
  const stage=document.querySelector('.spin-stage'); stage.classList.add('spinning');
  $('#hintText').innerHTML=`<span class="hint-dot"></span> Крутим...`;
  $('#takeBtn').disabled=true; $('#takeBtn').classList.remove('got');

  const nameEl = $('#usernameText');
  const fakeNames = ['@dragon77','@monk111','@tesla99','@wolf888','@user777','@crow000','@durov','@sqal','@neon','@zero','@alpha','@prime','@nova','@king','@ghost'];
  let idx = 0;
  const spinInterval = setInterval(() => {
    nameEl.textContent = fakeNames[idx % fakeNames.length];
    idx++;
    playTick();
  }, 75);

  try{
    const res = await api('/api/spin', {method:'POST'});
    await new Promise(r=>setTimeout(r,1200));
    clearInterval(spinInterval);
    stage.classList.remove('spinning'); state.current=res; state.took=false;
    renderCard(res.username, res.rarity, true); playWin(res.rarity);
    state.totalSpins++; $('#totalSpins').textContent=state.totalSpins;
    $('#hintText').innerHTML=`<span class="hint-dot"></span> Выпал ник — нажми «Забрать»`;
    $('#takeBtn').disabled=false;
    await loadMe();
  }catch(e){
    clearInterval(spinInterval);
    stage.classList.remove('spinning');
    $('#hintText').innerHTML=`<span class="hint-dot"></span> ${e.message}`;
  }
  btn.disabled=false; spinning=false;
}

async function takeCurrent(){
  if(!state.current || state.took) return;
  try{
    await api('/api/take',{method:'POST'}); state.took=true;
    $('#takeBtn').disabled=true; $('#takeBtn').classList.add('got');
    $('#hintText').innerHTML=`<span class="hint-dot"></span> Ник забран в инвентарь ✅`;
    playWin('common'); await loadInventory();
  }catch(e){ $('#hintText').innerHTML=`<span class="hint-dot"></span> ${e.message}`; }
}

async function loadInventory(){
  try{
    const items = await api('/api/inventory');
    state.inventory = items.map(i=>({id:i.id,username:i.username,rarity:i.rarity,pinned:i.pinned,owner_public_id:i.owner_public_id}));
    renderInventory(); updateInvStats();
  }catch(e){}
}
function updateInvStats(){
  const inv=state.inventory;
  $('#invCount').textContent=inv.length;
  $('#invCommon').textContent=inv.filter(i=>i.rarity==='common').length;
  $('#invRare').textContent=inv.filter(i=>i.rarity==='rare').length;
  $('#invEpic').textContent=inv.filter(i=>i.rarity==='epic').length;
  $('#invLegendary').textContent=inv.filter(i=>i.rarity==='legendary').length;
}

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
        <button class="mini-btn pin ${i.pinned?'active':''}" data-action="pin">Закрепить</button>
        <button class="mini-btn sell" data-action="exchange" ${price===0?'disabled':''}>Обменять ${price>0?price:''}</button>
        <button class="mini-btn market" data-action="market">На рынок</button>
        <button class="mini-btn del" data-action="delete">Удалить</button>
      </div></div>`;
  }).join('');
  list.querySelectorAll('.mini-btn').forEach(btn=>{
    btn.addEventListener('click', async (e)=>{
      const itemEl=e.target.closest('.inv-item'), id=parseInt(itemEl.dataset.id,10), action=btn.dataset.action;
      const item=state.inventory.find(x=>x.id===id); if(!item) return;
      if(action==='pin'){ try{ await api('/api/pin',{method:'POST',body:JSON.stringify({item_id:id})}); await loadInventory(); }catch(err){ alert(err.message); } }
      else if(action==='exchange'){
        state.pendingAction={type:'exchange',item};
        $('#confirmText').textContent=`Обменять @${item.username} на ${SELL_PRICE[item.rarity]} ${pluralMonk(SELL_PRICE[item.rarity])}?`;
        $('#confirmModal').classList.add('open');
      }
      else if(action==='market'){
        const price=prompt('Введите цену (монков):','100');
        if(price && parseInt(price,10)>0){
          try{
            await api('/api/market/list',{method:'POST',body:JSON.stringify({item_id:id,price:parseInt(price,10)})});
            await loadInventory(); playWin('rare'); alert('Выставлено на рынок!');
          }catch(err){ alert(err.message); }
        }
      }
      else if(action==='delete'){
        state.pendingAction={type:'delete',item};
        $('#confirmText').textContent=`Удалить @${item.username} из склада?`;
        $('#confirmModal').classList.add('open');
      }
    });
  });
}

async function confirmAction(){
  const p=state.pendingAction; if(!p) return; const item=p.item;
  try{
    if(p.type==='exchange'){
      const r=await api('/api/exchange',{method:'POST',body:JSON.stringify({item_id:item.id})});
      state.coins+=r.price||0; updateCoins(); await loadInventory(); playWin(item.rarity);
    } else if(p.type==='delete'){
      await api('/api/delete',{method:'POST',body:JSON.stringify({item_id:item.id})});
      await loadInventory();
    }
  }catch(e){ alert(e.message); }
  state.pendingAction=null; $('#confirmModal').classList.remove('open');
}

function switchTab(name){
  $$('.tab').forEach(t=>t.classList.remove('active'));
  $('#tab-'+name).classList.add('active');
  $$('.nav-btn').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));
  window.scrollTo({top:0,behavior:'smooth'});
  if(name==='inventory') loadInventory();
  if(name==='bonuses') loadMe();
  if(name==='market') loadMarket();
  if(name==='top') loadTop();
}

function tickTimers(){
  const now=Date.now();
  const maxFree = state.vip ? 100 : 50;
  if(state.freeSpins<maxFree){
    if(state.freeSpinTimer===0) state.freeSpinTimer=now+3600000;
    const left=state.freeSpinTimer-now;
    $('#timer').textContent=fmtTime(left);
    if(left<=0){ state.freeSpins=maxFree; state.freeSpinTimer=0; updateSpinCost(); }
  } else {
    $('#timer').textContent=`${state.freeSpins}/${maxFree}`;
  }
  if(state.dailyAvailableAt>now){
    $('#dailyTimer').textContent=fmtTime(state.dailyAvailableAt-now);
    $('#dailyBtn').disabled=true;
  } else {
    $('#dailyTimer').textContent='00:00:00';
    $('#dailyBtn').disabled=false;
  }
}

function openDoc(key){
  const docs={
    ru:{
      terms:{title:'Соглашение',html:'<h3>1. Общие положения</h3><p>Monk User.</p>'},
      privacy:{title:'Политика',html:'<h3>1. Данные</h3><p>Технические данные.</p>'},
      about:{title:'О игре',html:'<h3>Monk User</h3><p>Игра-рулетка.</p>'}
    },
    en:{
      terms:{title:'Terms',html:'<h3>1. General</h3><p>Monk User.</p>'},
      privacy:{title:'Privacy',html:'<h3>1. Data</h3><p>Technical data.</p>'},
      about:{title:'About',html:'<h3>Monk User</h3><p>Roulette game.</p>'}
    }
  };
  const d=docs[state.lang][key];
  $('#docTitle').textContent=d.title; $('#docBody').innerHTML=d.html; $('#docModal').classList.add('open');
}

function openSupport(){
  const bot = 'MONKUSERBOT';
  const url = `https://t.me/${bot}?start=support`;
  if(window.Telegram?.WebApp?.openTelegramLink) window.Telegram.WebApp.openTelegramLink(url);
  else window.open(url, '_blank');
}
window.openSupport = openSupport;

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
    const avatar = me.photo_url || tg.photo_url || '';
    const fallback = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22%3E%3Ccircle cx=%2212%22 cy=%2212%22 r=%2212%22 fill=%22%2326231e%22/%3E%3Cpath d=%22M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2-7 5v1h14v-1c0-3-3-5-7-5z%22 fill=%22%239c958a%22/%3E%3C/svg%3E';
    $('#avatar').src = avatar || fallback;
    $('#profileAvatar').src = avatar || fallback;

    const nick = me.username || tg.username || me.first_name || 'user';
    $('#nickname').textContent = '@' + nick;
    $('#playerId').textContent = '#' + (me.public_id || '00000');
    $('#profileName').textContent = '@' + nick;
    $('#profileId').textContent = '#' + me.public_id;
    $('#profileTgId').textContent = me.telegram_id;

    if(me.vip) $('#vipCrown').classList.add('show'); else $('#vipCrown').classList.remove('show');
    $('#profileVip').style.display = me.vip ? 'block' : 'none';

    updateCoins(); updateSpinCost();
    $('#totalSpins').textContent = me.total_spins;

    $('#vipStatus').textContent = me.vip ? 'Активен' : 'Не активен';
    $('#vipBtn').textContent = me.vip ? 'VIP активен' : 'Купить VIP';
    $('#vipBtn').disabled = me.vip;

    $('#statCoins').textContent = me.coins;
    $('#statSpins').textContent = me.total_spins;
    $('#statBest').textContent = me.best_drop ? RARITY_LABEL[state.lang][me.best_drop] : '—';
    $('#statCommon').textContent = me.inventory_counts.common;
    $('#statRare').textContent = me.inventory_counts.rare;
    $('#statEpic').textContent = me.inventory_counts.epic;
    $('#statLegend').textContent = me.inventory_counts.legendary;
    $('#statVip').textContent = me.vip ? 'Да' : 'Нет';
    $('#adminOpenBtn').style.display = me.is_admin ? 'block' : 'none';

    // обновим статус ежедневного бонуса
    const now = Date.now();
    if(me.daily_available_at && me.daily_available_at * 1000 > now){
      state.dailyAvailableAt = me.daily_available_at * 1000;
      $('#dailyBtn').disabled = true;
    } else {
      state.dailyAvailableAt = 0;
      $('#dailyBtn').disabled = false;
    }
  }catch(e){ console.error('me error:', e.message); }
}

async function openPublicProfile(publicId){
  try{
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
  }catch(e){ alert(e.message); }
}
window.openPublicProfile = openPublicProfile;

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
  try{
    await api('/api/market/buy', {method:'POST', body: JSON.stringify({lot_id: lotId})});
    alert('Куплено!'); await loadMe(); await loadMarket();
  }catch(e){ alert(e.message); }
};

async function loadTop(){
  const box = $('#topList');
  if(!box) return;
  try{
    const players = await api('/api/admin/players?limit=50');
    const top = players.filter(p => !p.banned).sort((a,b) => b.total_spins - a.total_spins).slice(0, 10);
    if(!top.length){ box.innerHTML = `<div class="market-empty"><h3>Пока никого</h3><p>Рейтинг появится позже.</p></div>`; return; }
    box.innerHTML = top.map((p,i) => `
      <div class="inv-item">
        <div class="meta">
          <span class="r">#${i+1} · ID ${p.public_id}</span>
          <span class="name">@${p.username || p.first_name || 'player'}</span>
          <span class="owner">Круток: <b>${p.total_spins}</b> · Монет: <b>${p.coins}</b> ${p.vip?'👑':''}</span>
        </div>
      </div>`).join('');
  }catch(e){}
}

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
    `;
    box.style.display = 'block';
  }catch(e){ box.innerHTML = `<div style="color:#ff8a8a">${e.message}</div>`; box.style.display = 'block'; }
};

function renderExclusiveTrack(items){
  const track = document.getElementById('exclusiveTrack');
  if(!track) return;
  const list = items.length ? items : [{username:'user',price:150},{username:'monk',price:150},{username:'durov',price:150}];
  const doubled = [...list, ...list];
  track.innerHTML = doubled.map(it => `
    <div class="exclusive-card">@${it.username}<div class="price">${it.price} ⭐</div></div>
  `).join('');
}

window.openBuyExclusive = async function(){
  try{
    const items = await api('/api/shop/exclusive');
    const available = items.filter(x => x.available);
    if(!available.length){ alert('Все эксклюзивные ники уже проданы'); return; }
    const names = available.map(x => x.username).join(' / ');
    const chosen = prompt(`Какой ник купить? Доступны: ${names}`, available[0].username);
    if(!chosen) return;
    chosen = chosen.trim().replace('@','').toLowerCase();
    if(!available.find(x => x.username === chosen)){ alert('Такого доступного ника нет'); return; }
    const ok = confirm(`Внимание! @${chosen} — виртуальный игровой ник. Он существует только внутри MonkUser и не связан с Telegram. Купить за 150 ⭐?`);
    if(!ok) return;
    await api('/api/shop/exclusive/buy', {method:'POST', body: JSON.stringify({username: chosen})});
    alert('Куплено!'); await loadMe(); await loadInventory();
  }catch(e){ alert(e.message); }
};

async function loadExclusive(){
  try{
    const items = await api('/api/shop/exclusive');
    renderExclusiveTrack(items.filter(x => x.available));
  }catch(e){ renderExclusiveTrack([]); }
}

function finishSplash(){
  const splash = document.getElementById('splash');
  const app = document.getElementById('app');
  const bar = document.getElementById('splashBar');
  let p = 0;
  const iv = setInterval(() => {
    p += 25;
    if(bar) bar.style.width = Math.min(p,100) + '%';
    if(p >= 100){
      clearInterval(iv);
      setTimeout(() => {
        splash.classList.add('hide');
        app.style.opacity = '1';
        setTimeout(() => splash.remove(), 700);
      }, 300);
    }
  }, 600);
}

document.addEventListener('DOMContentLoaded', async () => {
  if(window.Telegram?.WebApp){ window.Telegram.WebApp.ready(); window.Telegram.WebApp.expand(); }
  updateCoins(); updateSpinCost(); renderInventory(); updateInvStats();

  // Запускаем загрузочный экран (3–4 сек)
  const splashTimer = setTimeout(finishSplash, 3200);

  $('#spinBtn').addEventListener('click', doSpin);
  $('#takeBtn').addEventListener('click', takeCurrent);
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $$('.chip[data-filter]').forEach(c => c.addEventListener('click', () => {
    $$('.chip[data-filter]').forEach(x => x.classList.remove('active'));
    c.classList.add('active'); state.filter = c.dataset.filter; renderInventory();
  }));
  $$('.chip[data-sort]').forEach(c => c.addEventListener('click', () => {
    $$('.chip[data-sort]').forEach(x => x.classList.remove('active'));
    c.classList.add('active'); state.marketSort = c.dataset.sort; loadMarket();
  }));

  $('#settingsBtn').addEventListener('click', () => $('#settingsModal').classList.add('open'));
  $('#closeSettings').addEventListener('click', () => $('#settingsModal').classList.remove('open'));
  $('#soundToggle').addEventListener('change', e => { state.soundOn = e.target.checked; });
  $('#langSelect').addEventListener('change', e => { state.lang = e.target.value; });
  $$('.settings-links a[data-doc]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); openDoc(a.dataset.doc); }));
  $('#closeDoc').addEventListener('click', () => $('#docModal').classList.remove('open'));
  $$('.help-btn').forEach(btn => btn.addEventListener('click', () => {
    const map = {
      chances:'Обычный — 95%, Редкий — 4%, Эпический — 0.9%, Легендарный — 0.1%.',
      inventory:'Тут хранятся ники. Редкие — 10 монков, эпические — 25, легендарные — 50.',
      market:'Рынок — покупай и продавай ники. Комиссия рынка — 15%.',
      top:'Топ — рейтинг лучших игроков.',
      bonuses:'Ежедневный бонус, задания и VIP. VIP — 100 прокруток в час.'
    };
    $('#helpText').textContent = map[btn.dataset.help] || '';
    $('#helpModal').classList.add('open');
  }));
  $('#closeHelp').addEventListener('click', () => $('#helpModal').classList.remove('open'));

  $('#dailyBtn').addEventListener('click', async () => {
    try{
      await api('/api/daily', { method:'POST' });
      state.coins += 10; updateCoins();
      state.dailyAvailableAt = Date.now() + 86400000;
      $('#dailyTimer').textContent = fmtTime(86400000);
      $('#dailyBtn').disabled = true;
      playWin('rare');
    }catch(e){ alert(e.message); }
  });

  $('#refBtn').addEventListener('click', () => alert('Скоро!'));
  $('#profileBtn').addEventListener('click', () => $('#profileModal').classList.add('open'));
  $('#closeProfile').addEventListener('click', () => $('#profileModal').classList.remove('open'));
  $('#adminOpenBtn').addEventListener('click', () => { $('#profileModal').classList.remove('open'); $('#adminModal').classList.add('open'); });
  $('#closeAdmin').addEventListener('click', () => $('#adminModal').classList.remove('open'));

  $('#adminGiveBtn').addEventListener('click', async () => {
    try{
      const tgId = parseInt($('#adminTargetId').value, 10);
      const amount = parseInt($('#adminCoins').value, 10);
      if(!tgId || !amount) return alert('Заполни поля');
      await api('/api/admin/give-coins', { method:'POST', body: JSON.stringify({ telegram_id: tgId, amount }) });
      alert('Выдано!');
    }catch(e){ alert(e.message); }
  });
  $('#adminBanBtn').addEventListener('click', async () => {
    const tgId = parseInt($('#adminTargetId').value, 10);
    if(!tgId) return alert('Введи Telegram ID');
    try{ await api('/api/admin/ban', { method:'POST', body: JSON.stringify({ telegram_id: tgId }) }); alert('Забанен'); }
    catch(e){ alert(e.message); }
  });
  $('#adminUnbanBtn').addEventListener('click', async () => {
    const tgId = parseInt($('#adminTargetId').value, 10);
    if(!tgId) return alert('Введи Telegram ID');
    try{ await api('/api/admin/unban', { method:'POST', body: JSON.stringify({ telegram_id: tgId }) }); alert('Разбанен'); }
    catch(e){ alert(e.message); }
  });

  $('#closeConfirm').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmNo').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmYes').addEventListener('click', confirmAction);
  $$('.modal').forEach(m => m.addEventListener('click', e => { if(e.target === m) m.classList.remove('open'); }));

  const vipBtn = $('#vipBtn');
  if(vipBtn) vipBtn.addEventListener('click', async () => {
    try{ await api('/api/vip/buy', {method:'POST'}); alert('VIP активирован на 14 дней!'); await loadMe(); }
    catch(e){ alert(e.message); }
  });

  setInterval(tickTimers, 1000);
  tickTimers();
  await loadMe();
  await loadExclusive();
  loadMarket();
});
