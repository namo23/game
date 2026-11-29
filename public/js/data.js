/* ==========================================================================
   gift v2 — 静态数据
   品质、分类、图标、奖品、台词、随机事件、来源文案。
   存档只存 prizeId，改这里的名字和文案不会动到任何人的仓库。
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GiftData = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------ 服务器 */
  // 打包前把这里改成你的服务器地址；她那边不需要配置任何东西。
  var SERVER_URL = '';

  /* ------------------------------------------------------------ 品质 */

  var RARITIES = [
    {
      id: 'white', rank: 0, name: '白', sub: '普通',
      color: '#EDE9E5', edge: '#C9C2BC', deep: '#8C8580', soft: '#F7F4F1',
      iconTint: '#A89E96', bar: '#D8CEC6', weight: 50
    },
    {
      id: 'green', rank: 1, name: '绿', sub: '精良',
      color: '#7BC47F', edge: '#4E9B54', deep: '#3B7A41', soft: '#EAF5EB',
      iconTint: '#4E9B54', bar: '#7BC47F', weight: 30
    },
    {
      id: 'blue', rank: 2, name: '蓝', sub: '稀有',
      color: '#6AA9E9', edge: '#3F80C4', deep: '#2E639C', soft: '#E9F2FB',
      iconTint: '#3F80C4', bar: '#6AA9E9', weight: 15
    },
    {
      id: 'purple', rank: 3, name: '紫', sub: '珍藏',
      color: '#A97BE0', edge: '#7F4FC0', deep: '#623C93', soft: '#F2EBFB',
      iconTint: '#7F4FC0', bar: '#A97BE0', weight: 5
    }
  ];

  function rarityById(id) {
    for (var i = 0; i < RARITIES.length; i++) {
      if (RARITIES[i].id === id) return RARITIES[i];
    }
    return RARITIES[0];
  }

  /* ------------------------------------------------------------ 分类 */

  var CATEGORIES = [
    {
      id: 'food', name: '吃的', verb: '喂她吃',
      attr: 'fullness', attrName: '饱食',
      hint: '她会先闻一闻，再决定要不要给你面子。'
    },
    {
      id: 'care', name: '用的', verb: '给她用',
      attr: 'clean', attrName: '清洁',
      hint: '干净一点，她会更愿意让你摸。'
    },
    {
      id: 'toy', name: '玩的', verb: '陪她玩',
      attr: 'energy', attrName: '精力',
      hint: '她其实很想玩，只是要你先开口。'
    }
  ];

  function categoryById(id) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === id) return CATEGORIES[i];
    }
    return CATEGORIES[0];
  }

  /* ------------------------------------------------------------ 效果表 */
  // 分类 × 品质 → 属性增减。四舍五入取整，属性封顶 100。

  var EFFECT = {
    food: {
      white: { fullness: 8, mood: 2 },
      green: { fullness: 14, mood: 3 },
      blue: { fullness: 20, mood: 5 },
      purple: { fullness: 28, mood: 7 }
    },
    care: {
      white: { clean: 10, mood: 2 },
      green: { clean: 16, mood: 3 },
      blue: { clean: 22, mood: 5 },
      purple: { clean: 30, mood: 7 }
    },
    toy: {
      white: { energy: 9, mood: 3 },
      green: { energy: 15, mood: 4 },
      blue: { energy: 21, mood: 6 },
      purple: { energy: 28, mood: 8 }
    }
  };

  function effectOf(category, rarity) {
    var c = EFFECT[category] || EFFECT.food;
    return c[rarity] || c.white;
  }

  /* ------------------------------------------------------------ 图标 */
  // 统一 40x40 视口、线描风格。stroke 用 currentColor，填充用 none 或半透明。

  var ICONS = {
    fish:
      '<path d="M13 20c0-4.4 4.6-7.6 10-6.8 5.4.8 8.6 4.6 7 8.6-1.6 4-8.6 5.2-13 3.4-3-1.2-4-2.6-4-5.2z"/>' +
      '<path d="M13 20 5 14v12z"/>' +
      '<circle cx="25.5" cy="18.6" r="1.15" fill="currentColor" stroke="none"/>',
    yarn:
      '<circle cx="20" cy="20.5" r="11.5"/>' +
      '<path d="M9.6 16.4c6.4 2.8 14.2 2.8 20.6 0"/>' +
      '<path d="M10.2 24.6c6-2.6 13.6-2.6 19.6 0"/>' +
      '<path d="M20 9c-4.6 7-4.6 16 0 23"/>',
    box:
      '<path d="M8.5 15.5h23v16h-23z"/>' +
      '<path d="M8.5 15.5 14.5 9h11l6 6.5"/>' +
      '<path d="M20 9v22.5"/>',
    wand:
      '<path d="M10.5 31.5 25.5 11.5"/>' +
      '<path d="M27.5 12.6c2.4-3 5.4-3.2 5.6-3.2-.2 2.4-1.6 5.4-4.4 6.4"/>' +
      '<circle cx="26" cy="9.6" r="1.1" fill="currentColor" stroke="none"/>',
    catnip:
      '<path d="M20 33V15.5"/>' +
      '<path d="M20 19.6c-6.2 0-9.8-3.8-9.8-9 6.2 0 9.8 3.8 9.8 9z"/>' +
      '<path d="M20 23.5c5.4 0 8.6-3.4 8.6-7.9-5.4 0-8.6 3.4-8.6 7.9z"/>',

    bell:
      '<path d="M20 7.5v3"/>' +
      '<path d="M11.5 27c0-6.4 3.6-10.8 8.5-10.8S28.5 20.6 28.5 27z"/>' +
      '<path d="M9.5 27h21"/>' +
      '<circle cx="20" cy="30.2" r="2.1"/>',
    bow:
      '<path d="M18.6 20 7.5 12.6v14.8z"/>' +
      '<path d="M21.4 20 32.5 12.6v14.8z"/>' +
      '<circle cx="20" cy="20" r="3.1"/>',
    coaster:
      '<ellipse cx="20" cy="24.5" rx="8.2" ry="7"/>' +
      '<circle cx="11.6" cy="14.6" r="3.1"/>' +
      '<circle cx="20" cy="11.4" r="3.1"/>' +
      '<circle cx="28.4" cy="14.6" r="3.1"/>',
    nightlight:
      '<path d="M14.5 30.5h11"/>' +
      '<path d="M12.5 30.5c0-8.4 3.2-14.5 7.5-14.5s7.5 6.1 7.5 14.5z"/>' +
      '<path d="M20 16v-4.5"/>' +
      '<path d="M14 19.5 11.6 17M26 19.5 28.4 17"/>',
    cotton:
      '<circle cx="20" cy="14.6" r="8.6"/>' +
      '<path d="M20 23.2v10"/>' +
      '<path d="M16.4 28.2c2.4-1.4 4.8-1.4 7.2 0"/>',

    silkmat:
      '<path d="M5.5 24.4c0-3 2.2-5.4 5-5.4h19c2.8 0 5 2.4 5 5.4v2.6c0 3-2.2 5.4-5 5.4h-19c-2.8 0-5-2.4-5-5.4z"/>' +
      '<path d="M11 18.6c2.6-3.4 15.4-3.4 18 0"/>',
    mooncollar:
      '<path d="M27.4 6.6a10.4 10.4 0 1 0 0 15.4 8.4 8.4 0 0 1 0-15.4z"/>' +
      '<path d="M30.6 21.4l1.5 3.2 3.2 1.5-3.2 1.5-1.5 3.2-1.5-3.2-3.2-1.5 3.2-1.5z"/>',
    bird:
      '<ellipse cx="18.6" cy="23.2" rx="9.8" ry="7.6"/>' +
      '<path d="M28 20.4 34.5 18l-4.2 5.4"/>' +
      '<path d="M13.4 30.4 10.6 35.5l6-1.8"/>' +
      '<circle cx="21.6" cy="20.6" r="1.2" fill="currentColor" stroke="none"/>' +
      '<path d="M14 17.4c1.6-1.6 4.4-2 6.6-1"/>',
    warmpaw:
      '<path d="M20 33.4c-6.6-4.4-9.6-8.6-9.6-12.4a4.7 4.7 0 0 1 9.6-.9 4.7 4.7 0 0 1 9.6.9c0 3.8-3 8-9.6 12.4z"/>' +
      '<circle cx="12.6" cy="12.6" r="2.6"/>' +
      '<circle cx="20" cy="10" r="2.6"/>' +
      '<circle cx="27.4" cy="12.6" r="2.6"/>',
    moonjar:
      '<path d="M12 16.4h16V30a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4z"/>' +
      '<path d="M10.8 16.4h18.4"/>' +
      '<path d="M20 21.6l1.3 2.7 2.7 1.3-2.7 1.3L20 29.6l-1.3-2.7-2.7-1.3 2.7-1.3z"/>',

    moonbell:
      '<path d="M20 6.4v3"/>' +
      '<path d="M11.6 26.6c0-6.4 3.6-10.8 8.4-10.8s8.4 4.4 8.4 10.8z"/>' +
      '<path d="M9.4 26.6h21.2"/>' +
      '<path d="M32.4 8.2a5.2 5.2 0 1 0 0 8.2 4.2 4.2 0 0 1 0-8.2z"/>',
    crown:
      '<path d="M7.6 28.6h24.8l-1.9-13.4-6.2 5.4-4.3-8.4-4.3 8.4-6.1-5.4z"/>' +
      '<circle cx="20" cy="27.4" r="1.1" fill="currentColor" stroke="none"/>',
    galaxy:
      '<circle cx="20" cy="20" r="11.8"/>' +
      '<path d="M15.2 13.6a7.4 7.4 0 0 1 10.2 2.2 5.6 5.6 0 0 1-3 9.2 8.6 8.6 0 0 0-7.2-11.4z"/>' +
      '<circle cx="13.4" cy="26.8" r="1" fill="currentColor" stroke="none"/>' +
      '<circle cx="27.4" cy="12.4" r="1" fill="currentColor" stroke="none"/>' +
      '<circle cx="28.2" cy="25.2" r="1" fill="currentColor" stroke="none"/>',
    snow:
      '<path d="M20 6v28M8.6 13.2l22.8 13.6M31.4 13.2 8.6 26.8"/>' +
      '<path d="M20 12.6l-3 3M20 12.6l3 3M20 27.4l-3-3M20 27.4l3-3"/>',
    home:
      '<path d="M6.8 20.4 20 9.2l13.2 11.2"/>' +
      '<path d="M10.8 19.2v13.2h18.4V19.2"/>' +
      '<path d="M16.6 32.4v-8.2h6.8v8.2"/>',

    /* ---- 新增 ---- */
    milk:
      '<path d="M8.4 17.6h23.2l-2.2 12.6a3.2 3.2 0 0 1-3.2 2.7H13.8a3.2 3.2 0 0 1-3.2-2.7z"/>' +
      '<path d="M6.8 17.6h26.4"/>' +
      '<path d="M13 23.4c3.8 1.8 10.2 1.8 14 0"/>',
    fishcake:
      '<ellipse cx="20" cy="21" rx="11.8" ry="8.4"/>' +
      '<path d="M13.4 20.8c2.4-2.6 10.8-2.6 13.2 0"/>' +
      '<path d="M14.6 24.3c2.2 2.2 8.6 2.2 10.8 0"/>' +
      '<path d="M27.2 21.2h3"/>',
    cream:
      '<path d="M9 21h22v9.4H9z"/>' +
      '<path d="M9 21 12.6 14h14.8L31 21"/>' +
      '<path d="M17.4 14V9.6"/>' +
      '<circle cx="17.4" cy="8.2" r="1.5"/>',
    honeyjar:
      '<path d="M12.6 16.4h14.8V30a3.6 3.6 0 0 1-3.6 3.6h-7.6a3.6 3.6 0 0 1-3.6-3.6z"/>' +
      '<path d="M11.2 16.4h17.6"/>' +
      '<path d="M27.4 22.6c3 .4 3.6 3.4.8 4.6"/>',
    chicken:
      '<path d="M8.6 24.6h22.8"/>' +
      '<path d="M10.6 24.6c0 4.6 4.2 7.8 9.4 7.8s9.4-3.2 9.4-7.8"/>' +
      '<path d="M14.6 21.4c1.8-5 9-5 10.8 0"/>',
    candy:
      '<circle cx="20" cy="20" r="6.6"/>' +
      '<path d="M13.8 16.8 8.2 14v12l5.6-2.8M26.2 16.8 31.8 14v12l-5.6-2.8"/>' +
      '<path d="M17.4 19.4c1.6-1 3.6-1 5.2 0"/>',
    river:
      '<path d="M6.6 13.4c3.4 2.6 6.8-2.6 10.2 0s6.8-2.6 10.2 0 4.2 0 4.2 0"/>' +
      '<path d="M6.6 20c3.4 2.6 6.8-2.6 10.2 0s6.8-2.6 10.2 0 4.2 0 4.2 0"/>' +
      '<path d="M6.6 26.6c3.4 2.6 6.8-2.6 10.2 0s6.8-2.6 10.2 0 4.2 0 4.2 0"/>',
    porridge:
      '<path d="M9.4 20.6h21.2l-2 10.2a3 3 0 0 1-2.9 2.4H14.3a3 3 0 0 1-2.9-2.4z"/>' +
      '<path d="M7.8 20.6h24.4"/>' +
      '<path d="M16 16.2c0-2.2 1.4-2.2 1.4-4.4M22.6 16.2c0-2.2 1.4-2.2 1.4-4.4"/>',
    comb:
      '<path d="M9.4 12.6h21.2v6.2H9.4z"/>' +
      '<path d="M12 18.8v10.4M16.2 18.8v10.4M20.2 18.8v10.4M24.4 18.8v10.4M28.4 18.8v10.4"/>',
    towel:
      '<path d="M11 11.6h18V29H11z"/>' +
      '<path d="M11 17.4c6 2.2 12-2.2 18 0"/>' +
      '<path d="M15.4 11.6V29"/>',
    feather:
      '<path d="M12 30.4c5.6-13.8 11.4-18 18.4-18.6-1.8 8.2-6.2 14.6-18.4 18.6z"/>' +
      '<path d="M12 30.4 23.4 19.6"/>',
    ball:
      '<circle cx="20" cy="21" r="10.4"/>' +
      '<path d="M10.4 16.2c6.2 2.8 13 2.8 19.2 0"/>' +
      '<path d="M10.4 25.8c6.2-2.8 13-2.8 19.2 0"/>',
    crane:
      '<path d="M8.2 27.4 20 8.6l11.8 18.8L20 23.4z"/>' +
      '<path d="M8.2 27.4 20 23.4l11.8 4"/>',
    flymoon:
      '<path d="M24.6 9.4a9.4 9.4 0 1 0 0 15.2 7.6 7.6 0 0 1 0-15.2z"/>' +
      '<path d="M13.4 12.6c-3.2-2.2-6-2-8 .4 2.4 1 4.2 2.8 5.2 5.2"/>',
    wind:
      '<path d="M7 15.4h13.6a3.8 3.8 0 1 0-3.8-3.8"/>' +
      '<path d="M7 21.4h17.4a3.8 3.8 0 1 1-3.8 3.8"/>' +
      '<path d="M7 27.4h9.4"/>',
    starbottle:
      '<path d="M16.2 8.4h7.6v4.2l3 3.8V30a3.2 3.2 0 0 1-3.2 3.2H16.4A3.2 3.2 0 0 1 13.2 30V16.4l3-3.8z"/>' +
      '<path d="M15.4 8.4h9.2"/>' +
      '<path d="M20 19.6l1.2 2.6 2.6 1.2-2.6 1.2-1.2 2.6-1.2-2.6-2.6-1.2 2.6-1.2z"/>'
  };

  /* ------------------------------------------------------------ 奖品 */
  // 36 件：吃 / 用 / 玩 × 白 / 绿 / 蓝 / 紫，每类每档 3 件。
  // desc 是抽到时显示的文案。品质越高写得越长——这是这份礼物的一部分。

  var PRIZES = [
    /* ================= 吃 · 白 ================= */
    { id: 'dry_fish', rarity: 'white', category: 'food', icon: 'fish', name: '小鱼干',
      desc: '闻起来有点咸。她假装不在意，等你转过身就叼走了。' },
    { id: 'catnip', rarity: 'white', category: 'food', icon: 'catnip', name: '猫薄荷',
      desc: '据说能让她开心一整天。实际上只开心了二十分钟。' },
    { id: 'warm_milk', rarity: 'white', category: 'food', icon: 'milk', name: '一小碟温牛奶',
      desc: '温度刚好，不烫嘴。她喝了两口，抬头看你，像在确认还有没有。' },

    /* ================= 吃 · 绿 ================= */
    { id: 'cotton_candy', rarity: 'green', category: 'food', icon: 'cotton', name: '棉花糖',
      desc: '甜的东西要留一半。她舔了一口，把另一半推到你面前。' },
    { id: 'fish_cake', rarity: 'green', category: 'food', icon: 'fishcake', name: '烤小鱼饼',
      desc: '刚出炉的时候最香。她坐在厨房门口等，尾巴尖一下一下敲着地板。' },
    { id: 'cream_cube', rarity: 'green', category: 'food', icon: 'cream', name: '奶油小方',
      desc: '她先用舌头碰了碰，然后整个脸埋了进去。抬起来的时候鼻尖是白的。' },

    /* ================= 吃 · 蓝 ================= */
    { id: 'moon_jar', rarity: 'blue', category: 'food', icon: 'moonjar', name: '月光糖罐',
      desc: '里面的糖永远不化，甜味却一直都在。她每晚打开盖子闻一闻，然后小心地放回去，一颗都没舍得吃。' },
    { id: 'honey_fish', rarity: 'blue', category: 'food', icon: 'honeyjar', name: '蜜渍小鱼',
      desc: '她把整罐藏在沙发缝里，以为你不会发现。你发现了，也没说，只是每次她叼出一条的时候，假装在看别处。' },
    { id: 'warm_chicken', rarity: 'blue', category: 'food', icon: 'chicken', name: '热乎乎的鸡胸肉',
      desc: '撕成一丝一丝的，晾到不烫口才端过去。她吃得很快，吃完舔爪子，舔了很久，像在回味一整个下午。' },

    /* ================= 吃 · 紫 ================= */
    { id: 'last_candy', rarity: 'purple', category: 'food', icon: 'candy', name: '最后一颗糖',
      desc: '糖纸已经有点皱了，是她藏了很久的那一颗。她把它推到你手边，又用爪子按住，' +
        '犹豫了一下，还是松开了。你问她不吃吗，她说她看你吃就好。' },
    { id: 'whole_river', rarity: 'purple', category: 'food', icon: 'river', name: '一整条河的鱼',
      desc: '她说她想吃鱼，你说好。然后你把一整条河都给了她——水、月光、岸边的芦苇，' +
        '还有每一尾游过的鱼。她愣了很久，最后只挑了一条最小的，说剩下的明天再吃。' },
    { id: 'warm_porridge', rarity: 'purple', category: 'food', icon: 'porridge', name: '永远温着的粥',
      desc: '不管你几点回来，掀开锅盖，它都还是温的。她不说这是她一直守着火，' +
        '只说「刚好而已」。可你尝得出来，那里面有一整天的时间。' },

    /* ================= 用 · 白 ================= */
    { id: 'coaster', rarity: 'white', category: 'care', icon: 'coaster', name: '猫爪杯垫',
      desc: '把你的杯子放在她的爪子上。她允许了，这很了不起。' },
    { id: 'small_comb', rarity: 'white', category: 'care', icon: 'comb', name: '软毛小梳子',
      desc: '她一开始不太乐意，梳到第三下就趴下了，喉咙里开始有声音。' },
    { id: 'soft_towel', rarity: 'white', category: 'care', icon: 'towel', name: '小方巾',
      desc: '擦爪子、擦脸、擦她踩过的地方。她认为这本来就是给她准备的。' },

    /* ================= 用 · 绿 ================= */
    { id: 'bell_collar', rarity: 'green', category: 'care', icon: 'bell', name: '铃铛项圈',
      desc: '走路会响，所以她更想安静地靠近你。可惜每次都被听见了。' },
    { id: 'bow', rarity: 'green', category: 'care', icon: 'bow', name: '蝴蝶结',
      desc: '她说这个太可爱了。说完就戴上了，还去镜子前面坐了一会儿。' },
    { id: 'nightlight', rarity: 'green', category: 'care', icon: 'nightlight', name: '星星小夜灯',
      desc: '留一盏灯，等她回家。她其实一直在家，只是在等你回来。' },

    /* ================= 用 · 蓝 ================= */
    { id: 'silk_mat', rarity: 'blue', category: 'care', icon: 'silkmat', name: '丝绸睡垫',
      desc: '午后三点的阳光落在上面，她蜷成一团。世界安静得只剩下呼吸声，和偶尔翻身的窸窣。你不敢动，怕吵醒她。' },
    { id: 'moon_collar', rarity: 'blue', category: 'care', icon: 'mooncollar', name: '星月项圈',
      desc: '月亮挂在她脖子上，走一步，就亮一下。夜里找她特别容易。她大概不知道，你其实一直看着。' },
    { id: 'warm_paw', rarity: 'blue', category: 'care', icon: 'warmpaw', name: '暖手猫爪',
      desc: '冬天握在手里，像握着一只不肯走的猫。温度刚刚好，不会烫，也不会凉，像是专门为你留的。' },

    /* ================= 用 · 紫 ================= */
    { id: 'snow', rarity: 'purple', category: 'care', icon: 'snow', name: '永不融化的雪',
      desc: '雪落在她白色的毛上，分不清哪一片是她的，哪一片是冬天。她低头舔了一口，掌心里就留下了一小块。' +
        '它永远不会化——就像她答应过你的那些小事，说得很轻，却一件都没忘。' },
    { id: 'crown', rarity: 'purple', category: 'care', icon: 'crown', name: '猫之皇冠',
      desc: '戴上它的那天，她坐得特别端正，下巴微微抬着，像在审阅这个小小的世界。你甚至不敢伸手。' +
        '可你刚碰到她的耳朵，她就立刻倒下来，露出肚皮，喉咙里滚出一串呼噜。皇冠是真的，撒娇也是真的。' },
    { id: 'home', rarity: 'purple', category: 'care', icon: 'home', name: '她的小屋',
      desc: '她说她不需要很大的地方。一个能晒到太阳的窗台，一个有你味道的枕头，就够了。' +
        '所以她把这座小屋收得很好，从来不随便拿出来给人看。这是她全部的家当，也是她愿意待着的地方——' +
        '她只是没有告诉你，那扇门一直朝你开着。' },

    /* ================= 玩 · 白 ================= */
    { id: 'yarn', rarity: 'white', category: 'toy', icon: 'yarn', name: '毛线球',
      desc: '滚到床底下就再也找不回来了。她也装作没看见。' },
    { id: 'wand', rarity: 'white', category: 'toy', icon: 'wand', name: '逗猫棒',
      desc: '她先是用「这很幼稚」的眼神看你，然后扑了上来。' },
    { id: 'box', rarity: 'white', category: 'toy', icon: 'box', name: '纸箱城堡',
      desc: '再贵的猫窝，也比不过一个刚拆开的纸箱。这是宇宙真理。' },

    /* ================= 玩 · 绿 ================= */
    { id: 'bird', rarity: 'green', category: 'toy', icon: 'bird', name: '会唱歌的布偶鸟',
      desc: '它只会唱一首歌，翻来覆去就那几句。她就趴在那儿，听了一遍又一遍，尾巴尖轻轻打着拍子。' },
    { id: 'feather', rarity: 'green', category: 'toy', icon: 'feather', name: '羽毛棒',
      desc: '你一挥，她就跳起来。你停下，她就用头顶你的手，催你继续。' },
    { id: 'small_ball', rarity: 'green', category: 'toy', icon: 'ball', name: '会滚的小球',
      desc: '她把它拍进墙角，再一路追过去，然后坐回来，等你再拍一次。' },

    /* ================= 玩 · 蓝 ================= */
    { id: 'galaxy_yarn', rarity: 'blue', category: 'toy', icon: 'galaxy', name: '银河毛线球',
      desc: '她的爪子在上面按了一下，一整个星系就跟着滚动起来。有几颗星星掉出来，她也不去捡，' +
        '只是趴着看它们慢慢飘回原来的位置。后来你发现，这个球滚过的每个角落，夜里都会亮起来。' },
    { id: 'moon_bell', rarity: 'blue', category: 'toy', icon: 'moonbell', name: '月光铃',
      desc: '传说铃声响的时候，梦里会出现你想见的人。她一直把这颗铃铛藏在尾巴尖下面，不轻易拿出来。' +
        '只在最好的夜里摇一下，声音很轻，短得像是错觉。你要是听见了，那就是她在想你。' },
    { id: 'paper_crane', rarity: 'blue', category: 'toy', icon: 'crane', name: '会跳舞的纸鹤',
      desc: '其实是你在动它，但她看得很认真。你松开手，它就停在那里，她便伸爪子拨一下，' +
        '等它再动起来。整个过程她能玩半小时，而你只负责在旁边看着她。' },

    /* ================= 玩 · 紫 ================= */
    { id: 'fly_moon', rarity: 'purple', category: 'toy', icon: 'flymoon', name: '会飞的月亮',
      desc: '它从窗台升起来，慢慢飘到床边，停在她枕头上面。她没有去抓，只是仰着脸看。' +
        '你说这是送给她的，她说不必送，她只要每天都能看见就好——那一晚，月亮在她屋里待到了天亮。' },
    { id: 'summer_wind', rarity: 'purple', category: 'toy', icon: 'wind', name: '整个夏天的风',
      desc: '你把它装进一个透明的口袋里，系紧，放在她床头。热得睡不着的时候打开一点，' +
        '就有六月的风跑出来，带着青草和西瓜的味道。她说这是她收到过最不讲道理的东西，' +
        '然后又问：明年夏天还有吗。' },
    { id: 'star_bottle', rarity: 'purple', category: 'toy', icon: 'starbottle', name: '装满星星的瓶子',
      desc: '白天看上去就是个普通的玻璃瓶。到了夜里，里面的星星一颗一颗亮起来，' +
        '不多不少，正好是她不在你身边的那些天。她抱着瓶子睡着了，你的名字和二十七个夜晚一起，' +
        '安安静静地躺在她的怀里。' }
  ];

  function prizeById(id) {
    for (var i = 0; i < PRIZES.length; i++) {
      if (PRIZES[i].id === id) return PRIZES[i];
    }
    return null;
  }

  // 按品质分组，保持 PRIZES 里的顺序
  function prizesOf(rarityId) {
    var out = [];
    for (var i = 0; i < PRIZES.length; i++) {
      if (PRIZES[i].rarity === rarityId) out.push(PRIZES[i]);
    }
    return out;
  }

  /* ------------------------------------------------------------ 台词 */

  var TEXTS = {
    // 通用
    noHeart: '爱心不够了。去摸摸她，或者等明天。',
    dailyGrant: '今天的三枚爱心到账了。',
    welcomeTitle: '她在这里',
    welcomeBody: '给她起个名字。之后能在设置里改。每天的爱心都从她这里来。',
    welcomePlaceholder: '它的名字',
    welcomeButton: '就这样叫她',
    welcomeEmpty: '总得有个名字吧。',
    emptyWarehouse: '还没有东西。去点一下礼盒。',
    emptyRarity: '这一档还空着。',
    emptyMail: '还没有消息。',
    emptyRoom: '先连上网络，把她的 ID 加进来，她们就能见面了。',
    emptyLetters: '还没有信。',
    // 撸猫时的随机反应。anim 决定猫身上真的动哪个部位。
    pet: [
      { t: '她尾巴扫了你一下，像是在说「继续」。', anim: 'tail' },
      { t: '尾巴尖轻轻打着拍子。', anim: 'tail' },
      { t: '耳朵抖了一下，她装作没听见。', anim: 'ear' },
      { t: '两只耳朵同时转了转，像在找什么声音。', anim: 'ear' },
      { t: '她眨了两下眼睛，慢吞吞的。', anim: 'blink' },
      { t: '她眯起眼睛看了你一会儿，又闭上了。', anim: 'blink' },
      { t: '呼噜呼噜……', anim: 'none' },
      { t: '她翻了个身，把肚皮露给了你。', anim: 'none' },
      { t: '她蹭了蹭你的手心。', anim: 'none' },
      { t: '她用头顶了顶你的手指。', anim: 'none' },
      { t: '她把爪子搭在你手上，不放。', anim: 'none' },
      { t: '她看了你一眼，又把头低回去了。', anim: 'none' }
    ],

    // 睡觉时段（0:00 - 6:59）
    sleep: '小猫正在睡觉，不要打扰她啦，或许在梦里能找到她呢',

    // 清洁太低，摸她会躲
    dirty: [
      '她往后躲了一下，毛都炸起来了……是不是该先洗个澡？',
      '她闻了闻自己，然后开始舔爪子，装作很忙的样子。',
      '她用尾巴把脸挡住了一半，不太想被摸。'
    ],

    // 饱食太低
    hungry: [
      '她趴着不动，只是看着你。肚子叫了一声，她假装不是自己。',
      '她没什么力气撒娇，只把头往你手里顶了顶。',
      '她翻了个身又翻回来，像是怎么都不舒服。也许只是饿了。'
    ],

    // 精力太低
    tired: [
      '她打了个哈欠，眼睛半睁着，摸到一半就睡着了。',
      '她努力想回应你，但头一点一点的。',
      '她趴在那儿，尾巴都懒得动。'
    ],

    // 心情太低
    sad: [
      '她背对着你坐着，尾巴尖一动不动。',
      '她看了你一眼，又低下头去。',
      '她今天好像不太想说活。'
    ],

    // 好感度条满，换到爱心
    heartFull: '好感度满了，她给了你一枚爱心。',
    heartFullRandom: [
      '好感度满了，她给了你一枚爱心。',
      '她翻过身，把一枚爱心推到你面前。',
      '她眯起眼睛笑了，你口袋里多了一枚爱心。'
    ],

    // 使用奖品时的反应
    use: {
      food: [
        '她闻了闻，很矜持地吃了一口，然后吃得很快。',
        '她一边吃一边看你，像是怕你抢。',
        '吃完她把碗推到你面前，意思是：还有吗。'
      ],
      care: [
        '她乖了一会儿，然后开始甩头。',
        '收拾完她，她自己去窗台上坐着，让你看她的背影。',
        '她不太情愿，但还是配合了。'
      ],
      toy: [
        '她扑过来，扑了个空，又立刻装作本来就想那样。',
        '她玩了很久，最后趴在玩具旁边睡着了。',
        '她抓着不放，你一松手，她就用头顶你的手。'
      ]
    },

    // 小游戏
    starOpen: '她只在傍晚想玩这个。',
    starHint: '接住越多，星星越多。十颗星可以换一次抽奖。',
    starResult: '她玩得很开心。',

    // 联网
    offline: '离线',
    online: '已连接',
    needNet: '先去设置里连上网络。',
    syncOk: '同步好了。',
    syncFail: '连不上服务器，先自己玩吧。'
  };

  /* ------------------------------------------------------------ 随机事件 */
  // 每 2 小时一个。夜里只出 nightOk 的温和事件。
  // 负面事件只动属性 / 心情 / 爱心，永远不动仓库。

  var EVENTS = [
    { id: 'ev1', kind: 'good', nightOk: true, text: '她翻出了你藏起来的零食袋子。', effects: { fullness: 8, mood: 5 } },
    { id: 'ev2', kind: 'good', nightOk: true, text: '她把自己卷成一团，睡了一整个下午。', effects: { energy: 12 } },
    { id: 'ev3', kind: 'good', nightOk: true, text: '她在你的枕头上踩了踩，然后卧下。', effects: { mood: 6 } },
    { id: 'ev4', kind: 'good', nightOk: true, text: '一只路过的猫从门缝塞进来一个球。', effects: { mood: 4 }, item: { rarity: 'white' } },
    { id: 'ev5', kind: 'good', nightOk: true, text: '她自己找到了一块晒得暖暖的地板。', effects: { mood: 5, energy: 4 } },
    { id: 'ev6', kind: 'good', nightOk: false, text: '她把爪子伸进你的杯子里，然后若无其事地舔了舔。', effects: { clean: -4, mood: 6 } },
    { id: 'ev7', kind: 'good', nightOk: true, text: '她打了个很大的哈欠，露出小小的牙。', effects: { mood: 3 } },
    { id: 'ev8', kind: 'good', nightOk: true, text: '她叼来一片叶子，放在你脚边。', effects: { mood: 7 } },
    { id: 'ev9', kind: 'good', nightOk: true, text: '她在你写字的时候，趴在了你的手背上。', effects: { mood: 5 } },
    { id: 'ev10', kind: 'good', nightOk: false, text: '她学会了新的撒娇方式：用头顶你的手心。', effects: { mood: 8 } },
    { id: 'ev11', kind: 'good', nightOk: false, text: '她追着自己的尾巴转了三圈，然后假装什么都没发生。', effects: { energy: 8, mood: 4 } },
    { id: 'ev12', kind: 'good', nightOk: true, text: '她把整条尾巴搭在你腿上，睡得很沉。', effects: { mood: 6, energy: 5 } },

    { id: 'ev13', kind: 'bad', nightOk: true, text: '她打翻了你放在桌上的水杯。', effects: { clean: -12 } },
    { id: 'ev14', kind: 'bad', nightOk: false, text: '窗外的雷声把她吓进了沙发底下，半天不肯出来。', effects: { energy: -10, mood: -4 } },
    { id: 'ev15', kind: 'bad', nightOk: false, text: '她在你的键盘上踩了一串乱码。', effects: { clean: -3, mood: -2 } },
    { id: 'ev16', kind: 'bad', nightOk: false, text: '她把纸箱咬了一个洞，还理直气壮地看着你。', effects: { clean: -5, mood: -2 } },
    { id: 'ev17', kind: 'bad', nightOk: true, text: '她一整天都没怎么吃东西。', effects: { fullness: -14 } },
    { id: 'ev18', kind: 'bad', nightOk: false, text: '她掉了一地毛，你打了三个喷嚏。', effects: { clean: -6, mood: -3 } },
    { id: 'ev19', kind: 'bad', nightOk: true, text: '她把猫砂带得满地都是。', effects: { clean: -8 } },
    { id: 'ev20', kind: 'bad', nightOk: false, text: '她半夜把你叫醒，只为了看你一眼，然后心满意足地走了。', effects: { energy: -6, hearts: -1 } }
  ];

  /* ------------------------------------------------------------ 来源文案 */
  // 控制端给的东西，在这里一律翻译成「他」。客户端不许出现后台字样。

  var SOURCE_LABEL = {
    draw: '你抽到的',
    gift: '送的',
    event: '她自己捡到的',
    mail: '从信里掉出来的',
    admin: 'Mn 放进去的'
  };

  function sourceText(from) {
    if (!from || !from.kind) return '你抽到的';
    if (from.kind === 'visitdraw') {
      return (from.name ? from.name : '朋友') + ' 为你抽到的'
    }
    if (from.kind === 'gift') {
      return (from.name ? from.name : '朋友') + ' 送的';
    }
    return SOURCE_LABEL[from.kind] || '你抽到的';
  }

  return {
    SERVER_URL: SERVER_URL,
    RARITIES: RARITIES,
    CATEGORIES: CATEGORIES,
    EFFECT: EFFECT,
    ICONS: ICONS,
    PRIZES: PRIZES,
    TEXTS: TEXTS,
    EVENTS: EVENTS,
    SOURCE_LABEL: SOURCE_LABEL,
    rarityById: rarityById,
    categoryById: categoryById,
    effectOf: effectOf,
    prizeById: prizeById,
    prizesOf: prizesOf,
    sourceText: sourceText
  };
});
