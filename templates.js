/* =====================================================================
   《蛾的写字台》大纲节拍模版纯数据包（templates.js · v2）
   ---------------------------------------------------------------------
   以后想新增或修改模版，直接照着下面的格式加一段即可
   ===================================================================== */

window.OUTLINE_TEMPLATES = {
    blank: {
        name: "空白大纲（默认）",
        rows: [
            { beat: "场次 1", hint: "这一场有什么人在，发生了什么事件？", action: "", subtext: "", done: false },
            { beat: "场次 2", hint: "冲突如何推进或转折？", action: "", subtext: "", done: false },
            { beat: "场次 3", hint: "如何收束或结尾留白？", action: "", subtext: "", done: false }
        ]
    },

    kisho: {
        name: "起承转合（短篇常用 · 4步）",
        rows: [
            { beat: "起 · 现状与钩子", hint: "交代时间地点、人物状态，抛出打破平静的钩子吸引读者", action: "", subtext: "", done: false },
            { beat: "承 · 展开与铺垫", hint: "人物顺着目标行动，关系拉近或矛盾逐步积累", action: "", subtext: "", done: false },
            { beat: "转 · 意外或情绪反转", hint: "突发变量、真相揭露，或角色做了出人意料的选择", action: "", subtext: "", done: false },
            { beat: "合 · 结局与影响", hint: "冲突结算，回收开头意象，散发情绪影响", action: "", subtext: "", done: false }
        ]
    },

    three_act: {
        name: "经典三幕式（剧本与中长篇 · 7节点）",
        rows: [
            { beat: "第一幕 · 建置", hint: "展示主角的日常世界、核心缺陷与渴望", action: "", subtext: "", done: false },
            { beat: "第一幕 · 激励事件", hint: "突发事件打破原有平衡，迫使主角必须回应", action: "", subtext: "", done: false },
            { beat: "情节点一 · 踏入新局面", hint: "主角做出不可逆的决定，正式进入主线冲突", action: "", subtext: "", done: false },
            { beat: "第二幕 · 试探与升级", hint: "主角尝试解决问题，结盟或受挫，矛盾不断加码", action: "", subtext: "", done: false },
            { beat: "中点 · 局势质变", hint: "虚假胜利或惨痛打击，游戏规则改变，退路切断", action: "", subtext: "", done: false },
            { beat: "情节点二 · 最低谷", hint: "计划全面崩盘，主角直面内心恐惧并找到真正答案", action: "", subtext: "", done: false },
            { beat: "第三幕 · 高潮与结局", hint: "终极对决/抉择，展示蜕变后的新平衡", action: "", subtext: "", done: false }
        ]
    },

    story_circle: {
        name: "丹·哈蒙故事圈（角色弧光 · 8步）",
        rows: [
            { beat: "1. 你（You）", hint: "主角身处熟悉但并不完美的舒适区", action: "", subtext: "", done: false },
            { beat: "2. 需要（Need）", hint: "某种渴望、危机或缺失浮出水面", action: "", subtext: "", done: false },
            { beat: "3. 前往（Go）", hint: "为了满足需求，跨入陌生的处境或关系", action: "", subtext: "", done: false },
            { beat: "4. 搜寻（Search）", hint: "在新环境里跌撞、适应、学习规则", action: "", subtext: "", done: false },
            { beat: "5. 找到（Find）", hint: "终于得到表面上想要的东西（或抵达核心真相）", action: "", subtext: "", done: false },
            { beat: "6. 付出（Take）", hint: "为刚才得到的一切支付沉重代价", action: "", subtext: "", done: false },
            { beat: "7. 回归（Return）", hint: "带着伤痕与收获回到原本的世界", action: "", subtext: "", done: false },
            { beat: "8. 改变（Change）", hint: "世界看似如旧，但主角已经彻底不同", action: "", subtext: "", done: false }
        ]
    },

    hero_journey: {
        name: "英雄之旅（坎贝尔/沃格勒 · 12阶段）",
        rows: [
            { beat: "1. 平凡世界", hint: "展示主角尚未启程前的日常与局限", action: "", subtext: "", done: false },
            { beat: "2. 冒险的召唤", hint: "问题、委托或异变降临，召唤主角启程", action: "", subtext: "", done: false },
            { beat: "3. 拒绝召唤", hint: "出于恐惧、责任或犹豫，试图退缩", action: "", subtext: "", done: false },
            { beat: "4. 遇见导师", hint: "获得指引、武器、秘密情报或精神推力", action: "", subtext: "", done: false },
            { beat: "5. 跨越第一道门槛", hint: "下定决心离开旧世界，不再回头", action: "", subtext: "", done: false },
            { beat: "6. 考验、盟友与敌人", hint: "摸清陌生世界法则，分清敌我，建立羁绊", action: "", subtext: "", done: false },
            { beat: "7. 逼近最深洞穴", hint: "接近核心危险区，暴风雨前的准备与紧绷", action: "", subtext: "", done: false },
            { beat: "8. 严峻考验", hint: "直面最大恐惧或生死/信念的至暗时刻", action: "", subtext: "", done: false },
            { beat: "9. 获得奖赏", hint: "挺过死劫，拿到宝物、真相或和解（喘息片刻）", action: "", subtext: "", done: false },
            { beat: "10. 归途", hint: "带着收获返程，遭遇最后的反扑或代价的追责", action: "", subtext: "", done: false },
            { beat: "11. 复活", hint: "终极考验，用一路学到的一切完成最终蜕变", action: "", subtext: "", done: false },
            { beat: "12. 满载而归", hint: "带着改变世界的“灵药”或新心境回到起点", action: "", subtext: "", done: false }
        ]
    },

    save_the_cat: {
        name: "救猫咪节拍表（布莱克·斯奈德 · 15拍）",
        rows: [
            { beat: "1. 开场画面", hint: "定下故事基调与主角“变化前”的状态快照", action: "", subtext: "", done: false },
            { beat: "2. 主题呈现", hint: "有人说出/环境暗藏全篇的人生命题（主角此时听不懂）", action: "", subtext: "", done: false },
            { beat: "3. 铺垫", hint: "交代人物关系、痛点，埋下后续要回收的伏笔", action: "", subtext: "", done: false },
            { beat: "4. 催化剂", hint: "天降变故/收到委托/意外重逢，旧生活被打破", action: "", subtext: "", done: false },
            { beat: "5. 争辩", hint: "主角纠结要不要行动，权衡风险", action: "", subtext: "", done: false },
            { beat: "6. 进入第二幕", hint: "主角主动做出选择，踏入与之前不同的全新世界", action: "", subtext: "", done: false },
            { beat: "7. B故事（副线/感情线）", hint: "承载主题的情感关系或搭档线正式展开", action: "", subtext: "", done: false },
            { beat: "8. 游戏时间", hint: "兑现预告片精彩桥段/核心爽点与拉扯桥段", action: "", subtext: "", done: false },
            { beat: "9. 中点", hint: "假胜或假败，赌注全面升高，时钟开始滴答作响", action: "", subtext: "", done: false },
            { beat: "10. 坏蛋逼近", hint: "外部压迫与内部裂痕同时恶化，团队/关系受挫", action: "", subtext: "", done: false },
            { beat: "11. 一无所有", hint: "彻底惨败，出现“死亡气息”（象征旧自我终结）", action: "", subtext: "", done: false },
            { beat: "12. 灵魂暗夜", hint: "绝望中的停顿与自省，主角终于理解主题", action: "", subtext: "", done: false },
            { beat: "13. 进入第三幕", hint: "A故事与B故事交汇，主角想出真正的破局之道", action: "", subtext: "", done: false },
            { beat: "14. 终局", hint: "实施新方案、击溃障碍、完成蜕变与情感落地", action: "", subtext: "", done: false },
            { beat: "15. 终场画面", hint: "与第1拍形成镜像对照，证明主角真的改变", action: "", subtext: "", done: false }
        ]
    }
};
