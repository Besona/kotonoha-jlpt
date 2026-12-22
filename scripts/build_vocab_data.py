#!/usr/bin/env python3
"""
Build sharded JLPT N5-N1 vocabulary JSON files + Kanji phonetic/reading lookup
from open-source corpora:
  - jmdict-cn (CC BY-SA 4.0): JMdict + stephenmk JLPT N5-N1 + Tatoeba & level-matched JP-ZH examples
  - Kanjium accents.txt (CC BY-SA 4.0): Tokyo pitch accent downstep positions
  - kanji-data / KANJIDIC2 (CC BY-SA 4.0): Onyomi, Kunyomi, strokes, JLPT
  - mozillazg/pinyin-data (MIT): Mandarin pinyin for Chinese -> Onyomi phonetic rules

Output:
  public/data/n5.json .. n1.json
  public/data/kanji.json
  public/data/meta.json
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = Path(
    os.environ.get(
        "KOTONOHA_RAW_DIR",
        "/Users/besona/.gemini/antigravity/brain/ac86040b-dc12-4a4e-8ac2-2a904029cded/scratch/raw_data",
    )
)
OUT_DIR = PROJECT_ROOT / "public" / "data"

LEVELS = ["N5", "N4", "N3", "N2", "N1"]

# --- POS code -> concise Chinese label ---
POS_MAP = {
    "n": "名",
    "n-adv": "副名",
    "n-t": "时名",
    "n-pref": "接头",
    "n-suf": "接尾",
    "pn": "代",
    "vs": "サ变",
    "vs-i": "サ变",
    "vs-s": "サ变",
    "vk": "カ变",
    "v1": "一段",
    "v1-s": "一段",
    "v5u": "五段",
    "v5u-s": "五段",
    "v5k": "五段",
    "v5k-s": "五段",
    "v5g": "五段",
    "v5s": "五段",
    "v5t": "五段",
    "v5n": "五段",
    "v5b": "五段",
    "v5m": "五段",
    "v5r": "五段",
    "v5r-i": "五段",
    "vi": "自",
    "vt": "他",
    "adj-i": "イ形",
    "adj-ix": "イ形",
    "adj-na": "ナ形",
    "adj-no": "の形",
    "adj-pn": "连体",
    "adj-f": "体前",
    "adv": "副",
    "adv-to": "副",
    "conj": "接续",
    "int": "感叹",
    "pref": "接头",
    "suf": "接尾",
    "ctr": "量",
    "exp": "惯用",
    "prt": "助",
    "aux-v": "助动",
    "aux-adj": "助形",
    "num": "数",
}

# --- Curated 日中同形异义「防雷」警示 (Authentic, high-frequency JLPT traps) ---
FALSE_FRIENDS: dict[str, tuple[str, str, str]] = {
    "手紙": ("信件、书信", "卫生纸/手纸", "日语「手紙」专指书信；卫生纸是トイレットペーパー。"),
    "勉強": ("学习、用功", "勉强、强迫", "「勉」在古汉语有勤勉之意，日语引申为学习；中文的勉强是「無理をする」。"),
    "丈夫": ("结实、健康、牢固", "老公/丈夫", "日语指身体强健或物品耐用；老公说「夫（おっと）」或「主人」。"),
    "愛人": ("情妇、婚外情人", "配偶/爱人", "切忌用来称呼配偶！日语中多指婚外恋人；配偶请用「配偶者/夫/妻」。"),
    "検討": ("讨论、研究、审议", "检讨/自我批评", "商务高频词，指客观推敲方案是否可行，不含认错意味。"),
    "我慢": ("忍耐、克制", "傲慢/怠慢", "原为佛教用语「我执」，在现代日语中转为咬牙忍耐。"),
    "新聞": ("报纸", "一般新闻资讯", "日语专指纸质/电子报刊；电视或网络新闻叫「ニュース」。"),
    "娘": ("女儿、年轻姑娘", "母亲/娘亲", "日语「娘（むすめ）」指女儿或少女；母亲是「母/お母さん」。"),
    "湯": ("热水、温泉澡堂", "菜汤/高汤", "日语专指烧热的水或泡澡水；喝的汤是「スープ/汁」。"),
    "遠慮": ("客气、婉拒、克制", "远大谋虑", "「ご遠慮ください」意为「请勿……/请克制」，常用于委婉禁止。"),
    "結構": ("挺好、足够、不用了", "结构/构造", "口语中既可夸赞「很不错」，也可用于礼貌拒绝「いいえ、結構です（不用了）」。"),
    "一応": ("姑且、暂且、大致上", "一概/一应俱全", "带有「虽不完美但先这样做着」的保留语气，N3–N1高频副词。"),
    "真面目": ("认真、诚实、正经", "真实面貌", "读作熟字训「まじめ」，夸人踏实认真；「真面目」若读「しんめんもく」才指本来面目。"),
    "油断": ("大意、疏忽、松懈", "断油", "典出佛教「油钵」故事（端油不可洒），引申为稍一分神就会出错。"),
    "始末": ("结果、结局、善后处理", "事情的开端与结尾", "多带负面语气，指糟糕的收场或「收拾烂摊子」（後始末）。"),
    "勝手": ("随心所欲、擅自、任性", "胜利一方", "本义是「顺手/厨房」，现多指不顾他人自行其是（勝手に決める）。"),
    "気配": ("迹象、氛围、动静", "气派/派头", "读作「けはい」，形容隐约感知到的气息、预兆或背后有人靠近的感觉。"),
    "都合": ("情况、方便与否、安排", "全部合计", "「都合がいい/悪い」指时间或条件方便与否，商务约时间极高频。"),
    "迷惑": ("添麻烦、困扰、打扰", "迷茫困惑", "「ご迷惑をおかけします」是日式道歉核心句，强调给对方造成不便。"),
    "皮肉": ("讽刺、挖苦、造化弄人", "皮肤与肌肉", "日语几乎专指尖酸讽刺，或「皮肉な結果（讽刺的结果）」。"),
    "到底": ("（接否定）无论如何也、绝不", "归根结底/究竟", "在日语中多与否定呼应（到底無理だ＝怎么看都不可能）。"),
    "存分": ("尽情、充分、痛痛快快", "保存分量", "如「存分に楽しむ（尽情享受）」，常带有放开手脚、毫无保留之意。"),
    "地道": ("踏实、脚踏实地、老老实实", "正宗/地下通道", "日语夸人一步一个脚印、不投机取巧（地道な努力）；正宗是「本場」。"),
    "大袈裟": ("夸张、小题大做", "大件僧袍", "虽源于佛教袈裟，现代日语专指把小事说得天花乱坠或反应过度。"),
    "勘定": ("结账、算账、计入考虑", "勘察测定", "在餐厅说「お勘定お願いします」就是「麻烦买单」。"),
    "納得": ("心服口服、理解并接受", "收纳获得", "不只是听懂，更强调心里真正认同、没有疙瘩。"),
    "無難": ("稳妥、不出差错、中规中矩", "没有灾难", "形容选择保守、风险低、不会出错的方案。"),
    "手頃": ("大小/价钱/难度正合适", "手头紧/顺手", "常用于「手頃な価格（价格实惠适中）」。"),
    "無理": ("勉强、办不到、不合理", "没有道理", "「無理しないで」意为「别勉强自己」；「もう無理」即「我不行了」。"),
    "怪我": ("受伤、负伤", "责怪我", "读作「けが」，专指外伤（怪我をする＝受伤），与「责怪」毫无关系。"),
    "喧嘩": ("吵架、打架", "喧闹哗然", "读作「けんか」，指争吵或动手打斗。"),
    "親切": ("热心、体贴、友好", "亲近/和蔼", "侧重主动帮人的好心肠，不仅限于熟人，对陌生人热心指路也用親切。"),
    "放心": ("发呆、失神、魂不守舍", "安心/放宽心", "千万别混！中文「放心」在日语是「安心」；日语「放心」是愣住失神。"),
    "用意": ("准备、预备", "意图/用心", "「用意する」等于「準備する」，强调把所需物品或状态提前备齐。"),
    "得意": ("擅长、拿手；洋洋得意", "仅指骄傲得意", "最常用于表达「擅长某事（英語が得意だ）」，中性偏褒义。"),
    "自慢": ("自豪、引以为傲、炫耀", "自己慢", "「自慢の料理」是「引以为傲的拿手菜」，既可指自豪也可指吹嘘。"),
    "邪魔": ("打扰、妨碍、碍事", "邪恶妖魔", "「お邪魔します（打扰了）」是拜访他人家门时的必用寒暄。"),
    "丁寧": ("礼貌周到、细致认真", "叮嘱/再三嘱咐", "形容待人彬彬有礼（丁寧語）或做事一丝不苟（丁寧に書く）。"),
    "立派": ("出色、气派、值得称赞", "建立派别", "形容人品优秀、建筑宏伟或成就非凡的常用褒义词。"),
    "残念": ("遗憾、可惜", "残存念头", "「残念ですが…」是委婉表示可惜或拒绝的常用开头。"),
    "大変": ("非常；辛苦、够呛、大事不好", "巨大变化", "既作程度副词「非常」，也作形容动词「够累的/糟了（大変だ！）」。"),
    "汽車": ("蒸汽火车（旧式列车）", "小汽车/轿车", "日语小汽车叫「車/自動車」；「汽車」指铁轨上的火车。"),
    "切手": ("邮票", "切掉手", "来自「切符手形」的省略，专指寄信贴的邮票。"),
    "大家": ("房东", "所有人/大专家", "读作「おおや」时专指房东；读「たいか」才指学术大家。"),
    "床": ("地板", "睡觉的床", "读作「ゆか」指地板；睡觉的床叫「ベッド」或「布団」。"),
    "机": ("书桌、课桌、办公桌", "机器/机会", "读作「つくえ」，指带抽屉或用于伏案学习的桌子。"),
    "財布": ("钱包", "财富布匹", "读作「さいふ」，专指装钱和卡的钱包。"),
    "弁当": ("盒饭、便当", "方便得当", "专指自带或购买的餐盒。"),
    "仕事": ("工作、职业、任务", "做官/仕途", "日语中最通用的「工作」一词。"),
    "階段": ("楼梯", "阶段/时期", "日语中「阶段」多说「段階（だんかい）」，「階段（かいだん）」指楼梯！注意字序相反。"),
    "約束": ("约定、约会、诺言", "管束/限制", "「約束を守る」是遵守约定，中性温暖，不含束缚感。"),
    "相談": ("商量、咨询", "互相闲谈", "指拿不定主意时向他人征求意见（先生に相談する）。"),
    "注文": ("点菜、订购、提要求", "注释文字", "餐厅点餐、网购下单全用「注文する」。"),
    "運転": ("驾驶（车辆）、机器运转", "运气好转", "开车叫「車を運転する」。"),
    "演出": ("导演、执导、营造氛围", "登台表演", "日语中「演出家」是导演/舞台指导，而非登台演员；也指营造浪漫氛围。"),
    "裁判": ("法庭审判、裁决", "体育比赛裁判", "体育裁判在日语叫「審判（しんぱん）」；「裁判」专指司法审判。"),
    "出張": ("出差", "向外扩张", "商务高频词，指因公赴外地办公。"),
    "採用": ("录用（员工）、采纳（方案）", "单纯使用", "求职场景高频词，「採用試験」即招聘录用考试。"),
    "募集": ("招聘、征集、招募", "仅指募捐", "不仅募捐，招聘员工、征集稿件、招生全用「募集」。"),
    "景気": ("经济形势、景气度", "风景气象", "新闻高频词，「景気がいい/悪い」指宏观经济繁荣或低迷。"),
    "適当": ("恰当、合适；敷衍、随便", "仅指合适", "注意口语贬义用法：「適当にやる」常表示「随便敷衍着干」，需看语境！"),
    "工夫": ("下功夫动脑筋、巧思、改良", "时间/武术功夫", "日语读「くふう」，强调为了做好某事而想出的巧妙办法。"),
    "工作": ("手工制作；暗中活动", "上班工作", "小学生手工课叫「図画工作」；政治/商业语境下也指暗箱运作。"),
    "世話": ("照顾、关照、添麻烦", "世俗闲话", "「お世話になります」是日式职场与社交最高频寒暄语。"),
    "事情": ("隐情、缘由、具体情况", "泛指一切事", "特指背后不便明说或客观存在的具体原因（事情があって行けない）。"),
    "愛想": ("和蔼可亲、待客热情、好感", "爱慕想念", "「愛想がいい」指会笑会待客；「愛想が尽きる」指彻底寒心/厌烦。"),
    "不審": ("可疑、令人怀疑", "不予审理", "如「不審者（可疑人员）」「不審に思う（觉得蹊跷）」。"),
    "無茶": ("胡来、不讲理、过度勉强", "没有茶喝", "常用于「無茶苦茶（一塌糊涂）」「無茶を言う（说胡话/提过分要求）」。"),
    "見当": ("大概估算、眉目、方向", "认为合适", "「見当がつかない」意为「毫无头绪、猜不透」。"),
    "見事": ("精彩、漂亮、彻底", "看见事情", "既可夸「見事な演技（精彩演出）」，也可说「見事に失敗した（输得干干净净）」。"),
    "見物": ("观光、看热闹、值得一看", "看见物体", "读「けんぶつ」指游览看热闹；读「みもの」指「有好戏看了」。"),
    "面目": ("体面、尊严、颜面", "外貌特征", "「面目を保つ/失う」指保住/丢尽颜面。"),
    "体裁": ("外观、体面、排场", "文学体裁", "日语多指表面给别人看的体面与装潢（体裁を気にする＝爱面子）。"),
    "手間": ("工夫、耗费的时间与精力", "手头空间", "「手間がかかる」意为「费工夫、麻烦」。"),
    "手配": ("安排妥当、调配；警方通缉", "手工分配", "既可用于「ホテルを手配する（安排酒店）」，也可指「指名手配（通缉）」。"),
    "手当": ("津贴、补贴；包扎治疗", "手头妥当", "职场指加班/交通补贴（残業手当）；医疗指急救包扎。"),
    "手本": ("榜样、范本、字帖", "随身手册", "「お手本にする」意为「当作学习的榜样」。"),
    "手前": ("近处、靠前；顾及面子", "手的前面", "「信号の手前」指红绿灯前面一点；「約束した手前」指「既然答应了，顾及面子也得……」。"),
    "本気": ("认真、动真格、不是开玩笑", "原本气息", "「本気ですか？」＝「你是认真的吗？」"),
    "正直": ("诚实、说实话、老实", "公正刚直", "日语侧重不撒谎、坦白（正直に言うと＝说实话）。"),
    "素直": ("坦率、听话、不别扭", "朴素直爽", "夸人性格温和、能虚心听劝、不拧巴。"),
    "物騒": ("治安不好、令人不安、危险", "物品骚动", "如「夜道は物騒だ（走夜路不安全）」。"),
    "覚悟": ("做好心理准备、下定决心", "思想觉悟高", "强调做好承担坏结果或艰辛的心理准备（覚悟を決める）。"),
    "分別": ("明辨是非、懂事理", "离别/区分", "读「ふんべつ」指成年人的分寸与判断力；读「ぶんべつ」才指垃圾分类。"),
    "処分": ("处理掉、扔掉；处分", "仅指纪律处分", "日常高频义是「把不要的东西处理/卖掉/丢弃（古い家具を処分する）」。"),
    "老婆": ("老奶奶、老妇人", "妻子/老婆", "字面即「年老的婆婆」，切勿拿来称呼自己太太！"),
    "人参": ("胡萝卜", "补品人参", "日语日常的「人参（にんじん）」就是普通胡萝卜；药材人参叫「高麗人参」。"),
    "大根": ("白萝卜", "大树根", "日语「大根（だいこん）」即白萝卜；「大根役者」还引申为演技拙劣的演员。"),
    "猪": ("野猪", "家猪", "日语家猪是「豚（ぶた）」；「猪（いのしし）」专指野猪。"),
    "貧乏": ("贫穷、拮据", "贫瘠缺乏", "口语常用词，形容手头非常穷（貧乏生活）。"),
    "素敵": ("极好、迷人、棒极了", "素来敌对", "纯粹当て字，高频夸赞词，形容人、穿搭、氛围非常迷人。"),
    "留守": ("不在家、外出", "留下来看守", "「留守にする」指「出门不在家」；帮别人看家反而是「留守番」。"),
    "大丈夫": ("没关系、不要紧、没问题", "男子汉大丈夫", "日语最高频安慰与确认语，与性别毫无关系。"),
    "勘違い": ("误解、搞错、会错意", "勘查差错", "非常高频，指单方面理解错或自作多情。"),
    "本音": ("真心话、真实想法", "原本读音", "常与「建前（场面话）」成对出现，理解日本社会必背词。"),
    "建前": ("场面话、表面原则", "建筑前方", "与「本音」相对，指在公开场合为了顾全大局而说的官方立场。"),
    "見栄": ("虚荣、排场、爱面子", "看见荣誉", "「見栄を張る」＝「打肿脸充胖子、爱慕虚荣」。"),
    "気前": ("大方、出手阔绰", "气势靠前", "「気前がいい」夸人请客爽快不抠门。"),
    "手際": ("手法、办事利落程度", "手边际遇", "「手際がいい」夸人干活麻利、井井有条。"),
    "愛嬌": ("讨人喜欢、娇憨可爱", "爱慕娇气", "形容虽不一定是标准美人但笑起来极富亲和力、惹人喜爱。"),
    "老舗": ("百年老字号店铺", "老旧床铺", "读作熟字训「しにせ」，指代代相传的名店。"),
    "玄人": ("行家、内行、专业人士", "神秘之人", "读作熟字训「くろうと」，反义词为「素人（しろうと＝外行）」。"),
    "素人": ("外行、业余爱好者、普通人", "朴素之人", "读作熟字训「しろうと」，指未经专业训练的普通人。"),
    "無造作": ("随意、不加修饰、漫不经心", "没有制造", "如「無造作に髪を束ねる（随意把头发一扎）」。"),
    "心細い": ("心里没底、孤单不安", "心眼细", "形容孤立无援、心里发慌，不是夸人细心！"),
    "心強い": ("让人安心、有底气、有靠山", "内心强大", "不仅指自己坚强，更常用于夸赞有某人在身边「真让人踏实」。"),
    "物好き": ("好奇心过盛、有怪癖", "喜欢物品", "带微讽意味，形容别人明明没必要却偏要凑热闹或喜欢冷门事物。"),
    "頼もしい": ("靠得住、有出息、值得信赖", "喜欢依赖人", "高褒义词，夸赞晚辈或伙伴非常有担当、让人放心托付。"),
    "健気": ("虽弱小却坚强懂事、令人动容", "健康有活力", "读作「けなげ」，常用来赞美孩子或弱者在逆境中咬牙坚持的样子。"),
    "華奢": ("纤细娇小、精致脆弱", "豪华奢侈", "与中文恰恰相反！日语「華奢（きゃしゃ）」指身材纤细、首饰精巧细长。"),
    "杜撰": ("粗制滥造、漏洞百出", "凭空编造", "N1 高频词，不仅指编造，更侧重做事敷衍、计划充满纰漏（杜撰な管理）。"),
    "情緒": ("情调、风情、氛围；感情", "单指心情情绪", "「京都の情緒」指古都风韵与情调，比中文多了一层美学韵味。"),
    "破綻": ("（计划/逻辑/财务）崩溃、行不通", "衣服破洞", "日语几乎专指理论出现致命漏洞或财政破产（財政破綻）。"),
    "一段落": ("告一段落（读作 いちだんらく）", "注意读音不是ひとだんらく", "意思虽接近，但标准读音是「いちだんらく」，常考读音辨析。"),
    "切実": ("迫切、切身痛切", "切实可行", "日语强调问题火烧眉毛、切身感受到紧迫感（切実な悩み）。"),
    "合意": ("双方达成一致、同意", "合乎心意", "商务与法律高频词，「合意に達する」＝达成协议。"),
    "横着": ("偷懒、敷衍、耍滑头", "横着放", "形容怕麻烦而偷工减料、能躺着绝不站着。"),
    "几帳面": ("一丝不苟、规规矩矩、严谨", "几张账面", "形容人爱整洁、守时间、做事极有条理。"),
    "大雑把": ("粗枝大叶、大概其、不拘小节", "大把抓", "与「几帳面」正好相反，指估算或做事比较粗糙笼统。"),
}

# --- Curated 熟字訓 / 特殊読音 list (augmented by JMdict gikun/ateji tags) ---
JUKUJIKUN_WORDS = {
    "今日", "昨日", "明日", "今年", "今朝", "昨夜", "一昨日", "明後日",
    "大人", "子供", "土産", "お土産", "上手", "下手", "部屋", "時計", "眼鏡",
    "果物", "八百屋", "相撲", "田舎", "梅雨", "紅葉", "七夕", "二十歳",
    "一人", "二人", "一日", "二日", "三日", "四日", "五日", "六日", "七日",
    "八日", "九日", "十日", "二十日", "風邪", "真面目", "為替", "行方",
    "浮気", "素人", "玄人", "仲人", "雪崩", "吹雪", "時雨", "五月雨",
    "浴衣", "足袋", "団扇", "海苔", "海老", "山葵", "小豆", "老舗",
    "名残", "最寄り", "芝生", "凸凹", "凹凸", "出鱈目", "流石", "生憎",
    "折角", "所謂", "相応しい", "五月蝿い", "火傷", "日向", "稲妻", "陽炎",
    "欠伸", "意気地", "心地", "お父さん", "お母さん", "お兄さん", "お姉さん",
    "叔父", "叔母", "伯父", "伯母", "従兄弟", "河岸", "素っ気ない", "何気ない",
    "果敢ない", "相棒", "素敵", "無茶", "大袈裟", "几帳面", "健気", "華奢",
    "気配", "怪我", "喧嘩", "大家", "留守", "相変わらず", "矢張り", "漸く",
    "忽ち", "悉く", "専ら", "敢えて", "強いて", "鬱陶しい", "清々しい",
    "図々しい", "初々しい", "瑞々しい", "仰々しい", "馴染み", "馴染む",
    "為る", "来る", "出来る", "可愛い", "可哀想", "お巡りさん", "お参り",
    "梅雨前線", "紅葉狩り", "真っ赤", "真っ青", "真っ白", "真っ黒", "真っ暗",
}

# --- Curated canonical JLPT 自他动词配对 (vi, vt) ---
CANONICAL_VI_VT_PAIRS: list[tuple[str, str]] = [
    ("開く", "開ける"), ("閉まる", "閉める"), ("決まる", "決める"),
    ("変わる", "変える"), ("始まる", "始める"), ("終わる", "終える"),
    ("増える", "増やす"), ("減る", "減らす"), ("上がる", "上げる"),
    ("下がる", "下げる"), ("落ちる", "落とす"), ("残る", "残す"),
    ("届く", "届ける"), ("並ぶ", "並べる"), ("集まる", "集める"),
    ("見つかる", "見つける"), ("助かる", "助ける"), ("壊れる", "壊す"),
    ("割れる", "割る"), ("折れる", "折る"), ("切れる", "切る"),
    ("焼ける", "焼く"), ("溶ける", "溶かす"), ("消える", "消す"),
    ("点く", "点ける"), ("止まる", "止める"), ("動く", "動かす"),
    ("育つ", "育てる"), ("建つ", "建てる"), ("立つ", "立てる"),
    ("乗る", "乗せる"), ("載る", "載せる"), ("降りる", "降ろす"),
    ("入る", "入れる"), ("出る", "出す"), ("戻る", "戻す"),
    ("返る", "返す"), ("通る", "通す"), ("過ぎる", "過ごす"),
    ("逃げる", "逃がす"), ("起きる", "起こす"), ("覚める", "覚ます"),
    ("寝る", "寝かせる"), ("乾く", "乾かす"), ("濡れる", "濡らす"),
    ("汚れる", "汚す"), ("冷える", "冷やす"), ("冷める", "冷ます"),
    ("温まる", "温める"), ("暖まる", "暖める"), ("沸く", "沸かす"),
    ("煮える", "煮る"), ("焦げる", "焦がす"), ("混ざる", "混ぜる"),
    ("重なる", "重ねる"), ("繋がる", "繋ぐ"), ("広がる", "広げる"),
    ("伸びる", "伸ばす"), ("延びる", "延ばす"), ("縮む", "縮める"),
    ("曲がる", "曲げる"), ("倒れる", "倒す"), ("崩れる", "崩す"),
    ("潰れる", "潰す"), ("外れる", "外す"), ("離れる", "離す"),
    ("近づく", "近づける"), ("遠ざかる", "遠ざける"), ("進む", "進める"),
    ("遅れる", "遅らせる"), ("伝わる", "伝える"), ("現れる", "現す"),
    ("表れる", "表す"), ("隠れる", "隠す"), ("知れる", "知らせる"),
    ("聞こえる", "聞く"), ("見える", "見る"), ("生まれる", "生む"),
    ("生きる", "生かす"), ("治る", "治す"), ("直る", "直す"),
    ("慣れる", "慣らす"), ("済む", "済ませる"), ("足りる", "足す"),
    ("欠ける", "欠く"), ("備わる", "備える"), ("整う", "整える"),
    ("揃う", "揃える"), ("収まる", "収める"), ("納まる", "納める"),
    ("治まる", "治める"), ("鎮まる", "鎮める"), ("静まる", "静める"),
    ("定まる", "定める"), ("極まる", "極める"), ("深まる", "深める"),
    ("高まる", "高める"), ("強まる", "強める"), ("弱まる", "弱める"),
    ("広まる", "広める"), ("早まる", "早める"), ("緩む", "緩める"),
    ("締まる", "締める"), ("詰まる", "詰める"), ("固まる", "固める"),
    ("丸まる", "丸める"), ("薄まる", "薄める"), ("埋まる", "埋める"),
    ("浮かぶ", "浮かべる"), ("沈む", "沈める"), ("傾く", "傾ける"),
    ("向く", "向ける"), ("寄る", "寄せる"), ("添う", "添える"),
    ("当たる", "当てる"), ("掛かる", "掛ける"), ("付く", "付ける"),
    ("着く", "着ける"), ("抜ける", "抜く"), ("取れる", "取る"),
    ("解ける", "解く"), ("ほどける", "ほどく"), ("ずれる", "ずらす"),
    ("揺れる", "揺らす"), ("回る", "回す"), ("転がる", "転がす"),
    ("飛ぶ", "飛ばす"), ("渡る", "渡す"), ("超える", "超す"),
    ("越える", "越す"), ("移る", "移す"), ("映る", "映す"),
    ("写る", "写す"), ("燃える", "燃やす"), ("枯れる", "枯らす"),
    ("傷む", "傷める"), ("荒れる", "荒らす"), ("乱れる", "乱す"),
    ("絶える", "絶やす"), ("尽きる", "尽くす"), ("果てる", "果たす"),
    ("満ちる", "満たす"), ("漏れる", "漏らす"), ("こぼれる", "こぼす"),
    ("散る", "散らす"), ("積もる", "積む"), ("溜まる", "溜める"),
    ("貯まる", "貯める"), ("儲かる", "儲ける"), ("売れる", "売る"),
    ("授かる", "授ける"), ("預かる", "預ける"), ("教わる", "教える"),
    ("捕まる", "捕まえる"), ("挟まる", "挟む"), ("刺さる", "刺す"),
    ("引っ掛かる", "引っ掛ける"), ("ぶら下がる", "ぶら下げる"),
    ("転ぶ", "転ばす"), ("削れる", "削る"), ("剥げる", "剥ぐ"),
    ("剥がれる", "剥がす"), ("裂ける", "裂く"), ("破れる", "破る"),
    ("染まる", "染める"), ("曇る", "曇らせる"), ("晴れる", "晴らす"),
    ("明ける", "明かす"), ("暮れる", "暮らす"), ("滅びる", "滅ぼす"),
    ("和らぐ", "和らげる"), ("まとまる", "まとめる"), ("合わさる", "合わせる"),
    ("連なる", "連ねる"), ("交わる", "交える"), ("隔たる", "隔てる"),
    ("逸れる", "逸らす"), ("宿る", "宿す"), ("潜む", "潜める"),
    ("費える", "費やす"), ("省ける", "省く"), ("途切れる", "途切れさせる"),
    ("染みる", "染み込ませる"), ("蘇る", "蘇らせる"), ("萎む", "萎める"),
    ("縮まる", "縮める"), ("狭まる", "狭める"), ("薄れる", "薄める"),
    ("緩まる", "緩める"), ("静まる", "静める"), ("収まる", "収める"),
    ("捕らわれる", "捕らえる"), ("砕ける", "砕く"), ("千切れる", "千切る"),
    ("捩れる", "捩る"), ("歪む", "歪める"), ("凹む", "凹ませる"),
    ("膨らむ", "膨らませる"), ("綻びる", "綻ばせる"), ("萎える", "萎えさせる"),
    ("塞がる", "塞ぐ"), ("繋がる", "繋げる"), ("絡まる", "絡める"),
    ("巻き込まれる", "巻き込む"), ("覆われる", "覆う"), ("隔たる", "隔てる"),
    ("沿う", "沿わせる"), ("伴う", "伴わせる"), ("備わる", "備える"),
    ("授かる", "授ける"), ("伝わる", "伝える"), ("加わる", "加える"),
    ("携わる", "携える"), ("賜る", "賜う"), ("劣る", "劣らせる"),
]

# --- Compound verb suffixes & productive affixes ---
COMPOUND_VERB_SUFFIXES: list[tuple[str, str]] = [
    ("込む", "「〜込む」表示「向内深入 / 装入 / 进入某种持续状态」。"),
    ("出す", "「〜出す」表示「向外移出 / 突然开始某动作 / 产生结果」。"),
    ("切る", "「〜切る」表示「彻底完成 / 达到极限 / 毫不犹豫」。"),
    ("抜く", "「〜抜く」表示「穿透 / 坚持到底 / 做到极致」。"),
    ("かける", "「〜かける」表示「动作刚起头或做到一半 / 朝向对方施加」。"),
    ("直す", "「〜直す」表示「重新再做一遍 / 纠正改善」。"),
    ("合う", "「〜合う」表示「双方互相…… / 共同配合」。"),
    ("上げる", "「〜上げる」表示「向上抬升 / 彻底完成一项成果」。"),
    ("上がる", "「〜上がる」表示「向上升起 / 彻底达到某种完成状态」。"),
    ("下げる", "「〜下げる」表示「向下压低 / 削减调低」。"),
    ("下がる", "「〜下がる」表示「向下降落 / 退后」。"),
    ("過ぎる", "「〜過ぎる」表示「过度、超出恰当限度」。"),
    ("続ける", "「〜続ける」表示「不间断地持续做某事」。"),
    ("始める", "「〜始める」表示「开始进入某动作」。"),
    ("終わる", "「〜終わる」表示「完成、结束某动作」。"),
    ("忘れる", "「〜忘れる」表示「忘记做某动作」。"),
    ("損ねる", "「〜損ねる」表示「差点…… / 没能顺利做成」。"),
    ("損なう", "「〜損なう」表示「未能达成 / 损害原有状态」。"),
    ("返す", "「〜返す」表示「反复再做 / 反击回敬 / 恢复原位」。"),
    ("回る", "「〜回る」表示「四处奔走 / 全面周转」。"),
    ("取る", "「〜取る」表示「获取、领会、夺取或彻底去除」。"),
    ("払う", "「〜払う」表示「彻底扫清 / 一次性付清」。"),
    ("渡す", "「〜渡す」表示「移交对方 / 横跨覆盖」。"),
    ("詰める", "「〜詰める」表示「紧塞 / 逼近追究 / 持续聚焦」。"),
    ("落とす", "「〜落とす」表示「使落下 / 遗漏忽略 / 击落」。"),
    ("残す", "「〜残す」表示「留存下来 / 遗留未尽」。"),
    ("通す", "「〜通す」表示「自始至终贯彻到底 / 穿透」。"),
    ("立てる", "「〜立てる」表示「劲头十足地强调 / 使立起」。"),
    ("飛ばす", "「〜飛ばす」表示「猛力击飞 / 跳过忽略 / 痛快发泄」。"),
    ("散らす", "「〜散らす」表示「弄得四散 / 毫无顾忌地乱发泄」。"),
    ("潰す", "「〜潰す」表示「压垮摧毁 / 彻底耗尽」。"),
    ("分ける", "「〜分ける」表示「区分开来 / 根据场合分别运用」。"),
    ("付く", "「〜付く」表示「附着固定 / 趋近达到某种状态」。"),
    ("付ける", "「〜付ける」表示「附着上去 / 习惯成自然 / 强加给对方」。"),
    ("換える", "「〜換える」表示「替换更新 / 转换方向或方式」。"),
    ("替える", "「〜替える」表示「更换替代为新的对象」。"),
    ("変える", "「〜変える」表示「彻底改变原有形态或性质」。"),
    ("合わせる", "「〜合わせる」表示「合并凑齐 / 核对匹配」。"),
    ("寄せる", "「〜寄せる」表示「拉近靠拢 / 汇聚一处」。"),
]

PREFIX_RULES: list[tuple[str, str]] = [
    ("不", "否定接头词「不〜」：表示「不…… / 缺乏…… / 不良状态」（多接汉语音读词）。"),
    ("無", "否定接头词「無〜」：表示「完全没有…… / 零……」。"),
    ("非", "否定接头词「非〜」：表示「非…… / 违背常理或不属于该类别」。"),
    ("未", "接头词「未〜」：表示「尚未…… / 还没有达到」。"),
    ("反", "接头词「反〜」：表示「反对…… / 相反方向」。"),
    ("再", "接头词「再〜」：表示「再次、重新……」。"),
    ("過", "接头词「過〜」：表示「过度、超出标准」。"),
    ("超", "接头词「超〜」：表示「超越、极其」。"),
    ("多", "接头词「多〜」：表示「数量多、多方面」。"),
    ("低", "接头词「低〜」：表示「偏低、低水平」。"),
    ("高", "接头词「高〜」：表示「偏高、高规格」。"),
    ("新", "接头词「新〜」：表示「全新的、新近的」。"),
    ("最", "接头词「最〜」：表示「最高级、极致」。"),
    ("諸", "书面接头词「諸〜（しょ）」：表示「各种、诸多」（N1/N2 书面语高频）。"),
    ("悪", "接头词「悪〜」：表示「恶劣、不良」。"),
]

SUFFIX_RULES: list[tuple[str, str]] = [
    ("的", "接尾词「〜的」：将名词转为形容动词，表示「具有……性质/风格的」。"),
    ("性", "接尾词「〜性」：表示「某种属性、倾向或可能性」。"),
    ("化", "接尾词「〜化」：表示「转变为……状态 / ……化」（常可接 する 变动词）。"),
    ("感", "接尾词「〜感」：表示「某种主观感受或氛围」。"),
    ("観", "接尾词「〜観」：表示「对事物的整体看法、观念」。"),
    ("力", "接尾词「〜力」：表示「某种能力、效能或驱动力」。"),
    ("率", "接尾词「〜率」：表示「比率、百分比」。"),
    ("費", "接尾词「〜費」：表示「用于某项开支的费用」。"),
    ("料", "接尾词「〜料」：表示「服务费/手续费/原料」。"),
    ("気味", "接尾词「〜気味（ぎみ）」：表示「略带一点……倾向（多用于不太好的状态）」。"),
    ("がち", "接尾词「〜がち」：表示「动不动就…… / 容易陷入某种消极倾向」。"),
    ("っぽい", "接尾词「〜っぽい」：口语接尾，表示「像……似的 / 带有……气味或倾向」。"),
    ("らしい", "接尾词「〜らしい」：表示「有……的风范 / 典型的……样子」。"),
    ("だらけ", "接尾词「〜だらけ」：表示「满是…… / 到处都是（多指污渍、伤痕等负面事物）」。"),
    ("まみれ", "接尾词「〜まみれ」：表示「沾满、浑身都是（汗、泥、血等）」。"),
    ("ぶり", "接尾词「〜ぶり」：表示「做某事的样子、风度 / 隔了多久」。"),
    ("向け", "接尾词「〜向け」：表示「专门面向某群体设计的」。"),
    ("向き", "接尾词「〜向き」：表示「客观上适合某类人或用途」。"),
    ("難い", "接尾词「〜難い（がたい）」：书面表达，表示「心理或客观上极难……」。"),
    ("易い", "接尾词「〜易い（やすい）」：表示「容易…… / 倾向于……」。"),
    ("にくい", "接尾词「〜にくい」：表示「不好…… / 做起来费劲」。"),
    ("めく", "接尾词「〜めく」：书面语，表示「流露出……的气息/模样」（如 春めく）。"),
    ("じみる", "接尾词「〜じみる」：表示「沾染上……的味道/派头」（如 子供じみる）。"),
    ("臭い", "接尾词「〜臭い（くさい）」：表示「带有……的酸腐气/嫌疑」（如 嘘くさい）。"),
]


def is_kanji(ch: str) -> bool:
    cp = ord(ch)
    return (0x4E00 <= cp <= 0x9FFF) or (0x3400 <= cp <= 0x4DBF) or ch == "々"


def extract_kanji_chars(word: str) -> list[str]:
    seen: list[str] = []
    for ch in word:
        if is_kanji(ch) and ch != "々" and ch not in seen:
            seen.append(ch)
    return seen


def normalize_kana(text: str) -> str:
    """Convert katakana to hiragana for accent/homophone lookup."""
    out = []
    for ch in text:
        cp = ord(ch)
        if 0x30A1 <= cp <= 0x30F6:
            out.append(chr(cp - 0x60))
        else:
            out.append(ch)
    return "".join(out)


def strip_tone(pinyin: str) -> str:
    nfd = unicodedata.normalize("NFD", pinyin.lower())
    return "".join(c for c in nfd if unicodedata.category(c) != "Mn")


def compute_phonetic_hint(pinyin: str | None, readings_on: list[str]) -> str | None:
    if not pinyin or not readings_on:
        return None
    py_plain = strip_tone(pinyin.split(",")[0].strip())
    if not py_plain:
        return None
    on_hira = [normalize_kana(r.replace("-", "").replace(".", "")) for r in readings_on if r]
    if not on_hira:
        return None

    # Rule 1: Mandarin -ng -> Japanese long vowel (おう / えい / ょう / ゅう / う)
    if py_plain.endswith("ng"):
        for r in on_hira:
            if r.endswith(("おう", "えい", "ょう", "ゅう", "こう", "そう", "とう", "のう", "ほう", "もう", "ろう", "ごう", "ぞう", "どう", "ぼう", "けい", "せい", "てい", "ねい", "へい", "めい", "れい", "げい", "ぜい", "でい", "べい", "きゅう", "しゅう", "ちゅう", "にゅう", "ひゅう", "みゅう", "りゅう", "ぎゅう", "じゅう", "びゅう", "くう", "すう", "つう", "ふう", "ゆう", "ぐう", "ずう")):
                return f"后鼻音 {pinyin.split(',')[0]} (-ng) → 音读长音「{r}」"
    # Rule 2: Mandarin -n -> Japanese ん
    if py_plain.endswith("n") and not py_plain.endswith("ng"):
        for r in on_hira:
            if r.endswith("ん"):
                return f"前鼻音 {pinyin.split(',')[0]} (-n) → 音读拨音「{r}」"
    # Rule 3: Ancient entering tone (入声) -> く/き/つ/ち
    for r in on_hira:
        if len(r) >= 2 and r[-1] in ("く", "き", "つ", "ち") and not py_plain.endswith(("n", "ng")):
            return f"古汉语入声 ({pinyin.split(',')[0]}) → 音读保留「{r[-1]}」尾「{r}」"
    # Rule 4: Mandarin -i / -ai / -ei -> Japanese い
    if py_plain.endswith(("ai", "ei")):
        for r in on_hira:
            if r.endswith("い") and len(r) >= 2:
                return f"汉语复韵母 {pinyin.split(',')[0]} → 音读「{r}」"
    return None


def detect_onomatopoeia_hint(word: str, reading: str, is_onmim: bool) -> dict[str, str] | None:
    hira = normalize_kana(reading)
    # ABAB reduplication (4 chars: ab + ab)
    if len(hira) == 4 and hira[:2] == hira[2:]:
        voiced = any(c in "がぎぐげござじずぜぞだぢづでどばびぶべぼ" for c in hira[:2])
        semi = any(c in "ぱぴぷぺぽ" for c in hira[:2])
        if voiced:
            tone = "浊音开头常带「厚重、剧烈、粗糙或沉闷」的听觉质感"
        elif semi:
            tone = "半浊音（p行）常带「轻快弹跳、清脆利落」的质感"
        else:
            tone = "清音开头常带「轻盈、顺滑、温和」的质感"
        return {
            "affix": f"ABAB 叠词（{hira}）",
            "kind": "onomatopoeia",
            "hint": f"拟声拟态叠词表持续或反复；{tone}。",
        }
    # AっBり pattern
    if (is_onmim or word == reading) and len(hira) == 4 and hira[1] == "っ" and hira[3] == "り":
        return {
            "affix": "AっBり 拟态词",
            "kind": "onomatopoeia",
            "hint": "促音「っ」+「り」结尾的拟态词，常表「干脆彻底、状态饱满稳定或动作利落收尾」。",
        }
    # AんBり pattern
    if (is_onmim or word == reading) and len(hira) == 4 and hira[1] == "ん" and hira[3] == "り":
        return {
            "affix": "AんBり 拟态词",
            "kind": "onomatopoeia",
            "hint": "拨音「ん」+「り」结尾的拟态词，常带「柔和舒缓、悠然弥漫」的绵长余韵。",
        }
    if is_onmim:
        return {
            "affix": "拟声·拟态词",
            "kind": "onomatopoeia",
            "hint": "日语拟声拟态词重在声音质感：清音轻快、浊音厚重、促音「っ」强调瞬间停顿、拨音「ん」强调余韵。",
        }
    return None


def detect_affix_hint(word: str, reading: str, raw_pos: set[str], is_onmim: bool) -> dict[str, str] | None:
    # 1. Onomatopoeia first if tagged on-mim or clear ABAB kana-only adverb
    if is_onmim or (not extract_kanji_chars(word) and ("adv" in raw_pos or "adv-to" in raw_pos)):
        ono = detect_onomatopoeia_hint(word, reading, is_onmim)
        if ono:
            return ono

    # 2. Compound verbs (only for verbs of length >= 3)
    is_verb = any(p.startswith("v") for p in raw_pos)
    if is_verb and len(word) >= 3:
        for suf, hint in COMPOUND_VERB_SUFFIXES:
            if word.endswith(suf) and len(word) > len(suf):
                return {"affix": f"〜{suf}", "kind": "compound_verb", "hint": hint}

    # 3. Productive suffixes (length >= 3 for 1-char suffix, or >= len+1 for multi-char)
    for suf, hint in SUFFIX_RULES:
        min_len = 3 if len(suf) == 1 else len(suf) + 1
        if word.endswith(suf) and len(word) >= min_len:
            return {"affix": f"〜{suf}", "kind": "suffix", "hint": hint}

    # 4. Productive prefixes (3+ kanji/char compound words)
    if len(word) >= 3:
        for pref, hint in PREFIX_RULES:
            if word.startswith(pref):
                return {"affix": f"{pref}〜", "kind": "prefix", "hint": hint}

    return None


def load_accents(path: Path) -> dict[tuple[str, str], list[int]]:
    """Map (word, reading) and ('', reading) -> pitch accent numbers."""
    accents: dict[tuple[str, str], list[int]] = {}
    reading_fallback: dict[str, list[int]] = {}
    if not path.exists():
        return accents
    with path.open(encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) < 3:
                continue
            surface, reading, raw_nums = parts[0].strip(), parts[1].strip(), parts[2].strip()
            nums: list[int] = []
            for tok in raw_nums.split(","):
                m = re.search(r"(\d+)", tok)
                if m:
                    n = int(m.group(1))
                    if n not in nums:
                        nums.append(n)
            if not nums:
                continue
            hira = normalize_kana(reading)
            accents[(surface, hira)] = nums
            if not surface and hira not in reading_fallback:
                reading_fallback[hira] = nums
            elif hira not in reading_fallback:
                reading_fallback[hira] = nums
    for r, nums in reading_fallback.items():
        accents.setdefault(("", r), nums)
    return accents


def load_pinyin(path: Path) -> dict[str, str]:
    table: dict[str, str] = {}
    if not path.exists():
        return table
    with path.open(encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            # Format: U+4E00: yī  # 一
            m = re.match(r"U\+([0-9A-Fa-f]+):\s*([^#\s]+)", line)
            if m:
                ch = chr(int(m.group(1), 16))
                table[ch] = m.group(2).strip()
    return table


def format_pos_tags(raw_pos: list[str]) -> list[str]:
    result: list[str] = []
    has_vi = "vi" in raw_pos
    has_vt = "vt" in raw_pos
    has_v5 = any(p.startswith("v5") for p in raw_pos)
    has_v1 = any(p.startswith("v1") for p in raw_pos)
    has_vs = any(p.startswith("vs") for p in raw_pos)

    if has_vi and has_vt:
        vt_tag = "自他"
    elif has_vi:
        vt_tag = "自动"
    elif has_vt:
        vt_tag = "他动"
    else:
        vt_tag = ""

    if vt_tag:
        if has_v1:
            result.append(f"{vt_tag}·一段")
        elif has_v5:
            result.append(f"{vt_tag}·五段")
        elif has_vs:
            result.append(f"{vt_tag}·サ变")
        else:
            result.append(vt_tag)
    else:
        if has_v1:
            result.append("一段")
        elif has_v5:
            result.append("五段")
        elif has_vs and "n" not in raw_pos:
            result.append("サ变")

    for p in raw_pos:
        if p in ("vi", "vt", "v1", "v1-s", "vs", "vs-i", "vs-s") or p.startswith("v5"):
            continue
        label = POS_MAP.get(p)
        if label and label not in result:
            result.append(label)

    if has_vs and "名" in result and not vt_tag:
        result = ["名·サ变" if x == "名" else x for x in result]

    return result[:3] if result else ["词"]


def choose_primary_forms(item: dict[str, Any]) -> tuple[str, list[str], str, bool]:
    """Select primary written word, alternate forms, primary reading, and jukujikun flag."""
    kanjis = item.get("kanji", [])
    kanas = item.get("kana", [])

    # Check if usually written in kana ("uk") across first sense
    senses_en = item.get("senses_en", [])
    is_uk = bool(senses_en and "uk" in senses_en[0].get("misc", []))

    # Primary reading
    common_kanas = [k for k in kanas if k.get("common")]
    primary_kana_obj = common_kanas[0] if common_kanas else (kanas[0] if kanas else {"text": "", "tags": []})
    reading = primary_kana_obj.get("text", "")

    # Filter out search-only kanji (sK) and outdated (oK)
    usable_kanjis = [
        k for k in kanjis
        if "sK" not in k.get("tags", []) and "oK" not in k.get("tags", [])
    ]
    if not usable_kanjis:
        usable_kanjis = [k for k in kanjis if "sK" not in k.get("tags", [])]

    common_kanjis = [k for k in usable_kanjis if k.get("common")]

    if usable_kanjis:
        primary_kanji_obj = common_kanjis[0] if common_kanjis else usable_kanjis[0]
        primary_word = primary_kanji_obj.get("text", reading)
        alt_words = [
            k["text"] for k in usable_kanjis
            if k["text"] != primary_word
        ][:2]
        # For uk words with rare kanji (rK), prefer kana as display word and kanji as alt
        if is_uk and "rK" in primary_kanji_obj.get("tags", []) and not primary_kanji_obj.get("common"):
            alt_words = [primary_word] + alt_words[:1]
            primary_word = reading
    else:
        primary_word = reading
        alt_words = []

    # Check jukujikun / gikun / ateji
    k_tags = set()
    for k in kanjis:
        if k.get("text") == primary_word:
            k_tags.update(k.get("tags", []))
    r_tags = set(primary_kana_obj.get("tags", []))
    is_jukujikun = (
        primary_word in JUKUJIKUN_WORDS
        or "gikun" in r_tags
        or "ateji" in k_tags
    )
    return primary_word, alt_words, reading, is_jukujikun


def pick_examples(examples: list[dict[str, Any]], target_word: str) -> list[dict[str, Any]]:
    """Prioritize Tatoeba bilingual examples, then cleanest concise level-matched bilingual examples."""
    if not examples:
        return []
    tatoeba = [e for e in examples if e.get("source") == "tatoeba" and e.get("jp")]
    others = [e for e in examples if e.get("source") != "tatoeba" and e.get("jp")]

    # Prefer sentences containing target word and reasonable length (10..48 chars)
    def score(e: dict[str, Any]) -> tuple[int, int, int]:
        jp = e.get("jp", "")
        has_zh = 1 if e.get("zh") else 0
        has_word = 1 if target_word and target_word in jp else 0
        dist_ideal = abs(len(jp) - 22)
        return (-has_zh, -has_word, dist_ideal)

    tatoeba.sort(key=score)
    others.sort(key=score)

    picked: list[dict[str, Any]] = []
    seen_jp: set[str] = set()

    for pool, src_code in ((tatoeba, "t"), (others, "c")):
        for e in pool:
            jp = e.get("jp", "").strip()
            zh = (e.get("zh") or "").strip()
            if not jp or jp in seen_jp:
                continue
            seen_jp.add(jp)
            ex_obj: dict[str, Any] = {"ja": jp, "src": src_code if zh else "m"}
            if zh:
                ex_obj["zh"] = zh
            picked.append(ex_obj)
            if len(picked) >= 2:
                return picked
    return picked


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    print("Loading Kanjium pitch accents...")
    accents = load_accents(RAW_DIR / "accents.txt")
    print(f"  loaded {len(accents):,} accent keys")

    print("Loading Pinyin table...")
    pinyin_map = load_pinyin(RAW_DIR / "pinyin.txt")
    print(f"  loaded {len(pinyin_map):,} pinyin entries")

    print("Loading KANJIDIC (kanji-all.json)...")
    with (RAW_DIR / "kanji-all.json").open(encoding="utf-8") as f:
        kanji_raw: dict[str, Any] = json.load(f)
    print(f"  loaded {len(kanji_raw):,} kanji entries")

    all_entries: list[dict[str, Any]] = []
    by_level: dict[str, list[dict[str, Any]]] = {lvl: [] for lvl in LEVELS}
    used_kanji: set[str] = set()

    for lvl in LEVELS:
        src_path = RAW_DIR / f"jmdict-cn-{lvl}.json"
        with src_path.open(encoding="utf-8") as f:
            raw_items = json.load(f)

        seen_pairs: set[tuple[str, str]] = set()
        for idx, item in enumerate(raw_items):
            word, alt_words, reading, is_jukujikun = choose_primary_forms(item)
            if not word or not reading:
                continue
            dedup_key = (word, reading)
            if dedup_key in seen_pairs:
                continue
            seen_pairs.add(dedup_key)

            senses_en = item.get("senses_en", [])
            senses_zh = item.get("senses_zh", [])

            raw_pos_all: list[str] = []
            raw_misc_all: set[str] = set()
            for s in senses_en:
                for p in s.get("pos", []):
                    if p not in raw_pos_all:
                        raw_pos_all.append(p)
                raw_misc_all.update(s.get("misc", []))

            pos_labels = format_pos_tags(raw_pos_all)

            # Build concise Chinese senses
            compact_senses: list[dict[str, Any]] = []
            valid_senses_zh = [sz for sz in senses_zh if isinstance(sz, dict)]
            for s_idx, sz in enumerate(valid_senses_zh):
                glosses = [g.strip() for g in (sz.get("glosses") or []) if isinstance(g, str) and g.strip()]
                if not glosses:
                    continue
                ctx = (sz.get("context") or "").strip() if isinstance(sz.get("context"), str) else ""
                zh_line = "；".join(glosses[:4])
                if ctx:
                    zh_line = f"（{ctx}）{zh_line}"
                s_pos = []
                if s_idx < len(senses_en) and isinstance(senses_en[s_idx], dict):
                    s_pos = format_pos_tags(senses_en[s_idx].get("pos", []))
                sense_obj: dict[str, Any] = {"zh": zh_line}
                if s_pos:
                    sense_obj["pos"] = s_pos
                compact_senses.append(sense_obj)

            if not compact_senses:
                continue

            # Primary crisp meaning (first sense glosses without verbose parentheses if clean, else first 2 senses)
            primary_glosses = [
                g.strip()
                for g in (valid_senses_zh[0].get("glosses") or [])[:3]
                if isinstance(g, str) and g.strip()
            ]
            primary_meaning = "；".join(primary_glosses)
            if len(valid_senses_zh) > 1 and len(primary_meaning) < 16:
                second_glosses = [
                    g.strip()
                    for g in (valid_senses_zh[1].get("glosses") or [])[:2]
                    if isinstance(g, str) and g.strip()
                ]
                if second_glosses:
                    primary_meaning += " ／ " + "；".join(second_glosses)

            # Pitch accent lookup
            hira = normalize_kana(reading)
            pitch = (
                accents.get((word, hira))
                or accents.get((hira, hira))
                or accents.get(("", hira))
            )

            # Examples
            examples = pick_examples(item.get("examples", []), word)

            # Transitivity
            has_vi = "vi" in raw_pos_all
            has_vt = "vt" in raw_pos_all
            transitivity = None
            if has_vi and not has_vt:
                transitivity = "vi"
            elif has_vt and not has_vi:
                transitivity = "vt"

            # False friend
            ff = None
            if word in FALSE_FRIENDS:
                ja_m, cn_t, tip = FALSE_FRIENDS[word]
                ff = {"jaMeaning": ja_m, "cnTrap": cn_t, "tip": tip}

            # Affix / compound verb / onomatopoeia
            is_onmim = "on-mim" in raw_misc_all
            affix = detect_affix_hint(word, reading, set(raw_pos_all), is_onmim)

            # Kanji characters
            k_chars = extract_kanji_chars(word)
            used_kanji.update(k_chars)

            entry: dict[str, Any] = {
                "id": str(item.get("id") or f"{lvl.lower()}-{idx+1}"),
                "level": lvl,
                "word": word,
                "reading": reading,
                "pos": pos_labels,
                "meaning": primary_meaning,
                "freq": idx + 1,
            }
            if alt_words:
                entry["altWords"] = alt_words
            if pitch:
                entry["pitch"] = pitch[:2]
            if len(compact_senses) > 1 or (compact_senses and "（" in compact_senses[0]["zh"]):
                entry["senses"] = compact_senses[:4]
            if examples:
                entry["examples"] = examples
            if is_jukujikun:
                entry["jukujikun"] = True
            if transitivity:
                entry["transitivity"] = transitivity
            if ff:
                entry["falseFriend"] = ff
            if affix:
                entry["affix"] = affix
            if k_chars:
                entry["kanjiChars"] = k_chars

            all_entries.append(entry)
            by_level[lvl].append(entry)

    # --- Wire up 自他动词配对 across all 7,183 entries ---
    # Match primarily by canonical headword to avoid altWord collisions (e.g. 開ける alt 明ける vs 明かす)
    word_lookup: dict[str, dict[str, Any]] = {}
    for e in all_entries:
        word_lookup.setdefault(e["word"], e)

    # 1. Canonical pairs first
    paired_ids: set[str] = set()
    for vi_w, vt_w in CANONICAL_VI_VT_PAIRS:
        vi_e = word_lookup.get(vi_w)
        vt_e = word_lookup.get(vt_w)
        if (
            vi_e
            and vt_e
            and vi_e["id"] != vt_e["id"]
            and vi_e["id"] not in paired_ids
            and vt_e["id"] not in paired_ids
        ):
            vi_e["transitivity"] = "vi"
            vt_e["transitivity"] = "vt"
            vi_e["pair"] = {
                "id": vt_e["id"],
                "word": vt_e["word"],
                "reading": vt_e["reading"],
                "role": "vt",
                "meaning": vt_e["meaning"],
            }
            vt_e["pair"] = {
                "id": vi_e["id"],
                "word": vi_e["word"],
                "reading": vi_e["reading"],
                "role": "vi",
                "meaning": vi_e["meaning"],
            }
            paired_ids.add(vi_e["id"])
            paired_ids.add(vt_e["id"])

    # 2. Algorithmic safe pairing for remaining vi/vt sharing exact kanji stem (e.g., まる/める, わる/える)
    stem_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in all_entries:
        if e["id"] in paired_ids:
            continue
        if e.get("transitivity") not in ("vi", "vt"):
            continue
        w = e["word"]
        # Leading kanji prefix + okurigana
        m = re.match(r"^([\u4e00-\u9fff]+)([\u3040-\u309f]+)$", w)
        if m:
            stem_groups[m.group(1)].append(e)

    for stem, group in stem_groups.items():
        vis = [g for g in group if g.get("transitivity") == "vi"]
        vts = [g for g in group if g.get("transitivity") == "vt"]
        if len(vis) == 1 and len(vts) == 1:
            vi_e, vt_e = vis[0], vts[0]
            if vi_e["id"] != vt_e["id"]:
                vi_e["pair"] = {
                    "id": vt_e["id"],
                    "word": vt_e["word"],
                    "reading": vt_e["reading"],
                    "role": "vt",
                    "meaning": vt_e["meaning"],
                }
                vt_e["pair"] = {
                    "id": vi_e["id"],
                    "word": vi_e["word"],
                    "reading": vi_e["reading"],
                    "role": "vi",
                    "meaning": vi_e["meaning"],
                }

    # --- Build compact kanji.json for all Kanji appearing in N5-N1 ---
    kanji_out: dict[str, dict[str, Any]] = {}
    for ch in sorted(used_kanji):
        kd = kanji_raw.get(ch)
        if not kd:
            continue
        on_list = [r for r in kd.get("readings_on", []) if r][:4]
        kun_list = [r for r in kd.get("readings_kun", []) if r][:4]
        py = pinyin_map.get(ch)
        ph_hint = compute_phonetic_hint(py, on_list)
        meanings = kd.get("meanings", [])[:3]
        info: dict[str, Any] = {
            "char": ch,
            "on": on_list,
            "kun": kun_list,
            "meaning": ", ".join(meanings),
        }
        if py:
            info["pinyin"] = py.split(",")[0]
        if kd.get("strokes"):
            info["strokes"] = kd["strokes"]
        if kd.get("jlpt_new"):
            info["jlpt"] = kd["jlpt_new"]
        if ph_hint:
            info["phoneticHint"] = ph_hint
        kanji_out[ch] = info

    # --- Write sharded JSON files ---
    for lvl in LEVELS:
        out_path = OUT_DIR / f"{lvl.lower()}.json"
        with out_path.open("w", encoding="utf-8") as f:
            json.dump(by_level[lvl], f, ensure_ascii=False, separators=(",", ":"))

    with (OUT_DIR / "kanji.json").open("w", encoding="utf-8") as f:
        json.dump(kanji_out, f, ensure_ascii=False, separators=(",", ":"))

    meta = {
        "version": "1.0.0",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalWords": len(all_entries),
        "counts": {lvl: len(by_level[lvl]) for lvl in LEVELS},
        "stats": {
            "withPitch": sum(1 for e in all_entries if e.get("pitch")),
            "withBilingualExample": sum(
                1 for e in all_entries if any(ex.get("zh") for ex in e.get("examples", []))
            ),
            "withAnyExample": sum(1 for e in all_entries if e.get("examples")),
            "withFalseFriend": sum(1 for e in all_entries if e.get("falseFriend")),
            "withPair": sum(1 for e in all_entries if e.get("pair")),
            "withAffix": sum(1 for e in all_entries if e.get("affix")),
            "withJukujikun": sum(1 for e in all_entries if e.get("jukujikun")),
            "kanjiIndexed": len(kanji_out),
            "kanjiWithPhoneticHint": sum(1 for k in kanji_out.values() if k.get("phoneticHint")),
        },
    }
    with (OUT_DIR / "meta.json").open("w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

    print("\n=== BUILD COMPLETE ===")
    print(json.dumps(meta, ensure_ascii=False, indent=2))
    for p in sorted(OUT_DIR.glob("*.json")):
        print(f"  {p.name:12s} {p.stat().st_size / 1024:7.1f} KB")


if __name__ == "__main__":
    main()
