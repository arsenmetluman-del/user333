import random
import string
from words import LEGENDARY_WORDS

CHANCE_LEGENDARY = 0.0001   # 0.01%
CHANCE_EPIC = 0.01          # 1%
CHANCE_RARE = 0.04          # 4%

ALL_WORDS = [w for cat in LEGENDARY_WORDS.values() for w in cat if len(w) >= 4]

# Красивые повторы букв
REPEAT_LETTERS = list("abcdefghijklmnopqrstuvwxyz")
REPEAT_4 = [c * 4 for c in REPEAT_LETTERS]
REPEAT_5 = [c * 5 for c in REPEAT_LETTERS]

# Шаблонные цифры для редкого/эпика
GOOD_DIGITS = ["111", "222", "333", "777", "888", "999", "000", "007", "001", "77", "88", "99", "00", "11", "7", "8", "9"]


def _valid(name):
    return 4 <= len(name) <= 12 and name[0].isalpha()


def gen_common():
    """Обычный: бессмысленный рандом, ТОЛЬКО 6-12 символов."""
    for _ in range(100):
        length = random.randint(6, 12)
        chars = string.ascii_lowercase + string.digits
        name = random.choice(string.ascii_lowercase) + ''.join(random.choices(chars, k=length - 1))
        if _valid(name):
            return name
    return "abcd1234"


def gen_rare():
    """Редкий: РОВНО 2 связанных слова + одинаковые/шаблонные цифры (1-3)."""
    for _ in range(200):
        cat = random.choice(list(LEGENDARY_WORDS.values()))
        if len(cat) < 2:
            continue
        w1, w2 = random.sample(cat, 2)
        digits = random.choice(GOOD_DIGITS)
        name = f"{w1}{w2}{digits}"
        if _valid(name):
            return name
    return gen_common()


def gen_epic():
    """Эпический: одно слово + красивые цифры."""
    for _ in range(200):
        w = random.choice(ALL_WORDS)
        digits = random.choice(GOOD_DIGITS)
        name = f"{w}{digits}"
        if _valid(name):
            return name
    return gen_common()


def gen_legendary():
    """Легендарный: ЛЮБЫЕ 4 символа (буквы/цифры) или 5 букв/повторы."""
    r = random.random()
    if r < 0.45:
        # Любые 4 символа (буквы + цифры)
        chars = string.ascii_lowercase + string.digits
        name = random.choice(string.ascii_lowercase) + ''.join(random.choices(chars, k=3))
        return name
    elif r < 0.7:
        # Осмысленные слова 4-5 букв
        words45 = [w for w in ALL_WORDS if len(w) in (4, 5)]
        if words45:
            return random.choice(words45)
    elif r < 0.9:
        # Красивые повторы 4-5 букв
        return random.choice(REPEAT_4 + REPEAT_5)
    else:
        # Любые 5 букв
        return ''.join(random.choices(string.ascii_lowercase, k=5))
    return "n5n0"


def generate_username():
    r = random.random()
    if r < CHANCE_LEGENDARY:
        return gen_legendary(), "legendary"
    elif r < CHANCE_LEGENDARY + CHANCE_EPIC:
        return gen_epic(), "epic"
    elif r < CHANCE_LEGENDARY + CHANCE_EPIC + CHANCE_RARE:
        return gen_rare(), "rare"
    else:
        return gen_common(), "common"