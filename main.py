import os
import json
import time
import hmac
import hashlib
import random
import string
from urllib.parse import parse_qsl

import asyncpg
import httpx
from fastapi import FastAPI, HTTPException, Depends, Query, Header, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

BOT_TOKEN = os.getenv("BOT_TOKEN")
DATABASE_URL = os.getenv("DATABASE_URL")
ADMIN_ID = 5775905262
BOT_USERNAME = "MONKUSERBOT"
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://user333.vercel.app")

app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def index():
    return FileResponse("static/index.html")

async def get_db():
    conn = await asyncpg.connect(DATABASE_URL, statement_cache_size=0)
    try:
        yield conn
    finally:
        await conn.close()

# ---------- INIT DATA ----------
def verify_init_data(init_data: str) -> dict:
    pairs = dict(parse_qsl(init_data, strict_parsing=True))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise ValueError("no hash")
    pairs.pop("signature", None)
    check_string = "\n".join(f"{k}={pairs[k]}" for k in sorted(pairs))
    secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received_hash):
        raise ValueError("bad signature")
    auth_date = int(pairs.get("auth_date", 0))
    if time.time() - auth_date > 3600:
        raise ValueError("stale")
    return pairs

async def get_user(
    initData: str = Query(default=""),
    x_init_data: str = Header(default="", alias="X-Init-Data")
) -> dict:
    data = x_init_data or initData
    if not data:
        raise HTTPException(401, "Invalid auth")
    try:
        fields = verify_init_data(data)
        user = json.loads(fields["user"])
        return {
            "telegram_id": user["id"],
            "username": user.get("username", ""),
            "first_name": user.get("first_name", ""),
            "photo_url": user.get("photo_url", ""),
        }
    except Exception as e:
        print("AUTH ERROR:", repr(e))
        raise HTTPException(401, str(e))

# ---------- PLAYER ----------
def gen_public_id():
    return str(random.randint(10000, 99999))

async def ensure_player(db, user):
    row = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1", user["telegram_id"])
    if not row:
        pid = None
        for _ in range(20):
            pid = gen_public_id()
            exists = await db.fetchval("SELECT 1 FROM players WHERE public_id=$1", pid)
            if not exists:
                break
        await db.execute(
            "INSERT INTO players (telegram_id, coins, free_spins, public_id) VALUES ($1, 50, 50, $2)",
            user["telegram_id"], pid
        )
        row = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1", user["telegram_id"])
    return row

async def check_not_banned(db, telegram_id):
    banned = await db.fetchval("SELECT banned FROM players WHERE telegram_id=$1", telegram_id)
    if banned:
        raise HTTPException(403, "You are banned")

# ---------- GENERATOR ----------
RANDOM_WORDS = ["bmw","audi","ford","jeep","tesla","toyota","honda","nissan","mazda","volvo","lexus","porsche","ferrari","subaru","mercedes","iphone","pixel","samsung","sony","asus","acer","dell","lenovo","xiaomi","huawei","oppo","vivo","oneplus","nokia","motorola","macbook","ipad","playstation","xbox","nike","adidas","puma","reebok","vans","converse","fila","kappa","underarmour","columbia","crocs","timberland","minecraft","roblox","fortnite","gta","dota","valorant","pubg","apex","zelda","mario","pokemon","sonic","skyrim","witcher","cyberpunk","drake","kanye","eminem","snoop","tupac","biggie","rihanna","beyonce","basta","face","mrbeast","pewdiepie","ninja","shroud","xqc","faker","s1mple","cola","pepsi","fanta","sprite","redbull","monster","coffee","latte","pizza","burger","sushi","storm","frost","rain","snow","wind","cloud","moon","star","comet","nova","venus","mars","jupiter","saturn","earth","wolf","lion","tiger","bear","fox","hawk","eagle","shark","panther","dragon","phoenix","raven","owl","falcon","king","lord","dark","neon","zero","hero","ghost","shadow","blaze","angel","demon","rider","hunter","master","legend","myth","god","boss","alpha","omega","prime","elite","pro","max","ultra","mega","super","zeus","ares","thor","loki","odin","hades","poseidon","apollo","athena","hermes","kratos","anubis","atom","proton","quantum","photon","laser","radar","cyber","matrix","vector","pixel","binary","code"]
REPEAT_LETTERS = list("abcdefghijklmnopqrstuvwxyz")
GOOD_DIGITS = ["111","222","333","777","888","999","000","007","001","77","88","99","00","11","7","8","9"]
SELL_PRICE = {"common": 0, "rare": 10, "epic": 25, "legendary": 50}
EXCLUSIVE = {"user", "monk", "durov"}
SHOP_EXCLUSIVE = {"user": 150, "monk": 150, "durov": 150}

