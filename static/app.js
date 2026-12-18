const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

const state = {
  coins: 50,
  freeSpins: 50,
  freeSpinTimer: 0,
  totalSpins: 0,
  inventory: [],
  current: null,
  took: false,
  filter: 'all',
  soundOn: true,
  lang: 'ru',
  dailyAvailableAt: 0,
  tasks: {
    spins: { cur: 0, goal: 5, reward: 10, done: false },
    takes: { cur: 0, goal: 3, reward: 15, done: false },
    sells: { cur: 0, goal: 1, reward: 20, done: false },
  },
  pendingAction: null,
};

const RARITY_LABEL = {
  ru: { common: 'ОБЫЧНЫЙ', rare: 'РЕДКИЙ', epic: 'ЭПИЧЕСКИЙ', legendary: 'ЛЕГЕНДАРНЫЙ' },
  en: { common: 'COMMON', rare: 'RARE', epic: 'EPIC', legendary: 'LEGENDARY' },
};
const RARITY_COLOR = { common: '#f1f5f9', rare: '#38bdf8', epic: '#c084fc', legendary: '#fde047' };
const SELL_PRICE = { common: 0, rare: 10, epic: 25, legendary: 50 };

/* ---------- КЛИЕНТСКАЯ ГЕНЕРАЦИЯ (без лагов) ---------- */
const RANDOM_WORDS = ['bmw','audi','ford','jeep','tesla','toyota','honda','nissan','mazda','volvo','lexus','porsche','ferrari','subaru','mercedes','iphone','pixel','samsung','sony','asus','acer','dell','lenovo','xiaomi','huawei','oppo','vivo','oneplus','nokia','motorola','macbook','ipad','playstation','xbox','nike','adidas','puma','reebok','vans','converse','fila','kappa','underarmour','columbia','crocs','timberland','minecraft','roblox','fortnite','gta','dota','valorant','pubg','apex','zelda','mario','pokemon','sonic','skyrim','witcher','cyberpunk','drake','kanye','eminem','snoop','tupac','biggie','rihanna','beyonce','basta','face','mrbeast','pewdiepie','ninja','shroud','xqc','faker','s1mple','cola','pepsi','fanta','sprite','redbull','monster','coffee','latte','pizza','burger','sushi','storm','frost','rain','snow','wind','cloud','moon','star','comet','nova','venus','mars','jupiter','saturn','earth','wolf','lion','tiger','bear','fox','hawk','eagle','shark','panther','dragon','phoenix','raven','owl','falcon','king','lord','dark','neon','zero','hero','ghost','shadow','blaze','angel','demon','rider','hunter','master','legend','myth','god','boss','alpha','omega','prime','elite','pro','max','ultra','mega','super','zeus','ares','thor','loki','odin','hades','poseidon','apollo','athena','hermes','kratos','anubis','atom','proton','quantum','photon','laser','radar','cyber','matrix','vector','pixel','binary','code'];
const REPEAT_LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const GOOD_DIGITS = ['111','222','333','777','888','999','000','007','001','77','88','99','00','11','7','8','9'];

function randInt(min, max){ return Math.floor(Math.random() * (max - min + 1)) + min; }
function randChoice(arr){ return arr[randInt(0, arr.length - 1)]; }
function randLetters(n){ let s=''; for(let i=0;i<n;i++) s += randChoice(REPEAT_LETTERS); return s; }
function isValidName(name){ return name.length >= 4 && name.length <= 12 && /^[a-z]/.test(name); }

