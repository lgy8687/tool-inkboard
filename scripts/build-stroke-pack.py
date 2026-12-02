#!/usr/bin/env python3
"""把 vendored Lucide 轮廓转成墨板的描边路径。

只收录能在白板上认出来的日常图形，跳过 git、菜单、代码这类界面符号。
运行：python3 scripts/build-stroke-pack.py
"""

from __future__ import annotations

import json
import re
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ICON_SRC = Path("/tmp/lucide/package/icons")
VENDOR_ICONS = ROOT / "vendor" / "lucide" / "icons"
VENDOR_LICENSE_SRC = Path("/tmp/lucide/package/LICENSE")
VENDOR_LICENSE = ROOT / "vendor" / "lucide" / "LICENSE"
OUT = ROOT / "src" / "assets" / "strokes.ts"
LIBRARY = ROOT / "src" / "assets" / "library.ts"

NS = "{http://www.w3.org/2000/svg}"
PAD = 8.0
VB = 100.0

# (lucide 文件名, 中文名, 分类, 别名, 可选 kind)
# 别名给搜索和本地挂载用。中文名本身也会参与匹配。
PACK: list[tuple] = [
    # 人物与家庭
    ("baby", "婴儿", "人物与家庭", ["宝宝", "婴幼儿", "baby"]),
    ("person-standing", "站立的人", "人物与家庭", ["站着", "直立", "standing"]),
    ("person-walking", "走路的人", "人物与家庭", ["行人", "散步", "walking"]),
    ("person-running", "奔跑的人", "人物与家庭", ["跑步", "奔跑", "running"]),
    ("person-sitting", "坐着的人", "人物与家庭", ["坐姿", "落座", "sitting"]),
    ("person-swimming", "游泳的人", "人物与家庭", ["游泳", "泳者", "swimming"]),
    ("accessibility", "无障碍", "人物与家庭", ["辅助通行", "无障碍通道", "accessibility"]),
    ("person-wheelchair", "轮椅", "人物与家庭", ["轮椅出行", "wheelchair"]),
    ("handshake", "握手", "人物与家庭", ["合作", "见面", "handshake"]),
    ("heart-handshake", "携手", "人物与家庭", ["并肩", "齐心", "together"]),
    ("users", "几个人", "人物与家庭", ["同事", "伙伴", "users"]),
    ("user-round", "头像", "人物与家庭", ["用户头像", "profile"]),
    ("footprints", "脚印", "人物与家庭", ["足迹", "footprints"]),
    ("hand", "手", "人物与家庭", ["手掌", "挥手", "hand"]),
    ("hand-heart", "比心", "人物与家庭", ["手心", "hand heart"]),
    ("shirt", "上衣", "人物与家庭", ["衬衫", "衣服", "shirt"]),
    ("crown", "皇冠", "人物与家庭", ["王冠", "crown"]),
    ("watch", "手表", "人物与家庭", ["腕表", "watch"]),
    ("luggage", "行李箱", "人物与家庭", ["行李", "拉杆箱", "luggage"]),
    # 表情
    ("smile", "微笑", "表情", ["笑脸", "开心脸", "smile"]),
    ("smile-plus", "笑得更开", "表情", ["大笑脸", "smile plus"]),
    ("laugh", "大笑", "表情", ["哈哈", "laugh"]),
    ("meh", "平淡", "表情", ["无语", "一般般", "meh"]),
    ("frown", "皱眉", "表情", ["不高兴", "愁眉", "frown"]),
    ("angry", "生气", "表情", ["愤怒", "angry"]),
    ("annoyed", "不耐烦", "表情", ["烦躁", "annoyed"]),
    ("heart-crack", "心碎", "表情", ["伤心", "破裂的心", "heartbreak"]),
    ("thumbs-up", "点赞", "表情", ["竖起大拇指", "好评", "thumbs up"]),
    ("thumbs-down", "点踩", "表情", ["大拇指朝下", "差评", "thumbs down"]),
    ("party-popper", "庆祝", "表情", ["拉炮", "派对", "party"]),
    ("hand-fist", "握拳", "表情", ["拳头", "加油握拳", "fist"]),
    # 工作
    ("briefcase", "公文包", "工作", ["手提包公事", "上班包", "briefcase"]),
    ("hard-hat", "安全帽", "工作", ["工地帽", "helmet"]),
    ("construction", "施工", "工作", ["工地", "施工牌", "construction"]),
    ("cone", "雪糕筒", "工作", ["隔离墩", "traffic cone"]),
    ("hammer", "锤子", "工作", ["钉锤", "hammer"]),
    ("wrench", "扳手", "工作", ["活口扳手", "wrench"]),
    ("screwdriver", "螺丝刀", "工作", ["起子", "screwdriver"]),
    ("paintbrush", "画笔", "工作", ["刷子", "paintbrush"]),
    ("palette", "调色板", "工作", ["颜料板", "palette"]),
    ("clipboard-list", "工作单", "工作", ["任务单", "checklist"]),
    ("presentation", "演示板", "工作", ["汇报", "投影板", "presentation"]),
    ("anvil", "铁砧", "工作", ["打铁", "anvil"]),
    ("drill", "电钻", "工作", ["钻孔", "drill"]),
    ("axe", "斧头", "工作", ["砍柴斧", "axe"]),
    ("shovel", "铲子", "工作", ["铁锹", "shovel"]),
    ("pickaxe", "镐", "工作", ["十字镐", "pickaxe"]),
    ("factory", "工厂", "工作", ["厂房", "厂子", "factory"]),
    # 金钱
    ("wallet", "钱包", "金钱", ["皮夹", "钱夹", "wallet"]),
    ("banknote", "钞票", "金钱", ["纸币", "现钞", "banknote"]),
    ("coins", "硬币堆", "金钱", ["一堆硬币", "coins"]),
    ("credit-card", "银行卡", "金钱", ["信用卡", "刷卡", "credit card"]),
    ("piggy-bank", "存钱罐", "金钱", ["储蓄罐", "piggy bank"]),
    ("receipt", "小票", "金钱", ["收据", "发票", "receipt"]),
    ("hand-coins", "递钱", "金钱", ["付钱", "给钱", "payment"]),
    ("circle-dollar-sign", "钱币符号", "金钱", ["美元符号", "dollar"]),
    ("badge-dollar-sign", "价钱牌", "金钱", ["标价", "price tag"]),
    ("percent", "百分号", "金钱", ["折扣", "百分比", "percent"]),
    ("landmark", "银行大楼", "金钱", ["银行", "bank"]),
    # 交通与汽车
    ("car-front", "车头", "交通与汽车", ["迎面轿车", "正面汽车", "car front"]),
    ("car-taxi-front", "出租车", "交通与汽车", ["的士", "计程车", "taxi"]),
    ("bus", "城市巴士", "交通与汽车", ["城里公交", "city bus"]),
    ("bike", "骑行", "交通与汽车", ["骑车的人", "cycling"]),
    ("motorbike", "摩托车", "交通与汽车", ["摩托", "motorbike"]),
    ("scooter", "滑板车", "交通与汽车", ["电瓶车", "scooter"]),
    ("truck", "货车", "交通与汽车", ["卡车", "truck"]),
    ("ambulance", "救护车", "交通与汽车", ["急救车", "ambulance"]),
    ("tractor", "拖拉机", "交通与汽车", ["农机", "tractor"]),
    ("caravan", "房车", "交通与汽车", ["旅居车", "caravan"]),
    ("forklift", "叉车", "交通与汽车", ["铲车", "forklift"]),
    ("train-front", "火车头", "交通与汽车", ["机车头", "locomotive"]),
    ("train-high-speed", "动车", "交通与汽车", ["高速列车", "bullet train"]),
    ("tram-front", "有轨电车", "交通与汽车", ["电车", "tram"]),
    ("plane", "客机", "交通与汽车", ["民航机", "airplane"]),
    ("plane-takeoff", "升空", "交通与汽车", ["离地起飞", "takeoff"]),
    ("sailboat", "扬帆", "交通与汽车", ["帆", "sailboat"]),
    ("ship", "大船", "交通与汽车", ["渡轮", "ship"]),
    ("helicopter", "直升机", "交通与汽车", ["直升飞机", "helicopter"]),
    ("fuel", "加油", "交通与汽车", ["油枪", "汽油", "fuel"]),
    ("traffic-cone", "路锥", "交通与汽车", ["锥桶", "cone marker"]),
    ("cable-car", "缆车", "交通与汽车", ["索道", "cable car"]),
    ("steering-wheel", "方向盘", "交通与汽车", ["握方向盘", "steering"]),
    ("anchor", "船锚", "交通与汽车", ["锚", "anchor"]),
    # 住宅
    ("house-heart", "温馨的家", "住宅", ["有爱的家", "home heart"]),
    ("sofa", "沙发", "住宅", ["长沙发", "sofa"]),
    ("armchair", "单人沙发", "住宅", ["扶手椅", "armchair"]),
    ("bed-double", "双人床", "住宅", ["大床", "double bed"]),
    ("lamp", "台灯", "住宅", ["灯", "lamp"]),
    ("lamp-desk", "桌灯", "住宅", ["阅读灯", "desk lamp"]),
    ("lamp-floor", "落地灯", "住宅", ["地灯", "floor lamp"]),
    ("bath", "浴缸", "住宅", ["洗澡", "bathtub"]),
    ("shower-head", "花洒", "住宅", ["淋浴", "shower"]),
    ("toilet", "马桶", "住宅", ["卫生间", "toilet"]),
    ("cooking-pot", "锅", "住宅", ["煮锅", "汤锅", "pot"]),
    ("refrigerator", "冰箱", "住宅", ["冰柜", "fridge"]),
    ("microwave", "微波炉", "住宅", ["微波", "microwave"]),
    ("washing-machine", "洗衣机", "住宅", ["洗衣", "washing machine"]),
    ("door-open", "开着的门", "住宅", ["敞开的门", "open door"]),
    ("door-closed", "关着的门", "住宅", ["合上的门", "closed door"]),
    ("fence", "篱笆", "住宅", ["栅栏", "fence"]),
    ("key-round", "圆头钥匙", "住宅", ["一把钥匙", "key"]),
    ("unlock", "打开的锁", "住宅", ["解锁", "unlock"]),
    # 饮食
    ("utensils", "刀叉", "饮食", ["餐具", "utensils"]),
    ("utensils-crossed", "交叉餐具", "饮食", ["用餐", "crossed utensils"]),
    ("chef-hat", "厨师帽", "饮食", ["厨师", "chef"]),
    ("coffee", "热饮", "饮食", ["咖啡杯", "coffee"]),
    ("cup-soda", "汽水", "饮食", ["饮料杯", "soda"]),
    ("wine", "红酒杯", "饮食", ["葡萄酒", "wine"]),
    ("beer", "啤酒", "饮食", ["啤酒杯", "beer"]),
    ("milk", "牛奶", "饮食", ["奶盒", "milk"]),
    ("egg", "鸡蛋", "饮食", ["蛋", "egg"]),
    ("egg-fried", "煎蛋", "饮食", ["荷包蛋", "fried egg"]),
    ("banana", "香蕉", "饮食", ["一根香蕉", "banana"]),
    ("cherry", "樱桃", "饮食", ["车厘子", "cherry"]),
    ("grape", "葡萄", "饮食", ["一串葡萄", "grape"]),
    ("carrot", "胡萝卜", "饮食", ["红萝卜", "carrot"]),
    ("wheat", "麦穗", "饮食", ["小麦", "wheat"]),
    ("salad", "沙拉", "饮食", ["蔬菜沙拉", "salad"]),
    ("sandwich", "三明治", "饮食", ["夹心", "sandwich"]),
    ("soup", "汤", "饮食", ["一碗汤", "soup"]),
    ("pizza", "披萨", "饮食", ["比萨", "pizza"]),
    ("hamburger", "汉堡", "饮食", ["汉堡包", "burger"]),
    ("cake", "蛋糕", "饮食", ["生日蛋糕", "cake"]),
    ("cake-slice", "蛋糕块", "饮食", ["一块蛋糕", "cake slice"]),
    ("ice-cream-cone", "冰淇淋", "饮食", ["甜筒", "ice cream"]),
    ("donut", "甜甜圈", "饮食", ["多拿滋", "donut"]),
    ("croissant", "可颂", "饮食", ["牛角包", "croissant"]),
    ("cookie", "饼干", "饮食", ["曲奇", "cookie"]),
    ("candy", "糖果", "饮食", ["一颗糖", "candy"]),
    ("popcorn", "爆米花", "饮食", ["玉米花", "popcorn"]),
    ("beef", "肉排", "饮食", ["牛排", "beef"]),
    ("drumstick", "鸡腿", "饮食", ["烤鸡腿", "drumstick"]),
    ("ham", "火腿", "饮食", ["肉块", "ham"]),
    ("fish", "鱼", "饮食", ["鲜鱼", "fish"]),
    # 时间
    ("hourglass", "沙漏", "时间", ["沙钟", "hourglass"]),
    ("timer", "计时器", "时间", ["倒计时", "timer"]),
    ("calendar-days", "月历", "时间", ["一整月", "calendar"]),
    ("sunrise", "日出", "时间", ["清晨", "sunrise"]),
    ("sunset", "日落", "时间", ["傍晚", "sunset"]),
    ("history", "来回时间", "时间", ["不久前", "history"]),
    # 通讯
    ("phone-call", "接听电话", "通讯", ["去电", "phone call"]),
    ("smartphone", "触屏手机", "通讯", ["智能机", "smartphone"]),
    ("message-circle", "圆对话", "通讯", ["聊天气泡", "chat"]),
    ("message-square", "方对话", "通讯", ["消息框", "message"]),
    ("mail", "电子邮件", "通讯", ["邮箱信件", "email"]),
    ("mailbox", "邮筒", "通讯", ["信箱", "mailbox"]),
    ("video", "视频通话", "通讯", ["摄像头通话", "video call"]),
    ("at-sign", "艾特", "通讯", ["艾特符号", "mention"]),
    ("contact", "联系人", "通讯", ["通讯录", "contact"]),
    ("send", "送出", "通讯", ["发出", "send"]),
    # 教育
    ("book-open", "打开的书", "教育", ["翻开的书", "open book"]),
    ("graduation-cap", "学士帽", "教育", ["毕业帽", "graduation"]),
    ("pencil", "铅笔", "教育", ["写字笔", "pencil"]),
    ("notebook-pen", "记事", "教育", ["边写边记", "notebook pen"]),
    ("ruler", "尺子", "教育", ["直尺", "ruler"]),
    ("backpack", "双肩包", "教育", ["书包带", "backpack"]),
    ("microscope", "显微镜", "教育", ["观察镜", "microscope"]),
    ("calculator", "计算器", "教育", ["算数", "calculator"]),
    ("library", "图书馆", "教育", ["阅览", "library"]),
    ("school", "校舍", "教育", ["学堂", "school"]),
    # 健康
    ("heart-pulse", "心跳", "健康", ["脉搏", "心率", "pulse"]),
    ("activity", "波形", "健康", ["生命体征", "vitals"]),
    ("pill", "药片", "健康", ["药丸", "pill"]),
    ("pill-bottle", "药瓶", "健康", ["药罐", "medicine bottle"]),
    ("syringe", "注射器", "健康", ["打针", "syringe"]),
    ("stethoscope", "听诊器", "健康", ["听诊", "stethoscope"]),
    ("bandage", "创可贴", "健康", ["绷带", "bandage"]),
    ("thermometer", "温度计", "健康", ["体温计", "thermometer"]),
    ("brain", "大脑", "健康", ["脑子", "brain"]),
    ("bone", "骨头", "健康", ["骨骼", "bone"]),
    ("ear", "耳朵", "健康", ["听觉", "ear"]),
    ("cross", "医疗十字", "健康", ["红十字", "medical cross"]),
    ("briefcase-medical", "医药箱包", "健康", ["医疗包", "medical bag"]),
    # 自然与天气
    ("cloud-rain", "下雨的云", "自然与天气", ["降雨", "rain cloud"]),
    ("cloud-snow", "下雪的云", "自然与天气", ["降雪", "snow cloud"]),
    ("cloud-lightning", "打雷", "自然与天气", ["闪电", "雷雨", "thunder"]),
    ("cloud-sun", "多云转晴", "自然与天气", ["阴晴", "partly cloudy"]),
    ("cloud-fog", "雾", "自然与天气", ["大雾", "fog"]),
    ("cloud-drizzle", "细雨", "自然与天气", ["毛毛雨", "drizzle"]),
    ("cloud-hail", "冰雹", "自然与天气", ["雹子", "hail"]),
    ("snowflake", "雪花", "自然与天气", ["飘雪", "snowflake"]),
    ("wind", "大风", "自然与天气", ["刮风", "wind"]),
    ("tornado", "龙卷风", "自然与天气", ["旋风", "tornado"]),
    ("rainbow", "彩虹", "自然与天气", ["虹彩", "rainbow"]),
    ("droplet", "水滴", "自然与天气", ["雨滴", "droplet"]),
    ("droplets", "水花", "自然与天气", ["溅起来", "splashes"]),
    ("flame", "火焰", "自然与天气", ["火苗", "flame"]),
    ("tree-pine", "松树", "自然与天气", ["松柏", "pine"]),
    ("tree-deciduous", "阔叶树", "自然与天气", ["落叶树", "deciduous"]),
    ("tree-palm", "棕榈", "自然与天气", ["椰子树", "palm"]),
    ("flower", "花朵", "自然与天气", ["一朵花", "flower"]),
    ("flower-2", "小花", "自然与天气", ["开花", "blossom"]),
    ("leaf", "叶子", "自然与天气", ["树叶", "leaf"]),
    ("sprout", "新芽", "自然与天气", ["嫩芽", "sprout"]),
    ("mountain-snow", "雪山", "自然与天气", ["雪峰", "snow mountain"]),
    ("waves", "海浪", "自然与天气", ["波浪", "waves"]),
    ("clover", "三叶草", "自然与天气", ["幸运草", "clover"]),
    # 动物
    ("bird", "小鸟", "动物", ["飞鸟", "bird"]),
    ("bug", "虫子", "动物", ["昆虫", "bug"]),
    ("rabbit", "兔子", "动物", ["白兔", "rabbit"]),
    ("paw-print", "爪印", "动物", ["兽爪", "paw"]),
    ("snail", "蜗牛", "动物", ["慢行蜗牛", "snail"]),
    ("turtle", "乌龟", "动物", ["海龟", "turtle"]),
    ("squirrel", "松鼠", "动物", ["小松鼠", "squirrel"]),
    ("worm", "蚯蚓", "动物", ["蠕虫", "worm"]),
    ("doghouse", "狗屋", "动物", ["犬舍", "doghouse"]),
    ("birdhouse", "鸟屋", "动物", ["巢箱", "birdhouse"]),
    # 城市与场所
    ("building-2", "楼群", "城市与场所", ["写字楼", "office building"]),
    ("store", "铺面", "城市与场所", ["门店", "storefront"]),
    ("hotel", "酒店", "城市与场所", ["宾馆", "hotel"]),
    ("church", "教堂", "城市与场所", ["礼拜堂", "church"]),
    ("warehouse", "仓库", "城市与场所", ["库房", "warehouse"]),
    ("castle", "城堡", "城市与场所", ["城楼", "castle"]),
    ("tent", "帐篷", "城市与场所", ["露营帐", "tent"]),
    ("tent-tree", "林间帐篷", "城市与场所", ["营地", "campsite"]),
    ("map-pin", "地图钉", "城市与场所", ["定位钉", "pin on map"]),
    ("signpost", "路牌", "城市与场所", ["指路牌", "signpost"]),
    ("parking-meter", "停车计时", "城市与场所", ["咪表", "parking meter"]),
    ("university", "大学", "城市与场所", ["高校", "university"]),
    ("parking-square", "停车位", "城市与场所", ["车位", "parking"]),
    # 科技
    ("monitor", "显示器", "科技", ["屏幕", "monitor"]),
    ("tablet", "平板", "科技", ["平板电脑", "tablet"]),
    ("headphones", "耳机", "科技", ["头戴耳机", "headphones"]),
    ("speaker", "音箱", "科技", ["喇叭箱", "speaker"]),
    ("wifi", "无线网络", "科技", ["wifi", "无线"]),
    ("battery", "电池", "科技", ["电量", "battery"]),
    ("plug", "插头", "科技", ["电源插头", "plug"]),
    ("printer", "打印机", "科技", ["打印", "printer"]),
    ("flashlight", "手电筒", "科技", ["手电", "flashlight"]),
    ("tv", "电视", "科技", ["电视机", "television"]),
    ("radio", "收音机", "科技", ["广播", "radio"]),
    ("gamepad", "游戏手柄", "科技", ["手柄", "gamepad"]),
    ("satellite", "卫星", "科技", ["人造卫星", "satellite"]),
    ("router", "路由器", "科技", ["无线路由", "router"]),
    ("cpu", "芯片", "科技", ["处理器", "chip"]),
    ("mouse", "鼠标", "科技", ["电脑鼠标", "mouse"]),
    # 购物
    ("shopping-bag", "购物袋", "购物", ["手提袋", "shopping bag"]),
    ("shopping-basket", "购物篮", "购物", ["菜篮", "basket"]),
    ("shopping-cart", "推车购物", "购物", ["超市推车", "shopping cart"]),
    ("tag", "吊牌", "购物", ["价签", "tag"]),
    ("barcode", "条形码", "购物", ["条码", "barcode"]),
    ("package", "快递盒", "购物", ["快递包裹", "package"]),
    ("handbag", "手袋", "购物", ["手拎包", "handbag"]),
    ("gem", "宝石", "购物", ["钻石", "gem"]),
    ("ticket", "票", "购物", ["门票", "ticket"]),
    # 文件与合同
    ("file-text", "合同", "文件与合同", ["合约", "协议", "contract"]),
    ("files", "一叠文件", "文件与合同", ["多份文件", "files"]),
    ("folder", "文件夹", "文件与合同", ["卷夹", "folder"]),
    ("clipboard-pen", "填写", "文件与合同", ["在写单据", "fill form"]),
    ("stamp", "印章", "文件与合同", ["盖章", "stamp"]),
    ("signature", "签名", "文件与合同", ["签字", "signature"]),
    ("scroll-text", "卷宗", "文件与合同", ["文书卷", "scroll"]),
    ("id-card", "证件", "文件与合同", ["身份证", "工牌", "id card"]),
    ("gavel", "法槌", "文件与合同", ["敲槌", "gavel"]),
    ("scale", "天平", "文件与合同", ["公平秤", "justice"]),
    # 休闲
    ("music-2", "音符", "休闲", ["乐符", "note"]),
    ("guitar", "吉他", "休闲", ["弹拨", "guitar"]),
    ("drum", "鼓", "休闲", ["打鼓", "drum"]),
    ("clapperboard", "场记板", "休闲", ["开拍", "clapper"]),
    ("film", "胶片", "休闲", ["电影胶片", "film"]),
    ("dumbbell", "哑铃", "休闲", ["健身", "dumbbell"]),
    ("medal", "奖牌", "休闲", ["勋章", "medal"]),
    # 箭头与符号
    ("arrow-right", "向右", "箭头与符号", ["右箭头", "arrow right"], "arrow"),
    ("arrow-left", "向左", "箭头与符号", ["左箭头", "arrow left"], "arrow"),
    ("arrow-up", "向上", "箭头与符号", ["上箭头", "arrow up"], "arrow"),
    ("arrow-down", "向下", "箭头与符号", ["下箭头", "arrow down"], "arrow"),
    ("arrow-up-right", "向右上", "箭头与符号", ["斜上箭头", "arrow up right"], "arrow"),
    ("undo-2", "撤销", "箭头与符号", ["退回", "undo"], "arrow"),
    ("redo-2", "重做", "箭头与符号", ["再来一次", "redo"], "arrow"),
    ("plus", "加号", "箭头与符号", ["加上", "plus"]),
    ("minus", "减号", "箭头与符号", ["减去", "minus"]),
    ("circle-help", "问号圆", "箭头与符号", ["求助", "help"]),
    ("info", "信息", "箭头与符号", ["说明", "info"]),
    ("triangle-alert", "警示三角", "箭头与符号", ["警告牌", "warning"]),
    ("ban", "禁止", "箭头与符号", ["不许", "ban"]),
    ("bookmark", "书签", "箭头与符号", ["夹签", "bookmark"]),
    ("pin", "图钉", "箭头与符号", ["钉住", "pin"]),
    ("sparkles", "星光", "箭头与符号", ["亮晶晶", "sparkles"]),
    ("quote", "引号", "箭头与符号", ["引用号", "quote"]),
    ("infinity", "无限", "箭头与符号", ["无穷", "infinity"]),
    ("equal", "等号", "箭头与符号", ["等于", "equal"]),
    ("circle-check", "圈内打勾", "箭头与符号", ["完成圈", "circle check"]),
]


