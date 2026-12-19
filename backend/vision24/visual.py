"""#24 离线主题识别。仅重建词库时运行 python -B backend/vision24/visual.py --build-labels。"""
import io
import json
from pathlib import Path
import threading

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

_ROOT = Path(__file__).resolve().parent
_MODELS = _ROOT / "models"
_LABELS = _ROOT / "labels.npz"
_LOCK = threading.Lock()
_runtime = None

# 每行一个主题。两组英文描述分别覆盖常见主体和具体场景，中文仅供界面展示。
_TOPICS = """
山川风光|mountains and valleys|a mountain landscape
湖泊倒影|a calm lake with reflections|trees and mountains reflected in a lake
江河风光|a wide river and its banks|a scenic river flowing through the countryside
滨江城市|a city skyline along a river|buildings on the riverfront across the water
江上桥梁|a bridge across a river|a long suspension bridge over water
渡船码头|a ferry at a pier|boats and docks on a river
江滩步道|a riverside promenade|a waterfront park with a walking path
海岸沙滩|a sandy beach and ocean|waves breaking on a seashore
瀑布溪流|a waterfall in the woods|a rocky stream in a forest
森林树木|a forest full of trees|sunlight through a woodland canopy
花卉特写|a close up of flowers|blooming flower petals
绿植盆栽|indoor house plants|green leaves and potted plants
田野乡村|green fields and farmland|a small village surrounded by rice fields
草地牧场|a grassy meadow|pastures on rolling hills
雪景|a snowy landscape|a winter scene covered in snow
沙漠|a desert landscape|sand dunes in the desert
日出日落|a colorful sunset on the horizon|a sunrise over a landscape
天空云层|white clouds in a blue sky|a dramatic cloudy sky
星空|a starry night sky|the milky way and stars
雨中街景|a wet street in the rain|people with umbrellas on a rainy city street
城市天际线|a city skyline and skyscrapers|a panoramic view of the city
城市夜景|a city at night|illuminated buildings after dark
城市街景|a busy city street|an urban neighborhood with sidewalks and storefronts
老街小巷|a narrow old alley|a historic street with old shops and houses
街头市集|an outdoor street market|market stalls and shoppers
街头人文|people walking in a city street|candid street photography of pedestrians
社区生活|neighbors socializing outdoors|people chatting in a public square
建筑外观|a building facade|architectural photography of a building exterior
红砖建筑|a historic red brick building|a brick facade with arched windows
历史建筑|historic architecture|an ornate old building with columns
中式古建|traditional Chinese architecture|a Chinese pavilion with a tiled roof
现代建筑|a modern glass building|contemporary geometric architecture
门窗细节|decorative windows and doorways|architectural detail of a door or window
楼梯走廊|an architectural staircase|a long corridor inside a building
园林庭院|a landscaped garden|a courtyard with plants and pathways
室内空间|a furnished room|interior design of a living space
工业厂房|an industrial factory|machinery in a workshop
航拍风光|an aerial landscape|a drone view from above
人像摄影|a portrait of a person|a close up of a human face
多人合影|people posing together|a group portrait
亲子互动|parents and children playing|a family spending time together
儿童游戏|children playing together|kids on a playground
课堂教学|a teacher and students in class|a school classroom lesson
演讲讲座|a speaker presenting to an audience|a conference talk on stage
圆桌讨论|a meeting around a table|a group discussion in a workshop
志愿服务|volunteers helping people|a team of volunteers cleaning up a park
读书分享|people reading and discussing books|a reading group in a library
图书空间|a library with bookshelves|a bookstore filled with books
摄影展览|a photography exhibition|framed photographs on a gallery wall
艺术展览|an art gallery exhibition|paintings displayed in an exhibition hall
博物馆展陈|a museum exhibition|artifacts in museum display cases
展会摊位|a trade show booth|stands at an indoor convention
绘画创作|an artist painting at an easel|paintbrushes and an unfinished canvas
绘画作品|a painting on canvas|a colorful painted illustration
书法篆刻|Chinese calligraphy and ink|a brush writing Chinese characters on paper
陶艺制作|hands making pottery|clay on a pottery wheel
手工制作|arts and crafts supplies|hands making a handmade craft
纺织刺绣|embroidery with threads|sewing and colorful textiles
摄影器材|a camera and lenses|photography equipment
音乐演出|a live concert|musicians playing on a stage
乐器|a musical instrument|a close up of a guitar or piano
舞蹈表演|dancers performing|a dance performance on a stage
戏剧演出|a theatrical performance|actors in costumes on a stage
节庆灯会|a lantern festival|decorative Chinese lanterns at night
电影放映|a cinema screen and audience|a movie theater
烹饪过程|someone cooking in a kitchen|food being cooked in a pan
烘焙制作|baking bread in a kitchen|hands preparing dough and flour
咖啡|a cup of coffee|a small cup of espresso on a saucer
咖啡馆|a cafe interior|a coffee shop counter with an espresso machine
茶饮茶具|a teapot and tea cups|a traditional tea ceremony
果汁饮品|a colorful drink in a glass|a glass of fruit juice
面包糕点|fresh bread and pastries|a bakery display
蛋糕甜品|a slice of cake|a sweet dessert
家常菜肴|a plate of cooked food|a Chinese meal served on a table
面食|a bowl of noodles|noodles in soup
火锅|a hot pot meal|a pot of boiling broth surrounded by ingredients
蔬菜水果|fresh fruit and vegetables|a still life with fruit
餐厅聚餐|people eating at a table|a group dining at a restaurant
静物摄影|a still life arrangement|carefully arranged objects on a table
陶瓷器皿|ceramic tableware|a porcelain vase or bowl
花瓶插花|a bouquet in a vase|a flower arrangement
文具书本|books and stationery|pens and notebooks on a desk
首饰配件|jewelry and accessories|a close up of a necklace or ring
服装展示|clothes on hangers|a fashion outfit
猫咪|a domestic cat|a close up of a tabby cat
狗狗|a pet dog|a close up of a puppy
鸟类|a wild bird|a bird perched on a branch
昆虫|a close up of an insect|a butterfly on a flower
水下生物|fish swimming underwater|an aquarium
野生动物|a wild animal in nature|wildlife photography of a mammal
跑步运动|people running|a road running race
骑行|a cyclist on a bicycle|people riding bikes
球类运动|a ball game|players on a sports field
户外露营|a camping tent|campers in nature
徒步登山|hikers on a trail|people hiking in the mountains
汽车交通|cars on a road|automobiles in traffic
列车轨道|a train at a station|railway tracks and a train
航空飞机|an airplane|an aircraft flying in the sky
航天火箭|a space rocket on a launch pad|a rocket launch at a spaceport
天文观测|an observatory and telescope|a telescope pointing at the sky
机器人|a robot|a robotic arm and machinery
电脑设备|a computer workstation|a laptop computer on a desk
手机设备|a smartphone|a mobile phone screen
电子科技|electronics and circuit boards|electronic components and wires
科学实验|a science laboratory|laboratory glassware and experiments
屏幕界面|a computer screenshot|a software user interface
图表数据|a chart or diagram|a graph with data
海报设计|a promotional poster|a graphic design with text
文字文档|a printed document|a page of text
抽象图案|abstract shapes and patterns|an abstract texture
""".strip()