function genCommon(){
  for(let i=0;i<50;i++){
    const len = randInt(6,12);
    let name = randChoice(REPEAT_LETTERS);
    for(let j=1;j<len;j++) name += Math.random() < 0.5 ? randChoice(REPEAT_LETTERS) : String(randInt(0,9));
    if(isValidName(name)) return name;
  }
  return 'abcd1234';
}
function genRare(){
  for(let i=0;i<80;i++){
    const a = randChoice(RANDOM_WORDS), b = randChoice(RANDOM_WORDS);
    if(a === b) continue;
    const name = a + b + randChoice(GOOD_DIGITS);
    if(isValidName(name)) return name;
  }
  return genCommon();
}
function genEpic(){
  for(let i=0;i<80;i++){
    const w = randChoice(RANDOM_WORDS);
    const name = w + randChoice(GOOD_DIGITS);
    if(isValidName(name)) return name;
  }
  return genCommon();
}
function genLegendary(){
  const r = Math.random();
  if(r < 0.5){
    const c = randChoice(REPEAT_LETTERS);
    return Math.random() < 0.5 ? c.repeat(4) : c.repeat(5);
  }
  return randLetters(4);
}
function generateUsernameClient(){
  const r = Math.random();
  if(r < 0.001) return { username: genLegendary(), rarity: 'legendary' };
  if(r < 0.001 + 0.009) return { username: genEpic(), rarity: 'epic' };
  if(r < 0.001 + 0.009 + 0.04) return { username: genRare(), rarity: 'rare' };
  return { username: genCommon(), rarity: 'common' };
}

/* ---------- ЗВУК (мягкие, быстрые) ---------- */
let audioCtx = null;
function ensureAudio(){
  if(!audioCtx){ try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){} }
  if(audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}
function playTick(){
  if(!state.soundOn) return;
  ensureAudio(); if(!audioCtx) return;
  const o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = 'sine';
  o.frequency.value = 700 + Math.random() * 200;
  g.gain.setValueAtTime(0.02, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.04);
  o.connect(g).connect(audioCtx.destination);
  o.start(); o.stop(audioCtx.currentTime + 0.04);
}
function playWin(rarity){
  if(!state.soundOn) return;
  ensureAudio(); if(!audioCtx) return;
  const base = rarity === 'legendary' ? 880 : rarity === 'epic' ? 660 : rarity === 'rare' ? 520 : 420;
  const count = rarity === 'legendary' ? 4 : 2;
  for(let i=0;i<count;i++){
    const t = audioCtx.currentTime + i * 0.08;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = base * (1 + i * 0.2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + 0.2);
  }
}

/* ---------- I18N / TEXTS ---------- */
const I18N = {
  ru: {
    brand:'MONK USER', spinTitle:'Каждый юзернейм уникален.', spinSubtitle:'Крути, забирай, обменивай.',
    hintSpin:'Нажми «Крутить»', spinBtn:'Крутить', takeBtn:'Забрать', totalLabel:'Всего', chancesLabel:'Шансы',
    common:'Обычный', rare:'Редкий', epic:'Эпический', legendary:'Легендарный',
    invTitle:'Инвентарь.', invLabel:'ВСЕГО НИКОВ', filterAll:'Все', emptyInv:'Ничего не найдено',
    marketTitle:'Рынок.', marketSubtitle:'Покупай и продавай ники.', marketEmptyTitle:'Пусто', marketEmptyText:'Пока никто не выставил лоты. Будь первым!',
    topTitle:'Топ.', topSubtitle:'Лучшие игроки.', topEmptyTitle:'Пока никого', topEmptyText:'Рейтинг появится, когда игроков станет много.',
    bonusTitle:'Бонусы.', bonusSubtitle:'Ежедневный бонус, задания и рефералка.', dailyBonus:'Ежедневный бонус', dailyTake:'Забрать 10 монков',
    tasksLabel:'Ежедневные задания', taskSpin:'Сделай 5 прокруток', taskTake:'Забери 3 ника', taskSell:'Обменяй 1 ник',
    refLabel:'Приглашай друзей', refDesc:'Вам +25 монков, другу +25 монков.', refBtn:'Пригласить',
    navSpin:'Крутить', navInv:'Склад', navMarket:'Рынок', navTop:'Топ', navBonus:'Бонусы',
    settingsTitle:'Настройки', soundLabel:'Звуки', notifLabel:'Уведомления', langLabel:'Язык',
    termsLink:'Соглашение пользователя', privacyLink:'Политика конфиденциальности', aboutLink:'О игре', helpTitle:'Пояснение',
    pinBtn:'Закрепить', unpinBtn:'Открепить', exchangeBtn:'Обменять', cantExchange:'Нельзя', marketBtn:'На рынок', deleteBtn:'Удалить',
    confirmTitle:'Подтверждение', yesBtn:'Да', noBtn:'Нет'
  },
  en: {
    brand:'MONK USER', spinTitle:'Every username is unique.', spinSubtitle:'Spin, claim, exchange.',
    hintSpin:'Press "Spin"', spinBtn:'Spin', takeBtn:'Take', totalLabel:'Total', chancesLabel:'Chances',
    common:'Common', rare:'Rare', epic:'Epic', legendary:'Legendary',
    invTitle:'Inventory.', invLabel:'TOTAL NAMES', filterAll:'All', emptyInv:'Nothing found',
    marketTitle:'Market.', marketSubtitle:'Buy and sell names.', marketEmptyTitle:'Empty', marketEmptyText:'No lots yet. Be the first!',
    topTitle:'Top.', topSubtitle:'Best players.', topEmptyTitle:'Nobody yet', topEmptyText:'The rating will appear when there are many players.',
    bonusTitle:'Bonuses.', bonusSubtitle:'Daily bonus, tasks and referral.', dailyBonus:'Daily bonus', dailyTake:'Claim 10 monks',
    tasksLabel:'Daily tasks', taskSpin:'Make 5 spins', taskTake:'Take 3 names', taskSell:'Exchange 1 name',
    refLabel:'Invite friends', refDesc:'You get +25 monks, your friend gets +25 monks.', refBtn:'Invite',
    navSpin:'Spin', navInv:'Storage', navMarket:'Market', navTop:'Top', navBonus:'Bonuses',
    settingsTitle:'Settings', soundLabel:'Sounds', notifLabel:'Notifications', langLabel:'Language',
    termsLink:'User Agreement', privacyLink:'Privacy Policy', aboutLink:'About the game', helpTitle:'Explanation',
    pinBtn:'Pin', unpinBtn:'Unpin', exchangeBtn:'Exchange', cantExchange:'Can’t', marketBtn:'To market', deleteBtn:'Delete',
    confirmTitle:'Confirmation', yesBtn:'Yes', noBtn:'No'
  }
};