def gen_common():
    for _ in range(50):
        length = random.randint(6, 12)
        name = random.choice(REPEAT_LETTERS) + ''.join(random.choice(REPEAT_LETTERS + list(string.digits)) for _ in range(length - 1))
        if 4 <= len(name) <= 12 and name not in EXCLUSIVE:
            return name
    return "abcd1234"

def gen_rare():
    for _ in range(80):
        a = random.choice(RANDOM_WORDS); b = random.choice(RANDOM_WORDS)
        if a == b: continue
        name = a + b + random.choice(GOOD_DIGITS)
        if 4 <= len(name) <= 12 and name not in EXCLUSIVE:
            return name
    return gen_common()

def gen_epic():
    for _ in range(80):
        w = random.choice(RANDOM_WORDS)
        name = w + random.choice(GOOD_DIGITS)
        if 4 <= len(name) <= 12 and name not in EXCLUSIVE:
            return name
    return gen_common()

def gen_legendary():
    for _ in range(50):
        if random.random() < 0.5:
            c = random.choice(REPEAT_LETTERS)
            name = c * random.choice([4, 5])
        else:
            name = ''.join(random.choice(REPEAT_LETTERS) for _ in range(4))
        if name not in EXCLUSIVE:
            return name
    return "aaaa"

async def generate_unique_username(db):
    for _ in range(30):
        r = random.random()
        if r < 0.001:
            username, rarity = gen_legendary(), "legendary"
        elif r < 0.010:
            username, rarity = gen_epic(), "epic"
        elif r < 0.050:
            username, rarity = gen_rare(), "rare"
        else:
            username, rarity = gen_common(), "common"
        exists = await db.fetchval(
            "SELECT 1 FROM inventory WHERE username=$1 UNION SELECT 1 FROM players WHERE current_username=$1 LIMIT 1",
            username
        )
        if not exists:
            return username, rarity
    return gen_common(), "common"

# ---------- ME ----------
@app.get("/api/me")
async def me(user: dict = Depends(get_user), db=Depends(get_db)):
    row = await ensure_player(db, user)
    is_admin = bool(await db.fetchval("SELECT 1 FROM admins WHERE telegram_id=$1", user["telegram_id"]))
    inv = await db.fetch(
        "SELECT rarity, COUNT(*) as cnt FROM inventory WHERE player_id=$1 GROUP BY rarity",
        row["id"]
    )
    counts = {r["rarity"]: r["cnt"] for r in inv}
    return {
        "public_id": row["public_id"],
        "telegram_id": user["telegram_id"],
        "username": user["username"],
        "first_name": user["first_name"],
        "photo_url": user["photo_url"],
        "coins": row["coins"],
        "free_spins": row["free_spins"],
        "vip": row["vip"],
        "banned": row["banned"],
        "is_admin": is_admin,
        "total_spins": row["total_spins"],
        "best_drop": row["best_drop"],
        "inventory_counts": {
            "common": counts.get("common", 0),
            "rare": counts.get("rare", 0),
            "epic": counts.get("epic", 0),
            "legendary": counts.get("legendary", 0),
        },
        "daily_available_at": row["daily_available_at"],
        "free_spin_timer": row["free_spin_timer"],
    }

@app.get("/api/profile/{public_id}")
async def public_profile(public_id: str, user: dict = Depends(get_user), db=Depends(get_db)):
    row = await db.fetchrow(
        "SELECT id, public_id, vip, banned, total_spins, best_drop FROM players WHERE public_id=$1",
        public_id
    )
    if not row:
        raise HTTPException(404, "Player not found")
    inv = await db.fetch(
        "SELECT rarity, COUNT(*) as cnt FROM inventory WHERE player_id=$1 GROUP BY rarity",
        row["id"]
    )
    counts = {r["rarity"]: r["cnt"] for r in inv}
    return {
        "public_id": row["public_id"],
        "vip": row["vip"],
        "total_spins": row["total_spins"],
        "best_drop": row["best_drop"],
        "inventory_counts": {
            "common": counts.get("common", 0),
            "rare": counts.get("rare", 0),
            "epic": counts.get("epic", 0),
            "legendary": counts.get("legendary", 0),
        },
    }

