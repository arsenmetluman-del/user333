import os
import json
import time
import hmac
import hashlib
import random
import string
from urllib.parse import parse_qsl
from typing import Optional

import asyncpg
from fastapi import FastAPI, Header, HTTPException, Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

# ---------- ENV ----------
BOT_TOKEN = os.getenv("BOT_TOKEN")
DATABASE_URL = os.getenv("DATABASE_URL")

app = FastAPI()

# ---------- STATIC ----------
app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/")
def index():
    return FileResponse("static/index.html")

# ---------- DB ----------
async def get_db():
    conn = await asyncpg.connect(DATABASE_URL)
    try:
        yield conn
    finally:
        await conn.close()

# ---------- INIT DATA VERIFY ----------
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
        raise HTTPException(401, "Invalid auth")
    init_data = authorization[4:]
    try:
        fields = verify_init_data(init_data)
        user = json.loads(fields["user"])
        return {"telegram_id": user["id"], "username": user.get("username", "")}
    except Exception as e:
        raise HTTPException(401, str(e))

# ---------- GENERATOR ----------
RANDOM_WORDS = ["bmw","audi","ford","jeep","tesla","toyota","honda","nissan","mazda","volvo","lexus","porsche","ferrari","subaru","mercedes","iphone","pixel","samsung","sony","asus","acer","dell","lenovo","xiaomi","huawei","oppo","vivo","oneplus","nokia","motorola","macbook","ipad","playstation","xbox","nike","adidas","puma","reebok","vans","converse","fila","kappa","underarmour","columbia","crocs","timberland","minecraft","roblox","fortnite","gta","dota","valorant","pubg","apex","zelda","mario","pokemon","sonic","skyrim","witcher","cyberpunk","drake","kanye","eminem","snoop","tupac","biggie","rihanna","beyonce","basta","face","mrbeast","pewdiepie","ninja","shroud","xqc","faker","s1mple","cola","pepsi","fanta","sprite","redbull","monster","coffee","latte","pizza","burger","sushi","storm","frost","rain","snow","wind","cloud","moon","star","comet","nova","venus","mars","jupiter","saturn","earth","wolf","lion","tiger","bear","fox","hawk","eagle","shark","panther","dragon","phoenix","raven","owl","falcon","king","lord","dark","neon","zero","hero","ghost","shadow","blaze","angel","demon","rider","hunter","master","legend","myth","god","boss","alpha","omega","prime","elite","pro","max","ultra","mega","super","zeus","ares","thor","loki","odin","hades","poseidon","apollo","athena","hermes","kratos","anubis","atom","proton","quantum","photon","laser","radar","cyber","matrix","vector","pixel","binary","code"]
REPEAT_LETTERS = list("abcdefghijklmnopqrstuvwxyz")
GOOD_DIGITS = ["111","222","333","777","888","999","000","007","001","77","88","99","00","11","7","8","9"]
SELL_PRICE = {"common": 0, "rare": 10, "epic": 25, "legendary": 50}

def gen_common():
    for _ in range(50):
        length = random.randint(6, 12)
        name = random.choice(REPEAT_LETTERS) + ''.join(random.choice(REPEAT_LETTERS + list(string.digits)) for _ in range(length - 1))
        if 4 <= len(name) <= 12:
            return name
    return "abcd1234"

def gen_rare():
    for _ in range(80):
        a = random.choice(RANDOM_WORDS); b = random.choice(RANDOM_WORDS)
        if a == b: continue
        name = a + b + random.choice(GOOD_DIGITS)
        if 4 <= len(name) <= 12:
            return name
    return gen_common()

def gen_epic():
    for _ in range(80):
        w = random.choice(RANDOM_WORDS)
        name = w + random.choice(GOOD_DIGITS)
        if 4 <= len(name) <= 12:
            return name
    return gen_common()

def gen_legendary():
    if random.random() < 0.5:
        c = random.choice(REPEAT_LETTERS)
        return c * random.choice([4, 5])
    return ''.join(random.choice(REPEAT_LETTERS) for _ in range(4))

def generate_username():
    r = random.random()
    if r < 0.001: return gen_legendary(), "legendary"
    if r < 0.010: return gen_epic(), "epic"
    if r < 0.050: return gen_rare(), "rare"
    return gen_common(), "common"

# ---------- PLAYER ----------
async def ensure_player(db, user):
    row = await db.fetchrow(
        "SELECT * FROM players WHERE telegram_id=$1", user["telegram_id"]
    )
    if not row:
        await db.execute(
            "INSERT INTO players (telegram_id, coins, free_spins) VALUES ($1, 50, 50)",
            user["telegram_id"]
        )
        row = await db.fetchrow(
            "SELECT * FROM players WHERE telegram_id=$1", user["telegram_id"]
        )
    return row