class Scan:
    def __init__(self, text: str) -> None:
        self.s = text.strip()
        self.i = 0
        self.n = len(self.s)

    def skip(self) -> None:
        while self.i < self.n and self.s[self.i] in " ,\t\r\n":
            self.i += 1

    def done(self) -> bool:
        self.skip()
        return self.i >= self.n

    def peek_alpha(self) -> str | None:
        self.skip()
        if self.i < self.n and self.s[self.i].isalpha():
            return self.s[self.i]
        return None

    def read_number(self) -> float:
        self.skip()
        start = self.i
        if self.i < self.n and self.s[self.i] in "+-":
            self.i += 1
        saw = False
        dot = False
        exp = False
        while self.i < self.n:
            ch = self.s[self.i]
            if ch.isdigit():
                saw = True
                self.i += 1
            elif ch == "." and not dot and not exp:
                dot = True
                self.i += 1
            elif ch in "eE" and saw and not exp:
                exp = True
                self.i += 1
                if self.i < self.n and self.s[self.i] in "+-":
                    self.i += 1
            else:
                break
        if not saw:
            raise ValueError(f"读不到数字：{self.s[max(0, start - 8):start + 12]!r}")
        return float(self.s[start : self.i])

    def read_flag(self) -> int:
        self.skip()
        if self.i < self.n and self.s[self.i] in "01":
            value = self.s[self.i]
            self.i += 1
            return int(value)
        raise ValueError(f"弧线标志不对：{self.s[self.i:self.i + 8]!r}")