# ---------- SPIN ----------
@app.post("/api/spin")
async def spin(user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        await ensure_player(db, user)
        await check_not_banned(db, user["telegram_id"])
        row = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1 FOR UPDATE", user["telegram_id"])
        now = int(time.time())
        free_spins = row["free_spins"]
        coins = row["coins"]
        timer = row["free_spin_timer"]
        max_free = 100 if row["vip"] else 50

        # Если таймер истёк — восстанавливаем до максимума
        if free_spins < max_free and now >= timer:
            free_spins = max_free
            timer = 0

        if free_spins > 0:
            free_spins -= 1
            # Таймер запускается после первой потраты и идёт 1 час
            if timer == 0 and free_spins < max_free:
                timer = now + 3600
        elif coins >= 1:
            coins -= 1
        else:
            raise HTTPException(400, "No spins or coins")

        username, rarity = await generate_unique_username(db)
        await db.execute(
            "UPDATE players SET coins=$1, free_spins=$2, free_spin_timer=$3, current_username=$4, current_rarity=$5, took=false, total_spins=total_spins+1 WHERE telegram_id=$6",
            coins, free_spins, timer, username, rarity, user["telegram_id"]
        )
        rank = {"common":1,"rare":2,"epic":3,"legendary":4}
        cur_best = row["best_drop"]
        if not cur_best or rank[rarity] > rank.get(cur_best, 0):
            await db.execute("UPDATE players SET best_drop=$1 WHERE telegram_id=$2", rarity, user["telegram_id"])
        return {"username": username, "rarity": rarity}

@app.post("/api/take")
async def take(user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        await check_not_banned(db, user["telegram_id"])
        row = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1 FOR UPDATE", user["telegram_id"])
        if not row or not row["current_username"] or row["took"]:
            raise HTTPException(400, "Nothing to take")
        await db.execute(
            "INSERT INTO inventory (player_id, username, rarity, owner_public_id) VALUES ($1,$2,$3,$4)",
            row["id"], row["current_username"], row["current_rarity"], row["public_id"]
        )
        await db.execute("UPDATE players SET took=true WHERE telegram_id=$1", user["telegram_id"])
        return {"ok": True}

@app.post("/api/daily")
async def daily(user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        await ensure_player(db, user)
        await check_not_banned(db, user["telegram_id"])
        now = int(time.time())
        row = await db.fetchrow("SELECT daily_available_at FROM players WHERE telegram_id=$1 FOR UPDATE", user["telegram_id"])
        if row["daily_available_at"] > now:
            raise HTTPException(400, "Already claimed")
        await db.execute("UPDATE players SET coins=coins+10, daily_available_at=$1 WHERE telegram_id=$2", now + 86400, user["telegram_id"])
        return {"ok": True}

# ---------- INVENTORY ----------
@app.get("/api/inventory")
async def inventory(user: dict = Depends(get_user), db=Depends(get_db)):
    await ensure_player(db, user)
    rows = await db.fetch(
        "SELECT i.id, i.username, i.rarity, i.pinned, i.owner_public_id FROM inventory i JOIN players p ON p.id=i.player_id WHERE p.telegram_id=$1 ORDER BY i.pinned DESC, i.id DESC",
        user["telegram_id"]
    )
    return [dict(r) for r in rows]

class ItemBody(BaseModel):
    item_id: int = Field(gt=0)

@app.post("/api/pin")
async def pin(body: ItemBody, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        row = await db.fetchrow(
            "SELECT i.id FROM inventory i JOIN players p ON p.id=i.player_id WHERE i.id=$1 AND p.telegram_id=$2 FOR UPDATE",
            body.item_id, user["telegram_id"]
        )
        if not row:
            raise HTTPException(403, "Not your item")
        await db.execute("UPDATE inventory SET pinned = NOT pinned WHERE id=$1", body.item_id)
        return {"ok": True}

@app.post("/api/exchange")
async def exchange(body: ItemBody, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        await check_not_banned(db, user["telegram_id"])
        row = await db.fetchrow(
            "SELECT i.id, i.rarity FROM inventory i JOIN players p ON p.id=i.player_id WHERE i.id=$1 AND p.telegram_id=$2 FOR UPDATE",
            body.item_id, user["telegram_id"]
        )
        if not row:
            raise HTTPException(403, "Not your item")
        price = SELL_PRICE.get(row["rarity"], 0)
        if price <= 0:
            raise HTTPException(400, "Cannot exchange")
        await db.execute("DELETE FROM inventory WHERE id=$1", body.item_id)
        await db.execute("UPDATE players SET coins=coins+$1 WHERE telegram_id=$2", price, user["telegram_id"])
        return {"ok": True, "price": price}

@app.post("/api/delete")
async def delete_item(body: ItemBody, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        row = await db.fetchrow(
            "SELECT i.id FROM inventory i JOIN players p ON p.id=i.player_id WHERE i.id=$1 AND p.telegram_id=$2 FOR UPDATE",
            body.item_id, user["telegram_id"]
        )
        if not row:
            raise HTTPException(403, "Not your item")
        await db.execute("DELETE FROM inventory WHERE id=$1", body.item_id)
        return {"ok": True}

# ---------- MARKET ----------
class MarketListBody(BaseModel):
    item_id: int = Field(gt=0)
    price: int = Field(gt=0, le=100000)

@app.post("/api/market/list")
async def market_list(body: MarketListBody, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        row = await db.fetchrow(
            "SELECT i.id, i.username, i.rarity FROM inventory i JOIN players p ON p.id=i.player_id WHERE i.id=$1 AND p.telegram_id=$2 FOR UPDATE",
            body.item_id, user["telegram_id"]
        )
        if not row:
            raise HTTPException(403, "Not your item")
        await db.execute("DELETE FROM inventory WHERE id=$1", body.item_id)
        await db.execute(
            "INSERT INTO market_lots (seller_id, username, rarity, price) VALUES ($1,$2,$3,$4)",
            user["telegram_id"], row["username"], row["rarity"], body.price
        )
        return {"ok": True}

@app.get("/api/market")
async def market(sort: str = "new", rarity: str = "", user: dict = Depends(get_user), db=Depends(get_db)):
    order = {
        "cheap": "price ASC",
        "expensive": "price DESC",
        "new": "created_at DESC",
        "rarity": "CASE rarity WHEN 'legendary' THEN 4 WHEN 'epic' THEN 3 WHEN 'rare' THEN 2 ELSE 1 END DESC"
    }.get(sort, "created_at DESC")
    query = "SELECT id, username, rarity, price, created_at FROM market_lots WHERE sold=false"
    params = []
    if rarity:
        query += " AND rarity=$1"
        params.append(rarity)
    query += f" ORDER BY {order} LIMIT 100"
    rows = await db.fetch(query, *params)
    return [dict(r) for r in rows]

class MarketBuyBody(BaseModel):
    lot_id: int

@app.post("/api/market/buy")
async def market_buy(body: MarketBuyBody, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        await ensure_player(db, user)
        lot = await db.fetchrow("SELECT * FROM market_lots WHERE id=$1 AND sold=false FOR UPDATE", body.lot_id)
        if not lot:
            raise HTTPException(404, "Lot not found")
        buyer = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1 FOR UPDATE", user["telegram_id"])
        if buyer["coins"] < lot["price"]:
            raise HTTPException(400, "Not enough coins")
        await db.execute("UPDATE players SET coins=coins-$1 WHERE telegram_id=$2", lot["price"], user["telegram_id"])
        seller_get = int(lot["price"] * 0.9)
        await db.execute("UPDATE players SET coins=coins+$1 WHERE telegram_id=$2", seller_get, lot["seller_id"])
        await db.execute(
            "INSERT INTO inventory (player_id, username, rarity, owner_public_id) VALUES ($1,$2,$3,$4)",
            buyer["id"], lot["username"], lot["rarity"], buyer["public_id"]
        )
        await db.execute("UPDATE market_lots SET sold=true WHERE id=$1", body.lot_id)
        return {"ok": True}

# ---------- EXCLUSIVE SHOP ----------
@app.get("/api/shop/exclusive")
async def shop_exclusive(user: dict = Depends(get_user), db=Depends(get_db)):
    result = []
    for name, price in SHOP_EXCLUSIVE.items():
        taken = await db.fetchval(
            "SELECT 1 FROM inventory WHERE username=$1 UNION SELECT 1 FROM players WHERE current_username=$1 LIMIT 1",
            name
        )
        result.append({"username": name, "price": price, "available": not bool(taken)})
    return result

class ShopBody(BaseModel):
    username: str

@app.post("/api/shop/exclusive/buy")
async def shop_exclusive_buy(body: ShopBody, user: dict = Depends(get_user), db=Depends(get_db)):
    if body.username not in SHOP_EXCLUSIVE:
        raise HTTPException(404, "Unknown username")
    async with db.transaction():
        await ensure_player(db, user)
        taken = await db.fetchval(
            "SELECT 1 FROM inventory WHERE username=$1 UNION SELECT 1 FROM players WHERE current_username=$1 LIMIT 1",
            body.username
        )
        if taken:
            raise HTTPException(400, "Already taken")
        player = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1", user["telegram_id"])
        await db.execute(
            "INSERT INTO inventory (player_id, username, rarity, owner_public_id) VALUES ($1,$2,$3,$4)",
            player["id"], body.username, "legendary", player["public_id"]
        )
        return {"ok": True}

# ---------- VIP ----------
@app.post("/api/vip/buy")
async def vip_buy(user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        await ensure_player(db, user)
        expires = int(time.time()) + 14 * 86400
        await db.execute(
            "UPDATE players SET vip=true, vip_expires=$1 WHERE telegram_id=$2",
            expires, user["telegram_id"]
        )
        return {"ok": True, "expires": expires}

@app.get("/api/vip/status")
async def vip_status(user: dict = Depends(get_user), db=Depends(get_db)):
    row = await db.fetchrow("SELECT vip, vip_expires FROM players WHERE telegram_id=$1", user["telegram_id"])
    if not row:
        return {"vip": False}
    expired = row["vip_expires"] and row["vip_expires"] < int(time.time())
    if expired:
        await db.execute("UPDATE players SET vip=false WHERE telegram_id=$1", user["telegram_id"])
    return {"vip": bool(row["vip"] and not expired), "expires": row["vip_expires"]}

# ---------- ADMIN ----------
async def require_admin(user: dict = Depends(get_user), db=Depends(get_db)):
    ok = await db.fetchval("SELECT 1 FROM admins WHERE telegram_id=$1", user["telegram_id"])
    if not ok:
        raise HTTPException(403, "Forbidden")
    return user

class AdminUserBody(BaseModel):
    telegram_id: int

class AdminCoinsBody(BaseModel):
    telegram_id: int
    amount: int

class AdminItemBody(BaseModel):
    telegram_id: int
    username: str
    rarity: str = "legendary"

# 1. Статистика всех игроков
@app.get("/api/admin/global-stats")
async def admin_global_stats(admin: dict = Depends(require_admin), db=Depends(get_db)):
    total_players = await db.fetchval("SELECT COUNT(*) FROM players")
    total_items = await db.fetchval("SELECT COUNT(*) FROM inventory")
    total_coins = await db.fetchval("SELECT COALESCE(SUM(coins),0) FROM players")
    total_spins = await db.fetchval("SELECT COALESCE(SUM(total_spins),0) FROM players")
    banned_count = await db.fetchval("SELECT COUNT(*) FROM players WHERE banned=true")
    vip_count = await db.fetchval("SELECT COUNT(*) FROM players WHERE vip=true")
    rarity_rows = await db.fetch("SELECT rarity, COUNT(*) as cnt FROM inventory GROUP BY rarity")
    rarity_stats = {r["rarity"]: r["cnt"] for r in rarity_rows}
    top_spins = await db.fetch(
        "SELECT public_id, username, first_name, total_spins, coins, vip, banned FROM players ORDER BY total_spins DESC LIMIT 10"
    )
    top_coins = await db.fetch(
        "SELECT public_id, username, first_name, coins, total_spins, vip, banned FROM players ORDER BY coins DESC LIMIT 10"
    )
    recent = await db.fetch(
        "SELECT public_id, username, first_name, coins, total_spins, vip, banned FROM players ORDER BY id DESC LIMIT 10"
    )
    return {
        "totals": {"players": total_players, "items": total_items, "coins": total_coins, "spins": total_spins, "banned": banned_count, "vip": vip_count},
        "rarity": rarity_stats,
        "top_spins": [dict(r) for r in top_spins],
        "top_coins": [dict(r) for r in top_coins],
        "recent": [dict(r) for r in recent],
    }

# 2. Список игроков
@app.get("/api/admin/players")
async def admin_players(admin: dict = Depends(require_admin), db=Depends(get_db), limit: int = 50, search: str = ""):
    if search:
        rows = await db.fetch(
            "SELECT telegram_id, public_id, username, first_name, coins, free_spins, vip, banned, total_spins FROM players WHERE username ILIKE $1 OR first_name ILIKE $1 OR public_id=$2 LIMIT $3",
            f"%{search}%", search, limit
        )
    else:
        rows = await db.fetch(
            "SELECT telegram_id, public_id, username, first_name, coins, free_spins, vip, banned, total_spins FROM players ORDER BY total_spins DESC LIMIT $1",
            limit
        )
    return [dict(r) for r in rows]

# 3. Бан
@app.post("/api/admin/ban")
async def admin_ban(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET banned=true WHERE telegram_id=$1", body.telegram_id)
    return {"ok": True}

# 4. Разбан
@app.post("/api/admin/unban")
async def admin_unban(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET banned=false WHERE telegram_id=$1", body.telegram_id)
    return {"ok": True}

# 5. Выдать монеты
@app.post("/api/admin/give-coins")
async def admin_give_coins(body: AdminCoinsBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute(
        "INSERT INTO players (telegram_id, coins, free_spins) VALUES ($1, $2, 50) ON CONFLICT (telegram_id) DO UPDATE SET coins = players.coins + $2",
        body.telegram_id, body.amount
    )
    return {"ok": True}

# 6. Забрать монеты
@app.post("/api/admin/take-coins")
async def admin_take_coins(body: AdminCoinsBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET coins = GREATEST(coins - $1, 0) WHERE telegram_id=$2", body.amount, body.telegram_id)
    return {"ok": True}

# 7. Установить точное кол-во монет
@app.post("/api/admin/set-coins")
async def admin_set_coins(body: AdminCoinsBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET coins=$1 WHERE telegram_id=$2", body.amount, body.telegram_id)
    return {"ok": True}

# 8. Выдать VIP
@app.post("/api/admin/give-vip")
async def admin_give_vip(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET vip=true WHERE telegram_id=$1", body.telegram_id)
    return {"ok": True}

# 9. Снять VIP
@app.post("/api/admin/remove-vip")
async def admin_remove_vip(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET vip=false WHERE telegram_id=$1", body.telegram_id)
    return {"ok": True}

# 10. Сбросить прокрутки
@app.post("/api/admin/reset-spins")
async def admin_reset_spins(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET free_spins=50, free_spin_timer=0 WHERE telegram_id=$1", body.telegram_id)
    return {"ok": True}

# 11. Выдать ник в инвентарь
@app.post("/api/admin/give-item")
async def admin_give_item(body: AdminItemBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    player = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1", body.telegram_id)
    if not player:
        raise HTTPException(404, "Player not found")
    await db.execute(
        "INSERT INTO inventory (player_id, username, rarity, owner_public_id) VALUES ($1,$2,$3,$4)",
        player["id"], body.username, body.rarity, player["public_id"]
    )
    return {"ok": True}

# 12. Удалить ник у игрока
@app.post("/api/admin/delete-item")
async def admin_delete_item(body: AdminItemBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    player = await db.fetchrow("SELECT * FROM players WHERE telegram_id=$1", body.telegram_id)
    if not player:
        raise HTTPException(404, "Player not found")
    await db.execute("DELETE FROM inventory WHERE player_id=$1 AND username=$2", player["id"], body.username)
    return {"ok": True}

# 13. Очистить рынок
@app.post("/api/admin/clear-market")
async def admin_clear_market(admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("DELETE FROM market_lots WHERE sold=false")
    return {"ok": True}

# 14. Добавить админа
@app.post("/api/admin/add-admin")
async def admin_add_admin(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("INSERT INTO admins (telegram_id) VALUES ($1) ON CONFLICT DO NOTHING", body.telegram_id)
    return {"ok": True}

# 15. Убрать админа
@app.post("/api/admin/remove-admin")
async def admin_remove_admin(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("DELETE FROM admins WHERE telegram_id=$1", body.telegram_id)
    return {"ok": True}

# 16. Сбросить ежедневный бонус
@app.post("/api/admin/reset-daily")
async def admin_reset_daily(body: AdminUserBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    await db.execute("UPDATE players SET daily_available_at=0 WHERE telegram_id=$1", body.telegram_id)
    return {"ok": True}

# ---------- TELEGRAM BOT ----------
TELEGRAM_API = f"https://api.telegram.org/bot{BOT_TOKEN}"

async def send_message(chat_id: int, text: str, reply_markup=None):
    payload = {"chat_id": chat_id, "text": text, "parse_mode": "HTML"}
    if reply_markup:
        payload["reply_markup"] = reply_markup
    async with httpx.AsyncClient() as client:
        await client.post(f"{TELEGRAM_API}/sendMessage", json=payload)

@app.post("/api/telegram/webhook")
async def telegram_webhook(request: Request, db=Depends(get_db)):
    update = await request.json()
    msg = update.get("message")
    if not msg:
        return {"ok": True}
    chat_id = msg["chat"]["id"]
    text = (msg.get("text") or "").strip()

    if text == "/start":
        await send_message(
            chat_id,
            "👋 Привет! Это бот игры <b>MonkUser</b>.\n\n"
            "Крути ники, собирай коллекцию, продавай на рынке.\n"
            "Нажми кнопку ниже, чтобы открыть игру 👇",
            reply_markup={
                "inline_keyboard": [[
                    {"text": "🎮 Открыть MonkUser", "web_app": {"url": WEBAPP_URL}}
                ]]
            }
        )
        return {"ok": True}

    if text.startswith("/start support") or text == "/support":
        await send_message(chat_id, "🆘 Напиши в чём твоя проблема одним сообщением — мы передадим в поддержку.")
        return {"ok": True}

    if text == "/help":
        await send_message(chat_id, "📖 Команды: /start — открыть игру, /help — помощь, /support — поддержка.")
        return {"ok": True}

    if text.startswith("/reply ") and chat_id == ADMIN_ID:
        # /reply <telegram_id> <text>
        parts = text.split(" ", 2)
        if len(parts) == 3:
            target_id = int(parts[1])
            reply_text = parts[2]
            await send_message(target_id, f"💬 <b>Поддержка MonkUser:</b>\n{reply_text}")
            await send_message(chat_id, "✅ Ответ отправлен.")
        return {"ok": True}

    BAD_WORDS = ["бля", "хуй", "пизд", "еба", "сука", "нахуй"]
    if any(w in text.lower() for w in BAD_WORDS):
        await send_message(chat_id, "🚫 Пожалуйста, без мата. Если нужна помощь — /support.")
        return {"ok": True}

    if not text.startswith("/"):
        # Сохраняем в поддержку и шлём тебе уведомление
        username = msg["from"].get("username", "")
        await db.execute(
            "INSERT INTO support_messages (telegram_id, username, message) VALUES ($1,$2,$3)",
            chat_id, username, text
        )
        await send_message(chat_id, "✅ Сообщение отправлено в поддержку. Мы ответим вам в ближайшее время.")
        await send_message(
            ADMIN_ID,
            f"🆘 <b>Новое обращение в поддержку</b>\n\n"
            f"От: @{username or '—'} (ID: <code>{chat_id}</code>)\n"
            f"Текст: {text}\n\n"
            f"Ответить: <code>/reply {chat_id} текст ответа</code>"
        )
        return {"ok": True}

    await send_message(chat_id, "🤔 Я не понял вашу команду.\n\nДоступные: /start, /help, /support.")
    return {"ok": True}
