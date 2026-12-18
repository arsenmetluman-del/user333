import os
import json
import time
import hmac
import hashlib
import random
import string
from urllib.parse import parse_qsl

import asyncpg
from fastapi import FastAPI, Header, HTTPException, Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

BOT_TOKEN = os.getenv("BOT_TOKEN")
DATABASE_URL = os.getenv("DATABASE_URL")

app = FastAPI()
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def index():
    return FileResponse("static/index.html")

async def get_db():
    conn = await asyncpg.connect(DATABASE_URL)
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

async def get_user(authorization: str = Header(...)) -> dict:
    if not authorization.startswith("tma "):
        print("AUTH ERROR: Invalid header format:", authorization[:50])
        raise HTTPException(401, "Invalid auth")
    init_data = authorization[4:]
    try:
        fields = verify_init_data(init_data)
        user = json.loads(fields["user"])
        return {
            "telegram_id": user["id"],
            "username": user.get("username", ""),
            "first_name": user.get("first_name", ""),
            "photo_url": user.get("photo_url", ""),
        }
    except Exception as e:
        print("AUTH ERROR:", repr(e))
        print("INIT DATA:", init_data[:200])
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
EXCLUSIVE = {"monk", "crow", "durov"}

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
        if free_spins < max_free and now >= timer:
            free_spins = max_free
            timer = 0
        if free_spins > 0:
            free_spins -= 1
            if free_spins == 0:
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

# ---------- DAILY ----------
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

# ---------- ADMIN ----------
class AdminGiveBody(BaseModel):
    telegram_id: int
    amount: int = Field(gt=0, le=100000)

async def require_admin(user: dict = Depends(get_user), db=Depends(get_db)):
    ok = await db.fetchval("SELECT 1 FROM admins WHERE telegram_id=$1", user["telegram_id"])
    if not ok:
        raise HTTPException(403, "Forbidden")
    return user

@app.post("/api/admin/give-coins")
async def admin_give_coins(body: AdminGiveBody, admin: dict = Depends(require_admin), db=Depends(get_db)):
    async with db.transaction():
        await db.execute(
            "INSERT INTO players (telegram_id, coins, free_spins) VALUES ($1, $2, 50) ON CONFLICT (telegram_id) DO UPDATE SET coins = players.coins + $2",
            body.telegram_id, body.amount
        )
        return {"ok": True}