# 每组给出动作、四条描述和三个容易混淆的场景。只描述单张照片能支持的姿态。
_ACTIONS = [
    ("有人举起相机取景",
     ("a photographer raising a camera to their eye",
      "someone looking through a camera viewfinder and taking a picture",
      "people aiming their cameras to take photos outdoors",
      "a person holding up a DSLR camera with both hands to shoot a photograph"),
     ("a still life of a camera and lenses", "a person looking at their phone",
      "a person wearing a camera around the neck")),
    ("有人在展厅里观看作品",
     ("visitors looking at artwork on the walls of an exhibition",
      "people standing in front of framed photographs in a gallery",
      "a visitor facing a painting in an art museum",
      "people viewing works at a photography exhibition"),
     ("an empty gallery with framed works on the wall", "paintings displayed on a wall",
      "people posing for a picture in a museum")),
    ("有人面向听众作分享",
     ("a speaker giving a talk in front of an audience",
      "a person addressing a group of seated listeners",
      "a presenter speaking on stage at a conference",
      "someone explaining a presentation to a room full of people"),
     ("an empty conference stage with a lectern and screen", "a seated audience watching a show",
      "musicians performing live on stage")),
    ("多人面向镜头合影",
     ("people posing together for a group photo",
      "a group of people lined up and facing the camera",
      "a posed group portrait of a team",
      "a large group standing together for a photograph"),
     ("people walking together in a crowd", "a single person posing for a portrait",
      "people talking to each other at a gathering")),
    ("有人双手相对，像是在鼓掌",
     ("people clapping their hands", "an audience applauding",
      "a close up of hands clapping together", "a person applauding with both hands"),
     ("a person with hands clasped together in prayer", "people shaking hands",
      "an audience sitting and listening")),
    ("有人双手按揉面团",
     ("a person's hands kneading dough", "hands pressing and folding bread dough",
      "a baker kneading dough on a floured surface", "two hands working a lump of dough"),
     ("a ball of dough on a table", "hands rolling dough with a rolling pin",
      "hands shaping clay in a pottery workshop")),
    ("有人用手捏合饺子皮",
     ("hands folding a Chinese dumpling", "people making jiaozi by hand",
      "fingers pinching a dumpling wrapper around filling", "a person pleating the edge of a dumpling"),
     ("a plate of finished Chinese dumplings", "hands kneading dough",
      "dumpling wrappers laid out beside a bowl of filling")),
    ("有人在案板上切菜",
     ("a person chopping vegetables on a cutting board",
      "hands using a kitchen knife to slice vegetables",
      "someone cutting fresh vegetables with a knife",
      "a cook dicing vegetables on a board"),
     ("vegetables and a kitchen knife lying on a chopping board", "a person chopping meat",
      "a bowl of chopped vegetables")),
    ("有人在锅里翻炒食材",
     ("a cook stir frying food with a spatula in a wok",
      "someone stirring vegetables in a frying pan on a stove",
      "a person tossing food in a wok while cooking",
      "hands using a spatula to stir fry food"),
     ("a frying pan full of cooked food", "people eating around a hotpot",
      "a bowl of stir fried vegetables on a table")),
]