def fmt(value: float) -> str:
    rounded = round(value, 1)
    if abs(rounded) < 0.05:
        rounded = 0.0
    if rounded == int(rounded):
        return str(int(rounded))
    return f"{rounded:.1f}"


def scale_path(d: str, min_x: float, min_y: float, size: float) -> str:
    scale = (VB - PAD * 2) / size
    sc = Scan(d)
    cx = cy = 0.0
    sx = sy = 0.0
    prev = ""
    last_c: tuple[float, float] | None = None
    last_q: tuple[float, float] | None = None
    parts: list[str] = []
    cmd: str | None = None

    def px(x: float) -> str:
        return fmt(PAD + (x - min_x) * scale)

    def py(y: float) -> str:
        return fmt(PAD + (y - min_y) * scale)

    def pr(r: float) -> str:
        return fmt(abs(r) * scale)

    while not sc.done():
        letter = sc.peek_alpha()
        if letter:
            cmd = letter
            sc.i += 1
        elif cmd is None:
            raise ValueError(f"路径不是从命令开始：{d[:40]!r}")
        assert cmd is not None
        rel = cmd.islower()
        op = cmd.upper()
        if op == "Z":
            parts.append("Z")
            cx, cy = sx, sy
            last_c = None
            last_q = None
            prev = "Z"
            continue
        if op == "M":
            x, y = sc.read_number(), sc.read_number()
            if rel:
                x += cx
                y += cy
            cx, cy = x, y
            sx, sy = x, y
            parts.append(f"M {px(x)} {py(y)}")
            cmd = "l" if rel else "L"
            last_c = None
            last_q = None
            prev = "M"
            continue
        if op == "L":
            x, y = sc.read_number(), sc.read_number()
            if rel:
                x += cx
                y += cy
            cx, cy = x, y
            parts.append(f"L {px(x)} {py(y)}")
            last_c = None
            last_q = None
        elif op == "H":
            x = sc.read_number()
            if rel:
                x += cx
            cx = x
            parts.append(f"H {px(x)}")
            last_c = None
            last_q = None
        elif op == "V":
            y = sc.read_number()
            if rel:
                y += cy
            cy = y
            parts.append(f"V {py(y)}")
            last_c = None
            last_q = None
        elif op == "C":
            nums = [sc.read_number() for _ in range(6)]
            x1, y1, x2, y2, x, y = nums
            if rel:
                x1 += cx
                y1 += cy
                x2 += cx
                y2 += cy
                x += cx
                y += cy
            parts.append(f"C {px(x1)} {py(y1)} {px(x2)} {py(y2)} {px(x)} {py(y)}")
            last_c = (x2, y2)
            last_q = None
            cx, cy = x, y
        elif op == "S":
            x2, y2, x, y = [sc.read_number() for _ in range(4)]
            if rel:
                x2 += cx
                y2 += cy
                x += cx
                y += cy
            if prev in {"C", "S"} and last_c:
                x1 = 2 * cx - last_c[0]
                y1 = 2 * cy - last_c[1]
            else:
                x1, y1 = cx, cy
            parts.append(f"C {px(x1)} {py(y1)} {px(x2)} {py(y2)} {px(x)} {py(y)}")
            last_c = (x2, y2)
            last_q = None
            cx, cy = x, y
        elif op == "Q":
            x1, y1, x, y = [sc.read_number() for _ in range(4)]
            if rel:
                x1 += cx
                y1 += cy
                x += cx
                y += cy
            parts.append(f"Q {px(x1)} {py(y1)} {px(x)} {py(y)}")
            last_q = (x1, y1)
            last_c = None
            cx, cy = x, y
        elif op == "T":
            x, y = sc.read_number(), sc.read_number()
            if rel:
                x += cx
                y += cy
            if prev in {"Q", "T"} and last_q:
                x1 = 2 * cx - last_q[0]
                y1 = 2 * cy - last_q[1]
            else:
                x1, y1 = cx, cy
            parts.append(f"Q {px(x1)} {py(y1)} {px(x)} {py(y)}")
            last_q = (x1, y1)
            last_c = None
            cx, cy = x, y
        elif op == "A":
            rx, ry, angle = sc.read_number(), sc.read_number(), sc.read_number()
            large, sweep = sc.read_flag(), sc.read_flag()
            x, y = sc.read_number(), sc.read_number()
            if rel:
                x += cx
                y += cy
            parts.append(
                f"A {pr(rx)} {pr(ry)} {fmt(angle)} {large} {sweep} {px(x)} {py(y)}"
            )
            last_c = None
            last_q = None
            cx, cy = x, y
        else:
            raise ValueError(f"不认识的路径命令 {cmd}")
        prev = op
    if not parts or not parts[0].startswith("M "):
        raise ValueError(f"路径没有落到 M：{d[:40]!r}")
    return " ".join(parts)