const HELP = {
  ru: {
    spin:'Крути рулетку и выбивай юзернеймы. Сначала тратятся бесплатные прокрутки (50 в час). Когда они закончатся — 1 прокрутка стоит 1 монк. Если прокрутил дальше, не нажав «Забрать», ник не сохраняется.',
    chances:'Шансы: Обычный — 95%, Редкий — 4%, Эпический — 0.9%, Легендарный — 0.1%. Любые 4 символа — легендарный.',
    inventory:'Тут хранятся все забранные ники. Редкие можно обменять на 10 монков, эпические — на 25, легендарные — на 50. Также ник можно выставить на рынок или удалить.',
    market:'Рынок — место, где игроки покупают и продают ники за монки. Скоро появится.',
    top:'Топ — рейтинг лучших игроков.',
    bonuses:'Ежедневный бонус (+10 монков раз в 24 часа), задания за прокруты/ники/обмены и рефералка (+25 монков за друга).'
  },
  en: {
    spin:'Spin the wheel to get usernames. Free spins are used first (50 per hour). When they run out — 1 spin costs 1 monk. If you spin again without pressing "Take", the name is lost.',
    chances:'Chances: Common — 95%, Rare — 4%, Epic — 0.9%, Legendary — 0.1%. Any 4 characters are Legendary.',
    inventory:'All claimed names are stored here. Rare can be exchanged for 10 monks, epic — for 25, legendary — for 50. You can also list a name on the market or delete it.',
    market:'The market is where players buy and sell names for monks. Coming soon.',
    top:'Top — rating of the best players.',
    bonuses:'Daily bonus (+10 monks every 24h), tasks for spins/names/exchanges, and referral (+25 monks per friend).'
  }
};