def _session(name):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    return ort.InferenceSession(str(_MODELS / name), options, providers=["CPUExecutionProvider"])


def _unit(rows):
    return rows / np.maximum(np.linalg.norm(rows, axis=-1, keepdims=True), 1e-8)


def _encode(tok, encoder, phrases):
    prompts = [tok.encode(template.format(phrase)).ids for phrase in phrases
               for template in ("a photo of {}.", "a picture showing {}.")]
    vectors = []
    for pos in range(0, len(prompts), 16):
        group = prompts[pos:pos + 16]
        width = max(map(len, group))
        ids = np.array([seq + [seq[-1]] * (width - len(seq)) for seq in group], dtype=np.int64)
        vectors.append(encoder.run(["text_embeds"], {"input_ids": ids})[0])
    return _unit(np.concatenate(vectors))


def build_labels():
    """主题与动作分批编码，调整动作词库不改变已有的主题向量。"""
    from tokenizers import Tokenizer
    topics = [row.split("|") for row in _TOPICS.splitlines()]
    labels = [row[0] for row in topics]
    if len(labels) != len(set(labels)) or any(len(row) != 3 for row in topics):
        raise ValueError("主题词库中存在重复或格式错误")
    tok = Tokenizer.from_file(str(_MODELS / "tokenizer.json"))
    encoder = _session("text_model_quantized.onnx")
    topic_vectors = _encode(tok, encoder, [s for row in topics for s in row[1:]])
    vectors = _unit(topic_vectors.reshape(len(labels), 4, 512).mean(axis=1))
    actions = [row[0] for row in _ACTIONS]
    if len(set(actions)) != len(actions) or any(len(p) != 4 or len(n) != 3 for _, p, n in _ACTIONS):
        raise ValueError("动作词库中存在重复或格式错误")
    positive = _encode(tok, encoder, [s for _, poses, _ in _ACTIONS for s in poses])
    negative = _encode(tok, encoder, [s for _, _, scenes in _ACTIONS for s in scenes])
    action_vectors = _unit(positive.reshape(len(actions), 8, 512).mean(axis=1))
    # 每种易混场景分别保留，避免均值掩盖与其中一种高度相似的静物照。
    contrasts = _unit(negative.reshape(len(actions), 3, 2, 512).mean(axis=2))
    np.savez_compressed(_LABELS, labels=labels, vectors=vectors, actions=actions,
                        action_vectors=action_vectors, contrasts=contrasts)
    print(f"已生成 {len(labels)} 个主题、{len(actions)} 个动作和 {len(actions)*3} 个易混场景")