def num(element: ET.Element, name: str, default: float = 0.0) -> float:
    raw = element.attrib.get(name)
    if raw is None or raw == "":
        return default
    return float(raw)


def shape_paths(element: ET.Element) -> list[str]:
    tag = element.tag.replace(NS, "")
    if tag == "path":
        d = element.attrib.get("d", "").strip()
        return [d] if d else []
    if tag == "circle":
        cx, cy, r = num(element, "cx"), num(element, "cy"), num(element, "r")
        return [
            f"M {cx + r} {cy} A {r} {r} 0 1 1 {cx - r} {cy} A {r} {r} 0 1 1 {cx + r} {cy}"
        ]
    if tag == "ellipse":
        cx, cy = num(element, "cx"), num(element, "cy")
        rx, ry = num(element, "rx"), num(element, "ry")
        return [
            f"M {cx + rx} {cy} A {rx} {ry} 0 1 1 {cx - rx} {cy} A {rx} {ry} 0 1 1 {cx + rx} {cy}"
        ]
    if tag == "rect":
        x, y = num(element, "x"), num(element, "y")
        w, h = num(element, "width"), num(element, "height")
        rx, ry = num(element, "rx"), num(element, "ry")
        if rx and not ry:
            ry = rx
        if ry and not rx:
            rx = ry
        rx = min(rx, w / 2)
        ry = min(ry, h / 2)
        if rx <= 0 or ry <= 0:
            return [f"M {x} {y} H {x + w} V {y + h} H {x} Z"]
        return [
            f"M {x + rx} {y} H {x + w - rx} A {rx} {ry} 0 0 1 {x + w} {y + ry} "
            f"V {y + h - ry} A {rx} {ry} 0 0 1 {x + w - rx} {y + h} H {x + rx} "
            f"A {rx} {ry} 0 0 1 {x} {y + h - ry} V {y + ry} A {rx} {ry} 0 0 1 {x + rx} {y} Z"
        ]
    if tag == "line":
        return [
            f"M {num(element, 'x1')} {num(element, 'y1')} L {num(element, 'x2')} {num(element, 'y2')}"
        ]
    if tag in {"polyline", "polygon"}:
        raw = element.attrib.get("points", "").replace(",", " ")
        values = [float(item) for item in raw.split()]
        if len(values) < 4:
            return []
        pairs = list(zip(values[0::2], values[1::2]))
        commands = [f"M {pairs[0][0]} {pairs[0][1]}"]
        commands.extend(f"L {x} {y}" for x, y in pairs[1:])
        if tag == "polygon":
            commands.append("Z")
        return [" ".join(commands)]
    if tag in {"svg", "title", "desc", "g"}:
        return []
    raise ValueError(f"不认识的图形 <{tag}>")