/* ---------- УТИЛИТЫ ---------- */
function pluralMonk(n){
  if(state.lang === 'en') return n === 1 ? 'monk' : 'monks';
  const mod10 = n % 10, mod100 = n % 100;
  if(mod10 === 1 && mod100 !== 11) return 'монк';
  if(mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'монка';
  return 'монков';
}
function fmtTime(ms){
  if(ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  const h = String(Math.floor(s/3600)).padStart(2,'0');
  const m = String(Math.floor((s%3600)/60)).padStart(2,'0');
  const ss = String(s%60).padStart(2,'0');
  return `${h}:${m}:${ss}`;
}

function applyLang(){
  const t = I18N[state.lang];
  $$('[data-i18n]').forEach(el => { const k = el.dataset.i18n; if(t[k] !== undefined) el.textContent = t[k]; });
  document.documentElement.lang = state.lang;
  if(state.current) renderCard(state.current.username, state.current.rarity);
  renderInventory();
  updateInvStats();
  updateSpinCost();
}
function updateCoins(){ $('#coins').textContent = state.coins; }
function updateSpinCost(){
  const el = $('#spinCost'); if(!el) return;
  el.textContent = state.freeSpins > 0
    ? (state.lang === 'ru' ? `бесплатно (${state.freeSpins})` : `free (${state.freeSpins})`)
    : (state.lang === 'ru' ? '1 монк' : '1 monk');
}

function renderCard(username, rarity, pop=false){
  const card = $('#mainCard');
  const nameEl = $('#usernameText');
  const badge = $('#rarityBadge');
  const glow = $('#stageGlow');
  card.classList.remove('rarity-common','rarity-rare','rarity-epic','rarity-legendary');
  nameEl.classList.remove('common','rare','epic','legendary');
  card.classList.add('rarity-' + rarity);
  nameEl.classList.add(rarity);
  nameEl.textContent = '@' + username;
  badge.textContent = RARITY_LABEL[state.lang][rarity];
  badge.style.color = RARITY_COLOR[rarity];
  const gc = rarity === 'legendary' ? 'rgba(253,224,71,.5)' : rarity === 'epic' ? 'rgba(192,132,252,.45)' : rarity === 'rare' ? 'rgba(56,189,248,.42)' : 'rgba(148,163,184,.2)';
  glow.style.background = `radial-gradient(circle, ${gc} 0%, transparent 70%)`;
  if(pop){
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
  }
}

async function doSpin(){
  if(state.freeSpins < 1 && state.coins < 1){
    const msg = state.lang === 'ru' ? 'Нет прокруток и монков!' : 'No spins and no monks!';
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${msg}`;
    return;
  }
  ensureAudio();
  const btn = $('#spinBtn');
  btn.disabled = true;
  if(state.freeSpins > 0){
    state.freeSpins -= 1;
    if(state.freeSpins === 0 && state.freeSpinTimer < Date.now()) state.freeSpinTimer = Date.now() + 3600000;
  } else {
    state.coins -= 1; updateCoins();
  }
  updateSpinCost();

  const card = $('#mainCard');
  card.classList.add('spinning');
  $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang === 'ru' ? 'Крутим...' : 'Spinning...'}`;
  $('#takeBtn').disabled = true; $('#takeBtn').classList.remove('got');

  // Быстрая плавная крутка на клиенте (без запросов)
  const totalDuration = 650;
  const ticks = 6;
  let done = 0;
  const step = Math.floor(totalDuration / (ticks + 1));
  const interval = setInterval(() => {
    if(done >= ticks) return;
    done++;
    const tmp = generateUsernameClient();
    renderCard(tmp.username, tmp.rarity);
    playTick();
  }, step);

  setTimeout(() => {
    clearInterval(interval);
    card.classList.remove('spinning');
    const res = generateUsernameClient();
    state.current = res;
    state.took = false;
    renderCard(res.username, res.rarity, true);
    playWin(res.rarity);
    state.totalSpins++;
    $('#totalSpins').textContent = state.totalSpins;
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang === 'ru' ? 'Выпал ник — нажми «Забрать»' : 'Got a name — press "Take"'}`;
    $('#takeBtn').disabled = false;
    btn.disabled = false;

    if(!state.tasks.spins.done){
      state.tasks.spins.cur = Math.min(state.tasks.spins.goal, state.tasks.spins.cur + 1);
      $('#taskSpinProg').textContent = state.tasks.spins.cur;
      if(state.tasks.spins.cur >= state.tasks.spins.goal){
        state.tasks.spins.done = true;
        state.coins += state.tasks.spins.reward;
        updateCoins();
      }
    }
  }, totalDuration);
}

function takeCurrent(){
  if(!state.current || state.took) return;
  state.took = true;
  state.inventory.push({ ...state.current, id: Date.now() + Math.random(), pinned: false });
  $('#takeBtn').disabled = true; $('#takeBtn').classList.add('got');
  $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang === 'ru' ? 'Ник забран в инвентарь ✅' : 'Name claimed ✅'}`;
  renderInventory(); updateInvStats(); playWin('common');
  if(!state.tasks.takes.done){
    state.tasks.takes.cur = Math.min(state.tasks.takes.goal, state.tasks.takes.cur + 1);
    $('#taskTakeProg').textContent = state.tasks.takes.cur;
    if(state.tasks.takes.cur >= state.tasks.takes.goal){
      state.tasks.takes.done = true;
      state.coins += state.tasks.takes.reward;
      updateCoins();
    }
  }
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
  if(state.filter !== 'all') items = items.filter(i => i.rarity === state.filter);
  items.sort((a,b) => (b.pinned?1:0) - (a.pinned?1:0));
  if(!items.length){ list.innerHTML = `<div class="empty">${I18N[state.lang].emptyInv}</div>`; return; }
  const labels = RARITY_LABEL[state.lang];
  const t = I18N[state.lang];
  list.innerHTML = items.map(i => {
    const price = SELL_PRICE[i.rarity];
    const pinText = i.pinned ? t.unpinBtn : t.pinBtn;
    const exText = price > 0 ? `${t.exchangeBtn} ${price}` : t.cantExchange;
    return `
      <div class="inv-item" data-id="${i.id}">
        <div class="meta">
          <span class="r">${labels[i.rarity]}</span>
          <span class="name" style="color:${RARITY_COLOR[i.rarity]}">@${i.username}</span>
        </div>
        <div class="actions">
          <button class="mini-btn pin ${i.pinned?'active':''}" data-action="pin" title="${pinText}"><svg viewBox="0 0 24 24"><path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z"/></svg></button>
          <button class="mini-btn sell" data-action="exchange" ${price===0?'disabled':''} title="${exText}"><svg viewBox="0 0 24 24"><path d="M12 3v14M8 13l4 4 4-4M4 21h16"/></svg>${price>0?`<span>${price}</span>`:''}</button>
          <button class="mini-btn market" data-action="market" title="${t.marketBtn}"><svg viewBox="0 0 24 24"><path d="M4 6h2l2 10h10l2-7H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="16" cy="19" r="1.5"/></svg></button>
          <button class="mini-btn del" data-action="delete" title="${t.deleteBtn}"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg></button>
        </div>
      </div>`;
  }).join('');

  list.querySelectorAll('.mini-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const itemEl = e.target.closest('.inv-item');
      const id = itemEl.dataset.id;
      const action = btn.dataset.action;
      const item = state.inventory.find(x => String(x.id) === String(id));
      if(!item) return;
      if(action === 'pin'){ item.pinned = !item.pinned; renderInventory(); }
      else if(action === 'exchange'){
        const price = SELL_PRICE[item.rarity]; if(price <= 0) return;
        state.pendingAction = { type:'exchange', item };
        $('#confirmText').textContent = state.lang === 'ru'
          ? `Обменять @${item.username} на ${price} ${pluralMonk(price)}?`
          : `Exchange @${item.username} for ${price} ${pluralMonk(price)}?`;
        $('#confirmModal').classList.add('open');
      } else if(action === 'market'){
        state.pendingAction = { type:'market', item };
        $('#confirmText').textContent = state.lang === 'ru' ? `Выставить @${item.username} на рынок?` : `List @${item.username} on the market?`;
        $('#confirmModal').classList.add('open');
      } else if(action === 'delete'){
        state.pendingAction = { type:'delete', item };
        $('#confirmText').textContent = state.lang === 'ru' ? `Удалить @${item.username} из склада?` : `Delete @${item.username} from storage?`;
        $('#confirmModal').classList.add('open');
      }
    });
  });
}

function confirmAction(){
  const p = state.pendingAction; if(!p) return;
  const item = p.item;
  if(p.type === 'exchange'){
    const price = SELL_PRICE[item.rarity]; if(price <= 0) return;
    state.coins += price; updateCoins();
    state.inventory = state.inventory.filter(x => x.id !== item.id);
    updateInvStats(); renderInventory(); playWin(item.rarity);
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang === 'ru' ? `Обменян @${item.username} на ${price} ${pluralMonk(price)}` : `Exchanged @${item.username} for ${price} ${pluralMonk(price)}`}`;
    if(!state.tasks.sells.done){
      state.tasks.sells.cur = Math.min(state.tasks.sells.goal, state.tasks.sells.cur + 1);
      $('#taskSellProg').textContent = state.tasks.sells.cur;
      if(state.tasks.sells.cur >= state.tasks.sells.goal){
        state.tasks.sells.done = true; state.coins += state.tasks.sells.reward; updateCoins();
      }
    }
  } else if(p.type === 'market'){
    state.inventory = state.inventory.filter(x => x.id !== item.id);
    updateInvStats(); renderInventory(); playWin('rare');
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang === 'ru' ? `@${item.username} выставлен на рынок` : `@${item.username} listed on market`}`;
  } else if(p.type === 'delete'){
    state.inventory = state.inventory.filter(x => x.id !== item.id);
    updateInvStats(); renderInventory();
    $('#hintText').innerHTML = `<span class="hint-dot"></span> ${state.lang === 'ru' ? `@${item.username} удалён` : `@${item.username} deleted`}`;
  }
  state.pendingAction = null;
  $('#confirmModal').classList.remove('open');
}