def _load():
    global _runtime
    if _runtime is None:
        config = json.loads((_MODELS / "preprocessor_config.json").read_text("utf-8"))
        with np.load(_LABELS, allow_pickle=False) as bank:
            labels = bank["labels"].tolist()
            vectors = bank["vectors"]
            actions = bank["actions"].tolist()
            action_vectors = bank["action_vectors"]
            contrasts = bank["contrasts"]
        if (vectors.shape != (len(labels), 512) or not np.isfinite(vectors).all()
                or actions != [row[0] for row in _ACTIONS]
                or action_vectors.shape != (len(actions), 512) or not np.isfinite(action_vectors).all()
                or contrasts.shape != (len(actions), 3, 512) or not np.isfinite(contrasts).all()):
            raise ValueError("请重新生成主题与动作词库")
        _runtime = (_session("vision_model_quantized.onnx"), config, labels, vectors,
                    actions, action_vectors, contrasts)
    return _runtime


def _action(views, actions, action_vectors, contrasts):
    """动作与主题独立评分。单视图没有交叉印证时，提高判定门槛。"""
    scores = np.einsum("vd,ad->va", views, action_vectors)
    means = scores.mean(axis=0)
    first, second = np.argsort(-means)[:2]
    if not np.all(scores.argmax(axis=1) == first):
        return ""
    # 普通交谈等反例也可能被另一类（如分享）误认，先排除所有更相似的反例。
    confusion = np.einsum("vd,and->van", views, contrasts)
    if means[first] <= confusion.mean(axis=0).max():
        return ""
    margins = scores[:, first] - confusion[:, first].max(axis=1)
    extra = .006 if len(views) == 1 else 0
    if (means[first] < .245 + extra or means[first] - means[second] < .015 + extra
            or margins.mean() < .012 + extra or margins.min() < 0):
        return ""
    return actions[first]