def convert_svg(path: Path) -> list[str]:
    root = ET.fromstring(path.read_text(encoding="utf-8"))
    view = root.attrib.get("viewBox", "0 0 24 24").split()
    if len(view) != 4:
        raise ValueError(f"{path.name} 的 viewBox 不能用")
    min_x, min_y, width, height = (float(item) for item in view)
    size = max(width, height)
    paths: list[str] = []
    for element in root.iter():
        for d in shape_paths(element):
            scaled = scale_path(d, min_x, min_y, size)
            if scaled.startswith("M "):
                paths.append(scaled)
    if not paths:
        raise ValueError(f"{path.name} 没有描边")
    return paths


def reserved_words() -> tuple[set[str], set[str]]:
    """手写素材的 id，以及名字和别名。生成包不写回 library.ts。"""
    text = LIBRARY.read_text(encoding="utf-8")
    ids = set(re.findall(r'id:\s*"([^"]+)"', text))
    words = set(re.findall(r'name:\s*"([^"]+)"', text))
    for block in re.findall(r"keywords:\s*\[(.*?)\]", text, flags=re.S):
        words.update(re.findall(r'"([^"]+)"', block))
    return ids, words


def entry_kind(row: tuple) -> str:
    return row[4] if len(row) > 4 else "icon"