function switchTab(name){
  $$('.tab').forEach(t => t.classList.remove('active'));
  $('#tab-' + name).classList.add('active');
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function tickTimers(){
  const now = Date.now();
  if(state.freeSpins < 50){
    if(state.freeSpinTimer === 0) state.freeSpinTimer = now + 3600000;
    const left = state.freeSpinTimer - now;
    $('#timer').textContent = fmtTime(left);
    if(left <= 0){ state.freeSpins = 50; state.freeSpinTimer = 0; updateSpinCost(); }
  } else {
    $('#timer').textContent = '50/50';
  }
  if(state.dailyAvailableAt > now){
    $('#dailyTimer').textContent = fmtTime(state.dailyAvailableAt - now);
    $('#dailyBtn').disabled = true;
  } else {
    $('#dailyTimer').textContent = '00:00:00';
    $('#dailyBtn').disabled = false;
  }
}

function openDoc(key){
  const docs = {
    ru: {
      terms: { title:'Соглашение пользователя', html:`<h3>1. Общие положения</h3><p>Настоящее Соглашение регулирует использование игры Monk User. Начиная игру, вы соглашаетесь с условиями.</p><h3>2. Игровой процесс</h3><p>Игра носит развлекательный характер. Все внутриигровые ценности (монки, юзернеймы) не являются реальной валютой и не подлежат обмену на деньги.</p><h3>3. Запреты</h3><p>Запрещено использование багов, читов, автоматизации и попыток взлома.</p><h3>4. Ответственность</h3><p>Администрация не несёт ответственности за технические сбои и потерю прогресса.</p>` },
      privacy: { title:'Политика конфиденциальности', html:`<h3>1. Какие данные мы собираем</h3><p>Технические данные: идентификатор устройства, версия браузера, статистика действий.</p><h3>2. Как используем</h3><p>Для улучшения игры, защиты от читов и аналитики.</p><h3>3. Передача третьим лицам</h3><p>Мы не продаём и не передаём ваши данные третьим лицам, кроме случаев, предусмотренных законом.</p><h3>4. Ваши права</h3><p>Вы можете запросить удаление ваших данных.</p>` },
      about: { title:'О игре', html:`<h3>Monk User</h3><p>Игра-рулетка, в которой вы крутите и выбиваете уникальные юзернеймы разных редкостей.</p><h3>Механика</h3><p>Каждый час начисляется 50 бесплатных прокруток. Когда они заканчиваются — прокрутка стоит 1 монк.</p><h3>Редкости</h3><p>Обычный — 95%, Редкий — 4%, Эпический — 0.9%, Легендарный — 0.1%. Любые 4 символа — всегда легендарный.</p>` }
    },
    en: {
      terms: { title:'User Agreement', html:`<h3>1. General</h3><p>This Agreement governs the use of Monk User.</p><h3>2. Gameplay</h3><p>The game is for entertainment. In-game items are not real currency.</p><h3>3. Prohibited</h3><p>Use of bugs, cheats, automation, or hacking attempts is forbidden.</p><h3>4. Liability</h3><p>The administration is not responsible for technical failures or loss of progress.</p>` },
      privacy: { title:'Privacy Policy', html:`<h3>1. Data we collect</h3><p>Technical data: device ID, browser version, in-game action statistics.</p><h3>2. How we use it</h3><p>For improving the game, anti-cheat protection, and analytics.</p><h3>3. Third parties</h3><p>We do not sell or share your data with third parties.</p><h3>4. Your rights</h3><p>You may request deletion of your data.</p>` },
      about: { title:'About the game', html:`<h3>Monk User</h3><p>A roulette game where you spin and get unique usernames of different rarities.</p><h3>Mechanics</h3><p>Every hour you get 50 free spins. When they run out — a spin costs 1 monk.</p><h3>Rarities</h3><p>Common — 95%, Rare — 4%, Epic — 0.9%, Legendary — 0.1%. Any 4 characters are always Legendary.</p>` }
    }
  };
  const d = docs[state.lang][key];
  $('#docTitle').textContent = d.title;
  $('#docBody').innerHTML = d.html;
  $('#docModal').classList.add('open');
}

document.addEventListener('DOMContentLoaded', () => {
  updateCoins(); updateSpinCost(); renderInventory(); updateInvStats();

  const bonusTab = $('#tab-bonuses');
  if(bonusTab && !bonusTab.querySelector('.bonus-coin')){
    const coinHTML = `<div class="bonus-coin" aria-hidden="true"><div class="face"><span class="m">M</span></div></div>`;
    const refCard = bonusTab.querySelector('.ref-card');
    if(refCard) refCard.insertAdjacentHTML('afterbegin', coinHTML);
  }

  $('#spinBtn').addEventListener('click', doSpin);
  $('#takeBtn').addEventListener('click', takeCurrent);
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $$('.chip').forEach(c => c.addEventListener('click', () => {
    $$('.chip').forEach(x => x.classList.remove('active'));
    c.classList.add('active'); state.filter = c.dataset.filter; renderInventory();
  }));
  $('#settingsBtn').addEventListener('click', () => $('#settingsModal').classList.add('open'));
  $('#closeSettings').addEventListener('click', () => $('#settingsModal').classList.remove('open'));
  $('#soundToggle').addEventListener('change', e => { state.soundOn = e.target.checked; });
  $('#langSelect').addEventListener('change', e => { state.lang = e.target.value; applyLang(); });
  $$('.settings-links a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); openDoc(a.dataset.doc); }));
  $('#closeDoc').addEventListener('click', () => $('#docModal').classList.remove('open'));
  $$('.help-btn').forEach(btn => btn.addEventListener('click', () => {
    $('#helpText').textContent = HELP[state.lang][btn.dataset.help] || '';
    $('#helpModal').classList.add('open');
  }));
  $('#closeHelp').addEventListener('click', () => $('#helpModal').classList.remove('open'));
  $('#dailyBtn').addEventListener('click', () => {
    if(state.dailyAvailableAt > Date.now()) return;
    state.coins += 10; updateCoins();
    state.dailyAvailableAt = Date.now() + 24 * 3600 * 1000;
    $('#dailyTimer').textContent = fmtTime(24 * 3600 * 1000);
    $('#dailyBtn').disabled = true; playWin('rare');
  });
  $('#refBtn').addEventListener('click', () => {
    alert(state.lang === 'ru' ? 'Реферальная система скоро будет доступна!' : 'Referral system coming soon!');
  });

  $('#closeConfirm').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmNo').addEventListener('click', () => { state.pendingAction = null; $('#confirmModal').classList.remove('open'); });
  $('#confirmYes').addEventListener('click', confirmAction);
  $$('.modal').forEach(m => m.addEventListener('click', e => { if(e.target === m) m.classList.remove('open'); }));
  setInterval(tickTimers, 1000); tickTimers();
});