def _pixels(image, config):
    side = config["size"]["shortest_edge"]
    w, h = image.size
    scale = side / min(w, h)
    bicubic = Image.Resampling.BICUBIC
    if max(w, h) <= 4 * min(w, h):
        enlarged = image.resize((round(w * scale), round(h * scale)), bicubic)
        left = (enlarged.width - side) // 2
        top = (enlarged.height - side) // 2
        views = [enlarged.crop((left, top, left + side, top + side))]
    else:
        views = []
    # 保留一幅完整构图，避免只看中央而遗漏画面边缘的主体。
    if w != h:
        border = tuple(round(255 * x) for x in config["image_mean"])
        ratio = side / max(w, h)
        full = image.resize((max(1, round(w * ratio)), max(1, round(h * ratio))), bicubic)
        padded = Image.new("RGB", (side, side), border)
        padded.paste(full, ((side - full.width) // 2, (side - full.height) // 2))
        views.append(padded)
    values = np.asarray([np.asarray(v) for v in views], dtype=np.float32)
    values *= config["rescale_factor"]
    values -= np.asarray(config["image_mean"], dtype=np.float32)
    values /= np.asarray(config["image_std"], dtype=np.float32)
    return np.ascontiguousarray(values.transpose(0, 3, 1, 2))


def _tone(image):
    sample = image.resize((96, 96), Image.Resampling.BOX)
    gray = np.asarray(sample.convert("L"), dtype=np.float32)
    light = gray.mean()
    brightness = "整体偏暗" if light < 90 else "画面明亮" if light > 170 else "明暗适中"
    hsv = np.asarray(sample.convert("HSV"))
    hue, saturation, value = hsv.transpose(2, 0, 1)
    colored = (saturation > 44) & (value > 40)
    if colored.mean() < .10:
        color = "黑白灰为主"
    else:
        buckets = np.digitize(hue[colored], [9, 29, 46, 115, 137, 176, 207, 242])
        counts = np.bincount(buckets, minlength=9)
        counts[0] += counts[-1]
        main = int(counts[:-1].argmax())
        names = ("红色", "橙棕色", "黄色", "绿色", "青色", "蓝色", "紫色", "粉色")
        color = "色彩丰富" if counts[main] < colored.sum() * .3 else names[main] + "为主"
    return color + "，" + brightness, float(gray.std())


def analyze(jpeg_bytes: bytes) -> dict:
    """仅使用 JPEG 像素。返回封闭词库的候选主题，不作人脸、文字或地点识别。"""
    if not isinstance(jpeg_bytes, bytes) or not jpeg_bytes:
        raise ValueError("请提供 JPEG 缩略图")
    try:
        with Image.open(io.BytesIO(jpeg_bytes), formats=["JPEG"]) as raw:
            if max(raw.size) > 960:
                raise ValueError("缩略图长边不能超过 960 像素")
            image = ImageOps.exif_transpose(raw).convert("RGB")
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValueError("无法读取 JPEG 缩略图") from exc
    w, h = image.size
    layout = "横幅" if w > h * 1.05 else "竖幅" if h > w * 1.05 else "方幅"
    tone, contrast = _tone(image)
    with _LOCK:
        session, config, labels, vectors, actions, action_vectors, contrasts = _load()
        output = session.run(["image_embeds"], {"pixel_values": _pixels(image, config)})[0]
        views = _unit(output)
        features = _unit(views.mean(axis=0))
        scores = np.einsum("ij,j->i", vectors, features)
    best = np.argsort(-scores)[:3]
    subject = labels[best[0]]
    # 相似度与候选间距仅用来提示复核，不能当作识别概率。
    uncertain = bool(contrast < 10 or min(w, h) < 48 or scores[best[0]] < .215
                     or scores[best[0]] - scores[best[1]] < .012)
    # 主体明确时，为相近的备选分数加入轻微的语义关联权重，首选及复核判断不变。
    if not uncertain:
        affinity = np.einsum("ij,j->i", vectors, vectors[best[0]])
        best = np.argsort(-(scores + .12 * affinity))[:3]
    second, third = labels[best[1]], labels[best[2]]
    if contrast < 10 or min(w, h) < 48:
        subject = "主体不明"
        second, third = "色彩与光影", "抽象图案"
        details = "画面细节较少，难以判断主体"
    elif uncertain:
        details = f"可能与{subject}或{second}有关，建议核对"
    else:
        details = f"主要内容像是{subject}"
    action = ""
    if contrast >= 10 and min(w, h) >= 80 and max(w, h) <= 4 * min(w, h):
        action = _action(views, actions, action_vectors, contrasts)
    return {"action":action, "actionUncertain":not bool(action), "subject":subject, "alternatives":[second, third], "tone":tone, "layout":layout,
            "caption":f"{layout}照片，{tone}。{details}。", "uncertain":uncertain}


if __name__ == "__main__":
    import sys
    if sys.argv[1:] != ["--build-labels"]:
        raise SystemExit("重建离线词库请使用 --build-labels")
    build_labels()