def main() -> None:
    if not ICON_SRC.exists():
        raise SystemExit(f"找不到 Lucide 图标目录 {ICON_SRC}")
    taken_ids, taken_words = reserved_words()
    seen_words: set[str] = set()
    seen_ids: set[str] = set()
    problems: list[str] = []
    records = []
    for row in PACK:
        icon, name, category, keywords = row[0], row[1], row[2], row[3]
        kind = entry_kind(row)
        asset_id = f"lc-{icon}"
        if asset_id in taken_ids or asset_id in seen_ids:
            problems.append(f"{asset_id} 这个 id 已经有了")
        seen_ids.add(asset_id)
        for phrase in [name, *keywords]:
            if phrase in seen_words or phrase in taken_words:
                problems.append(f"{asset_id} 的「{phrase}」和已有名字或别名撞了")
            seen_words.add(phrase)
        svg = ICON_SRC / f"{icon}.svg"
        if not svg.exists():
            problems.append(f"缺少 {svg.name}")
            continue
        try:
            paths = convert_svg(svg)
        except Exception as error:  # noqa: BLE001 — 转换失败要带着文件名报出来
            problems.append(f"{icon}: {error}")
            continue
        records.append(
            {
                "id": asset_id,
                "name": name,
                "kind": kind,
                "category": category,
                "keywords": keywords,
                "paths": paths,
                "file": svg,
            }
        )
    if problems:
        raise SystemExit("\n".join(problems))

    VENDOR_ICONS.mkdir(parents=True, exist_ok=True)
    for stale in VENDOR_ICONS.glob("*.svg"):
        stale.unlink()
    shutil.copyfile(VENDOR_LICENSE_SRC, VENDOR_LICENSE)
    for record in records:
        shutil.copyfile(record["file"], VENDOR_ICONS / record["file"].name)

    lines = [
        "import type { LibraryAsset } from \"./library.ts\";",
        "",
        "/**",
        " * 从 vendor/lucide/icons 转来的轮廓。",
        " * Lucide 1.86.0，ISC；其中来自 Feather 的那一部分是 MIT。全文见 vendor/lucide/LICENSE。",
        " * 路径被收进 100 的画框，沿用墨板的描边粗细，好让笔还能顺着画。",
        " * 中文名和 keywords 是这里加的别名，不是上游图标集自带的。",
        " * 重新生成：python3 scripts/build-stroke-pack.py",
        " */",
        "export const STROKE_PACK: LibraryAsset[] = [",
    ]
    for record in records:
        lines.append("  {")
        lines.append(f"    id: {json.dumps(record['id'], ensure_ascii=False)},")
        lines.append(f"    name: {json.dumps(record['name'], ensure_ascii=False)},")
        lines.append(f"    kind: {json.dumps(record['kind'], ensure_ascii=False)},")
        lines.append(f"    category: {json.dumps(record['category'], ensure_ascii=False)},")
        keywords = ", ".join(json.dumps(word, ensure_ascii=False) for word in record["keywords"])
        lines.append(f"    keywords: [{keywords}],")
        lines.append("    viewBox: 100,")
        lines.append("    strokeWidth: 4.5,")
        lines.append("    paths: [")
        for path in record["paths"]:
            lines.append(f"      {json.dumps(path, ensure_ascii=False)},")
        lines.append("    ],")
        lines.append("  },")
    lines.append("];")
    lines.append("")
    OUT.write_text("\n".join(lines), encoding="utf-8")
    counts: dict[str, int] = {}
    for record in records:
        counts[record["category"]] = counts.get(record["category"], 0) + 1
    print(f"wrote {len(records)} strokes -> {OUT}")
    for category, count in counts.items():
        print(f"  {category}: {count}")


if __name__ == "__main__":
    main()