# ---------- SPIN ----------
@app.post("/api/spin")
async def spin(user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        row = await ensure_player(db, user)
        row = await db.fetchrow(
            "SELECT * FROM players WHERE telegram_id=$1 FOR UPDATE",
            user["telegram_id"]
        )
        now = int(time.time())
        free_spins = row["free_spins"]
        coins = row["coins"]
        timer = row["free_spin_timer"]

        if free_spins < 50 and now >= timer:
            free_spins = 50
            timer = 0

        if free_spins > 0:
            free_spins -= 1
            if free_spins == 0:
                timer = now + 3600
        elif coins >= 1:
            coins -= 1
        else:
            raise HTTPException(400, "No spins or coins")

        username, rarity = generate_username()

        await db.execute(
            "UPDATE players SET coins=$1, free_spins=$2, free_spin_timer=$3, current_username=$4, current_rarity=$5, took=false WHERE telegram_id=$6",
            coins, free_spins, timer, username, rarity, user["telegram_id"]
        )
        return {"username": username, "rarity": rarity}

@app.post("/api/take")
async def take(user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        row = await db.fetchrow(
            "SELECT * FROM players WHERE telegram_id=$1 FOR UPDATE",
            user["telegram_id"]
        )
        if not row or not row["current_username"] or row["took"]:
            raise HTTPException(400, "Nothing to take")
        await db.execute(
            "INSERT INTO inventory (player_id, username, rarity) VALUES ($1,$2,$3)",
            row["id"], row["current_username"], row["current_rarity"]
        )
        await db.execute(
            "UPDATE players SET took=true WHERE telegram_id=$1",
            user["telegram_id"]
        )
        return {"ok": True}

# ---------- DAILY BONUS ----------
@app.post("/api/daily")
async def daily(user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        await ensure_player(db, user)
        now = int(time.time())
        row = await db.fetchrow(
            "SELECT daily_available_at FROM players WHERE telegram_id=$1 FOR UPDATE",
            user["telegram_id"]
        )
        if row["daily_available_at"] > now:
            raise HTTPException(400, "Already claimed")
        await db.execute(
            "UPDATE players SET coins=coins+10, daily_available_at=$1 WHERE telegram_id=$2",
            now + 86400, user["telegram_id"]
        )
        return {"ok": True}

# ---------- INVENTORY ----------
@app.get("/api/inventory")
async def inventory(user: dict = Depends(get_user), db=Depends(get_db)):
    await ensure_player(db, user)
    rows = await db.fetch(
        "SELECT i.id, i.username, i.rarity, i.pinned FROM inventory i JOIN players p ON p.id=i.player_id WHERE p.telegram_id=$1 ORDER BY i.pinned DESC, i.id DESC",
        user["telegram_id"]
    )
    return [dict(r) for r in rows]

class PinBody(BaseModel):
    item_id: int = Field(gt=0)

@app.post("/api/pin")
async def pin(body: PinBody, user: dict = Depends(get_user), db=Depends(get_db)):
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
async def exchange(body: PinBody, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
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
        await db.execute(
            "UPDATE players SET coins=coins+$1 WHERE telegram_id=$2",
            price, user["telegram_id"]
        )
        return {"ok": True, "price": price}

@app.post("/api/delete")
async def delete_item(body: PinBody, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        row = await db.fetchrow(
            "SELECT i.id FROM inventory i JOIN players p ON p.id=i.player_id WHERE i.id=$1 AND p.telegram_id=$2 FOR UPDATE",
            body.item_id, user["telegram_id"]
        )
        if not row:
            raise HTTPException(403, "Not your item")
        await db.execute("DELETE FROM inventory WHERE id=$1", body.item_id)
        return {"ok": True}

# ---------- MARKET (упрощённо) ----------
class MarketBody(BaseModel):
    item_id: int = Field(gt=0)
    price: int = Field(gt=0, le=100000)

@app.post("/api/market/list")
async def market_list(body: MarketBody, user: dict = Depends(get_user), db=Depends(get_db)):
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
async def market_list_get(user: dict = Depends(get_user), db=Depends(get_db)):
    rows = await db.fetch("SELECT id, username, rarity, price FROM market_lots WHERE sold=false ORDER BY created_at DESC")
    return [dict(r) for r in rows]

@app.post("/api/market/buy/{lot_id}")
async def market_buy(lot_id: int, user: dict = Depends(get_user), db=Depends(get_db)):
    async with db.transaction():
        lot = await db.fetchrow("SELECT * FROM market_lots WHERE id=$1 AND sold=false FOR UPDATE", lot_id)
        if not lot:
            raise HTTPException(404, "Lot not found")
        if lot["seller_id"] == user["telegram_id"]:
            raise HTTPException(400, "Cannot buy own lot")
        buyer = await db.fetchrow("SELECT coins FROM players WHERE telegram_id=$1 FOR UPDATE", user["telegram_id"])
        if not buyer or buyer["coins"] < lot["price"]:
            raise HTTPException(400, "Not enough coins")
        await db.execute("UPDATE players SET coins=coins-$1 WHERE telegram_id=$2", lot["price"], user["telegram_id"])
        await db.execute("UPDATE players SET coins=coins+$1 WHERE telegram_id=$2", lot["price"], lot["seller_id"])
        await db.execute("UPDATE market_lots SET sold=true WHERE id=$1", lot_id)
        buyer_player = await db.fetchrow("SELECT id FROM players WHERE telegram_id=$1", user["telegram_id"])
        await db.execute(
            "INSERT INTO inventory (player_id, username, rarity) VALUES ($1,$2,$3)",
            buyer_player["id"], lot["username"], lot["rarity"]
        )
        return {"ok": True}
