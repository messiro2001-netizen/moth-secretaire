/* =====================================================================
   《蛾的写字台 / The Secrétaire of Dustymoth》v3.4 工作台引擎（workbench.js）
   v3.4 更新：纳博科夫盒支持「当前专属 ↔ 全局通用」一键互转/复用到当前稿、跨稿改归属、批量转全局、全部翻背/翻正、实时计数与章节隔板自动联想
   v2.4 返修更新：
   1. 字数分配与计时器联动：主页与计时器下方实时显示「还需要工作 X 个 X 分钟」
      （支持在弹窗或计时器档位 5m/10m/15m/25m 随时切换并即时重算）
   2. 三阶段实用化改造：
      - 草稿：字数推进条 + 110% 冗余参考线 + 今日字数与专注块配额
      - 粗修：自动切换为 4 项结构/逻辑/防OOC核验清单 + 联动待写清单与大纲进度
      - 精修：自动切换为 4 项文风/减水词/节奏终审清单 + 交付字数区间诊断
   3. 完稿归档与旧手稿堆升级：
      - 明确记录并可随时编辑每篇完稿字数
      - 顶部常驻全馆创作总字数；输入搜索词（支持空格多关键词/点标签筛选）实时合计命中篇数与总字数
   4. 修正提示语语法错别字（「写就得」→「写就的」）
   ===================================================================== */

(function () {
    const STORAGE_KEY_V2 = "moth_secretaire_v2";
    const STORAGE_KEY_V1 = "writing_dojo_workbench_v1";
    const ORIGINAL_DOC_TITLE = document.title || "蛾的写字台";
    const VALID_BLOCKS = [5, 10, 15, 25];

    const LUHMANN_TYPES = {
        fleeting: { label: "闪念卡", desc: "短暂灵感 / 转永久后删除" },
        permanent: { label: "永久卡", desc: "独立观点 / 知识 / 灵感" },
        literature: { label: "文献卡", desc: "读书摘录 / 考据来源" },
        hub: { label: "索引卡", desc: "Hub / 某个大主题的入口目录" }
    };

    const LUHMANN_RELATIONS = {
        extend: { out: "顺延 / 深化", rev: "← 被深化于" },
        support: { out: "佐证 / 案例", rev: "← 被佐证于" },
        contradict: { out: "反驳 / 质疑", rev: "← 被质疑于" },
        analogy: { out: "类比 / 跨界联想", rev: "↔ 跨界联想" },
        derive: { out: "前置 / 衍生", rev: "← 衍生自" },
        index: { out: "收入索引", rev: "← 索引归属" }
    };

    const NABOKOV_CATS = {
        scene: "场景",
        dialogue: "台词",
        foreshadow: "伏笔",
        plot: "情节",
        imagery: "意象",
        character: "人物切片"
    };

    const STAGE_INFO = {
        draft: {
            label: "草稿",
            hint: "草稿（先把骨架和字数写出来，建议写到目标的 110%）"
        },
        rough: {
            label: "粗修",
            hint: "粗修（专注检查逻辑、人设与老板要素，不纠结措辞）"
        },
        polish: {
            label: "精修",
            hint: "精修（对照文风基准删水词、顺对话、终审交稿）"
        }
    };

    const ROUGH_CHECK_ITEMS = [
        "核对老板雷点 / OOC红线与待写清单无遗漏",
        "检查时间线、场景衔接与前后伏笔闭环",
        "确认角色行动符合人设（欲望、缺陷与关系张力）",
        "删减拖沓过渡段，理顺情绪起伏与高潮节奏"
    ];

    const POLISH_CHECK_ITEMS = [
        "对照「文风基准段落」校准全篇语感与氛围",
        "精简水词（删多余“……地”副词、削弱堆砌形容词）",
        "默读/朗读对话，检查口癖、潜台词与呼吸断句",
        "终审错别字、标点规范、排版与交稿格式"
    ];

    const ENCOURAGE_QUOTES = [
        "写一个句子也比不写好。蛾晃了晃触角，如此说道。来颗糖果奖励一下？",
        "蛾瞪大了眼睛：好厉害，可以持续创作这么久，请去泡杯茶休息一下！",
        "灯被点亮了！蛾绕着亮起来的灯泡团团打转。再这样下去，灯会变成你前进的道路吧？",
        "文字是人类宝贵的财富和艺术。蛾扑扇着翅膀。你在创造艺术和财富哦，很棒的！"
    ];

    function uid(prefix) {
        return (prefix || "id") + "_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    }

    function todayDateStr() {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return y + "-" + m + "-" + day;
    }

    function nowDateTimeStr() {
        const d = new Date();
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        const ss = String(d.getSeconds()).padStart(2, "0");
        return todayDateStr() + " " + hh + ":" + mm + ":" + ss;
    }

    // 卢曼分支编码自然排序（如 1 < 1a < 1a1 < 1a2 < 1a10 < 1b < 2 < 10）
    function tokenizeCode(code) {
        const str = String(code || "").trim().toLowerCase();
        const tokens = [];
        const parts = str.match(/\d+|[^\d]+/g) || [];
        parts.forEach(function (p) {
            if (/^\d+$/.test(p)) tokens.push({ isNum: true, val: Number(p) });
            else tokens.push({ isNum: false, val: p });
        });
        return tokens;
    }

    function compareFolgezettel(codeA, codeB) {
        const a = tokenizeCode(codeA);
        const b = tokenizeCode(codeB);
        const len = Math.max(a.length, b.length);
        for (let i = 0; i < len; i++) {
            if (i >= a.length) return -1;
            if (i >= b.length) return 1;
            const ta = a[i], tb = b[i];
            if (ta.isNum && tb.isNum) {
                if (ta.val !== tb.val) return ta.val - tb.val;
            } else if (ta.isNum !== tb.isNum) {
                return ta.isNum ? -1 : 1;
            } else {
                if (ta.val < tb.val) return -1;
                if (ta.val > tb.val) return 1;
            }
        }
        return 0;
    }

    function getNextTopCode(cards) {
        let maxNum = 0;
        (cards || []).forEach(function (c) {
            const m = String(c.code || "").trim().match(/^(\d+)/);
            if (m) {
                const n = Number(m[1]);
                if (n > maxNum) maxNum = n;
            }
        });
        return String(maxNum + 1);
    }

    function getNextChildCode(parentCode, cards) {
        const base = String(parentCode || "1").trim();
        const existing = new Set((cards || []).map(function (c) { return String(c.code || "").trim().toLowerCase(); }));
        if (/\d$/.test(base)) {
            const letters = "abcdefghijklmnopqrstuvwxyz";
            for (let i = 0; i < letters.length; i++) {
                const cand = base + letters[i];
                if (!existing.has(cand.toLowerCase())) return cand;
            }
            for (let i = 0; i < letters.length; i++) {
                const cand = base + "z" + letters[i];
                if (!existing.has(cand.toLowerCase())) return cand;
            }
            return base + "a";
        } else {
            for (let n = 1; n <= 999; n++) {
                const cand = base + n;
                if (!existing.has(cand.toLowerCase())) return cand;
            }
            return base + "1";
        }
    }

    function fmtNum(n) {
        return (Number(n) || 0).toLocaleString("zh-CN");
    }

    function cloneRows(rows) {
        return (rows || []).map(function (r) {
            return {
                beat: r.beat || "",
                hint: r.hint || "",
                action: r.action || "",
                subtext: r.subtext || "",
                done: !!r.done
            };
        });
    }

    function normalizeBoolArray(arr, len) {
        const out = [];
        for (let i = 0; i < len; i++) {
            out.push(Array.isArray(arr) ? !!arr[i] : false);
        }
        return out;
    }

    function createSlot(title) {
        const defaultRows = (window.OUTLINE_TEMPLATES && window.OUTLINE_TEMPLATES.blank)
            ? cloneRows(window.OUTLINE_TEMPLATES.blank.rows)
            : [{ beat: "场次 1", hint: "这一场有什么人在，发生了什么事件？", action: "", subtext: "", done: false }];
        return {
            id: uid("slot"),
            title: title || "委托 / 稿件 1",
            deadline: "",
            archivedAt: "",
            archivedRecordId: "",
            stage: "draft",
            targetWords: 0,
            currentWords: 0,
            dailyBaseDate: todayDateStr(),
            dailyBaseWords: 0,
            planDays: 0,
            planEndDate: "",
            speedPer15: 500,
            blockMin: 15,
            roughChecks: normalizeBoolArray(null, ROUGH_CHECK_ITEMS.length),
            polishChecks: normalizeBoolArray(null, POLISH_CHECK_ITEMS.length),
            coreConcept: "",
            redLines: "",
            checklist: [],
            characters: [],
            styleRef: "",
            wordBank: "",
            outline: defaultRows,
            notes: "",
            discarded: []
        };
    }

    function normalizeSlot(raw) {
        const s = createSlot(raw && raw.title ? raw.title : "委托 / 稿件 1");
        if (!raw || typeof raw !== "object") return s;
        s.id = raw.id || s.id;
        s.title = raw.title || s.title;
        if (raw.deadline) {
            s.deadline = raw.deadline.length === 10 ? (raw.deadline + "T23:59") : raw.deadline;
        }
        s.archivedAt = raw.archivedAt ? String(raw.archivedAt) : "";
        s.archivedRecordId = raw.archivedRecordId ? String(raw.archivedRecordId) : "";
        s.stage = STAGE_INFO[raw.stage] ? raw.stage : "draft";
        s.targetWords = Math.max(0, Number(raw.targetWords) || 0);
        s.currentWords = Math.max(0, Number(raw.currentWords) || 0);
        s.dailyBaseDate = raw.dailyBaseDate ? String(raw.dailyBaseDate) : "";
        s.dailyBaseWords = (raw.dailyBaseDate && typeof raw.dailyBaseWords !== "undefined")
            ? Math.max(0, Number(raw.dailyBaseWords) || 0)
            : s.currentWords;
        s.planDays = Math.max(0, Number(raw.planDays) || 0);
        s.planEndDate = raw.planEndDate ? String(raw.planEndDate) : "";
        s.speedPer15 = Math.max(1, Number(raw.speedPer15) || 500);
        s.blockMin = VALID_BLOCKS.includes(Number(raw.blockMin)) ? Number(raw.blockMin) : 15;
        s.roughChecks = normalizeBoolArray(raw.roughChecks, ROUGH_CHECK_ITEMS.length);
        s.polishChecks = normalizeBoolArray(raw.polishChecks, POLISH_CHECK_ITEMS.length);
        s.coreConcept = raw.coreConcept || "";
        s.redLines = raw.redLines || "";
        s.checklist = Array.isArray(raw.checklist) ? raw.checklist.map(function (c) {
            return { text: String(c.text || ""), done: !!c.done };
        }) : [];
        if (Array.isArray(raw.characters)) {
            s.characters = raw.characters.map(function (ch) {
                return {
                    id: ch.id || uid("char"),
                    name: ch.name || "未命名角色",
                    tag: ch.tag || "",
                    bio: ch.bio || "",
                    open: !!ch.open
                };
            });
        } else if (typeof raw.characters === "string" && raw.characters.trim()) {
            s.characters = [{
                id: uid("char"),
                name: "角色速查（旧版迁移）",
                tag: "来自 v1 记录",
                bio: raw.characters,
                open: true
            }];
        }
        s.styleRef = raw.styleRef || "";
        s.wordBank = raw.wordBank || "";
        s.outline = Array.isArray(raw.outline) && raw.outline.length ? cloneRows(raw.outline) : s.outline;
        s.notes = raw.notes || "";
        s.discarded = Array.isArray(raw.discarded) ? raw.discarded.map(function (d) {
            return {
                id: d.id || uid("disc"),
                text: String(d.text || ""),
                note: String(d.note || ""),
                createdAt: d.createdAt || nowDateTimeStr()
            };
        }).filter(function (d) { return d.text.trim(); }) : [];
        return s;
    }

    function createDefaultGlobal() {
        return {
            cards: [],
            nabokovCards: [],
            ledger: [],
            archive: [],
            stats: {
                totalLamps: 0,
                todayDate: todayDateStr(),
                todayCount: 0
            },
            backupMeta: {
                lastBackupAt: 0,
                changesSinceBackup: 0
            }
        };
    }

    function normalizeGlobal(raw) {
        const g = createDefaultGlobal();
        if (!raw || typeof raw !== "object") return g;
        if (Array.isArray(raw.cards)) {
            let autoIdx = 1;
            g.cards = raw.cards.map(function (c) {
                const code = (c.code && String(c.code).trim()) ? String(c.code).trim() : String(autoIdx++);
                const type = LUHMANN_TYPES[c.type] ? c.type : "permanent";
                const links = Array.isArray(c.links) ? c.links.filter(function (lk) {
                    return lk && lk.targetId;
                }).map(function (lk) {
                    return {
                        targetId: String(lk.targetId),
                        rel: LUHMANN_RELATIONS[lk.rel] ? lk.rel : "extend",
                        note: String(lk.note || "")
                    };
                }) : [];
                return {
                    id: c.id || uid("card"),
                    code: code,
                    type: type,
                    title: String(c.title || "未命名卡片"),
                    source: String(c.source || ""),
                    tags: Array.isArray(c.tags) ? c.tags.filter(Boolean) : [],
                    body: String(c.body || ""),
                    links: links,
                    createdAt: c.createdAt || nowDateTimeStr()
                };
            });
        }
        if (Array.isArray(raw.nabokovCards)) {
            g.nabokovCards = raw.nabokovCards.map(function (nc, idx) {
                return {
                    id: nc.id || uid("nab"),
                    slotId: String(nc.slotId || ""),
                    category: NABOKOV_CATS[nc.category] ? nc.category : "scene",
                    chapter: String(nc.chapter || ""),
                    title: String(nc.title || "未命名索引卡"),
                    front: String(nc.front || ""),
                    backTime: String(nc.backTime || ""),
                    backLexicon: String(nc.backLexicon || ""),
                    backForeshadow: String(nc.backForeshadow || ""),
                    backNote: String(nc.backNote || ""),
                    order: typeof nc.order === "number" ? nc.order : idx,
                    createdAt: nc.createdAt || nowDateTimeStr()
                };
            });
        }
        if (Array.isArray(raw.ledger)) {
            g.ledger = raw.ledger.map(function (item) {
                return {
                    id: item.id || uid("log"),
                    date: item.date || todayDateStr(),
                    words: Math.max(0, Number(item.words) || 0),
                    minutes: Math.max(0, Number(item.minutes) || 0),
                    note: String(item.note || ""),
                    source: item.source || "manual"
                };
            });
        }
        if (Array.isArray(raw.archive)) {
            g.archive = raw.archive.map(function (a) {
                return {
                    id: a.id || uid("arc"),
                    title: String(a.title || "未命名完稿"),
                    client: String(a.client || ""),
                    tags: Array.isArray(a.tags) ? a.tags.filter(Boolean) : [],
                    words: Math.max(0, Number(a.words) || 0),
                    finishedAt: a.finishedAt || todayDateStr(),
                    note: String(a.note || "")
                };
            });
        }
        if (raw.stats && typeof raw.stats === "object") {
            g.stats.totalLamps = Math.max(0, Number(raw.stats.totalLamps) || 0);
            g.stats.todayDate = raw.stats.todayDate || todayDateStr();
            g.stats.todayCount = g.stats.todayDate === todayDateStr() ? Math.max(0, Number(raw.stats.todayCount) || 0) : 0;
        }
        if (raw.backupMeta && typeof raw.backupMeta === "object") {
            g.backupMeta.lastBackupAt = Math.max(0, Number(raw.backupMeta.lastBackupAt) || 0);
            g.backupMeta.changesSinceBackup = Math.max(0, Number(raw.backupMeta.changesSinceBackup) || 0);
        }
        return g;
    }

    function loadState() {
        try {
            const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
            if (rawV2) {
                const parsed = JSON.parse(rawV2);
                if (parsed && Array.isArray(parsed.slots) && parsed.slots.length > 0) {
                    const slots = parsed.slots.map(normalizeSlot);
                    let tab = parsed.activeTab || "anchor";
                    if (tab === "timer") tab = "drafts";
                    return {
                        activeSlotId: parsed.activeSlotId || slots[0].id,
                        activeTab: tab,
                        activeSubTab: parsed.activeSubTab || "cards",
                        activeCardMode: parsed.activeCardMode === "nabokov" ? "nabokov" : "luhmann",
                        slots: slots,
                        global: normalizeGlobal(parsed.global)
                    };
                }
            }
            const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
            if (rawV1) {
                const parsedV1 = JSON.parse(rawV1);
                if (parsedV1 && Array.isArray(parsedV1.slots) && parsedV1.slots.length > 0) {
                    const slots = parsedV1.slots.map(normalizeSlot);
                    return {
                        activeSlotId: parsedV1.activeSlotId || slots[0].id,
                        activeTab: "anchor",
                        activeSubTab: "cards",
                        activeCardMode: "luhmann",
                        slots: slots,
                        global: createDefaultGlobal()
                    };
                }
            }
        } catch (e) {
            console.warn("读取本地缓存失败，已使用初始状态", e);
        }
        const first = createSlot("委托 / 稿件 1");
        return {
            activeSlotId: first.id,
            activeTab: "anchor",
            activeSubTab: "cards",
            activeCardMode: "luhmann",
            slots: [first],
            global: createDefaultGlobal()
        };
    }

    let state = loadState();
    let pendingTemplateKey = null;
    let pendingImportPayload = null;
    let editingArchiveId = null;
    let archivingSlotId = null;
    let activeCardTag = "__ALL__";
    let activeCardType = "__ALL__";
    let luhmannSortMode = "code"; // "code" | "time"
    let cardSearchText = "";
    let pendingBranchParentId = null;
    let linkingSourceCardId = null;
    let editingLuhmannId = null;

    let nabScope = "slot"; // "slot" | "global"
    let nabChapterFilter = "__ALL__";
    let nabCatFilter = "__ALL__";
    let nabSearchText = "";
    let nabFlippedIds = new Set();
    let editingNabId = null;
    let discardCollapsed = false;
    let lastNotesCursorPos = null;
    let archiveSearchText = "";
    let lastEditCountAt = 0;

    // 常驻计时器状态（基于真实时间戳，防后台标签页降频变慢）
    let timerPresetMin = getActiveSlot().blockMin || 15;
    let timerTotalSec = timerPresetMin * 60;
    let timerRemainSec = timerTotalSec;
    let timerEndTimestamp = null;
    let timerInterval = null;
    let lastFinishedMinutes = timerPresetMin;
    let checkinSlotId = null;
    let pendingUnloggedFocusMin = 0;

    function getActiveSlot() {
        let slot = state.slots.find(function (s) { return s.id === state.activeSlotId; });
        if (!slot) {
            slot = state.slots[0];
            state.activeSlotId = slot.id;
        }
        return slot;
    }

    // 将绑定到已删除/已清空槽位的纳博科夫卡安全迁移到「全局通用」，杜绝幽灵数据
    function rescueSlotNabokovCards(deletedSlotId, fallbackChapter) {
        let moved = 0;
        state.global.nabokovCards.forEach(function (nc) {
            if (nc.slotId === deletedSlotId) {
                nc.slotId = "";
                if (!nc.chapter && fallbackChapter) {
                    nc.chapter = fallbackChapter;
                }
                moved += 1;
            }
        });
        return moved;
    }

    function rescueOrphanedNabokovCards() {
        const validIds = new Set(state.slots.map(function (s) { return s.id; }));
        let moved = 0;
        state.global.nabokovCards.forEach(function (nc) {
            if (nc.slotId && !validIds.has(nc.slotId)) {
                nc.slotId = "";
                moved += 1;
            }
        });
        return moved;
    }

    function ensureTodayStats() {
        const td = todayDateStr();
        if (state.global.stats.todayDate !== td) {
            state.global.stats.todayDate = td;
            state.global.stats.todayCount = 0;
        }
    }

    function ensureBackupMeta() {
        if (!state.global.backupMeta || typeof state.global.backupMeta !== "object") {
            state.global.backupMeta = { lastBackupAt: 0, changesSinceBackup: 0 };
        }
        return state.global.backupMeta;
    }

    function markBackedUp() {
        const bm = ensureBackupMeta();
        bm.lastBackupAt = Date.now();
        bm.changesSinceBackup = 0;
        saveState(false);
        renderBackupReminder();
    }

    function renderBackupReminder() {
        const btn = document.getElementById("wb-backup-remind");
        if (!btn) return;
        const bm = ensureBackupMeta();
        const totalItems = state.global.cards.length + state.global.nabokovCards.length + state.global.ledger.length + state.global.archive.length;
        const hasAnyContent = totalItems > 0 || state.slots.some(function (s) {
            return (s.notes && s.notes.trim()) || (s.coreConcept && s.coreConcept.trim()) ||
                s.characters.length > 0 || s.checklist.length > 0;
        });

        if (!hasAnyContent) {
            btn.classList.remove("show");
            return;
        }

        const now = Date.now();
        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
        let label = "";

        if (!bm.lastBackupAt) {
            if (totalItems >= 5 || bm.changesSinceBackup >= 8) {
                label = "● 建议备份（尚未备份）";
            }
        } else {
            const elapsed = now - bm.lastBackupAt;
            const days = Math.floor(elapsed / (24 * 60 * 60 * 1000));
            if (elapsed >= sevenDaysMs && bm.changesSinceBackup > 0) {
                label = "● 距上次备份已 " + days + " 天";
            } else if (bm.changesSinceBackup >= 20) {
                label = "● 已有较多更新，建议备份";
            }
        }

        if (label) {
            btn.textContent = label;
            btn.classList.add("show");
        } else {
            btn.classList.remove("show");
        }
    }

    function saveState(trackEdit) {
        try {
            if (trackEdit !== false) {
                const nowMs = Date.now();
                if (trackEdit === "major" || nowMs - lastEditCountAt > 20000) {
                    const bm = ensureBackupMeta();
                    bm.changesSinceBackup += 1;
                    lastEditCountAt = nowMs;
                }
            }
            localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
            const statusEl = document.getElementById("wb-save-status");
            if (statusEl) {
                const now = new Date();
                const hh = String(now.getHours()).padStart(2, "0");
                const mm = String(now.getMinutes()).padStart(2, "0");
                const ss = String(now.getSeconds()).padStart(2, "0");
                statusEl.textContent = "已自动保存 " + hh + ":" + mm + ":" + ss;
            }
            renderBackupReminder();
        } catch (e) {
            console.warn("保存本地缓存失败", e);
        }
    }

    let toastTimer = null;
    function showToast(msg) {
        const el = document.getElementById("wb-toast");
        if (!el) return;
        el.textContent = msg;
        el.classList.add("show");
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            el.classList.remove("show");
        }, 2200);
    }

    function countChars(text) {
        if (!text) return 0;
        return text.replace(/\s+/g, "").length;
    }

    function parseDeadlineDate(dtStr) {
        if (!dtStr) return null;
        const normalized = dtStr.length === 10 ? (dtStr + "T23:59") : dtStr;
        const d = new Date(normalized);
        return isNaN(d.getTime()) ? null : d;
    }

    function calcDeadlineBadge(dtStr) {
        const target = parseDeadlineDate(dtStr);
        if (!target) return { text: "点击设置截稿日", cls: "" };
        const diffMs = target.getTime() - Date.now();
        if (diffMs < 0) {
            const absMin = Math.floor(Math.abs(diffMs) / 60000);
            const days = Math.floor(absMin / 1440);
            const hours = Math.floor((absMin % 1440) / 60);
            return { text: "已超时 " + days + " 天 " + hours + " 小时", cls: "danger" };
        }
        const totalMin = Math.ceil(diffMs / 60000);
        if (totalMin < 60) {
            return { text: "还剩最后 " + Math.max(1, totalMin) + " 分钟！", cls: "danger" };
        }
        const totalHours = Math.floor(totalMin / 60);
        const remMin = totalMin % 60;
        if (totalHours < 24) {
            return { text: "距截稿仅剩 " + totalHours + " 小时 " + remMin + " 分钟", cls: "warn" };
        }
        const days = Math.floor(totalHours / 24);
        const remHours = totalHours % 24;
        return { text: "距截稿还有 " + days + " 天 " + remHours + " 小时", cls: days >= 3 ? "ok" : "warn" };
    }

    function calcDeadlineShortSuffix(dtStr) {
        const target = parseDeadlineDate(dtStr);
        if (!target) return "";
        const diffMs = target.getTime() - Date.now();
        if (diffMs < 0) {
            const absMin = Math.floor(Math.abs(diffMs) / 60000);
            const days = Math.floor(absMin / 1440);
            if (days >= 1) return " [超时" + days + "天]";
            const hours = Math.max(1, Math.floor(absMin / 60));
            return " [超时" + hours + "小时]";
        }
        const totalMin = Math.ceil(diffMs / 60000);
        if (totalMin < 60) return " [剩" + Math.max(1, totalMin) + "分]";
        const totalHours = Math.floor(totalMin / 60);
        if (totalHours < 24) return " [剩" + totalHours + "小时]";
        const days = Math.floor(totalHours / 24);
        return " [剩" + days + "天]";
    }

    function parseDateStrLocal(dateStr) {
        if (!dateStr || typeof dateStr !== "string") return null;
        const parts = dateStr.split("-");
        if (parts.length !== 3) return null;
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return isNaN(d.getTime()) ? null : d;
    }

    function formatDateLocal(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return y + "-" + m + "-" + day;
    }

    function addDaysToDateStr(dateStr, deltaDays) {
        const d = parseDateStrLocal(dateStr) || new Date();
        const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (Number(deltaDays) || 0));
        return formatDateLocal(next);
    }

    function diffCalendarDays(fromDateStr, toDateStr) {
        const a = parseDateStrLocal(fromDateStr);
        const b = parseDateStrLocal(toDateStr);
        if (!a || !b) return 0;
        return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
    }

    function getDeadlineCalendarDateStr(dtStr) {
        const target = parseDeadlineDate(dtStr);
        if (!target) return "";
        // 若截稿时间恰好填在 00:00，按前一天 23:59 计，避免多算一天幽灵工作日
        const adjusted = (target.getHours() === 0 && target.getMinutes() === 0)
            ? new Date(target.getTime() - 60000)
            : target;
        return formatDateLocal(adjusted);
    }

    // 按自然日计算距截稿日包含今天在内的剩余工作天数（当天内稳定不变，不会中途突变）
    function calcDaysToDeadline(dtStr) {
        const ddlDay = getDeadlineCalendarDateStr(dtStr);
        if (!ddlDay) return 0;
        const diff = diffCalendarDays(todayDateStr(), ddlDay);
        if (diff <= 0) return 1;
        return diff + 1;
    }

    function calcRemainingPlanDays(slot) {
        const ddlDays = calcDaysToDeadline(slot.deadline);
        let planRem = 0;
        if (slot.planEndDate) {
            const diff = diffCalendarDays(todayDateStr(), slot.planEndDate);
            planRem = Math.max(1, diff + 1);
        } else if (slot.planDays > 0) {
            planRem = slot.planDays;
        }
        if (planRem > 0 && ddlDays > 0) {
            return Math.min(planRem, ddlDays);
        }
        return planRem > 0 ? planRem : ddlDays;
    }

    // 锁定每日起始字数基线：跨自然日自动把昨日收工总字数记为今日起点
    function ensureDailyBaseline(slot) {
        const td = todayDateStr();
        let changed = false;
        if (slot.dailyBaseDate !== td) {
            slot.dailyBaseDate = td;
            slot.dailyBaseWords = Math.max(0, Number(slot.currentWords) || 0);
            changed = true;
        }
        if (slot.planDays > 0 && !slot.planEndDate) {
            slot.planEndDate = addDaysToDateStr(td, slot.planDays - 1);
            changed = true;
        }
        if (changed) {
            try {
                localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
            } catch (e) { /* 静默忽略 */ }
        }
    }

    // 统一计算字数配额与专注块数量（以今日起始字数为锚点，写完今日配额即提示休息）
    function calcWorkloadMetrics(slot) {
        ensureDailyBaseline(slot);
        const target = Math.max(0, Number(slot.targetWords) || 0);
        const current = Math.max(0, Number(slot.currentWords) || 0);
        const remain = Math.max(0, target - current);
        const rawDailyBase = Math.max(0, Number(slot.dailyBaseWords) || 0);
        // 若删改字数或修正输错导致当前字数低于今日起始字数，自动回退基准防止出现「还需写 0 字」
        const dailyBase = Math.min(rawDailyBase, current);
        const startRemain = Math.max(0, target - dailyBase);
        const writtenToday = Math.max(0, current - dailyBase);

        const speed15 = Math.max(1, Number(slot.speedPer15) || 500);
        const blockMin = VALID_BLOCKS.includes(Number(slot.blockMin)) ? Number(slot.blockMin) : timerPresetMin;
        const speedPerMin = speed15 / 15;
        const wordsPerBlock = Math.max(1, speedPerMin * blockMin);

        const ddlDay = getDeadlineCalendarDateStr(slot.deadline);
        const isDeadlineTodayOrOverdue = !!(ddlDay && diffCalendarDays(todayDateStr(), ddlDay) <= 0);
        const days = calcRemainingPlanDays(slot);
        const isFinalDay = days === 1 && (!!slot.planEndDate || slot.planDays === 1 || isDeadlineTodayOrOverdue);
        const hasPlan = days > 0;

        const totalBlocks = remain > 0 ? Math.max(1, Math.ceil(remain / wordsPerBlock)) : 0;

        let dailyTarget = 0;
        let todayRemain = 0;
        let todayBlocks = 0;
        let todayDone = false;
        let todayOver = 0;

        if (target > 0 && hasPlan) {
            if (isFinalDay) {
                dailyTarget = startRemain;
                todayRemain = remain;
                todayBlocks = totalBlocks;
            } else if (startRemain > 0) {
                dailyTarget = Math.ceil(startRemain / days);
                todayRemain = Math.max(0, dailyTarget - writtenToday);
                if (remain > 0 && todayRemain === 0) {
                    todayDone = true;
                    todayOver = Math.max(0, writtenToday - dailyTarget);
                } else if (todayRemain > 0) {
                    todayBlocks = Math.max(1, Math.ceil(todayRemain / wordsPerBlock));
                }
            }
        }

        return {
            target: target,
            current: current,
            remain: remain,
            dailyBase: dailyBase,
            writtenToday: writtenToday,
            speed15: speed15,
            blockMin: blockMin,
            isFinalDay: isFinalDay,
            isDeadlineTodayOrOverdue: isDeadlineTodayOrOverdue,
            hasPlan: hasPlan,
            days: days,
            totalBlocks: totalBlocks,
            dailyTarget: dailyTarget,
            todayRemain: todayRemain,
            todayBlocks: todayBlocks,
            todayDone: todayDone,
            todayOver: todayOver
        };
    }

    function downloadFile(filename, content, mimeType) {
        const blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    function safeFileName(name) {
        return String(name || "moth_backup").replace(/[\\/:*?"<>|]/g, "_");
    }

    function makeJsonBackupContent(scope, dataObj) {
        const payload = {
            app: "the_secretaire_of_dustymoth",
            version: 2,
            scope: scope,
            exportedAt: nowDateTimeStr(),
            data: dataObj
        };
        return JSON.stringify(payload, null, 2) + "\n";
    }

    function parseBackupText(rawText) {
        const text = String(rawText || "").replace(/^\uFEFF/, "").trim();
        let parsed = null;
        try {
            // 优先按标准 .json 解析
            parsed = JSON.parse(text);
        } catch (e) {
            // 兼容旧版 .js 备份文件（提取最外层花括号中的 JSON 数据）
            const firstBrace = text.indexOf("{");
            const lastBrace = text.lastIndexOf("}");
            if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
                throw new Error("未在文件中找到有效的备份数据结构");
            }
            parsed = JSON.parse(text.slice(firstBrace, lastBrace + 1));
        }
        if (!parsed || typeof parsed !== "object") {
            throw new Error("备份格式无效");
        }
        if (parsed.scope && parsed.data) return parsed;
        if (Array.isArray(parsed.slots) || parsed.global) {
            return { scope: "all", version: 2, data: parsed };
        }
        throw new Error("无法识别的备份内容");
    }

    function syncTimerPresetTo(mins, keepRunning) {
        const validMin = VALID_BLOCKS.includes(Number(mins)) ? Number(mins) : 15;
        const isMidSession = !!timerInterval || (timerRemainSec > 0 && timerRemainSec < timerTotalSec);
        if (keepRunning && isMidSession) {
            return;
        }
        timerPresetMin = validMin;
        document.querySelectorAll(".wb-preset-link").forEach(function (b) {
            b.classList.toggle("active", Number(b.dataset.min) === validMin);
        });
        stopTimer();
        timerTotalSec = validMin * 60;
        timerRemainSec = timerTotalSec;
        lastFinishedMinutes = validMin;
        updateTimerUI();
    }

    // ==================== 构建界面 ====================
    function buildUI() {
        const mobBar = document.createElement("div");
        mobBar.id = "wb-mobile-bar";
        mobBar.innerHTML =
            '<div class="wb-mob-tabs">' +
            '  <button type="button" class="wb-mob-btn active" data-mob="dojo">蛾的小书房</button>' +
            '  <button type="button" class="wb-mob-btn" data-mob="wb">蛾式工作台</button>' +
            '</div>' +
            '<button type="button" class="wb-link-btn" id="wb-mob-theme">日/夜</button>';
        document.body.appendChild(mobBar);

        mobBar.querySelectorAll(".wb-mob-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const mode = btn.dataset.mob;
                mobBar.querySelectorAll(".wb-mob-btn").forEach(function (b) {
                    b.classList.toggle("active", b === btn);
                });
                document.body.classList.toggle("wb-mobile-show-wb", mode === "wb");
            });
        });

        document.getElementById("wb-mob-theme").addEventListener("click", function () {
            const inkThemeBtn = document.getElementById("theme-switch");
            if (inkThemeBtn) inkThemeBtn.click();
            else document.body.classList.toggle("dark");
        });

        const root = document.createElement("aside");
        root.id = "wb-root";
        root.innerHTML =
            '<div class="wb-header">' +
            '  <!-- Band 1：文档切换与操作 -->' +
            '  <div class="wb-doc-bar">' +
            '    <select id="wb-slot-select" class="wb-slot-select" title="切换稿件"></select>' +
            '    <div class="wb-doc-actions">' +
            '      <button type="button" class="wb-link-btn" id="wb-slot-rename">改名</button>' +
            '      <button type="button" class="wb-link-btn" id="wb-slot-add">+ 新稿件</button>' +
            '      <button type="button" class="wb-link-btn accent" id="wb-slot-archive">完稿归档</button>' +
            '      <button type="button" class="wb-link-btn danger" id="wb-slot-del">删除</button>' +
            '    </div>' +
            '  </div>' +

            '  <!-- Band 2：左截稿 ｜ 右常驻计时器 -->' +
            '  <div class="wb-instrument-grid">' +
            '    <div class="wb-inst-cell">' +
            '      <div class="wb-inst-top">' +
            '        <span id="wb-deadline-kicker" class="wb-kicker">截稿时间</span>' +
            '        <span id="wb-deadline-badge" class="wb-deadline-readout">点击设置截稿日</span>' +
            '      </div>' +
            '      <input type="datetime-local" id="wb-deadline" class="wb-date-input">' +
            '      <div id="wb-archived-bar" class="wb-row" style="display:none;justify-content:space-between;">' +
            '        <span id="wb-archived-orig-ddl" class="wb-hint" style="font-family:var(--font-mono);"></span>' +
            '        <button type="button" class="wb-link-btn" id="wb-unarchive-slot">恢复进行中</button>' +
            '      </div>' +
            '    </div>' +
            '    <div class="wb-inst-cell wb-inst-timer">' +
            '      <div class="wb-timer-main">' +
            '        <span id="wb-timer-display" class="wb-timer-clock">15:00</span>' +
            '        <div class="wb-timer-inline-ctrl">' +
            '          <button type="button" class="wb-btn wb-btn-sm wb-btn-primary" id="wb-timer-toggle">开始</button>' +
            '          <button type="button" class="wb-link-btn" id="wb-timer-reset">重置</button>' +
            '        </div>' +
            '      </div>' +
            '      <div class="wb-timer-sub">' +
            '        <div class="wb-presets-inline">' +
            '          <button type="button" class="wb-preset-link" data-min="5" title="5分·破冰">5m</button>' +
            '          <button type="button" class="wb-preset-link" data-min="10" title="10分·倾泻">10m</button>' +
            '          <button type="button" class="wb-preset-link active" data-min="15" title="15分·练笔">15m</button>' +
            '          <button type="button" class="wb-preset-link" data-min="25" title="25分·专注">25m</button>' +
            '        </div>' +
            '        <span id="wb-lamp-bar" class="wb-lamp-mini"></span>' +
            '      </div>' +
            '      <div id="wb-timer-plan" class="wb-timer-plan"></div>' +
            '    </div>' +
            '  </div>' +

            '  <!-- 专注结束后弹出的非阻塞打卡抽屉 -->' +
            '  <div id="wb-encourage-box" class="wb-checkin-drawer">' +
            '    <div id="wb-encourage-quote" class="wb-encourage-quote"></div>' +
            '    <div id="wb-checkin-slot-hint" class="wb-hint" style="font-weight:600;color:var(--ink-secondary);"></div>' +
            '    <div class="wb-row">' +
            '      <span class="wb-hint">上轮总字数</span>' +
            '      <input type="number" min="0" id="wb-checkin-prev" class="wb-inline-num" placeholder="0" title="默认填入上轮已写字数，也可手动修正">' +
            '      <span class="wb-hint">→ 现在总字数</span>' +
            '      <input type="number" min="0" id="wb-checkin-now" class="wb-inline-num" style="width:94px;" placeholder="填当前总字数">' +
            '      <span id="wb-checkin-delta" class="wb-hint" style="font-family:var(--font-mono);font-weight:700;"></span>' +
            '    </div>' +
            '    <div class="wb-row">' +
            '      <label class="wb-hint" style="display:flex;align-items:center;gap:4px;"><input type="checkbox" id="wb-checkin-sync" checked> 同步更新为当前已写字数</label>' +
            '      <button type="button" class="wb-btn wb-btn-sm wb-btn-accent" id="wb-checkin-save">记入手账</button>' +
            '      <button type="button" class="wb-link-btn" id="wb-checkin-skip">这次不记</button>' +
            '    </div>' +
            '  </div>' +

            '  <!-- Band 3：写作阶段感知进度区 -->' +
            '  <div class="wb-progress-band">' +
            '    <div class="wb-progress-top">' +
            '      <div class="wb-stage-group">' +
            '        <div class="wb-seg" id="wb-stage-seg">' +
            '          <button type="button" class="wb-seg-btn" data-stage="draft">草稿</button>' +
            '          <button type="button" class="wb-seg-btn" data-stage="rough">粗修</button>' +
            '          <button type="button" class="wb-seg-btn" data-stage="polish">精修</button>' +
            '        </div>' +
            '        <span id="wb-stage-hint" class="wb-hint"></span>' +
            '      </div>' +
            '      <div class="wb-words-inline">' +
            '        <span>已写</span>' +
            '        <input type="number" min="0" id="wb-current-words" class="wb-inline-num" placeholder="0">' +
            '        <span>/ 目标</span>' +
            '        <input type="number" min="0" id="wb-target-words" class="wb-inline-num" placeholder="5000">' +
            '        <button type="button" class="wb-link-btn accent" id="wb-quota-open" style="margin-left:6px;">字数分配</button>' +
            '      </div>' +
            '    </div>' +
            '    <div class="wb-progress-track"><div id="wb-progress-fill" class="wb-progress-fill"></div></div>' +
            '    <div class="wb-progress-meta">' +
            '      <span id="wb-progress-text">尚未设定目标字数</span>' +
            '      <span id="wb-quota-text" class="wb-quota-readout"></span>' +
            '    </div>' +
            '    <!-- 粗修 / 精修专属自检反馈区 -->' +
            '    <div id="wb-stage-panel" class="wb-stage-panel">' +
            '      <div class="wb-stage-panel-head">' +
            '        <span id="wb-stage-panel-summary"></span>' +
            '        <button type="button" class="wb-link-btn accent" id="wb-stage-shortcut"></button>' +
            '      </div>' +
            '      <div id="wb-stage-checklist" class="wb-stage-checklist"></div>' +
            '    </div>' +
            '  </div>' +
            '</div>' +

            '<!-- 5 个主页签 -->' +
            '<div class="wb-tabs">' +
            '  <button type="button" class="wb-tab" data-tab="anchor">需求 / 人设</button>' +
            '  <button type="button" class="wb-tab" data-tab="outline">场景 / 大纲</button>' +
            '  <button type="button" class="wb-tab" data-tab="style">文风 / 词库</button>' +
            '  <button type="button" class="wb-tab" data-tab="drafts">大草稿箱</button>' +
            '  <button type="button" class="wb-tab" data-tab="global">全局抽屉</button>' +
            '</div>' +

            '<div class="wb-body">' +
            '  <!-- 页签 1：需求 / 人设 -->' +
            '  <div class="wb-pane" data-pane="anchor">' +
            '    <section class="wb-section">' +
            '      <div class="wb-sec-head"><span class="wb-sec-title">核心概念 / Logline</span><span class="wb-hint">最想表达的概念与故事主轴</span></div>' +
            '      <textarea id="wb-core" class="wb-textarea" rows="3" placeholder="用不超过100字总结这篇稿件或角色的核心概念"></textarea>' +
            '    </section>' +
            '    <section class="wb-section wb-redline-sec">' +
            '      <div class="wb-sec-head"><span class="wb-sec-title accent">老板雷点 / OOC红线</span><span class="wb-hint">随时检查是否踩雷</span></div>' +
            '      <textarea id="wb-redlines" class="wb-textarea" rows="2" placeholder="例如：角色A不会哭、禁止烂梗、不点破心意"></textarea>' +
            '    </section>' +
            '    <section class="wb-section">' +
            '      <div class="wb-sec-head"><span class="wb-sec-title">待写要素清单</span><span class="wb-hint">写过了就勾掉，防止忘记写</span></div>' +
            '      <div class="wb-row">' +
            '        <input type="text" id="wb-check-input" class="wb-input" style="flex:1;" placeholder="输入老板要求必须要有的内容，按回车添加新条目。">' +
            '        <button type="button" class="wb-btn wb-btn-primary" id="wb-check-btn">添加</button>' +
            '      </div>' +
            '      <div id="wb-check-list" class="wb-check-list"></div>' +
            '    </section>' +
            '    <section class="wb-section">' +
            '      <div class="wb-sec-head">' +
            '        <span class="wb-sec-title">角色速查卡片 <span class="wb-hint">· 点击标题展开或收起</span></span>' +
            '        <button type="button" class="wb-link-btn accent" id="wb-char-add">+ 新增角色</button>' +
            '      </div>' +
            '      <div id="wb-char-list" class="wb-char-list"></div>' +
            '    </section>' +
            '  </div>' +

            '  <!-- 页签 2：场景 / 大纲 -->' +
            '  <div class="wb-pane" data-pane="outline">' +
            '    <section class="wb-section">' +
            '      <div class="wb-sec-head"><span class="wb-sec-title">大纲节拍模版</span><span class="wb-hint">默认空白，点击切换</span></div>' +
            '      <div class="wb-row">' +
            '        <select id="wb-tpl-select" class="wb-tpl-select"></select>' +
            '        <button type="button" class="wb-btn wb-btn-primary" id="wb-tpl-apply">套用模版</button>' +
            '      </div>' +
            '      <div id="wb-tpl-confirm" class="wb-confirm-box">' +
            '        <span>当前大纲里已经有内容，请选择修改方案</span>' +
            '        <div class="wb-row">' +
            '          <button type="button" class="wb-btn wb-btn-sm wb-btn-primary" id="wb-tpl-append">模版追加在现有内容后</button>' +
            '          <button type="button" class="wb-btn wb-btn-sm wb-btn-danger" id="wb-tpl-replace">清空并替换</button>' +
            '          <button type="button" class="wb-link-btn" id="wb-tpl-cancel">取消</button>' +
            '        </div>' +
            '      </div>' +
            '    </section>' +
            '    <div id="wb-outline-list" class="wb-outline-list"></div>' +
            '    <div><button type="button" class="wb-btn" id="wb-outline-add">+ 新增一个场次行</button></div>' +
            '  </div>' +

            '  <!-- 页签 3：文风 / 词库 -->' +
            '  <div class="wb-pane" data-pane="style">' +
            '    <section class="wb-section">' +
            '      <div class="wb-sec-head"><span class="wb-sec-title">文风基准段落</span><span class="wb-hint">常回来看看自己要写出怎样的质感</span></div>' +
            '      <textarea id="wb-style-ref" class="wb-textarea wb-serif" rows="11" placeholder="将搜集而来或自己写就的参考段落粘贴在这里..."></textarea>' +
            '    </section>' +
            '    <section class="wb-section">' +
            '      <div class="wb-sec-head"><span class="wb-sec-title">本篇意象 / 情绪库</span><span class="wb-hint">天气、气味、反复回收的道具</span></div>' +
            '      <textarea id="wb-word-bank" class="wb-textarea" rows="6" placeholder="例如：冷掉的茶、结霜的叶子、入骨的寒气、汽油刺鼻的味道……"></textarea>' +
            '    </section>' +
            '  </div>' +

            '  <!-- 页签 4：大草稿箱 -->' +
            '  <div class="wb-pane" data-pane="drafts">' +
            '    <div class="wb-sec-head">' +
            '      <span class="wb-sec-title">大草稿箱 <span class="wb-hint">· 写一个句子也算胜利</span></span>' +
            '      <div class="wb-row">' +
            '        <span id="wb-char-count" class="wb-hint" style="font-family:var(--font-mono);">0 字</span>' +
            '        <button type="button" class="wb-link-btn accent" id="wb-stash-selection" title="把大草稿箱里鼠标选中的段落直接拎进下方暂弃区">拎出选中</button>' +
            '        <button type="button" class="wb-link-btn accent" id="wb-sync-draft-words">同步到已写</button>' +
            '        <button type="button" class="wb-link-btn" id="wb-copy-draft">复制草稿</button>' +
            '      </div>' +
            '    </div>' +
            '    <textarea id="wb-notes" class="wb-draft-paper" placeholder="灵光一闪的台词、练笔片段都可以先扔在这里..."></textarea>' +
            '    <section class="wb-discard-section">' +
            '      <div class="wb-sec-head">' +
            '        <span class="wb-sec-title">暂弃段落 <span id="wb-discard-summary" class="wb-hint">· 0 条（不计入正文）</span></span>' +
            '        <div class="wb-row">' +
            '          <button type="button" class="wb-link-btn" id="wb-discard-manual-toggle">+ 手动存入</button>' +
            '          <button type="button" class="wb-link-btn" id="wb-discard-collapse">收起</button>' +
            '        </div>' +
            '      </div>' +
            '      <div id="wb-discard-body" class="wb-discard-body">' +
            '        <div id="wb-discard-add-box" class="wb-discard-add-box">' +
            '          <input type="text" id="wb-discard-note-in" class="wb-input" placeholder="简短备注（选填，如：原第三场 / 节奏太拖但比喻不错）">' +
            '          <textarea id="wb-discard-text-in" class="wb-textarea wb-serif" rows="3" placeholder="粘贴或写下暂时弃用但舍不得删的段落..."></textarea>' +
            '          <div class="wb-row" style="justify-content:flex-end;">' +
            '            <button type="button" class="wb-link-btn" id="wb-discard-add-cancel">取消</button>' +
            '            <button type="button" class="wb-btn wb-btn-primary wb-btn-sm" id="wb-discard-add-save">收入暂弃区</button>' +
            '          </div>' +
            '        </div>' +
            '        <div id="wb-discard-list"></div>' +
            '      </div>' +
            '    </section>' +
            '  </div>' +

            '  <!-- 页签 5：全局抽屉 -->' +
            '  <div class="wb-pane" data-pane="global">' +
            '    <div class="wb-subtabs-bar">' +
            '      <div class="wb-subtabs">' +
            '        <button type="button" class="wb-subtab" data-subtab="cards">灵感卡片盒</button>' +
            '        <button type="button" class="wb-subtab" data-subtab="ledger">码字手账</button>' +
            '        <button type="button" class="wb-subtab" data-subtab="archive">旧手稿堆</button>' +
            '      </div>' +
            '      <div class="wb-row">' +
            '        <button type="button" class="wb-link-btn" id="wb-exp-global-txt">导出全部(.txt)</button>' +
            '        <button type="button" class="wb-link-btn" id="wb-exp-global-js">备份全部(.json)</button>' +
            '        <button type="button" class="wb-link-btn accent" id="wb-imp-global-js">导入恢复</button>' +
            '      </div>' +
            '    </div>' +

            '    <!-- 子抽屉 1：灵感卡片盒（卢曼知识网络 + 纳博科夫双面索引卡） -->' +
            '    <div class="wb-subpane" data-subpane="cards">' +
            '      <div class="wb-cardmode-bar">' +
            '        <div class="wb-seg" id="wb-cardmode-seg">' +
            '          <button type="button" class="wb-seg-btn" data-cardmode="luhmann">卢曼卡片盒（知识网络）</button>' +
            '          <button type="button" class="wb-seg-btn" data-cardmode="nabokov">纳博科夫盒（虚构创作）</button>' +
            '        </div>' +
            '      </div>' +

            '      <!-- 模式 A：卢曼卡片盒 -->' +
            '      <div id="wb-pane-luhmann" class="wb-cardmode-pane">' +
            '        <section class="wb-section">' +
            '          <div class="wb-sec-head">' +
            '            <span class="wb-sec-title">新建卢曼卡片</span>' +
            '            <div class="wb-row">' +
            '              <button type="button" class="wb-link-btn" id="wb-exp-cards-txt">单导(.txt)</button>' +
            '              <button type="button" class="wb-link-btn" id="wb-exp-cards-js">单导(.json)</button>' +
            '            </div>' +
            '          </div>' +
            '          <div class="wb-hint">一张卡片只记一个独立的观点、考据或细节。可按分支编码（如 1 -> 1a -> 1a1）顺延记录新卡片，或为两张卡建立带逻辑关系的双向链接。</div>' +
            '          <div id="wb-luh-branch-hint" class="wb-hint" style="display:none;color:var(--ok);font-weight:600;"></div>' +
            '          <div class="wb-card-form-grid">' +
            '            <input type="text" id="wb-card-code" class="wb-input" style="font-family:var(--font-mono);" placeholder="编码（如 1a）">' +
            '            <input type="text" id="wb-card-title" class="wb-input" placeholder="卡片标题（用自己的方式转述核心观点或知识点）">' +
            '            <select id="wb-card-type" class="wb-tpl-select" style="min-width:0;height:auto;">' +
            '              <option value="fleeting">闪念卡</option>' +
            '              <option value="permanent" selected>永久卡</option>' +
            '              <option value="literature">文献卡</option>' +
            '              <option value="hub">索引卡</option>' +
            '            </select>' +
            '          </div>' +
            '          <div class="wb-row">' +
            '            <input type="text" id="wb-card-source" class="wb-input" style="flex:1;" placeholder="出处 / 参考文献（选填，如：书名、页码或网址）">' +
            '            <input type="text" id="wb-card-tags" class="wb-input" style="flex:1;" placeholder="标签（空格隔开，如：叙事 中国史 剑术）">' +
            '          </div>' +
            '          <textarea id="wb-card-body" class="wb-textarea wb-serif" rows="3" placeholder="写下这张卡的核心内容（支持直接输入 [[编码]] 快速引用）"></textarea>' +
            '          <div class="wb-row" style="justify-content:flex-end;">' +
            '            <button type="button" class="wb-link-btn" id="wb-card-branch-cancel" style="display:none;">取消分支</button>' +
            '            <button type="button" class="wb-btn wb-btn-primary" id="wb-card-save">收入卢曼卡片盒</button>' +
            '          </div>' +
            '        </section>' +
            '        <div class="wb-row" style="flex-direction:column;align-items:stretch;">' +
            '          <div class="wb-row">' +
            '            <input type="text" id="wb-card-search" class="wb-input" style="flex:1;" placeholder="搜编码、标题、内容、出处或标签...">' +
            '            <select id="wb-luh-sort" class="wb-tpl-select" style="flex:0 0 auto;min-width:110px;">' +
            '              <option value="code" selected>按编码排序</option>' +
            '              <option value="time">按时间最新</option>' +
            '            </select>' +
            '          </div>' +
            '          <div id="wb-card-typebar" class="wb-tag-bar"></div>' +
            '          <div id="wb-card-tagbar" class="wb-tag-bar"></div>' +
            '        </div>' +
            '        <div id="wb-card-list"></div>' +
            '      </div>' +

            '      <!-- 模式 B：纳博科夫盒（双面虚构索引卡） -->' +
            '      <div id="wb-pane-nabokov" class="wb-cardmode-pane">' +
            '        <section class="wb-section">' +
            '          <div class="wb-sec-head">' +
            '            <span class="wb-sec-title">新建纳博科夫索引卡</span>' +
            '            <div class="wb-seg" id="wb-nab-scope-seg">' +
            '              <button type="button" class="wb-seg-btn" data-nabscope="slot">当前专属</button>' +
            '              <button type="button" class="wb-seg-btn" data-nabscope="global">全局通用</button>' +
            '            </div>' +
            '          </div>' +
            '          <div class="wb-hint">正面写下场景、台词或意象碎片，背面记录时间线位置、词库、伏笔回收与自审批注。可按章节分堆、自由调序或洗牌重组。</div>' +
            '          <div class="wb-card-form-grid" style="grid-template-columns: 112px 1fr 140px;">' +
            '            <select id="wb-nab-cat" class="wb-tpl-select" style="min-width:0;height:auto;">' +
            '              <option value="scene">场景</option>' +
            '              <option value="dialogue">台词</option>' +
            '              <option value="foreshadow">伏笔</option>' +
            '              <option value="plot">情节</option>' +
            '              <option value="imagery">意象</option>' +
            '              <option value="character">人物切片</option>' +
            '            </select>' +
            '            <input type="text" id="wb-nab-title" class="wb-input" placeholder="这一幕或这一个瞬间的简短题名">' +
            '            <input type="text" id="wb-nab-chapter" list="wb-nab-chapter-datalist" class="wb-input" placeholder="章节/隔板（选填）">' +
            '            <datalist id="wb-nab-chapter-datalist"></datalist>' +
            '          </div>' +
            '          <textarea id="wb-nab-front" class="wb-textarea wb-serif" rows="3" placeholder="【正面 · 正文段落】直接写片段、动作或对话，不必按先后顺序..."></textarea>' +
            '          <button type="button" class="wb-nab-back-toggle" id="wb-nab-back-toggle">▸ 展开卡背 · 控制面板（时空 / 精准备忘 / 伏笔 / 自审批注）</button>' +
            '          <div id="wb-nab-back-form" class="wb-nab-back-form">' +
            '            <input type="text" id="wb-nab-time" class="wb-input" placeholder="时空顺序：时间、日期、地点、出场人物（防穿帮）">' +
            '            <input type="text" id="wb-nab-lexicon" class="wb-input" placeholder="精准备忘：专业名词、器物细节、颜色/动植物/词典备选词">' +
            '            <input type="text" id="wb-nab-foreshadow" class="wb-input" placeholder="伏笔呼应：此处埋下什么伏笔，或回收哪张卡的伏笔与意象">' +
            '            <input type="text" id="wb-nab-note" class="wb-input" placeholder="自我审稿批注：给自己的修改提醒（如：情绪过满需削弱 / 待核实）">' +
            '          </div>' +
            '          <div class="wb-row" style="justify-content:flex-end;">' +
            '            <button type="button" class="wb-btn wb-btn-primary" id="wb-nab-save">收入纳博科夫盒</button>' +
            '          </div>' +
            '        </section>' +
            '        <div class="wb-nab-toolbar">' +
            '          <div class="wb-row">' +
            '            <button type="button" class="wb-btn wb-btn-sm" id="wb-nab-shuffle">随机洗牌</button>' +
            '            <button type="button" class="wb-btn wb-btn-sm" id="wb-nab-flip-all">全部翻背</button>' +
            '            <button type="button" class="wb-link-btn accent" id="wb-nab-batch-global" title="将当前筛选出的所有专属卡片一键转为全局通用">列表全转全局</button>' +
            '            <button type="button" class="wb-link-btn" id="wb-nab-exp-front">拼合导出(.txt·只导正面)</button>' +
            '            <button type="button" class="wb-link-btn" id="wb-nab-exp-full">拼合导出(.txt·附带背面)</button>' +
            '            <button type="button" class="wb-link-btn" id="wb-nab-exp-json">单导(.json)</button>' +
            '          </div>' +
            '        </div>' +
            '        <div class="wb-row" style="flex-direction:column;align-items:stretch;">' +
            '          <input type="text" id="wb-nab-search" class="wb-input" placeholder="搜索正面正文、章节或卡背批注...">' +
            '          <div id="wb-nab-chapterbar" class="wb-tag-bar"></div>' +
            '          <div id="wb-nab-catbar" class="wb-tag-bar"></div>' +
            '        </div>' +
            '        <div id="wb-nab-list"></div>' +
            '      </div>' +
            '    </div>' +

            '    <!-- 子抽屉 2：码字手账 -->' +
            '    <div class="wb-subpane" data-subpane="ledger">' +
            '      <div class="wb-sec-head">' +
            '        <span class="wb-sec-title">数据总览</span>' +
            '        <div class="wb-row">' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-ledger-txt">单导(.txt)</button>' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-ledger-js">单导(.json)</button>' +
            '        </div>' +
            '      </div>' +
            '      <div class="wb-stats-strip">' +
            '        <div class="wb-stat-box"><div id="wb-stat-time" class="wb-stat-val">0h 0m</div><div class="wb-stat-lbl">累计专注</div></div>' +
            '        <div class="wb-stat-box"><div id="wb-stat-words" class="wb-stat-val">0 字</div><div class="wb-stat-lbl">累计手账记录</div></div>' +
            '        <div class="wb-stat-box"><div id="wb-stat-speed" class="wb-stat-val">-- 字/时</div><div class="wb-stat-lbl">估算平均时速</div></div>' +
            '      </div>' +
            '      <section class="wb-section">' +
            '        <span class="wb-sec-title">手动记录</span>' +
            '        <div class="wb-row">' +
            '          <input type="number" min="0" id="wb-ledger-words" class="wb-input" style="flex:1;" placeholder="今天写了多少字">' +
            '          <input type="number" min="0" id="wb-ledger-mins" class="wb-input" style="width:130px;" placeholder="耗时分钟(选填)">' +
            '        </div>' +
            '        <input type="text" id="wb-ledger-note" class="wb-input" placeholder="备注（选填，如：写了大纲 / 精修了三千字）">' +
            '        <div class="wb-row" style="justify-content:flex-end;">' +
            '          <button type="button" class="wb-btn wb-btn-primary" id="wb-ledger-add">记入今日</button>' +
            '        </div>' +
            '      </section>' +
            '      <div id="wb-ledger-list"></div>' +
            '    </div>' +

            '    <!-- 子抽屉 3：旧手稿堆 -->' +
            '    <div class="wb-subpane" data-subpane="archive">' +
            '      <div class="wb-sec-head">' +
            '        <span class="wb-sec-title">旧手稿堆 · 创作总览</span>' +
            '        <div class="wb-row">' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-archive-txt">单导(.txt)</button>' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-archive-js">单导(.json)</button>' +
            '        </div>' +
            '      </div>' +
            '      <div class="wb-stats-strip cols-2">' +
            '        <div class="wb-stat-box"><div id="wb-arc-total-count" class="wb-stat-val">0 篇</div><div class="wb-stat-lbl">累计完稿篇数</div></div>' +
            '        <div class="wb-stat-box"><div id="wb-arc-total-words" class="wb-stat-val">0 字</div><div class="wb-stat-lbl">创作总字数</div></div>' +
            '      </div>' +
            '      <div class="wb-row">' +
            '        <input type="text" id="wb-archive-search" class="wb-input" style="flex:1;" placeholder="搜老板名、CP、稿件名、日期或标签（空格可多词组合）...">' +
            '        <button type="button" class="wb-btn wb-btn-primary" id="wb-archive-manual-btn">手动补录</button>' +
            '      </div>' +
            '      <div id="wb-archive-search-sum" class="wb-search-sum">' +
            '        <span id="wb-archive-search-sum-text"></span>' +
            '        <button type="button" class="wb-link-btn" id="wb-archive-clear-search">清空筛选</button>' +
            '      </div>' +
            '      <div id="wb-archive-list"></div>' +
            '    </div>' +
            '  </div>' +
            '</div>' +

            '<div class="wb-footer-wrap">' +
            '  <div class="wb-footer">' +
            '    <div class="wb-footer-left">' +
            '      <span id="wb-save-status">本地缓存已就绪</span>' +
            '      <button type="button" id="wb-backup-remind" class="wb-backup-remind" title="点击立即导出整台 .json 备份，防止清缓存丢失数据"></button>' +
            '    </div>' +
            '    <div class="wb-footer-actions">' +
            '      <button type="button" class="wb-link-btn" id="wb-export-slot-txt">导出本稿(.txt)</button>' +
            '      <button type="button" class="wb-link-btn" id="wb-export-all-js">整台备份(.json)</button>' +
            '      <button type="button" class="wb-link-btn accent" id="wb-import-any-js">导入恢复</button>' +
            '    </div>' +
            '  </div>' +
            '  <div class="wb-credit-bar">' +
            '    如果想要了解蛾的其他作品和工具，请前往【蛾的珠宝柜】：<a href="https://dustymoth8.wordpress.com" target="_blank" rel="noopener noreferrer">dustymoth8.wordpress.com</a>' +
            '  </div>' +
            '</div>';

        document.body.appendChild(root);

        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.id = "wb-file-import";
        fileInput.accept = ".json,.js,application/json,text/javascript";
        fileInput.style.display = "none";
        document.body.appendChild(fileInput);

        // 弹窗 1：写作配额计算器（含单次专注时长选择）
        const quotaModal = document.createElement("div");
        quotaModal.id = "wb-quota-modal";
        quotaModal.className = "wb-modal-mask";
        quotaModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 class="wb-modal-title">写作配额计算</h3>' +
            '  <div><span class="wb-sub-label">总共目标字数（字）</span><input type="number" min="0" id="wb-q-target" class="wb-input" placeholder="如 5000"></div>' +
            '  <div>' +
            '    <div class="wb-row" style="justify-content:space-between;margin-bottom:4px;">' +
            '      <span class="wb-sub-label" style="margin:0;">今日起始字数（用来判断今天已写多少字，跨日自动更新）</span>' +
            '      <button type="button" class="wb-link-btn accent" id="wb-q-base-reset">设为当前已写</button>' +
            '    </div>' +
            '    <input type="number" min="0" id="wb-q-base" class="wb-input" placeholder="如 0">' +
            '  </div>' +
            '  <div><span class="wb-sub-label">我的平均时速（每 15 分钟大约能写多少字，如 500）</span><input type="number" min="1" id="wb-q-speed" class="wb-input" placeholder="500"></div>' +
            '  <div class="wb-row">' +
            '    <div style="flex:1;"><span class="wb-sub-label">计划分几天写完（留空按截稿日）</span><input type="number" min="0" id="wb-q-days" class="wb-input" placeholder="自动按截稿日"></div>' +
            '    <div style="flex:1;"><span class="wb-sub-label">单次专注时长（同步到计时器）</span>' +
            '      <select id="wb-q-block" class="wb-tpl-select" style="width:100%;height:36px;">' +
            '        <option value="5">5 分钟 · 破冰</option>' +
            '        <option value="10">10 分钟 · 倾泻</option>' +
            '        <option value="15" selected>15 分钟 · 练笔</option>' +
            '        <option value="25">25 分钟 · 专注</option>' +
            '      </select>' +
            '    </div>' +
            '  </div>' +
            '  <div id="wb-q-result" class="wb-modal-result"></div>' +
            '  <div class="wb-modal-actions">' +
            '    <button type="button" class="wb-btn" id="wb-q-close">关闭</button>' +
            '    <button type="button" class="wb-btn wb-btn-primary" id="wb-q-apply">应用到当前稿件</button>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(quotaModal);

        // 弹窗 2：完稿归档 / 手动补录 / 编辑旧手稿
        const arcModal = document.createElement("div");
        arcModal.id = "wb-archive-modal";
        arcModal.className = "wb-modal-mask";
        arcModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 id="wb-arc-modal-title" class="wb-modal-title">完稿归档</h3>' +
            '  <div id="wb-arc-confirm-msg" class="wb-hint"></div>' +
            '  <div><span class="wb-sub-label">稿件名</span><input type="text" id="wb-arc-title" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">老板 / 委托人</span><input type="text" id="wb-arc-client" class="wb-input" placeholder="如：自用 / 某位老板"></div>' +
            '  <div><span class="wb-sub-label">CP / 题材标签（用空格分隔，方便日后按CP统计总字数）</span><input type="text" id="wb-arc-tags" class="wb-input" placeholder="如：冬日 短篇 刀剑乱舞"></div>' +
            '  <div class="wb-row">' +
            '    <div style="flex:1;"><span class="wb-sub-label">完稿字数（计入总字数）</span><input type="number" min="0" id="wb-arc-words" class="wb-input" placeholder="如 5200"></div>' +
            '    <div style="flex:1;"><span class="wb-sub-label">完稿日期</span><input type="date" id="wb-arc-date" class="wb-input"></div>' +
            '  </div>' +
            '  <div><span class="wb-sub-label">一句话备注（选填，如：结局被夸了）</span><input type="text" id="wb-arc-note" class="wb-input"></div>' +
            '  <label id="wb-arc-clear-wrap" class="wb-arc-clear-wrap">' +
            '    <input type="checkbox" id="wb-arc-clear-slot">' +
            '    <span>归档完成后清空当前槽位</span>' +
            '  </label>' +
            '  <div class="wb-modal-actions">' +
            '    <button type="button" class="wb-btn" id="wb-arc-cancel">取消</button>' +
            '    <button type="button" class="wb-btn wb-btn-primary" id="wb-arc-confirm">确认收入旧手稿堆</button>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(arcModal);

        // 弹窗 3：导入恢复确认
        const impModal = document.createElement("div");
        impModal.id = "wb-import-modal";
        impModal.className = "wb-modal-mask";
        impModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 class="wb-modal-title">导入恢复备份</h3>' +
            '  <div id="wb-imp-summary" class="wb-modal-result"></div>' +
            '  <div class="wb-hint">选择「合并补充」会保留现有内容，仅补充备份里的新条目；选择「覆盖恢复」则会用备份替换对应板块。</div>' +
            '  <div class="wb-modal-actions">' +
            '    <button type="button" class="wb-btn" id="wb-imp-cancel">取消</button>' +
            '    <button type="button" class="wb-btn wb-btn-primary" id="wb-imp-merge">合并补充（推荐）</button>' +
            '    <button type="button" class="wb-btn wb-btn-danger" id="wb-imp-replace">覆盖恢复</button>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(impModal);

        // 弹窗 4：卢曼卡片添加双向关联
        const linkModal = document.createElement("div");
        linkModal.id = "wb-link-modal";
        linkModal.className = "wb-modal-mask";
        linkModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 class="wb-modal-title">建立卡片双向关联</h3>' +
            '  <div id="wb-link-src-label" class="wb-hint"></div>' +
            '  <div><span class="wb-sub-label">关联关系类型（对方卡片自动显示对应反向语义）</span>' +
            '    <select id="wb-link-rel" class="wb-tpl-select" style="width:100%;height:34px;">' +
            '      <option value="extend">顺延 / 深化（反向：← 被深化于）</option>' +
            '      <option value="support">佐证 / 案例（反向：← 被佐证于）</option>' +
            '      <option value="contradict">反驳 / 质疑（反向：← 被质疑于）</option>' +
            '      <option value="analogy">类比 / 跨界联想（反向：↔ 跨界联想）</option>' +
            '      <option value="derive">前置 / 衍生（反向：← 衍生自）</option>' +
            '      <option value="index">收入索引（反向：← 索引归属）</option>' +
            '    </select>' +
            '  </div>' +
            '  <div><span class="wb-sub-label">选择目标卡片</span><select id="wb-link-target" class="wb-tpl-select" style="width:100%;height:34px;"></select></div>' +
            '  <div><span class="wb-sub-label">关联备注（选填）</span><input type="text" id="wb-link-note" class="wb-input" placeholder="一句话写明为何关联（如：反例 / 补充史料）"></div>' +
            '  <div class="wb-modal-actions">' +
            '    <button type="button" class="wb-btn" id="wb-link-cancel">取消</button>' +
            '    <button type="button" class="wb-btn wb-btn-primary" id="wb-link-confirm">确认关联</button>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(linkModal);

        // 弹窗 5：编辑卢曼卡片
        const editLuhModal = document.createElement("div");
        editLuhModal.id = "wb-edit-luh-modal";
        editLuhModal.className = "wb-modal-mask";
        editLuhModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 class="wb-modal-title">编辑卢曼卡片</h3>' +
            '  <div class="wb-row">' +
            '    <div style="width:100px;"><span class="wb-sub-label">编码</span><input type="text" id="wb-eluh-code" class="wb-input" style="font-family:var(--font-mono);"></div>' +
            '    <div style="flex:1;"><span class="wb-sub-label">类型</span>' +
            '      <select id="wb-eluh-type" class="wb-tpl-select" style="width:100%;height:36px;">' +
            '        <option value="fleeting">闪念卡</option>' +
            '        <option value="permanent">永久卡</option>' +
            '        <option value="literature">文献卡</option>' +
            '        <option value="hub">索引卡</option>' +
            '      </select>' +
            '    </div>' +
            '  </div>' +
            '  <div><span class="wb-sub-label">卡片标题</span><input type="text" id="wb-eluh-title" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">出处 / 参考文献</span><input type="text" id="wb-eluh-source" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">标签（空格隔开）</span><input type="text" id="wb-eluh-tags" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">正文（支持 [[编码]] 引用）</span><textarea id="wb-eluh-body" class="wb-textarea wb-serif" rows="5"></textarea></div>' +
            '  <div class="wb-modal-actions">' +
            '    <button type="button" class="wb-btn" id="wb-eluh-cancel">取消</button>' +
            '    <button type="button" class="wb-btn wb-btn-primary" id="wb-eluh-save">保存修改</button>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(editLuhModal);

        // 弹窗 6：编辑纳博科夫双面索引卡
        const editNabModal = document.createElement("div");
        editNabModal.id = "wb-edit-nab-modal";
        editNabModal.className = "wb-modal-mask";
        editNabModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 class="wb-modal-title">编辑纳博科夫索引卡</h3>' +
            '  <div><span class="wb-sub-label">归属卡盒（可设为全局通用，或调往任意稿件）</span>' +
            '    <select id="wb-enab-slot" class="wb-tpl-select" style="width:100%;height:36px;"></select>' +
            '  </div>' +
            '  <div class="wb-row">' +
            '    <div style="width:110px;"><span class="wb-sub-label">性质色标</span>' +
            '      <select id="wb-enab-cat" class="wb-tpl-select" style="width:100%;height:36px;">' +
            '        <option value="scene">场景</option>' +
            '        <option value="dialogue">台词</option>' +
            '        <option value="foreshadow">伏笔</option>' +
            '        <option value="plot">情节</option>' +
            '        <option value="imagery">意象</option>' +
            '        <option value="character">人物切片</option>' +
            '      </select>' +
            '    </div>' +
            '    <div style="flex:1;"><span class="wb-sub-label">归属章节 / 隔板</span><input type="text" id="wb-enab-chapter" list="wb-nab-chapter-datalist" class="wb-input" placeholder="留空归入未归位碎片"></div>' +
            '  </div>' +
            '  <div><span class="wb-sub-label">正面标题</span><input type="text" id="wb-enab-title" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">正面 · 正文段落</span><textarea id="wb-enab-front" class="wb-textarea wb-serif" rows="4"></textarea></div>' +
            '  <div><span class="wb-sub-label">卡背 · 时空顺序</span><input type="text" id="wb-enab-time" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">卡背 · 精准备忘</span><input type="text" id="wb-enab-lexicon" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">卡背 · 伏笔呼应</span><input type="text" id="wb-enab-foreshadow" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">卡背 · 自我审稿批注</span><input type="text" id="wb-enab-note" class="wb-input"></div>' +
            '  <div class="wb-modal-actions">' +
            '    <button type="button" class="wb-btn" id="wb-enab-cancel">取消</button>' +
            '    <button type="button" class="wb-btn wb-btn-primary" id="wb-enab-save">保存修改</button>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(editNabModal);

        const toast = document.createElement("div");
        toast.id = "wb-toast";
        toast.className = "wb-toast";
        document.body.appendChild(toast);

        const tplSelect = document.getElementById("wb-tpl-select");
        const templates = window.OUTLINE_TEMPLATES || {};
        Object.keys(templates).forEach(function (key) {
            const opt = document.createElement("option");
            opt.value = key;
            opt.textContent = templates[key].name;
            tplSelect.appendChild(opt);
        });

        if (rescueOrphanedNabokovCards() > 0) {
            saveState(false);
        }
        bindEvents();
        renderAll();
        setInterval(function () {
            renderDeadline();
            renderSlotSelector();
            renderProgress();
        }, 60000);
    }

    // ==================== 事件绑定 ====================
    function bindEvents() {
        document.getElementById("wb-slot-select").addEventListener("change", function (e) {
            state.activeSlotId = e.target.value;
            hideTemplateConfirm();
            syncTimerPresetTo(getActiveSlot().blockMin || 15, true);
            saveState();
            renderAll();
        });

        document.getElementById("wb-slot-add").addEventListener("click", function () {
            const name = prompt("给新稿件起个名字：", "委托 / 稿件 " + (state.slots.length + 1));
            if (name === null) return;
            const slot = createSlot(name.trim() || ("委托 / 稿件 " + (state.slots.length + 1)));
            state.slots.push(slot);
            state.activeSlotId = slot.id;
            hideTemplateConfirm();
            syncTimerPresetTo(slot.blockMin, true);
            saveState();
            renderAll();
        });

        document.getElementById("wb-slot-rename").addEventListener("click", function () {
            const slot = getActiveSlot();
            const name = prompt("修改当前稿件名称：", slot.title);
            if (name !== null && name.trim()) {
                slot.title = name.trim();
                saveState();
                renderSlotSelector();
            }
        });

        document.getElementById("wb-slot-del").addEventListener("click", function () {
            if (state.slots.length <= 1) {
                alert("至少保留 1 个稿件槽位哦！如果想清空内容，可以先新建一个再删旧的。");
                return;
            }
            const slot = getActiveSlot();
            const boundNab = state.global.nabokovCards.filter(function (nc) { return nc.slotId === slot.id; }).length;
            const extraMsg = boundNab > 0 ? ("\n（该稿件专属的 " + boundNab + " 张纳博科夫卡会自动保留并移入「全局通用」盒）") : "";
            if (!confirm("确定要删除「" + slot.title + "」的全部记录吗？删除后无法撤销。" + extraMsg)) return;
            rescueSlotNabokovCards(slot.id, slot.title);
            state.slots = state.slots.filter(function (s) { return s.id !== slot.id; });
            state.activeSlotId = state.slots[0].id;
            hideTemplateConfirm();
            saveState("major");
            renderAll();
            if (boundNab > 0) {
                showToast("已删除槽位，原专属的 " + boundNab + " 张纳博科夫卡已移入「全局通用」");
            }
        });

        // 完稿归档 / 修改已有归档 / 手动补录 / 编辑旧手稿
        document.getElementById("wb-slot-archive").addEventListener("click", function () {
            const slot = getActiveSlot();
            if (slot.archivedAt && slot.archivedRecordId) {
                const existingRec = state.global.archive.find(function (a) { return a.id === slot.archivedRecordId; });
                if (existingRec) {
                    openArchiveModal("edit", existingRec);
                    return;
                }
            }
            openArchiveModal("slot", slot);
        });
        document.getElementById("wb-archive-manual-btn").addEventListener("click", function () {
            openArchiveModal("manual", null);
        });
        document.getElementById("wb-arc-cancel").addEventListener("click", function () {
            editingArchiveId = null;
            archivingSlotId = null;
            document.getElementById("wb-archive-modal").classList.remove("show");
        });
        document.getElementById("wb-arc-confirm").addEventListener("click", function () {
            const title = document.getElementById("wb-arc-title").value.trim() || "未命名完稿";
            const client = document.getElementById("wb-arc-client").value.trim();
            const tagsRaw = document.getElementById("wb-arc-tags").value.trim();
            const tags = tagsRaw ? tagsRaw.split(/\s+/).filter(Boolean) : [];
            const words = Math.max(0, Number(document.getElementById("wb-arc-words").value) || 0);
            const finishedAt = document.getElementById("wb-arc-date").value || todayDateStr();
            const note = document.getElementById("wb-arc-note").value.trim();
            const shouldClearSlot = !!(archivingSlotId && document.getElementById("wb-arc-clear-slot").checked);

            if (editingArchiveId) {
                const target = state.global.archive.find(function (a) { return a.id === editingArchiveId; });
                if (target) {
                    target.title = title;
                    target.client = client;
                    target.tags = tags;
                    target.words = words;
                    target.finishedAt = finishedAt;
                    target.note = note;
                }
                // 同步更新仍保留在桌面上的对应归档槽位的日期显示
                state.slots.forEach(function (s) {
                    if (s.archivedRecordId === editingArchiveId && s.archivedAt) {
                        if (!s.archivedAt.startsWith(finishedAt)) {
                            s.archivedAt = finishedAt;
                        }
                    }
                });
                editingArchiveId = null;
                archivingSlotId = null;
                saveState("major");
                document.getElementById("wb-archive-modal").classList.remove("show");
                renderDeadline();
                renderProgress();
                renderArchive();
                showToast("已更新旧手稿记录与字数");
                return;
            }

            const newArcId = uid("arc");
            state.global.archive.unshift({
                id: newArcId,
                title: title,
                client: client,
                tags: tags,
                words: words,
                finishedAt: finishedAt,
                note: note
            });

            if (shouldClearSlot) {
                const movedNab = rescueSlotNabokovCards(archivingSlotId, title);
                if (state.slots.length > 1) {
                    state.slots = state.slots.filter(function (s) { return s.id !== archivingSlotId; });
                    state.activeSlotId = state.slots[0].id;
                } else {
                    const fresh = createSlot("委托 / 稿件 1");
                    state.slots = [fresh];
                    state.activeSlotId = fresh.id;
                }
                archivingSlotId = null;
                hideTemplateConfirm();
                saveState("major");
                document.getElementById("wb-archive-modal").classList.remove("show");
                renderAll();
                showToast(movedNab > 0
                    ? ("已归档并清空槽位，原 " + movedNab + " 张纳博科夫卡已移入「全局通用」")
                    : ("已收入「旧手稿堆」并清空当前槽位（+" + fmtNum(words) + " 字）"));
            } else {
                if (archivingSlotId) {
                    const keptSlot = state.slots.find(function (s) { return s.id === archivingSlotId; });
                    if (keptSlot) {
                        keptSlot.archivedRecordId = newArcId;
                        if (finishedAt === todayDateStr()) {
                            const nowD = new Date();
                            const hh = String(nowD.getHours()).padStart(2, "0");
                            const mm = String(nowD.getMinutes()).padStart(2, "0");
                            keptSlot.archivedAt = finishedAt + " " + hh + ":" + mm;
                        } else {
                            keptSlot.archivedAt = finishedAt;
                        }
                    }
                }
                archivingSlotId = null;
                saveState("major");
                document.getElementById("wb-archive-modal").classList.remove("show");
                renderSlotSelector();
                renderDeadline();
                renderProgress();
                renderArchive();
                showToast("已收入「旧手稿堆」（+" + fmtNum(words) + " 字）");
            }
        });

        document.getElementById("wb-deadline").addEventListener("change", function (e) {
            const slot = getActiveSlot();
            slot.deadline = e.target.value;
            if (slot.archivedAt) {
                slot.archivedAt = "";
                slot.archivedRecordId = "";
            }
            const newDdlDay = getDeadlineCalendarDateStr(slot.deadline);
            let planReset = false;
            if (newDdlDay && slot.planEndDate && diffCalendarDays(newDdlDay, slot.planEndDate) > 0) {
                slot.planDays = 0;
                slot.planEndDate = "";
                planReset = true;
            }
            saveState();
            renderSlotSelector();
            renderDeadline();
            renderProgress();
            if (planReset) {
                showToast("截稿日已提前，每日配额已按新截稿日重算");
            }
        });

        document.getElementById("wb-unarchive-slot").addEventListener("click", function () {
            const slot = getActiveSlot();
            slot.archivedAt = "";
            slot.archivedRecordId = "";
            saveState();
            renderSlotSelector();
            renderDeadline();
            renderProgress();
            showToast("已恢复为进行中状态");
        });

        // 三阶段分段按钮
        document.querySelectorAll("#wb-stage-seg .wb-seg-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                const slot = getActiveSlot();
                slot.stage = btn.dataset.stage;
                saveState();
                renderStage();
                renderProgress();
            });
        });

        // 粗修/精修快捷跳转按钮
        document.getElementById("wb-stage-shortcut").addEventListener("click", function () {
            const slot = getActiveSlot();
            if (slot.stage === "rough") {
                state.activeTab = "anchor";
                saveState();
                renderTabs();
            } else if (slot.stage === "polish") {
                state.activeTab = "style";
                saveState();
                renderTabs();
            }
        });

        document.getElementById("wb-target-words").addEventListener("input", function (e) {
            const slot = getActiveSlot();
            slot.targetWords = Math.max(0, Number(e.target.value) || 0);
            saveState();
            renderProgress();
        });

        document.getElementById("wb-current-words").addEventListener("input", function (e) {
            const slot = getActiveSlot();
            const val = Math.max(0, Number(e.target.value) || 0);
            slot.currentWords = val;
            if (slot.targetWords <= 0) {
                slot.dailyBaseDate = todayDateStr();
                slot.dailyBaseWords = val;
            }
            saveState();
            renderProgress();
        });

        // 配额计算器
        document.getElementById("wb-quota-open").addEventListener("click", openQuotaModal);
        document.getElementById("wb-q-close").addEventListener("click", function () {
            document.getElementById("wb-quota-modal").classList.remove("show");
        });
        ["wb-q-target", "wb-q-base", "wb-q-speed", "wb-q-days", "wb-q-block"].forEach(function (id) {
            const el = document.getElementById(id);
            el.addEventListener("input", updateQuotaPreview);
            el.addEventListener("change", updateQuotaPreview);
        });
        document.getElementById("wb-q-base-reset").addEventListener("click", function () {
            const slot = getActiveSlot();
            document.getElementById("wb-q-base").value = Math.max(0, Number(slot.currentWords) || 0);
            updateQuotaPreview();
        });
        document.getElementById("wb-q-apply").addEventListener("click", function () {
            const slot = getActiveSlot();
            const t = Math.max(0, Number(document.getElementById("wb-q-target").value) || 0);
            const baseRaw = document.getElementById("wb-q-base").value.trim();
            const baseVal = baseRaw === "" ? Math.max(0, Number(slot.currentWords) || 0) : Math.max(0, Number(baseRaw) || 0);
            const sp = Math.max(1, Number(document.getElementById("wb-q-speed").value) || 500);
            const d = Math.max(0, Number(document.getElementById("wb-q-days").value) || 0);
            const blk = Number(document.getElementById("wb-q-block").value) || 15;
            slot.targetWords = t;
            slot.dailyBaseDate = todayDateStr();
            slot.dailyBaseWords = baseVal;
            slot.speedPer15 = sp;
            slot.planDays = d;
            slot.planEndDate = d > 0 ? addDaysToDateStr(todayDateStr(), d - 1) : "";
            slot.blockMin = VALID_BLOCKS.includes(blk) ? blk : 15;
            syncTimerPresetTo(slot.blockMin, true);
            saveState();
            document.getElementById("wb-target-words").value = t || "";
            renderProgress();
            document.getElementById("wb-quota-modal").classList.remove("show");
            showToast("已应用配额计划并锁定今日基准");
        });

        // 页签切换
        document.querySelectorAll(".wb-tab").forEach(function (tab) {
            tab.addEventListener("click", function () {
                state.activeTab = tab.dataset.tab;
                saveState();
                renderTabs();
            });
        });

        document.querySelectorAll(".wb-subtab").forEach(function (st) {
            st.addEventListener("click", function () {
                state.activeSubTab = st.dataset.subtab;
                saveState();
                renderSubTabs();
            });
        });

        // 文本域绑定
        const fieldMap = [
            ["wb-core", "coreConcept"],
            ["wb-redlines", "redLines"],
            ["wb-style-ref", "styleRef"],
            ["wb-word-bank", "wordBank"],
            ["wb-notes", "notes"]
        ];
        fieldMap.forEach(function (pair) {
            const el = document.getElementById(pair[0]);
            el.addEventListener("input", function () {
                const slot = getActiveSlot();
                slot[pair[1]] = el.value;
                if (pair[1] === "notes") updateCharCount();
                saveState();
            });
        });

        document.getElementById("wb-sync-draft-words").addEventListener("click", function () {
            const slot = getActiveSlot();
            const chars = countChars(slot.notes);
            if (chars === 0 && (Number(slot.currentWords) || 0) > 0) {
                showToast("草稿箱目前是空的，未覆盖已写字数");
                return;
            }
            slot.currentWords = chars;
            document.getElementById("wb-current-words").value = chars || "";
            saveState("major");
            renderProgress();
            showToast("已将草稿箱字数（" + fmtNum(chars) + " 字）同步到已写字数");
        });

        // 记录大草稿箱最后的光标位置，方便暂弃段落一键精准插回
        const notesEl = document.getElementById("wb-notes");
        ["keyup", "mouseup", "blur", "select"].forEach(function (evtName) {
            notesEl.addEventListener(evtName, function () {
                if (typeof notesEl.selectionStart === "number") {
                    lastNotesCursorPos = notesEl.selectionStart;
                }
            });
        });

        // 一键把大草稿箱里选中的文字拎进「暂弃段落」
        document.getElementById("wb-stash-selection").addEventListener("click", function () {
            const ta = document.getElementById("wb-notes");
            const start = ta.selectionStart;
            const end = ta.selectionEnd;
            if (typeof start !== "number" || typeof end !== "number" || start === end) {
                showToast("请先在大草稿箱里用鼠标划选要拎出的段落");
                return;
            }
            const rawVal = ta.value;
            const selected = rawVal.slice(start, end).trim();
            if (!selected) {
                showToast("选中的内容是空白的哦");
                return;
            }
            const slot = getActiveSlot();
            if (!Array.isArray(slot.discarded)) slot.discarded = [];
            slot.discarded.unshift({
                id: uid("disc"),
                text: selected,
                note: "",
                createdAt: nowDateTimeStr()
            });

            // 清理剪掉后可能留下的多余空行
            const before = rawVal.slice(0, start);
            const after = rawVal.slice(end);
            let merged = before + after;
            merged = merged.replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "");
            ta.value = merged;
            slot.notes = merged;
            lastNotesCursorPos = Math.min(start, merged.length);
            updateCharCount();
            discardCollapsed = false;
            saveState("major");
            renderDiscarded();
            showToast("已将选中段落（" + fmtNum(countChars(selected)) + " 字）拎入暂弃区");
        });

        // 暂弃区：折叠 / 展开 & 手动存入
        document.getElementById("wb-discard-collapse").addEventListener("click", function () {
            discardCollapsed = !discardCollapsed;
            renderDiscarded();
        });

        document.getElementById("wb-discard-manual-toggle").addEventListener("click", function () {
            discardCollapsed = false;
            renderDiscarded();
            const box = document.getElementById("wb-discard-add-box");
            box.classList.toggle("show");
            if (box.classList.contains("show")) {
                document.getElementById("wb-discard-text-in").focus();
            }
        });

        document.getElementById("wb-discard-add-cancel").addEventListener("click", function () {
            document.getElementById("wb-discard-add-box").classList.remove("show");
        });

        document.getElementById("wb-discard-add-save").addEventListener("click", function () {
            const textEl = document.getElementById("wb-discard-text-in");
            const noteEl = document.getElementById("wb-discard-note-in");
            const text = textEl.value.trim();
            if (!text) {
                showToast("先粘贴或写下要暂存的段落吧");
                return;
            }
            const slot = getActiveSlot();
            if (!Array.isArray(slot.discarded)) slot.discarded = [];
            slot.discarded.unshift({
                id: uid("disc"),
                text: text,
                note: noteEl.value.trim(),
                createdAt: nowDateTimeStr()
            });
            textEl.value = "";
            noteEl.value = "";
            document.getElementById("wb-discard-add-box").classList.remove("show");
            saveState("major");
            renderDiscarded();
            showToast("已收入暂弃段落");
        });

        document.getElementById("wb-copy-draft").addEventListener("click", function () {
            const slot = getActiveSlot();
            if (!slot.notes) {
                showToast("草稿箱目前是空的");
                return;
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(slot.notes).then(function () {
                    showToast("已复制草稿箱内容");
                }).catch(function () {
                    showToast("请手动全选复制");
                });
            } else {
                const ta = document.getElementById("wb-notes");
                ta.select();
                document.execCommand("copy");
                showToast("已复制草稿箱内容");
            }
        });

        // 待写要素清单
        function addCheckItem() {
            const input = document.getElementById("wb-check-input");
            const text = input.value.trim();
            if (!text) return;
            const slot = getActiveSlot();
            slot.checklist.push({ text: text, done: false });
            input.value = "";
            saveState();
            renderChecklist();
            renderProgress();
        }
        document.getElementById("wb-check-btn").addEventListener("click", addCheckItem);
        document.getElementById("wb-check-input").addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                addCheckItem();
            }
        });

        // 新增角色卡
        document.getElementById("wb-char-add").addEventListener("click", function () {
            const slot = getActiveSlot();
            slot.characters.push({
                id: uid("char"),
                name: "未命名角色",
                tag: "",
                bio: "",
                open: true
            });
            saveState();
            renderCharacters();
        });

        // 大纲模版套用
        document.getElementById("wb-tpl-apply").addEventListener("click", function () {
            const key = document.getElementById("wb-tpl-select").value;
            const tpl = window.OUTLINE_TEMPLATES && window.OUTLINE_TEMPLATES[key];
            if (!tpl) return;
            const slot = getActiveSlot();
            const hasContent = slot.outline.some(function (r) {
                return (r.action && r.action.trim()) || (r.subtext && r.subtext.trim());
            });
            if (hasContent) {
                pendingTemplateKey = key;
                document.getElementById("wb-tpl-confirm").classList.add("show");
            } else {
                slot.outline = cloneRows(tpl.rows);
                saveState();
                renderOutline();
                renderProgress();
            }
        });

        document.getElementById("wb-tpl-append").addEventListener("click", function () {
            if (!pendingTemplateKey) return;
            const tpl = window.OUTLINE_TEMPLATES[pendingTemplateKey];
            const slot = getActiveSlot();
            slot.outline = slot.outline.concat(cloneRows(tpl.rows));
            hideTemplateConfirm();
            saveState();
            renderOutline();
            renderProgress();
        });

        document.getElementById("wb-tpl-replace").addEventListener("click", function () {
            if (!pendingTemplateKey) return;
            const tpl = window.OUTLINE_TEMPLATES[pendingTemplateKey];
            const slot = getActiveSlot();
            slot.outline = cloneRows(tpl.rows);
            hideTemplateConfirm();
            saveState();
            renderOutline();
            renderProgress();
        });

        document.getElementById("wb-tpl-cancel").addEventListener("click", hideTemplateConfirm);

        document.getElementById("wb-outline-add").addEventListener("click", function () {
            const slot = getActiveSlot();
            slot.outline.push({
                beat: "场次 " + (slot.outline.length + 1),
                hint: "",
                action: "",
                subtext: "",
                done: false
            });
            saveState();
            renderOutline();
            renderProgress();
        });

        function flushPendingUnloggedFocus() {
            if (pendingUnloggedFocusMin > 0) {
                const targetSlot = state.slots.find(function (s) { return s.id === checkinSlotId; }) || getActiveSlot();
                state.global.ledger.unshift({
                    id: uid("log"),
                    date: todayDateStr(),
                    words: 0,
                    minutes: pendingUnloggedFocusMin,
                    note: "专注 " + pendingUnloggedFocusMin + " 分钟（自动记录时长 · " + targetSlot.title + "）",
                    source: "timer"
                });
                pendingUnloggedFocusMin = 0;
                checkinSlotId = null;
                saveState(false);
                renderLedger();
            }
        }

        // 顶部常驻专注计时器（切换档位即时重算「还需工作 X 个 X 分钟」）
        document.querySelectorAll(".wb-preset-link").forEach(function (btn) {
            btn.addEventListener("click", function () {
                flushPendingUnloggedFocus();
                const mins = Number(btn.dataset.min) || 15;
                const slot = getActiveSlot();
                slot.blockMin = mins;
                syncTimerPresetTo(mins, false);
                document.getElementById("wb-encourage-box").classList.remove("show");
                saveState();
                renderProgress();
            });
        });

        document.getElementById("wb-timer-toggle").addEventListener("click", function () {
            if (timerInterval) {
                stopTimer();
            } else {
                flushPendingUnloggedFocus();
                if (timerRemainSec <= 0) timerRemainSec = timerTotalSec;
                lastFinishedMinutes = Math.max(1, Math.round(timerTotalSec / 60));
                timerEndTimestamp = Date.now() + timerRemainSec * 1000;
                document.getElementById("wb-encourage-box").classList.remove("show");
                document.getElementById("wb-timer-toggle").textContent = "暂停";
                document.getElementById("wb-timer-display").classList.add("running");
                updateTimerUI();
                timerInterval = setInterval(syncTimerFromClock, 250);
            }
        });

        document.addEventListener("visibilitychange", function () {
            if (!document.hidden && timerEndTimestamp) {
                syncTimerFromClock();
            }
        });

        window.addEventListener("focus", function () {
            if (timerEndTimestamp) {
                syncTimerFromClock();
            }
        });

        document.getElementById("wb-timer-reset").addEventListener("click", function () {
            flushPendingUnloggedFocus();
            stopTimer();
            timerRemainSec = timerTotalSec;
            document.getElementById("wb-encourage-box").classList.remove("show");
            updateTimerUI();
        });

        // 打卡抽屉：输入现在总字数实时计算本轮差值
        document.getElementById("wb-checkin-prev").addEventListener("input", updateCheckinDelta);
        document.getElementById("wb-checkin-now").addEventListener("input", updateCheckinDelta);
        document.getElementById("wb-checkin-now").addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                document.getElementById("wb-checkin-save").click();
            }
        });

        document.getElementById("wb-checkin-save").addEventListener("click", function () {
            const nowInput = document.getElementById("wb-checkin-now");
            const nowRaw = nowInput.value.trim();
            if (nowRaw === "") {
                showToast("请先填入现在的总字数，或点「这次不记」");
                nowInput.focus();
                return;
            }
            const prevWords = Math.max(0, Number(document.getElementById("wb-checkin-prev").value) || 0);
            const nowWords = Math.max(0, Number(nowRaw) || 0);
            const diff = nowWords - prevWords;
            const gainedWords = Math.max(0, diff);
            const syncToSlot = document.getElementById("wb-checkin-sync").checked;
            const slot = state.slots.find(function (s) { return s.id === checkinSlotId; }) || getActiveSlot();
            const minsLogged = pendingUnloggedFocusMin || lastFinishedMinutes;

            const noteText = diff < 0
                ? ("专注 " + minsLogged + " 分钟（" + slot.title + " · 精简 " + fmtNum(Math.abs(diff)) + " 字）")
                : ("专注 " + minsLogged + " 分钟（" + slot.title + "）");

            state.global.ledger.unshift({
                id: uid("log"),
                date: todayDateStr(),
                words: gainedWords,
                minutes: minsLogged,
                note: noteText,
                source: "timer"
            });

            if (syncToSlot) {
                slot.currentWords = nowWords;
                if (slot.id === getActiveSlot().id) {
                    document.getElementById("wb-current-words").value = nowWords || "";
                    renderProgress();
                }
            }

            pendingUnloggedFocusMin = 0;
            checkinSlotId = null;
            nowInput.value = "";
            document.getElementById("wb-encourage-box").classList.remove("show");
            saveState("major");
            renderLedger();
            if (diff > 0) {
                showToast("已记入手账（" + slot.title + " · 本轮 +" + fmtNum(diff) + " 字）");
            } else if (diff < 0) {
                showToast("已记入手账（" + slot.title + " · 精简 " + fmtNum(Math.abs(diff)) + " 字）");
            } else {
                showToast("已记入手账（本轮 +0 字）");
            }
        });

        document.getElementById("wb-checkin-skip").addEventListener("click", function () {
            const slot = state.slots.find(function (s) { return s.id === checkinSlotId; }) || getActiveSlot();
            const minsLogged = pendingUnloggedFocusMin || lastFinishedMinutes;
            state.global.ledger.unshift({
                id: uid("log"),
                date: todayDateStr(),
                words: 0,
                minutes: minsLogged,
                note: "专注 " + minsLogged + " 分钟（未记字数 · " + slot.title + "）",
                source: "timer"
            });
            pendingUnloggedFocusMin = 0;
            checkinSlotId = null;
            document.getElementById("wb-checkin-now").value = "";
            document.getElementById("wb-encourage-box").classList.remove("show");
            saveState();
            renderLedger();
        });

        // 灵感卡片盒：顶部双模式切换（卢曼 / 纳博科夫）
        document.querySelectorAll("#wb-cardmode-seg .wb-seg-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                state.activeCardMode = btn.dataset.cardmode;
                saveState(false);
                renderCardMode();
            });
        });

        // ---- 模式 A：卢曼卡片盒事件 ----
        function clearBranchMode() {
            pendingBranchParentId = null;
            const hint = document.getElementById("wb-luh-branch-hint");
            const cancelBtn = document.getElementById("wb-card-branch-cancel");
            if (hint) { hint.style.display = "none"; hint.textContent = ""; }
            if (cancelBtn) cancelBtn.style.display = "none";
            document.getElementById("wb-card-code").value = getNextTopCode(state.global.cards);
        }

        document.getElementById("wb-card-branch-cancel").addEventListener("click", clearBranchMode);

        document.getElementById("wb-card-save").addEventListener("click", function () {
            const codeEl = document.getElementById("wb-card-code");
            const typeEl = document.getElementById("wb-card-type");
            const titleEl = document.getElementById("wb-card-title");
            const sourceEl = document.getElementById("wb-card-source");
            const tagsEl = document.getElementById("wb-card-tags");
            const bodyEl = document.getElementById("wb-card-body");

            const title = titleEl.value.trim();
            const body = bodyEl.value.trim();
            if (!title && !body) {
                showToast("先写点标题或内容再收入卢曼卡片盒吧");
                return;
            }
            const code = codeEl.value.trim() || getNextTopCode(state.global.cards);
            const dupCard = state.global.cards.find(function (c) {
                return String(c.code || "").trim().toLowerCase() === code.toLowerCase();
            });
            if (dupCard) {
                showToast("编码「" + code + "」已被「" + dupCard.title + "」占用，请换一个编码");
                codeEl.focus();
                return;
            }
            const tags = tagsEl.value.trim() ? tagsEl.value.trim().split(/\s+/).filter(Boolean) : [];
            const newCard = {
                id: uid("card"),
                code: code,
                type: LUHMANN_TYPES[typeEl.value] ? typeEl.value : "permanent",
                title: title || "未命名卡片",
                source: sourceEl.value.trim(),
                tags: tags,
                body: body,
                links: [],
                createdAt: nowDateTimeStr()
            };

            // 若是从某张父卡新建的分支子卡，自动挂载一条「顺延 / 深化」双向关联
            if (pendingBranchParentId) {
                const parentCard = state.global.cards.find(function (c) { return c.id === pendingBranchParentId; });
                if (parentCard) {
                    newCard.links.push({ targetId: parentCard.id, rel: "extend", note: "分支顺延" });
                }
            }

            state.global.cards.unshift(newCard);
            titleEl.value = "";
            sourceEl.value = "";
            tagsEl.value = "";
            bodyEl.value = "";
            clearBranchMode();
            saveState("major");
            renderCards();
            showToast("已收入卢曼卡片盒（编码 " + code + "）");
        });

        document.getElementById("wb-card-search").addEventListener("input", function (e) {
            cardSearchText = e.target.value.trim().toLowerCase();
            renderCards();
        });

        document.getElementById("wb-luh-sort").addEventListener("change", function (e) {
            luhmannSortMode = e.target.value;
            renderCards();
        });

        // 弹窗 4：建立卢曼有类型双向关联
        document.getElementById("wb-link-cancel").addEventListener("click", function () {
            linkingSourceCardId = null;
            document.getElementById("wb-link-modal").classList.remove("show");
        });
        document.getElementById("wb-link-confirm").addEventListener("click", function () {
            if (!linkingSourceCardId) return;
            const src = state.global.cards.find(function (c) { return c.id === linkingSourceCardId; });
            const targetId = document.getElementById("wb-link-target").value;
            const rel = document.getElementById("wb-link-rel").value || "extend";
            const note = document.getElementById("wb-link-note").value.trim();
            if (!src || !targetId) {
                showToast("请选择要关联的目标卡片");
                return;
            }
            if (!Array.isArray(src.links)) src.links = [];
            const exists = src.links.some(function (lk) { return lk.targetId === targetId && lk.rel === rel; });
            if (exists) {
                showToast("这两张卡片已有相同的关联关系");
                return;
            }
            src.links.push({ targetId: targetId, rel: rel, note: note });
            linkingSourceCardId = null;
            document.getElementById("wb-link-modal").classList.remove("show");
            saveState("major");
            renderCards();
            showToast("已建立双向关联");
        });

        // 弹窗 5：编辑卢曼卡片
        document.getElementById("wb-eluh-cancel").addEventListener("click", function () {
            editingLuhmannId = null;
            document.getElementById("wb-edit-luh-modal").classList.remove("show");
        });
        document.getElementById("wb-eluh-save").addEventListener("click", function () {
            if (!editingLuhmannId) return;
            const c = state.global.cards.find(function (x) { return x.id === editingLuhmannId; });
            if (c) {
                const newCode = document.getElementById("wb-eluh-code").value.trim() || c.code;
                const dupCard = state.global.cards.find(function (x) {
                    return x.id !== c.id && String(x.code || "").trim().toLowerCase() === newCode.toLowerCase();
                });
                if (dupCard) {
                    showToast("编码「" + newCode + "」已被其他卡片占用，请换一个编码");
                    document.getElementById("wb-eluh-code").focus();
                    return;
                }
                c.code = newCode;
                c.type = LUHMANN_TYPES[document.getElementById("wb-eluh-type").value] ? document.getElementById("wb-eluh-type").value : "permanent";
                c.title = document.getElementById("wb-eluh-title").value.trim() || "未命名卡片";
                c.source = document.getElementById("wb-eluh-source").value.trim();
                const tr = document.getElementById("wb-eluh-tags").value.trim();
                c.tags = tr ? tr.split(/\s+/).filter(Boolean) : [];
                c.body = document.getElementById("wb-eluh-body").value.trim();
            }
            editingLuhmannId = null;
            document.getElementById("wb-edit-luh-modal").classList.remove("show");
            saveState("major");
            renderCards();
            showToast("已保存卢曼卡片修改");
        });

        // ---- 模式 B：纳博科夫盒事件 ----
        document.querySelectorAll("#wb-nab-scope-seg .wb-seg-btn").forEach(function (btn) {
            btn.addEventListener("click", function () {
                nabScope = btn.dataset.nabscope;
                nabChapterFilter = "__ALL__";
                renderNabokov();
            });
        });

        document.getElementById("wb-nab-back-toggle").addEventListener("click", function () {
            const box = document.getElementById("wb-nab-back-form");
            const open = box.classList.toggle("show");
            this.textContent = (open ? "▾ 收起" : "▸ 展开") + "卡背 · 控制面板（时空 / 精准备忘 / 伏笔 / 自审批注）";
        });

        document.getElementById("wb-nab-save").addEventListener("click", function () {
            const cat = document.getElementById("wb-nab-cat").value || "scene";
            const titleEl = document.getElementById("wb-nab-title");
            const chapEl = document.getElementById("wb-nab-chapter");
            const frontEl = document.getElementById("wb-nab-front");
            const timeEl = document.getElementById("wb-nab-time");
            const lexEl = document.getElementById("wb-nab-lexicon");
            const foreEl = document.getElementById("wb-nab-foreshadow");
            const noteEl = document.getElementById("wb-nab-note");

            const title = titleEl.value.trim();
            const front = frontEl.value.trim();
            if (!title && !front) {
                showToast("至少写下卡片标题或正面正文吧");
                return;
            }
            const curSlotId = nabScope === "slot" ? getActiveSlot().id : "";
            const scoped = getNabokovScopedCards();
            const maxOrd = scoped.reduce(function (m, x) { return Math.max(m, Number(x.order) || 0); }, -1);

            state.global.nabokovCards.push({
                id: uid("nab"),
                slotId: curSlotId,
                category: NABOKOV_CATS[cat] ? cat : "scene",
                chapter: chapEl.value.trim(),
                title: title || "未命名片段",
                front: front,
                backTime: timeEl.value.trim(),
                backLexicon: lexEl.value.trim(),
                backForeshadow: foreEl.value.trim(),
                backNote: noteEl.value.trim(),
                order: maxOrd + 1,
                createdAt: nowDateTimeStr()
            });

            titleEl.value = "";
            frontEl.value = "";
            timeEl.value = "";
            lexEl.value = "";
            foreEl.value = "";
            noteEl.value = "";
            saveState("major");
            renderNabokov();
            showToast(curSlotId ? "已收入「当前专属」纳博科夫盒" : "已收入「全局通用」纳博科夫盒");
        });

        document.getElementById("wb-nab-search").addEventListener("input", function (e) {
            nabSearchText = e.target.value.trim().toLowerCase();
            renderNabokov();
        });

        document.getElementById("wb-nab-shuffle").addEventListener("click", function () {
            normalizeNabokovOrders();
            const list = getFilteredNabokovCards();
            if (list.length < 2) {
                showToast("当前至少需要 2 张卡片才能洗牌");
                return;
            }
            const orders = list.map(function (c) { return c.order; });
            for (let i = orders.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                const tmp = orders[i];
                orders[i] = orders[j];
                orders[j] = tmp;
            }
            list.forEach(function (c, i) { c.order = orders[i]; });
            saveState("major");
            renderNabokov();
            showToast("已随机打乱当前卡片顺序");
        });

        document.getElementById("wb-nab-flip-all").addEventListener("click", function () {
            const list = getFilteredNabokovCards();
            if (!list.length) {
                showToast("当前没有可翻转的卡片");
                return;
            }
            const allFlipped = list.every(function (c) { return nabFlippedIds.has(c.id); });
            if (allFlipped) {
                list.forEach(function (c) { nabFlippedIds.delete(c.id); });
            } else {
                list.forEach(function (c) { nabFlippedIds.add(c.id); });
            }
            renderNabokov();
        });

        document.getElementById("wb-nab-batch-global").addEventListener("click", function () {
            if (nabScope !== "slot") return;
            const list = getFilteredNabokovCards();
            if (!list.length) {
                showToast("当前列表没有可转移的卡片");
                return;
            }
            if (!confirm("确定将当前列表中的 " + list.length + " 张卡片全部转为「全局通用」吗？\n（原有正反面内容与章节标记都会保留）")) return;
            let nextOrd = getNabokovNextOrder("");
            list.forEach(function (c) {
                c.slotId = "";
                c.order = nextOrd;
                nextOrd += 10;
            });
            saveState("major");
            renderNabokov();
            showToast("已将 " + list.length + " 张卡片全部转为「全局通用」");
        });

        document.getElementById("wb-nab-exp-front").addEventListener("click", function () { exportNabokovTxt(false); });
        document.getElementById("wb-nab-exp-full").addEventListener("click", function () { exportNabokovTxt(true); });
        document.getElementById("wb-nab-exp-json").addEventListener("click", function () {
            downloadFile("蛾的写字台_纳博科夫盒_" + todayDateStr() + ".json", makeJsonBackupContent("nabokov", { nabokovCards: state.global.nabokovCards }), "application/json;charset=utf-8");
            showToast("已导出纳博科夫盒 .json");
        });

        // 弹窗 6：编辑纳博科夫索引卡
        document.getElementById("wb-enab-cancel").addEventListener("click", function () {
            editingNabId = null;
            document.getElementById("wb-edit-nab-modal").classList.remove("show");
        });
        document.getElementById("wb-enab-save").addEventListener("click", function () {
            if (!editingNabId) return;
            const nc = state.global.nabokovCards.find(function (x) { return x.id === editingNabId; });
            let scopeMovedMsg = "";
            if (nc) {
                const newSlotId = document.getElementById("wb-enab-slot").value || "";
                if (newSlotId !== (nc.slotId || "")) {
                    nc.slotId = newSlotId;
                    nc.order = getNabokovNextOrder(newSlotId);
                    if (!newSlotId) {
                        scopeMovedMsg = "并已移入「全局通用」";
                    } else {
                        const tSlot = state.slots.find(function (s) { return s.id === newSlotId; });
                        scopeMovedMsg = "并已调至《" + (tSlot ? tSlot.title : "目标稿件") + "》";
                    }
                }
                nc.category = NABOKOV_CATS[document.getElementById("wb-enab-cat").value] ? document.getElementById("wb-enab-cat").value : "scene";
                nc.chapter = document.getElementById("wb-enab-chapter").value.trim();
                nc.title = document.getElementById("wb-enab-title").value.trim() || "未命名片段";
                nc.front = document.getElementById("wb-enab-front").value.trim();
                nc.backTime = document.getElementById("wb-enab-time").value.trim();
                nc.backLexicon = document.getElementById("wb-enab-lexicon").value.trim();
                nc.backForeshadow = document.getElementById("wb-enab-foreshadow").value.trim();
                nc.backNote = document.getElementById("wb-enab-note").value.trim();
            }
            editingNabId = null;
            document.getElementById("wb-edit-nab-modal").classList.remove("show");
            saveState("major");
            renderNabokov();
            showToast(scopeMovedMsg ? ("已保存修改" + scopeMovedMsg) : "已保存纳博科夫卡片修改");
        });

        // 码字手账手动记录
        document.getElementById("wb-ledger-add").addEventListener("click", function () {
            const wEl = document.getElementById("wb-ledger-words");
            const mEl = document.getElementById("wb-ledger-mins");
            const nEl = document.getElementById("wb-ledger-note");
            const words = Math.max(0, Number(wEl.value) || 0);
            const mins = Math.max(0, Number(mEl.value) || 0);
            const note = nEl.value.trim();
            if (!words && !mins && !note) {
                showToast("至少填一下字数、时长或备注哦");
                return;
            }
            state.global.ledger.unshift({
                id: uid("log"),
                date: todayDateStr(),
                words: words,
                minutes: mins,
                note: note || "手动补录",
                source: "manual"
            });
            wEl.value = "";
            mEl.value = "";
            nEl.value = "";
            saveState("major");
            renderLedger();
            showToast("已记入今日手账");
        });

        // 旧手稿堆搜索与清空
        document.getElementById("wb-archive-search").addEventListener("input", function (e) {
            archiveSearchText = e.target.value.trim();
            renderArchive();
        });
        document.getElementById("wb-archive-clear-search").addEventListener("click", function () {
            archiveSearchText = "";
            document.getElementById("wb-archive-search").value = "";
            renderArchive();
        });

        // 各类导出 & 导入恢复
        document.getElementById("wb-export-slot-txt").addEventListener("click", exportCurrentSlotTxt);
        function exportAllBackupJson() {
            markBackedUp();
            downloadFile("蛾的写字台_整台备份_" + todayDateStr() + ".json", makeJsonBackupContent("all", state), "application/json;charset=utf-8");
            showToast("已导出整台写字台 .json 备份");
        }
        document.getElementById("wb-export-all-js").addEventListener("click", exportAllBackupJson);
        document.getElementById("wb-backup-remind").addEventListener("click", exportAllBackupJson);

        document.getElementById("wb-exp-global-txt").addEventListener("click", exportGlobalTxt);
        document.getElementById("wb-exp-global-js").addEventListener("click", function () {
            markBackedUp();
            downloadFile("蛾的写字台_全局抽屉备份_" + todayDateStr() + ".json", makeJsonBackupContent("global", state.global), "application/json;charset=utf-8");
            showToast("已导出全局抽屉 .json 备份");
        });

        document.getElementById("wb-exp-cards-txt").addEventListener("click", exportCardsTxt);
        document.getElementById("wb-exp-cards-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_灵感卡片盒_" + todayDateStr() + ".json", makeJsonBackupContent("cards", { cards: state.global.cards }), "application/json;charset=utf-8");
            showToast("已导出灵感卡片盒 .json");
        });

        document.getElementById("wb-exp-ledger-txt").addEventListener("click", exportLedgerTxt);
        document.getElementById("wb-exp-ledger-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_码字手账_" + todayDateStr() + ".json", makeJsonBackupContent("ledger", { ledger: state.global.ledger, stats: state.global.stats }), "application/json;charset=utf-8");
            showToast("已导出码字手账 .json");
        });

        document.getElementById("wb-exp-archive-txt").addEventListener("click", exportArchiveTxt);
        document.getElementById("wb-exp-archive-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_旧手稿堆_" + todayDateStr() + ".json", makeJsonBackupContent("archive", { archive: state.global.archive }), "application/json;charset=utf-8");
            showToast("已导出旧手稿堆 .json");
        });

        function triggerImport() {
            const fi = document.getElementById("wb-file-import");
            fi.value = "";
            fi.click();
        }
        document.getElementById("wb-import-any-js").addEventListener("click", triggerImport);
        document.getElementById("wb-imp-global-js").addEventListener("click", triggerImport);

        document.getElementById("wb-file-import").addEventListener("change", function (e) {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = function () {
                try {
                    const parsed = parseBackupText(reader.result);
                    pendingImportPayload = parsed;
                    openImportConfirmModal(parsed, file.name);
                } catch (err) {
                    alert("导入失败：" + err.message + "\n请确认选择的是本工具导出的 .json（或旧版 .js）备份文件。");
                }
            };
            reader.readAsText(file, "utf-8");
        });

        document.getElementById("wb-imp-cancel").addEventListener("click", function () {
            pendingImportPayload = null;
            document.getElementById("wb-import-modal").classList.remove("show");
        });
        document.getElementById("wb-imp-merge").addEventListener("click", function () { applyImport(false); });
        document.getElementById("wb-imp-replace").addEventListener("click", function () { applyImport(true); });
    }

    // ==================== 弹窗与导入 ====================
    function openQuotaModal() {
        const slot = getActiveSlot();
        ensureDailyBaseline(slot);
        document.getElementById("wb-q-target").value = slot.targetWords || "";
        document.getElementById("wb-q-base").value = Math.max(0, Number(slot.dailyBaseWords) || 0);
        document.getElementById("wb-q-speed").value = slot.speedPer15 || 500;
        const remPlanDays = slot.planEndDate ? calcRemainingPlanDays(slot) : (slot.planDays || "");
        document.getElementById("wb-q-days").value = remPlanDays || "";
        document.getElementById("wb-q-block").value = String(slot.blockMin || timerPresetMin || 15);
        updateQuotaPreview();
        document.getElementById("wb-quota-modal").classList.add("show");
    }

    function updateQuotaPreview() {
        const slot = getActiveSlot();
        const target = Math.max(0, Number(document.getElementById("wb-q-target").value) || 0);
        const baseRaw = document.getElementById("wb-q-base").value.trim();
        const baseWords = baseRaw === "" ? Math.max(0, Number(slot.currentWords) || 0) : Math.max(0, Number(baseRaw) || 0);
        const speed15 = Math.max(1, Number(document.getElementById("wb-q-speed").value) || 500);
        const inputDays = Math.max(0, Number(document.getElementById("wb-q-days").value) || 0);
        const blockMin = Number(document.getElementById("wb-q-block").value) || 15;
        const days = inputDays > 0 ? inputDays : (calcDaysToDeadline(slot.deadline) || 1);
        const current = Math.max(0, Number(slot.currentWords) || 0);
        const remain = Math.max(0, target - current);
        const startRemain = Math.max(0, target - baseWords);
        const writtenToday = Math.max(0, current - baseWords);
        const el = document.getElementById("wb-q-result");

        if (target <= 0) {
            el.textContent = "请输入总共目标字数，蛾来帮你把大目标切成好咽下去的小块。";
            return;
        }
        if (remain <= 0) {
            el.textContent = "总字数已达标！现在可以安心切到「粗修」或「精修」阶段啦。";
            return;
        }
        const speedPerMin = speed15 / 15;
        const wordsPerBlock = Math.max(1, speedPerMin * blockMin);
        const totalHours = (remain / (speedPerMin * 60)).toFixed(1);
        const dailyTarget = Math.ceil(startRemain / days);
        const todayRemain = Math.max(0, dailyTarget - writtenToday);

        if (days > 1 && todayRemain === 0) {
            const over = Math.max(0, writtenToday - dailyTarget);
            el.textContent =
                "分 " + days + " 天完成，今日固定配额为 " + fmtNum(dailyTarget) + " 字。\n" +
                "你今天已经写了 " + fmtNum(writtenToday) + " 字" + (over > 0 ? ("（超额 +" + fmtNum(over) + " 字）") : "") + "，今日配额已完成，可以安心去休息啦！\n" +
                "（明天起剩余 " + fmtNum(remain) + " 字将自动分摊到剩下的 " + (days - 1) + " 天。）";
            return;
        }

        const todayMins = Math.ceil(todayRemain / speedPerMin);
        const todayBlocks = Math.max(1, Math.ceil(todayRemain / wordsPerBlock));
        el.textContent =
            "按你的速度（约 " + Math.round(speedPerMin * 60) + " 字/小时），全文剩余 " + fmtNum(remain) + " 字约需 " + totalHours + " 小时。\n" +
            "分 " + days + " 天完成：今日配额 " + fmtNum(dailyTarget) + " 字（今日已写 " + fmtNum(writtenToday) + " 字），今天还需写 " + fmtNum(todayRemain) + " 字（约 " + todayMins + " 分钟，" + todayBlocks + " 个 " + blockMin + " 分钟）。";
    }

    function openArchiveModal(mode, payload) {
        const titleEl = document.getElementById("wb-arc-modal-title");
        const msgEl = document.getElementById("wb-arc-confirm-msg");
        const btnEl = document.getElementById("wb-arc-confirm");
        const clearWrap = document.getElementById("wb-arc-clear-wrap");
        const clearCb = document.getElementById("wb-arc-clear-slot");
        clearCb.checked = false;

        if (mode === "edit" && payload) {
            editingArchiveId = payload.id;
            archivingSlotId = null;
            clearWrap.classList.add("hidden");
            titleEl.textContent = "编辑旧手稿记录";
            msgEl.textContent = "可随时修正完稿字数、委托人或 CP 标签，总字数会自动重新统计。";
            btnEl.textContent = "保存修改";
            document.getElementById("wb-arc-title").value = payload.title || "";
            document.getElementById("wb-arc-client").value = payload.client || "";
            document.getElementById("wb-arc-tags").value = (payload.tags || []).join(" ");
            document.getElementById("wb-arc-words").value = payload.words || "";
            document.getElementById("wb-arc-date").value = payload.finishedAt || todayDateStr();
            document.getElementById("wb-arc-note").value = payload.note || "";
        } else if (mode === "slot" && payload) {
            editingArchiveId = null;
            archivingSlotId = payload.id;
            clearWrap.classList.remove("hidden");
            titleEl.textContent = "完稿归档";
            const draftLen = countChars(payload.notes);
            const autoWords = payload.currentWords || draftLen || payload.targetWords || "";
            const srcHint = payload.currentWords ? "已自动填入当前「已写字数」，提交前可手动核对最终交付字数。"
                : (draftLen ? "已自动填入大草稿箱字数，提交前可修改为最终交付字数。" : "请填写最终交付字数，将自动计入旧手稿堆总字数。");
            msgEl.textContent = "将「" + payload.title + "」收入旧手稿堆。" + srcHint;
            btnEl.textContent = "确认收入旧手稿堆";
            document.getElementById("wb-arc-title").value = payload.title || "";
            document.getElementById("wb-arc-client").value = "";
            document.getElementById("wb-arc-tags").value = "";
            document.getElementById("wb-arc-words").value = autoWords;
            document.getElementById("wb-arc-date").value = todayDateStr();
            document.getElementById("wb-arc-note").value = "";
        } else {
            editingArchiveId = null;
            archivingSlotId = null;
            clearWrap.classList.add("hidden");
            titleEl.textContent = "手动补录旧手稿";
            msgEl.textContent = "补录以前写完的委托或作品，记下老板名、CP 与最终字数，方便搜索统计总字数。";
            btnEl.textContent = "确认收入旧手稿堆";
            document.getElementById("wb-arc-title").value = "";
            document.getElementById("wb-arc-client").value = "";
            document.getElementById("wb-arc-tags").value = "";
            document.getElementById("wb-arc-words").value = "";
            document.getElementById("wb-arc-date").value = todayDateStr();
            document.getElementById("wb-arc-note").value = "";
        }
        document.getElementById("wb-archive-modal").classList.add("show");
    }

    function openImportConfirmModal(parsed, fileName) {
        const d = parsed.data || {};
        const parts = [];
        if (parsed.scope === "all") {
            const g = d.global || {};
            parts.push("整台备份（稿件 " + (Array.isArray(d.slots) ? d.slots.length : 0) + " 份）");
            parts.push("卢曼卡 " + (Array.isArray(g.cards) ? g.cards.length : 0) + " 张");
            parts.push("纳博科夫卡 " + (Array.isArray(g.nabokovCards) ? g.nabokovCards.length : 0) + " 张");
            parts.push("手账 " + (Array.isArray(g.ledger) ? g.ledger.length : 0) + " 条");
            parts.push("旧手稿 " + (Array.isArray(g.archive) ? g.archive.length : 0) + " 篇");
        } else if (parsed.scope === "global") {
            parts.push("全局抽屉");
            parts.push("卢曼卡 " + (Array.isArray(d.cards) ? d.cards.length : 0) + " 张");
            parts.push("纳博科夫卡 " + (Array.isArray(d.nabokovCards) ? d.nabokovCards.length : 0) + " 张");
            parts.push("手账 " + (Array.isArray(d.ledger) ? d.ledger.length : 0) + " 条");
            parts.push("旧手稿 " + (Array.isArray(d.archive) ? d.archive.length : 0) + " 篇");
        } else if (parsed.scope === "cards") {
            parts.push("卢曼卡片盒（" + (Array.isArray(d.cards) ? d.cards.length : 0) + " 张）");
        } else if (parsed.scope === "nabokov") {
            parts.push("纳博科夫盒（" + (Array.isArray(d.nabokovCards) ? d.nabokovCards.length : 0) + " 张）");
        } else if (parsed.scope === "ledger") {
            parts.push("码字手账（" + (Array.isArray(d.ledger) ? d.ledger.length : 0) + " 条）");
        } else if (parsed.scope === "archive") {
            parts.push("旧手稿堆（" + (Array.isArray(d.archive) ? d.archive.length : 0) + " 篇）");
        } else {
            parts.push(fileName);
        }
        document.getElementById("wb-imp-summary").textContent = "文件：" + fileName + "\n识别内容：" + parts.join(" · ");
        document.getElementById("wb-import-modal").classList.add("show");
    }

    function mergeById(existingArr, incomingArr) {
        const map = new Map();
        existingArr.forEach(function (item) { map.set(item.id, item); });
        incomingArr.forEach(function (item) {
            if (!map.has(item.id)) map.set(item.id, item);
        });
        return Array.from(map.values());
    }

    function applyImport(replaceMode) {
        if (!pendingImportPayload) return;
        const scope = pendingImportPayload.scope;
        const d = pendingImportPayload.data || {};

        if (scope === "all") {
            const incomingSlots = Array.isArray(d.slots) ? d.slots.map(normalizeSlot) : [];
            const incomingGlobal = normalizeGlobal(d.global);
            if (replaceMode) {
                if (incomingSlots.length) {
                    state.slots = incomingSlots;
                    state.activeSlotId = d.activeSlotId || incomingSlots[0].id;
                }
                state.global = incomingGlobal;
            } else {
                if (incomingSlots.length) state.slots = mergeById(state.slots, incomingSlots);
                state.global.cards = mergeById(state.global.cards, incomingGlobal.cards);
                state.global.nabokovCards = mergeById(state.global.nabokovCards, incomingGlobal.nabokovCards);
                state.global.ledger = mergeById(state.global.ledger, incomingGlobal.ledger);
                state.global.archive = mergeById(state.global.archive, incomingGlobal.archive);
                state.global.stats.totalLamps = Math.max(state.global.stats.totalLamps, incomingGlobal.stats.totalLamps);
            }
        } else if (scope === "global") {
            const incomingGlobal = normalizeGlobal(d);
            if (replaceMode) {
                state.global = incomingGlobal;
            } else {
                state.global.cards = mergeById(state.global.cards, incomingGlobal.cards);
                state.global.nabokovCards = mergeById(state.global.nabokovCards, incomingGlobal.nabokovCards);
                state.global.ledger = mergeById(state.global.ledger, incomingGlobal.ledger);
                state.global.archive = mergeById(state.global.archive, incomingGlobal.archive);
                state.global.stats.totalLamps = Math.max(state.global.stats.totalLamps, incomingGlobal.stats.totalLamps);
            }
        } else if (scope === "cards") {
            const incoming = normalizeGlobal({ cards: d.cards }).cards;
            state.global.cards = replaceMode ? incoming : mergeById(state.global.cards, incoming);
        } else if (scope === "nabokov") {
            const incoming = normalizeGlobal({ nabokovCards: d.nabokovCards }).nabokovCards;
            state.global.nabokovCards = replaceMode ? incoming : mergeById(state.global.nabokovCards, incoming);
        } else if (scope === "ledger") {
            const incomingG = normalizeGlobal({ ledger: d.ledger, stats: d.stats });
            state.global.ledger = replaceMode ? incomingG.ledger : mergeById(state.global.ledger, incomingG.ledger);
            if (replaceMode) state.global.stats = incomingG.stats;
            else state.global.stats.totalLamps = Math.max(state.global.stats.totalLamps, incomingG.stats.totalLamps);
        } else if (scope === "archive") {
            const incoming = normalizeGlobal({ archive: d.archive }).archive;
            state.global.archive = replaceMode ? incoming : mergeById(state.global.archive, incoming);
        }

        rescueOrphanedNabokovCards();
        pendingImportPayload = null;
        document.getElementById("wb-import-modal").classList.remove("show");
        markBackedUp();
        renderAll();
        showToast(replaceMode ? "已覆盖恢复备份数据" : "已将备份内容合并补充");
    }

    // ==================== 计时器控制 ====================
    function updateCheckinDelta() {
        const prevEl = document.getElementById("wb-checkin-prev");
        const nowEl = document.getElementById("wb-checkin-now");
        const deltaEl = document.getElementById("wb-checkin-delta");
        if (!prevEl || !nowEl || !deltaEl) return;
        const nowRaw = nowEl.value.trim();
        if (nowRaw === "") {
            deltaEl.textContent = "（填完自动算差值）";
            deltaEl.style.color = "var(--ink-tertiary)";
            return;
        }
        const prev = Math.max(0, Number(prevEl.value) || 0);
        const now = Math.max(0, Number(nowRaw) || 0);
        const diff = now - prev;
        if (diff > 0) {
            deltaEl.textContent = "= 本轮 +" + fmtNum(diff) + " 字";
            deltaEl.style.color = "var(--ok)";
        } else if (diff < 0) {
            deltaEl.textContent = "= 精简 " + fmtNum(Math.abs(diff)) + " 字（手账记 0 字）";
            deltaEl.style.color = "var(--warn)";
        } else {
            deltaEl.textContent = "= 本轮 +0 字";
            deltaEl.style.color = "var(--ink-secondary)";
        }
    }

    function onTimerFinished() {
        stopTimer();
        ensureTodayStats();
        state.global.stats.todayCount += 1;
        state.global.stats.totalLamps += 1;
        saveState();
        renderLampBar();
        const quote = ENCOURAGE_QUOTES[Math.floor(Math.random() * ENCOURAGE_QUOTES.length)];
        document.getElementById("wb-encourage-quote").textContent = quote;
        const slot = getActiveSlot();
        checkinSlotId = slot.id;
        pendingUnloggedFocusMin = lastFinishedMinutes;
        const prevWords = Math.max(0, Number(slot.currentWords) || 0);
        const slotHintEl = document.getElementById("wb-checkin-slot-hint");
        if (slotHintEl) slotHintEl.textContent = "本轮打卡目标稿件：「" + slot.title + "」（" + lastFinishedMinutes + " 分钟）";
        document.getElementById("wb-checkin-prev").value = prevWords;
        document.getElementById("wb-checkin-now").value = "";
        updateCheckinDelta();
        document.getElementById("wb-encourage-box").classList.add("show");
        playSoftChime();
    }

    function hideTemplateConfirm() {
        pendingTemplateKey = null;
        const box = document.getElementById("wb-tpl-confirm");
        if (box) box.classList.remove("show");
    }

    function syncTimerFromClock() {
        if (!timerEndTimestamp) return;
        const remainMs = timerEndTimestamp - Date.now();
        timerRemainSec = Math.max(0, Math.ceil(remainMs / 1000));
        updateTimerUI();
        if (remainMs <= 0) {
            onTimerFinished();
        }
    }

    function stopTimer() {
        if (timerEndTimestamp) {
            timerRemainSec = Math.max(0, Math.ceil((timerEndTimestamp - Date.now()) / 1000));
            timerEndTimestamp = null;
        }
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
        document.title = ORIGINAL_DOC_TITLE;
        const btn = document.getElementById("wb-timer-toggle");
        if (btn) btn.textContent = "开始";
        const clk = document.getElementById("wb-timer-display");
        if (clk) clk.classList.remove("running");
    }

    function updateTimerUI() {
        const m = Math.floor(Math.max(0, timerRemainSec) / 60);
        const s = Math.max(0, timerRemainSec) % 60;
        const text = String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
        const el = document.getElementById("wb-timer-display");
        if (el) el.textContent = text;
        if (timerInterval) {
            document.title = "[" + text + "] " + ORIGINAL_DOC_TITLE;
        }
    }

    function playSoftChime() {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(528, ctx.currentTime);
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 1.2);
        } catch (e) { /* 静默忽略 */ }
    }

    // ==================== 渲染函数 ====================
    function renderAll() {
        const slot = getActiveSlot();
        syncTimerPresetTo(slot.blockMin || 15, true);
        renderSlotSelector();
        renderDeadline();
        renderStage();
        renderProgress();
        renderTabs();
        renderSubTabs();
        document.getElementById("wb-target-words").value = slot.targetWords || "";
        document.getElementById("wb-current-words").value = slot.currentWords || "";
        document.getElementById("wb-core").value = slot.coreConcept || "";
        document.getElementById("wb-redlines").value = slot.redLines || "";
        document.getElementById("wb-style-ref").value = slot.styleRef || "";
        document.getElementById("wb-word-bank").value = slot.wordBank || "";
        document.getElementById("wb-notes").value = slot.notes || "";
        updateCharCount();
        renderDiscarded();
        renderChecklist();
        renderCharacters();
        renderOutline();
        renderLampBar();
        updateTimerUI();
        renderCardMode();
        renderCards();
        renderNabokov();
        renderLedger();
        renderArchive();
        renderBackupReminder();
    }

    function renderSlotSelector() {
        const sel = document.getElementById("wb-slot-select");
        sel.innerHTML = "";
        state.slots.forEach(function (s) {
            const opt = document.createElement("option");
            opt.value = s.id;
            opt.textContent = s.title + (s.archivedAt ? " [已完稿]" : calcDeadlineShortSuffix(s.deadline));
            if (s.id === state.activeSlotId) opt.selected = true;
            sel.appendChild(opt);
        });
    }

    function renderDeadline() {
        const slot = getActiveSlot();
        const kicker = document.getElementById("wb-deadline-kicker");
        const input = document.getElementById("wb-deadline");
        const badge = document.getElementById("wb-deadline-badge");
        const arcBar = document.getElementById("wb-archived-bar");
        const origDdl = document.getElementById("wb-archived-orig-ddl");

        if (input && input.value !== (slot.deadline || "")) {
            input.value = slot.deadline || "";
        }

        const arcBtn = document.getElementById("wb-slot-archive");
        if (slot.archivedAt) {
            if (arcBtn) {
                const hasRec = !!(slot.archivedRecordId && state.global.archive.some(function (a) { return a.id === slot.archivedRecordId; }));
                arcBtn.textContent = hasRec ? "修改归档" : "完稿归档";
            }
            if (kicker) kicker.textContent = "已完稿归档";
            badge.textContent = "完稿时间 " + slot.archivedAt;
            badge.className = "wb-deadline-readout ok";
            if (input) input.style.display = "none";
            if (arcBar) arcBar.style.display = "flex";
            if (origDdl) {
                origDdl.textContent = slot.deadline
                    ? ("原截稿：" + slot.deadline.replace("T", " "))
                    : "已收入旧手稿堆";
            }
            return;
        }

        if (arcBtn) arcBtn.textContent = "完稿归档";
        if (kicker) kicker.textContent = "截稿时间";
        if (input) input.style.display = "";
        if (arcBar) arcBar.style.display = "none";
        const info = calcDeadlineBadge(slot.deadline);
        badge.textContent = info.text;
        badge.className = "wb-deadline-readout" + (info.cls ? " " + info.cls : "");
    }

    function renderStage() {
        const slot = getActiveSlot();
        const cur = slot.stage || "draft";
        document.querySelectorAll("#wb-stage-seg .wb-seg-btn").forEach(function (b) {
            b.classList.toggle("active", b.dataset.stage === cur);
        });
        const info = STAGE_INFO[cur] || STAGE_INFO.draft;
        document.getElementById("wb-stage-hint").textContent = info.hint;
    }

    // 核心升级：按 草稿 / 粗修 / 精修 三阶段给出差异化进度条与行动反馈
    function renderProgress() {
        const slot = getActiveSlot();
        const stage = slot.stage || "draft";
        const m = calcWorkloadMetrics(slot);

        const fill = document.getElementById("wb-progress-fill");
        const textEl = document.getElementById("wb-progress-text");
        const quotaEl = document.getElementById("wb-quota-text");
        const timerPlanEl = document.getElementById("wb-timer-plan");
        const stagePanel = document.getElementById("wb-stage-panel");

        quotaEl.className = "wb-quota-readout";
        timerPlanEl.style.color = "";
        timerPlanEl.style.background = "";
        timerPlanEl.style.borderLeftColor = "";

        // ---- 阶段 1：草稿模式（字数推进 + 固定日配额与休息提示） ----
        if (stage === "draft") {
            stagePanel.classList.remove("show");

            if (slot.archivedAt) {
                const pctArc = m.target > 0 ? Math.min(100, Math.round((m.current / m.target) * 100)) : 100;
                fill.style.width = pctArc + "%";
                fill.classList.add("done");
                textEl.textContent = m.target > 0
                    ? ("已完稿 · " + fmtNum(m.current) + " / " + fmtNum(m.target) + " 字")
                    : ("已完稿 · " + fmtNum(m.current) + " 字");
                quotaEl.className = "wb-quota-readout ok";
                quotaEl.textContent = "已完稿归档（完稿时间 " + slot.archivedAt + "）";
                timerPlanEl.textContent = "";
                return;
            }

            if (m.target <= 0) {
                fill.style.width = "0%";
                fill.classList.remove("done");
                textEl.textContent = "尚未设定目标字数";
                quotaEl.textContent = "";
                timerPlanEl.textContent = "";
                return;
            }

            const pct = Math.min(100, Math.round((m.current / m.target) * 100));
            const draftCushion = Math.ceil(m.target * 1.1);
            fill.style.width = pct + "%";
            fill.classList.toggle("done", m.remain === 0);

            if (m.remain === 0) {
                textEl.textContent = "草稿字数已达标！（110% 冗余参考线：" + fmtNum(draftCushion) + " 字）";
                quotaEl.className = "wb-quota-readout ok";
                quotaEl.textContent = "字数足够，随时可切到「粗修」开始修逻辑";
                timerPlanEl.textContent = "";
                return;
            }

            textEl.textContent = "草稿进度 " + pct + "%（还差 " + fmtNum(m.remain) + " 字）";

            if (m.todayDone) {
                quotaEl.className = "wb-quota-readout ok";
                quotaEl.textContent = m.todayOver > 0
                    ? ("今日配额已超额完成（今日已写 " + fmtNum(m.writtenToday) + " / " + fmtNum(m.dailyTarget) + " 字，多写 " + fmtNum(m.todayOver) + " 字），快去休息吧！")
                    : ("今日配额已完成（今日已写 " + fmtNum(m.writtenToday) + " / " + fmtNum(m.dailyTarget) + " 字），可以安心去休息啦！");
                timerPlanEl.style.color = "var(--ok)";
                timerPlanEl.style.background = "var(--ok-bg)";
                timerPlanEl.style.borderLeftColor = "var(--ok)";
                timerPlanEl.textContent = m.todayOver > 0
                    ? ("今日配额已完成（+" + fmtNum(m.todayOver) + "字） · 可以休息啦")
                    : "今日配额已完成 · 可以去休息啦";
            } else if (m.isFinalDay) {
                quotaEl.textContent = "今日收官：还差 " + fmtNum(m.remain) + " 字（还需要工作 " + m.todayBlocks + " 个 " + m.blockMin + " 分钟）";
                timerPlanEl.textContent = "冲刺配额：还需 " + m.todayBlocks + " × " + m.blockMin + "m 专注";
            } else if (m.hasPlan) {
                const progStr = m.writtenToday > 0
                    ? ("今日进度 " + fmtNum(m.writtenToday) + "/" + fmtNum(m.dailyTarget) + "，")
                    : "";
                quotaEl.textContent = "今日还需写 " + fmtNum(m.todayRemain) + " 字（" + progStr + "还需工作 " + m.todayBlocks + " 个 " + m.blockMin + " 分钟）";
                timerPlanEl.textContent = "今日计划：还需 " + m.todayBlocks + " × " + m.blockMin + "m（" + fmtNum(m.todayRemain) + "字）";
            } else {
                quotaEl.textContent = "按当前时速，写完还需工作 " + m.totalBlocks + " 个 " + m.blockMin + " 分钟";
                timerPlanEl.textContent = "总计约需 " + m.totalBlocks + " × " + m.blockMin + "m 专注";
            }
            return;
        }

        // ---- 阶段 2 & 3：粗修 / 精修模式（工作流核验进度 + 字数诊断） ----
        const isRough = stage === "rough";
        const items = isRough ? ROUGH_CHECK_ITEMS : POLISH_CHECK_ITEMS;
        const checks = isRough ? slot.roughChecks : slot.polishChecks;
        const doneCount = checks.filter(Boolean).length;
        const pct = Math.round((doneCount / items.length) * 100);

        fill.style.width = pct + "%";
        fill.classList.toggle("done", doneCount === items.length);

        const stageLabel = isRough ? "粗修核验" : "精修终审";
        textEl.textContent = stageLabel + " " + doneCount + " / " + items.length + " 项（" + pct + "%）";

        // 计时器下方提示当前修稿状态，不再拿字数压人
        if (slot.archivedAt || doneCount === items.length) {
            timerPlanEl.textContent = "";
        } else {
            timerPlanEl.textContent = stageLabel + "中：剩 " + (items.length - doneCount) + " 项待核验";
        }

        // 右侧反馈条：已归档优先显示完稿时间，否则给出该阶段的实操诊断
        if (slot.archivedAt) {
            quotaEl.className = "wb-quota-readout ok";
            quotaEl.textContent = "已完稿归档（完稿时间 " + slot.archivedAt + "）";
        } else if (doneCount === items.length) {
            quotaEl.className = "wb-quota-readout ok";
            quotaEl.textContent = isRough
                ? "粗修全部核验通过！可切到「精修」打磨文风。"
                : "精修全部通过！可点顶部「完稿归档」收官啦。";
        } else if (m.target > 0) {
            const diff = m.current - m.target;
            if (isRough) {
                if (diff > 0) {
                    quotaEl.className = "wb-quota-readout ok";
                    quotaEl.textContent = "当前超目标 +" + fmtNum(diff) + " 字，粗修可放心大刀删冗余";
                } else if (diff === 0) {
                    quotaEl.className = "wb-quota-readout ok";
                    quotaEl.textContent = "字数刚好达标，粗修请盯紧逻辑与 OOC 红线";
                } else {
                    quotaEl.className = "wb-quota-readout warn";
                    quotaEl.textContent = "距目标还差 " + fmtNum(Math.abs(diff)) + " 字，粗修顺手补足情节";
                }
            } else {
                const ratio = m.current / m.target;
                if (ratio > 1.1) {
                    const trimSug = Math.max(50, Math.round(m.current * 0.1));
                    quotaEl.className = "wb-quota-readout warn";
                    quotaEl.textContent = "比目标多 " + fmtNum(diff) + " 字，可按减 10% 法则精简约 " + fmtNum(trimSug) + " 字";
                } else if (ratio >= 0.95) {
                    quotaEl.className = "wb-quota-readout ok";
                    quotaEl.textContent = "当前 " + fmtNum(m.current) + " 字，已落入理想交付区间";
                } else {
                    quotaEl.className = "wb-quota-readout warn";
                    quotaEl.textContent = "比目标少 " + fmtNum(Math.abs(diff)) + " 字，精修时可适当扩写重要描写";
                }
            }
        } else {
            quotaEl.textContent = "";
        }

        // 渲染专属核验面板
        stagePanel.classList.add("show");
        const summaryEl = document.getElementById("wb-stage-panel-summary");
        const shortcutBtn = document.getElementById("wb-stage-shortcut");

        if (isRough) {
            const clTotal = slot.checklist.length;
            const clDone = slot.checklist.filter(function (c) { return c.done; }).length;
            const olTotal = slot.outline.length;
            const olDone = slot.outline.filter(function (r) { return r.done; }).length;
            summaryEl.textContent =
                "粗修联动看板 · 待写清单 " + clDone + "/" + clTotal + " 项 · 大纲场次 " + olDone + "/" + olTotal + " 场";
            shortcutBtn.textContent = "→ 核对雷点与清单";
        } else {
            const hasStyleRef = !!(slot.styleRef && slot.styleRef.trim());
            summaryEl.textContent = hasStyleRef
                ? "精修终审看板 · 已备有「文风基准段落」，建议先读两遍再改稿"
                : "精修终审看板 · 还没填文风基准段落，可去「文风 / 词库」贴一段校准语感";
            shortcutBtn.textContent = "→ 查看文风基准";
        }

        const listEl = document.getElementById("wb-stage-checklist");
        listEl.innerHTML = "";
        items.forEach(function (labelText, idx) {
            const label = document.createElement("label");
            label.className = "wb-stage-chk-item" + (checks[idx] ? " done" : "");

            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = !!checks[idx];
            cb.addEventListener("change", function () {
                checks[idx] = cb.checked;
                saveState();
                renderProgress();
            });

            const sp = document.createElement("span");
            sp.textContent = labelText;

            label.appendChild(cb);
            label.appendChild(sp);
            listEl.appendChild(label);
        });
    }

    function renderTabs() {
        document.querySelectorAll(".wb-tab").forEach(function (t) {
            t.classList.toggle("active", t.dataset.tab === state.activeTab);
        });
        document.querySelectorAll(".wb-pane").forEach(function (p) {
            p.classList.toggle("active", p.dataset.pane === state.activeTab);
        });
    }

    function renderSubTabs() {
        document.querySelectorAll(".wb-subtab").forEach(function (t) {
            t.classList.toggle("active", t.dataset.subtab === state.activeSubTab);
        });
        document.querySelectorAll(".wb-subpane").forEach(function (p) {
            p.classList.toggle("active", p.dataset.subpane === state.activeSubTab);
        });
    }

    function updateCharCount() {
        const slot = getActiveSlot();
        document.getElementById("wb-char-count").textContent = fmtNum(countChars(slot.notes)) + " 字";
    }

    function insertTextIntoDraft(snippet) {
        const slot = getActiveSlot();
        const ta = document.getElementById("wb-notes");
        const cur = ta.value || "";
        const pos = (typeof lastNotesCursorPos === "number" && lastNotesCursorPos >= 0 && lastNotesCursorPos <= cur.length)
            ? lastNotesCursorPos
            : cur.length;
        const prefix = cur.slice(0, pos);
        const suffix = cur.slice(pos);
        const needPreGap = prefix.length > 0 && !prefix.endsWith("\n");
        const needPostGap = suffix.length > 0 && !suffix.startsWith("\n");
        const inserted = (needPreGap ? "\n\n" : "") + snippet + (needPostGap ? "\n\n" : "");
        const nextVal = prefix + inserted + suffix;
        ta.value = nextVal;
        slot.notes = nextVal;
        lastNotesCursorPos = (prefix + inserted).length;
        updateCharCount();
    }

    function renderDiscarded() {
        const slot = getActiveSlot();
        const list = Array.isArray(slot.discarded) ? slot.discarded : [];
        const summaryEl = document.getElementById("wb-discard-summary");
        const bodyEl = document.getElementById("wb-discard-body");
        const collapseBtn = document.getElementById("wb-discard-collapse");
        const listEl = document.getElementById("wb-discard-list");
        if (!summaryEl || !bodyEl || !listEl) return;

        const totalChars = list.reduce(function (acc, d) { return acc + countChars(d.text); }, 0);
        summaryEl.textContent = "· " + list.length + " 条" + (totalChars > 0 ? ("（共 " + fmtNum(totalChars) + " 字，不计入正文）") : "（不计入正文）");
        bodyEl.classList.toggle("collapsed", discardCollapsed);
        if (collapseBtn) collapseBtn.textContent = discardCollapsed ? "展开" : "收起";

        listEl.innerHTML = "";
        if (!list.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.textContent = "暂无暂弃段落。在大草稿箱里选中不满意的文字，点右上角「拎出选中」就能收进这里。";
            listEl.appendChild(empty);
            return;
        }

        list.forEach(function (item) {
            const card = document.createElement("div");
            card.className = "wb-discard-card";

            const meta = document.createElement("div");
            meta.className = "wb-discard-meta";
            const leftMeta = document.createElement("span");
            leftMeta.textContent = fmtNum(countChars(item.text)) + " 字 · " + (item.createdAt || "");
            meta.appendChild(leftMeta);

            const noteIn = document.createElement("input");
            noteIn.type = "text";
            noteIn.className = "wb-discard-note-input";
            noteIn.value = item.note || "";
            noteIn.placeholder = "加一句备注（如：原放第三场 / 舍不得删的比喻）...";
            noteIn.addEventListener("input", function () {
                item.note = noteIn.value;
                saveState();
            });

            const textEl = document.createElement("div");
            textEl.className = "wb-discard-text";
            textEl.textContent = item.text;

            const foot = document.createElement("div");
            foot.className = "wb-discard-foot";

            const leftActs = document.createElement("div");
            leftActs.className = "wb-row";

            const restoreBtn = document.createElement("button");
            restoreBtn.type = "button";
            restoreBtn.className = "wb-link-btn accent";
            restoreBtn.textContent = "移回草稿箱";
            restoreBtn.title = "插入大草稿箱上次光标处（或末尾），并从暂弃区移除";
            restoreBtn.addEventListener("click", function () {
                insertTextIntoDraft(item.text);
                slot.discarded = slot.discarded.filter(function (x) { return x.id !== item.id; });
                saveState("major");
                renderDiscarded();
                showToast("已移回大草稿箱");
            });

            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "wb-link-btn";
            copyBtn.textContent = "复制";
            copyBtn.addEventListener("click", function () {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(item.text).then(function () {
                        showToast("已复制该暂弃段落");
                    }).catch(function () {
                        showToast("复制失败，请手动选中复制");
                    });
                }
            });

            leftActs.appendChild(restoreBtn);
            leftActs.appendChild(copyBtn);

            const rightActs = document.createElement("div");
            rightActs.className = "wb-row";

            const toNabBtn = document.createElement("button");
            toNabBtn.type = "button";
            toNabBtn.className = "wb-link-btn";
            toNabBtn.textContent = "转纳博科夫卡";
            toNabBtn.title = "转存到当前稿件的纳博科夫盒（方便非线性重排或跨篇留用）";
            toNabBtn.addEventListener("click", function () {
                const firstLine = (item.note || item.text.split(/\n/)[0] || "暂弃片段").slice(0, 22);
                const maxOrd = state.global.nabokovCards.reduce(function (m, x) { return Math.max(m, Number(x.order) || 0); }, -1);
                state.global.nabokovCards.push({
                    id: uid("nab"),
                    slotId: slot.id,
                    category: "scene",
                    chapter: "",
                    title: firstLine,
                    front: item.text,
                    backTime: "",
                    backLexicon: "",
                    backForeshadow: "",
                    backNote: item.note ? ("来自暂弃段落：" + item.note) : "来自大草稿箱暂弃段落",
                    order: maxOrd + 10,
                    createdAt: nowDateTimeStr()
                });
                saveState("major");
                renderNabokov();
                showToast("已转存一份到当前稿件的「纳博科夫盒」");
            });

            const toLuhBtn = document.createElement("button");
            toLuhBtn.type = "button";
            toLuhBtn.className = "wb-link-btn";
            toLuhBtn.textContent = "转闪念卡";
            toLuhBtn.title = "转存为卢曼闪念卡（跨稿件通用素材库）";
            toLuhBtn.addEventListener("click", function () {
                const nextCode = getNextTopCode(state.global.cards);
                const firstLine = (item.note || item.text.split(/\n/)[0] || "暂弃片段").slice(0, 22);
                state.global.cards.unshift({
                    id: uid("card"),
                    code: nextCode,
                    type: "fleeting",
                    title: firstLine,
                    source: "来自稿件《" + slot.title + "》暂弃段落",
                    tags: ["暂弃打捞"],
                    body: item.text,
                    links: [],
                    createdAt: nowDateTimeStr()
                });
                saveState("major");
                renderCards();
                showToast("已转存为卢曼闪念卡（编码 " + nextCode + "）");
            });

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "wb-link-btn danger";
            delBtn.textContent = "彻底删除";
            delBtn.addEventListener("click", function () {
                if (!confirm("确定彻底删除这条暂弃段落吗？删除后无法找回。")) return;
                slot.discarded = slot.discarded.filter(function (x) { return x.id !== item.id; });
                saveState("major");
                renderDiscarded();
            });

            rightActs.appendChild(toNabBtn);
            rightActs.appendChild(toLuhBtn);
            rightActs.appendChild(delBtn);

            foot.appendChild(leftActs);
            foot.appendChild(rightActs);

            card.appendChild(meta);
            card.appendChild(noteIn);
            card.appendChild(textEl);
            card.appendChild(foot);
            listEl.appendChild(card);
        });
    }

    function renderLampBar() {
        ensureTodayStats();
        const st = state.global.stats;
        document.getElementById("wb-lamp-bar").textContent =
            "今日 " + st.todayCount + " 次 · 亮灯 " + st.totalLamps + " 盏";
    }

    function renderChecklist() {
        const slot = getActiveSlot();
        const list = document.getElementById("wb-check-list");
        list.innerHTML = "";
        if (!slot.checklist.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.textContent = "还没有添加待写清单。";
            list.appendChild(empty);
            return;
        }
        slot.checklist.forEach(function (item, idx) {
            const row = document.createElement("div");
            row.className = "wb-check-item" + (item.done ? " done" : "");

            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = !!item.done;
            cb.addEventListener("change", function () {
                item.done = cb.checked;
                saveState();
                renderChecklist();
                renderProgress();
            });

            const span = document.createElement("span");
            span.className = "wb-check-text";
            span.textContent = item.text;

            const del = document.createElement("button");
            del.type = "button";
            del.className = "wb-icon-btn";
            del.textContent = "×";
            del.addEventListener("click", function () {
                slot.checklist.splice(idx, 1);
                saveState();
                renderChecklist();
                renderProgress();
            });

            row.appendChild(cb);
            row.appendChild(span);
            row.appendChild(del);
            list.appendChild(row);
        });
    }

    function renderCharacters() {
        const slot = getActiveSlot();
        const list = document.getElementById("wb-char-list");
        list.innerHTML = "";
        if (!slot.characters.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.style.paddingTop = "8px";
            empty.textContent = "尚未添加角色，点击上方按钮新建。";
            list.appendChild(empty);
            return;
        }
        slot.characters.forEach(function (ch, idx) {
            const wrap = document.createElement("div");
            wrap.className = "wb-char-item" + (ch.open ? " open" : "");

            const head = document.createElement("div");
            head.className = "wb-char-head";

            const arrow = document.createElement("span");
            arrow.className = "wb-char-arrow";
            arrow.textContent = "›";

            const titleSpan = document.createElement("span");
            titleSpan.className = "wb-char-title";
            titleSpan.textContent = ch.name || "未命名角色";

            const tagSpan = document.createElement("span");
            tagSpan.className = "wb-char-tag";
            tagSpan.textContent = ch.tag || "";

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "wb-icon-btn";
            delBtn.textContent = "×";
            delBtn.addEventListener("click", function (e) {
                e.stopPropagation();
                if (!confirm("确定删除角色「" + (ch.name || "未命名角色") + "」吗？")) return;
                slot.characters.splice(idx, 1);
                saveState();
                renderCharacters();
            });

            head.addEventListener("click", function () {
                ch.open = !ch.open;
                wrap.classList.toggle("open", ch.open);
                saveState();
            });

            head.appendChild(arrow);
            head.appendChild(titleSpan);
            head.appendChild(tagSpan);
            head.appendChild(delBtn);

            const body = document.createElement("div");
            body.className = "wb-char-body";

            const grid = document.createElement("div");
            grid.className = "wb-char-meta-grid";

            const nameIn = document.createElement("input");
            nameIn.type = "text";
            nameIn.className = "wb-input";
            nameIn.value = ch.name || "";
            nameIn.placeholder = "角色名";
            nameIn.addEventListener("input", function () {
                ch.name = nameIn.value;
                titleSpan.textContent = ch.name || "未命名角色";
                saveState();
            });

            const tagIn = document.createElement("input");
            tagIn.type = "text";
            tagIn.className = "wb-input";
            tagIn.value = ch.tag || "";
            tagIn.placeholder = "定位 / 一句话标签（如：口是心非的骑士）";
            tagIn.addEventListener("input", function () {
                ch.tag = tagIn.value;
                tagSpan.textContent = ch.tag || "";
                saveState();
            });

            grid.appendChild(nameIn);
            grid.appendChild(tagIn);

            const bioIn = document.createElement("textarea");
            bioIn.className = "wb-textarea";
            bioIn.rows = 4;
            bioIn.value = ch.bio || "";
            bioIn.placeholder = "角色人设，互称、口癖、外貌细节、表面欲望与心理缺陷等。";
            bioIn.addEventListener("input", function () {
                ch.bio = bioIn.value;
                saveState();
            });

            body.appendChild(grid);
            body.appendChild(bioIn);

            wrap.appendChild(head);
            wrap.appendChild(body);
            list.appendChild(wrap);
        });
    }

    function renderOutline() {
        const slot = getActiveSlot();
        const list = document.getElementById("wb-outline-list");
        list.innerHTML = "";
        slot.outline.forEach(function (rowData, idx) {
            const card = document.createElement("div");
            card.className = "wb-outline-row" + (rowData.done ? " done" : "");

            const top = document.createElement("div");
            top.className = "wb-outline-top";

            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = !!rowData.done;
            cb.addEventListener("change", function () {
                rowData.done = cb.checked;
                card.classList.toggle("done", rowData.done);
                saveState();
                renderProgress();
            });

            const beatInput = document.createElement("input");
            beatInput.type = "text";
            beatInput.className = "wb-outline-beat";
            beatInput.value = rowData.beat || "";
            beatInput.placeholder = "节拍 / 场次名";
            beatInput.addEventListener("input", function () {
                rowData.beat = beatInput.value;
                saveState();
            });

            const upBtn = document.createElement("button");
            upBtn.type = "button";
            upBtn.className = "wb-icon-btn";
            upBtn.textContent = "↑";
            upBtn.disabled = idx === 0;
            upBtn.addEventListener("click", function () {
                if (idx === 0) return;
                const tmp = slot.outline[idx - 1];
                slot.outline[idx - 1] = slot.outline[idx];
                slot.outline[idx] = tmp;
                saveState();
                renderOutline();
            });

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "wb-icon-btn";
            delBtn.textContent = "×";
            delBtn.addEventListener("click", function () {
                slot.outline.splice(idx, 1);
                saveState();
                renderOutline();
                renderProgress();
            });

            top.appendChild(cb);
            top.appendChild(beatInput);
            top.appendChild(upBtn);
            top.appendChild(delBtn);

            const grid = document.createElement("div");
            grid.className = "wb-outline-grid";

            const col1 = document.createElement("div");
            const l1 = document.createElement("span");
            l1.className = "wb-sub-label";
            l1.textContent = "地点与显性动作（发生了些什么）";
            const t1 = document.createElement("textarea");
            t1.className = "wb-textarea";
            t1.rows = 2;
            t1.value = rowData.action || "";
            t1.placeholder = rowData.hint || "这一场有哪些人，发生了什么动作...";
            t1.addEventListener("input", function () {
                rowData.action = t1.value;
                saveState();
            });
            col1.appendChild(l1);
            col1.appendChild(t1);

            const col2 = document.createElement("div");
            const l2 = document.createElement("span");
            l2.className = "wb-sub-label";
            l2.textContent = "意图与潜在台词（人物在想什么）";
            const t2 = document.createElement("textarea");
            t2.className = "wb-textarea";
            t2.rows = 2;
            t2.value = rowData.subtext || "";
            t2.placeholder = "情绪转折、没说出口的暗线、命运的伏笔...";
            t2.addEventListener("input", function () {
                rowData.subtext = t2.value;
                saveState();
            });
            col2.appendChild(l2);
            col2.appendChild(t2);

            grid.appendChild(col1);
            grid.appendChild(col2);

            card.appendChild(top);
            card.appendChild(grid);
            list.appendChild(card);
        });
    }

    function renderCardMode() {
        const mode = state.activeCardMode === "nabokov" ? "nabokov" : "luhmann";
        document.querySelectorAll("#wb-cardmode-seg .wb-seg-btn").forEach(function (b) {
            b.classList.toggle("active", b.dataset.cardmode === mode);
        });
        const luhPane = document.getElementById("wb-pane-luhmann");
        const nabPane = document.getElementById("wb-pane-nabokov");
        if (luhPane) luhPane.classList.toggle("active", mode === "luhmann");
        if (nabPane) nabPane.classList.toggle("active", mode === "nabokov");
    }

    function openLinkModal(sourceCard) {
        const others = state.global.cards.filter(function (c) { return c.id !== sourceCard.id; });
        if (!others.length) {
            showToast("目前还没有其他卡片可以关联，先再记一张卡吧");
            return;
        }
        linkingSourceCardId = sourceCard.id;
        document.getElementById("wb-link-src-label").textContent = "源卡片：[" + sourceCard.code + "] " + sourceCard.title;
        const sel = document.getElementById("wb-link-target");
        sel.innerHTML = "";
        others.slice().sort(function (a, b) { return compareFolgezettel(a.code, b.code); }).forEach(function (c) {
            const opt = document.createElement("option");
            opt.value = c.id;
            opt.textContent = "[" + c.code + "] " + c.title;
            sel.appendChild(opt);
        });
        document.getElementById("wb-link-rel").value = "extend";
        document.getElementById("wb-link-note").value = "";
        document.getElementById("wb-link-modal").classList.add("show");
    }

    function openEditLuhmannModal(card) {
        editingLuhmannId = card.id;
        document.getElementById("wb-eluh-code").value = card.code || "";
        document.getElementById("wb-eluh-type").value = LUHMANN_TYPES[card.type] ? card.type : "permanent";
        document.getElementById("wb-eluh-title").value = card.title || "";
        document.getElementById("wb-eluh-source").value = card.source || "";
        document.getElementById("wb-eluh-tags").value = (card.tags || []).join(" ");
        document.getElementById("wb-eluh-body").value = card.body || "";
        document.getElementById("wb-edit-luh-modal").classList.add("show");
    }

    function jumpToLuhmannCard(targetId) {
        // 如目标卡被筛选隐藏，自动清空筛选确保必然直达
        let el = document.querySelector('[data-luh-id="' + targetId + '"]');
        if (!el) {
            activeCardTag = "__ALL__";
            activeCardType = "__ALL__";
            cardSearchText = "";
            const sEl = document.getElementById("wb-card-search");
            if (sEl) sEl.value = "";
            renderCards();
            el = document.querySelector('[data-luh-id="' + targetId + '"]');
        }
        if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.remove("wb-card-flash");
            void el.offsetWidth;
            el.classList.add("wb-card-flash");
        }
    }

    function buildLuhmannBodyWithRefs(bodyText, codeMap) {
        const frag = document.createDocumentFragment();
        const text = String(bodyText || "");
        const re = /\[\[([^\[\]]+)\]\]/g;
        let lastIdx = 0;
        let match;
        while ((match = re.exec(text)) !== null) {
            if (match.index > lastIdx) {
                frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
            }
            const rawCode = match[1].trim();
            const target = codeMap.get(rawCode.toLowerCase());
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "wb-inline-ref" + (target ? "" : " missing");
            btn.textContent = "[[" + rawCode + "]]";
            if (target) {
                btn.title = "跳转到 [" + target.code + "] " + target.title;
                btn.addEventListener("click", function () { jumpToLuhmannCard(target.id); });
            } else {
                btn.title = "尚未找到编码为 " + rawCode + " 的卡片";
            }
            frag.appendChild(btn);
            lastIdx = re.lastIndex;
        }
        if (lastIdx < text.length) {
            frag.appendChild(document.createTextNode(text.slice(lastIdx)));
        }
        return frag;
    }

    function renderCards() {
        const cards = state.global.cards;
        const typeBar = document.getElementById("wb-card-typebar");
        const tagBar = document.getElementById("wb-card-tagbar");
        const listEl = document.getElementById("wb-card-list");
        const codeInput = document.getElementById("wb-card-code");

        if (codeInput && !pendingBranchParentId && !codeInput.value.trim()) {
            codeInput.value = getNextTopCode(cards);
        }

        // 建立 id 索引、编码索引与反向引用表（含显式关联 + 正文 [[编码]]）
        const idMap = new Map();
        const codeMap = new Map();
        const backlinksMap = new Map();
        cards.forEach(function (c) {
            idMap.set(c.id, c);
            if (c.code) codeMap.set(String(c.code).trim().toLowerCase(), c);
            backlinksMap.set(c.id, []);
        });

        cards.forEach(function (src) {
            const explicitTargets = new Set();
            const seenInline = new Set();
            (src.links || []).forEach(function (lk) {
                if (backlinksMap.has(lk.targetId)) {
                    explicitTargets.add(lk.targetId);
                    const relInfo = LUHMANN_RELATIONS[lk.rel] || LUHMANN_RELATIONS.extend;
                    backlinksMap.get(lk.targetId).push({
                        fromCard: src,
                        relLabel: relInfo.rev,
                        note: lk.note || ""
                    });
                }
            });
            const re = /\[\[([^\[\]]+)\]\]/g;
            let m;
            while ((m = re.exec(src.body || "")) !== null) {
                const target = codeMap.get(m[1].trim().toLowerCase());
                if (target && target.id !== src.id && !explicitTargets.has(target.id) && !seenInline.has(target.id)) {
                    seenInline.add(target.id);
                    backlinksMap.get(target.id).push({
                        fromCard: src,
                        relLabel: "← 正文提及",
                        note: ""
                    });
                }
            }
        });

        // 1. 卡片类型筛选栏（闪念 / 永久 / 文献 / 索引）
        typeBar.innerHTML = "";
        const allTypeBtn = document.createElement("button");
        allTypeBtn.type = "button";
        allTypeBtn.className = "wb-tag-pill" + (activeCardType === "__ALL__" ? " active" : "");
        allTypeBtn.textContent = "全部类型 (" + cards.length + ")";
        allTypeBtn.addEventListener("click", function () {
            activeCardType = "__ALL__";
            renderCards();
        });
        typeBar.appendChild(allTypeBtn);

        Object.keys(LUHMANN_TYPES).forEach(function (tk) {
            const cnt = cards.filter(function (c) { return (c.type || "permanent") === tk; }).length;
            const b = document.createElement("button");
            b.type = "button";
            b.className = "wb-tag-pill" + (activeCardType === tk ? " active" : "");
            b.textContent = LUHMANN_TYPES[tk].label + " (" + cnt + ")";
            b.title = LUHMANN_TYPES[tk].desc;
            b.addEventListener("click", function () {
                activeCardType = tk;
                renderCards();
            });
            typeBar.appendChild(b);
        });

        // 2. 标签筛选栏
        const tagSet = new Set();
        cards.forEach(function (c) {
            (c.tags || []).forEach(function (t) { tagSet.add(t); });
        });
        if (activeCardTag !== "__ALL__" && !tagSet.has(activeCardTag)) {
            activeCardTag = "__ALL__";
        }
        tagBar.innerHTML = "";
        if (tagSet.size > 0) {
            const allTagBtn = document.createElement("button");
            allTagBtn.type = "button";
            allTagBtn.className = "wb-tag-pill" + (activeCardTag === "__ALL__" ? " active" : "");
            allTagBtn.textContent = "全部标签";
            allTagBtn.addEventListener("click", function () {
                activeCardTag = "__ALL__";
                renderCards();
            });
            tagBar.appendChild(allTagBtn);

            Array.from(tagSet).forEach(function (t) {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "wb-tag-pill" + (activeCardTag === t ? " active" : "");
                b.textContent = "#" + t;
                b.addEventListener("click", function () {
                    activeCardTag = t;
                    renderCards();
                });
                tagBar.appendChild(b);
            });
        }

        // 3. 过滤与排序（默认按卢曼编码自然排序）
        const filtered = cards.filter(function (c) {
            if (activeCardType !== "__ALL__" && (c.type || "permanent") !== activeCardType) return false;
            if (activeCardTag !== "__ALL__" && !(c.tags || []).includes(activeCardTag)) return false;
            if (cardSearchText) {
                const hay = (c.code + " " + c.title + " " + c.body + " " + (c.source || "") + " " + (c.tags || []).join(" ")).toLowerCase();
                if (!hay.includes(cardSearchText)) return false;
            }
            return true;
        });

        if (luhmannSortMode === "code") {
            filtered.sort(function (a, b) { return compareFolgezettel(a.code, b.code); });
        }

        listEl.innerHTML = "";
        if (!filtered.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.textContent = cards.length ? "没有找到匹配的卢曼卡片。" : "卢曼卡片盒空荡荡的，写下第一张知识或观点卡片吧。";
            listEl.appendChild(empty);
            return;
        }

        filtered.forEach(function (c) {
            const cardEl = document.createElement("div");
            cardEl.className = "wb-zettel-card";
            cardEl.dataset.luhId = c.id;

            // 头部：编码 + 类型徽章 + 标题 + 快捷分支/关联按钮
            const head = document.createElement("div");
            head.className = "wb-zettel-head";

            const headLeft = document.createElement("div");
            headLeft.className = "wb-zettel-head-left";

            const codeBadge = document.createElement("span");
            codeBadge.className = "wb-zettel-code";
            codeBadge.textContent = c.code || "?";

            const tKey = LUHMANN_TYPES[c.type] ? c.type : "permanent";
            const typeBadge = document.createElement("span");
            typeBadge.className = "wb-zettel-type " + tKey;
            typeBadge.textContent = LUHMANN_TYPES[tKey].label;

            const titleEl = document.createElement("span");
            titleEl.className = "wb-zettel-title";
            titleEl.textContent = c.title;

            headLeft.appendChild(codeBadge);
            headLeft.appendChild(typeBadge);
            headLeft.appendChild(titleEl);

            const headRight = document.createElement("div");
            headRight.className = "wb-row";

            const branchBtn = document.createElement("button");
            branchBtn.type = "button";
            branchBtn.className = "wb-link-btn accent";
            branchBtn.textContent = "+ 新建分支子卡";
            branchBtn.addEventListener("click", function () {
                const nextChild = getNextChildCode(c.code, state.global.cards);
                pendingBranchParentId = c.id;
                document.getElementById("wb-card-code").value = nextChild;
                const hint = document.getElementById("wb-luh-branch-hint");
                hint.textContent = "正在从 [" + c.code + "] " + c.title + " 长出分支子卡 → 编码 " + nextChild;
                hint.style.display = "block";
                document.getElementById("wb-card-branch-cancel").style.display = "inline-block";
                const titleIn = document.getElementById("wb-card-title");
                titleIn.scrollIntoView({ behavior: "smooth", block: "center" });
                titleIn.focus();
            });

            const addLinkBtn = document.createElement("button");
            addLinkBtn.type = "button";
            addLinkBtn.className = "wb-link-btn";
            addLinkBtn.textContent = "+ 添加关联";
            addLinkBtn.addEventListener("click", function () { openLinkModal(c); });

            headRight.appendChild(branchBtn);
            headRight.appendChild(addLinkBtn);
            head.appendChild(headLeft);
            head.appendChild(headRight);
            cardEl.appendChild(head);

            if (c.source) {
                const srcEl = document.createElement("div");
                srcEl.className = "wb-zettel-source";
                srcEl.textContent = "出处：" + c.source;
                cardEl.appendChild(srcEl);
            }

            if (c.body) {
                const bodyEl = document.createElement("div");
                bodyEl.className = "wb-zettel-body";
                bodyEl.appendChild(buildLuhmannBodyWithRefs(c.body, codeMap));
                cardEl.appendChild(bodyEl);
            }

            // 双向链接区（关联链出 + 反向引用）
            const validOutLinks = (c.links || []).filter(function (lk) { return idMap.has(lk.targetId); });
            const inLinks = backlinksMap.get(c.id) || [];
            if (validOutLinks.length || inLinks.length) {
                const linksBox = document.createElement("div");
                linksBox.className = "wb-links-box";

                if (validOutLinks.length) {
                    const outGrp = document.createElement("div");
                    outGrp.className = "wb-links-group";
                    const outLbl = document.createElement("span");
                    outLbl.className = "wb-links-label";
                    outLbl.textContent = "关联链出 →";
                    outGrp.appendChild(outLbl);

                    validOutLinks.forEach(function (lk) {
                        const tCard = idMap.get(lk.targetId);
                        const relInfo = LUHMANN_RELATIONS[lk.rel] || LUHMANN_RELATIONS.extend;
                        const chip = document.createElement("span");
                        chip.className = "wb-link-chip";

                        const relSp = document.createElement("span");
                        relSp.className = "wb-link-chip-rel";
                        relSp.textContent = "[" + relInfo.out + "]";

                        const goBtn = document.createElement("button");
                        goBtn.type = "button";
                        goBtn.className = "wb-link-chip-go";
                        goBtn.textContent = tCard.code + " " + tCard.title;
                        goBtn.addEventListener("click", function () { jumpToLuhmannCard(tCard.id); });

                        chip.appendChild(relSp);
                        chip.appendChild(goBtn);

                        if (lk.note) {
                            const nSp = document.createElement("span");
                            nSp.className = "wb-link-chip-note";
                            nSp.textContent = "（" + lk.note + "）";
                            chip.appendChild(nSp);
                        }

                        const rmBtn = document.createElement("button");
                        rmBtn.type = "button";
                        rmBtn.className = "wb-link-chip-del";
                        rmBtn.textContent = "×";
                        rmBtn.title = "解除此关联";
                        rmBtn.addEventListener("click", function () {
                            c.links = c.links.filter(function (x) { return !(x.targetId === lk.targetId && x.rel === lk.rel); });
                            saveState("major");
                            renderCards();
                        });
                        chip.appendChild(rmBtn);
                        outGrp.appendChild(chip);
                    });
                    linksBox.appendChild(outGrp);
                }

                if (inLinks.length) {
                    const inGrp = document.createElement("div");
                    inGrp.className = "wb-links-group";
                    const inLbl = document.createElement("span");
                    inLbl.className = "wb-links-label";
                    inLbl.textContent = "← 反向引用";
                    inGrp.appendChild(inLbl);

                    inLinks.forEach(function (bk) {
                        const chip = document.createElement("span");
                        chip.className = "wb-link-chip";

                        const relSp = document.createElement("span");
                        relSp.className = "wb-link-chip-rel";
                        relSp.textContent = bk.relLabel;

                        const goBtn = document.createElement("button");
                        goBtn.type = "button";
                        goBtn.className = "wb-link-chip-go";
                        goBtn.textContent = bk.fromCard.code + " " + bk.fromCard.title;
                        goBtn.addEventListener("click", function () { jumpToLuhmannCard(bk.fromCard.id); });

                        chip.appendChild(relSp);
                        chip.appendChild(goBtn);
                        if (bk.note) {
                            const nSp = document.createElement("span");
                            nSp.className = "wb-link-chip-note";
                            nSp.textContent = "（" + bk.note + "）";
                            chip.appendChild(nSp);
                        }
                        inGrp.appendChild(chip);
                    });
                    linksBox.appendChild(inGrp);
                }

                cardEl.appendChild(linksBox);
            }

            // 底部：标签 + 操作按钮
            const foot = document.createElement("div");
            foot.className = "wb-zettel-foot";

            const tagsWrap = document.createElement("div");
            tagsWrap.className = "wb-tag-bar";
            (c.tags || []).forEach(function (t) {
                const pill = document.createElement("span");
                pill.className = "wb-tag-pill";
                pill.textContent = "#" + t;
                pill.addEventListener("click", function () {
                    activeCardTag = t;
                    renderCards();
                });
                tagsWrap.appendChild(pill);
            });

            const actions = document.createElement("div");
            actions.className = "wb-row";

            const toBank = document.createElement("button");
            toBank.type = "button";
            toBank.className = "wb-link-btn";
            toBank.textContent = "塞进词库";
            toBank.addEventListener("click", function () {
                const slot = getActiveSlot();
                const snippet = "【" + c.code + " " + c.title + "】" + c.body;
                slot.wordBank = slot.wordBank ? (slot.wordBank + "\n" + snippet) : snippet;
                document.getElementById("wb-word-bank").value = slot.wordBank;
                saveState();
                showToast("已塞进当前稿件的「文风 / 词库」");
            });

            const toNotes = document.createElement("button");
            toNotes.type = "button";
            toNotes.className = "wb-link-btn";
            toNotes.textContent = "塞进草稿";
            toNotes.addEventListener("click", function () {
                const slot = getActiveSlot();
                const snippet = "【" + c.code + " " + c.title + "】\n" + c.body;
                slot.notes = slot.notes ? (slot.notes + "\n\n" + snippet) : snippet;
                document.getElementById("wb-notes").value = slot.notes;
                updateCharCount();
                saveState();
                showToast("已塞进当前稿件的「大草稿箱」");
            });

            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "wb-link-btn";
            editBtn.textContent = "编辑";
            editBtn.addEventListener("click", function () { openEditLuhmannModal(c); });

            const del = document.createElement("button");
            del.type = "button";
            del.className = "wb-link-btn danger";
            del.textContent = "删除";
            del.addEventListener("click", function () {
                if (!confirm("确定删除卢曼卡片「[" + c.code + "] " + c.title + "」吗？")) return;
                state.global.cards = state.global.cards.filter(function (x) { return x.id !== c.id; });
                state.global.cards.forEach(function (x) {
                    if (Array.isArray(x.links)) {
                        x.links = x.links.filter(function (lk) { return lk.targetId !== c.id; });
                    }
                });
                saveState("major");
                renderCards();
            });

            actions.appendChild(toBank);
            actions.appendChild(toNotes);
            actions.appendChild(editBtn);
            actions.appendChild(del);

            foot.appendChild(tagsWrap);
            foot.appendChild(actions);
            cardEl.appendChild(foot);
            listEl.appendChild(cardEl);
        });
    }

    // ==================== 模式 B：纳博科夫双面索引卡渲染 ====================
    function getNabokovScopedCards() {
        const curSlotId = getActiveSlot().id;
        return state.global.nabokovCards
            .filter(function (c) {
                return nabScope === "slot" ? c.slotId === curSlotId : !c.slotId;
            })
            .sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
    }

    function getFilteredNabokovCards() {
        return getNabokovScopedCards().filter(function (c) {
            if (nabChapterFilter === "__UNFILED__" && c.chapter) return false;
            if (nabChapterFilter !== "__ALL__" && nabChapterFilter !== "__UNFILED__" && c.chapter !== nabChapterFilter) return false;
            if (nabCatFilter !== "__ALL__" && c.category !== nabCatFilter) return false;
            if (nabSearchText) {
                const hay = [c.title, c.chapter, c.front, c.backTime, c.backLexicon, c.backForeshadow, c.backNote].join(" ").toLowerCase();
                if (!hay.includes(nabSearchText)) return false;
            }
            return true;
        });
    }

    function getNabokovNextOrder(targetSlotId) {
        const list = state.global.nabokovCards.filter(function (c) {
            return targetSlotId ? c.slotId === targetSlotId : !c.slotId;
        });
        const maxOrd = list.reduce(function (m, x) { return Math.max(m, Number(x.order) || 0); }, -10);
        return maxOrd + 10;
    }

    function openEditNabokovModal(nc) {
        editingNabId = nc.id;
        const slotSel = document.getElementById("wb-enab-slot");
        slotSel.innerHTML = "";
        const gOpt = document.createElement("option");
        gOpt.value = "";
        gOpt.textContent = "全局通用（跨稿件复用）";
        slotSel.appendChild(gOpt);
        state.slots.forEach(function (s) {
            const opt = document.createElement("option");
            opt.value = s.id;
            opt.textContent = "专属：" + s.title;
            slotSel.appendChild(opt);
        });
        slotSel.value = nc.slotId || "";
        document.getElementById("wb-enab-cat").value = NABOKOV_CATS[nc.category] ? nc.category : "scene";
        document.getElementById("wb-enab-chapter").value = nc.chapter || "";
        document.getElementById("wb-enab-title").value = nc.title || "";
        document.getElementById("wb-enab-front").value = nc.front || "";
        document.getElementById("wb-enab-time").value = nc.backTime || "";
        document.getElementById("wb-enab-lexicon").value = nc.backLexicon || "";
        document.getElementById("wb-enab-foreshadow").value = nc.backForeshadow || "";
        document.getElementById("wb-enab-note").value = nc.backNote || "";
        document.getElementById("wb-edit-nab-modal").classList.add("show");
    }

    function hasNabBackContent(nc) {
        return !!(nc.backTime || nc.backLexicon || nc.backForeshadow || nc.backNote);
    }

    function normalizeNabokovOrders() {
        const scoped = getNabokovScopedCards();
        scoped.forEach(function (c, i) { c.order = i * 10; });
    }

    function moveNabCard(list, idx, mode) {
        normalizeNabokovOrders();
        if (mode === "up" && idx > 0) {
            const tmp = list[idx - 1].order;
            list[idx - 1].order = list[idx].order;
            list[idx].order = tmp;
        } else if (mode === "down" && idx < list.length - 1) {
            const tmp = list[idx + 1].order;
            list[idx + 1].order = list[idx].order;
            list[idx].order = tmp;
        } else if (mode === "top" && idx > 0) {
            const minOrd = list.reduce(function (m, x) { return Math.min(m, Number(x.order) || 0); }, list[0].order);
            list[idx].order = minOrd - 10;
        } else {
            return;
        }
        saveState("major");
        renderNabokov();
    }

    function renderNabokov() {
        const curSlotId = getActiveSlot().id;
        const slotCnt = state.global.nabokovCards.filter(function (c) { return c.slotId === curSlotId; }).length;
        const globalCnt = state.global.nabokovCards.filter(function (c) { return !c.slotId; }).length;
        document.querySelectorAll("#wb-nab-scope-seg .wb-seg-btn").forEach(function (b) {
            const isSlot = b.dataset.nabscope === "slot";
            b.classList.toggle("active", b.dataset.nabscope === nabScope);
            b.textContent = isSlot ? ("当前专属 (" + slotCnt + ")") : ("全局通用 (" + globalCnt + ")");
        });

        const scoped = getNabokovScopedCards();
        const chapBar = document.getElementById("wb-nab-chapterbar");
        const catBar = document.getElementById("wb-nab-catbar");
        const listEl = document.getElementById("wb-nab-list");

        // 1. 章节 / 隔板筛选栏
        const chapSet = new Set();
        let unfiledCnt = 0;
        scoped.forEach(function (c) {
            if (c.chapter) chapSet.add(c.chapter);
            else unfiledCnt += 1;
        });
        if (nabChapterFilter !== "__ALL__" && nabChapterFilter !== "__UNFILED__" && !chapSet.has(nabChapterFilter)) {
            nabChapterFilter = "__ALL__";
        }

        chapBar.innerHTML = "";
        const allChap = document.createElement("button");
        allChap.type = "button";
        allChap.className = "wb-tag-pill" + (nabChapterFilter === "__ALL__" ? " active" : "");
        allChap.textContent = "全部卡片 (" + scoped.length + ")";
        allChap.addEventListener("click", function () { nabChapterFilter = "__ALL__"; renderNabokov(); });
        chapBar.appendChild(allChap);

        const unfBtn = document.createElement("button");
        unfBtn.type = "button";
        unfBtn.className = "wb-tag-pill" + (nabChapterFilter === "__UNFILED__" ? " active" : "");
        unfBtn.textContent = "未归位碎片 (" + unfiledCnt + ")";
        unfBtn.addEventListener("click", function () { nabChapterFilter = "__UNFILED__"; renderNabokov(); });
        chapBar.appendChild(unfBtn);

        const chapDatalist = document.getElementById("wb-nab-chapter-datalist");
        if (chapDatalist) chapDatalist.innerHTML = "";
        Array.from(chapSet).forEach(function (ch) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "wb-tag-pill" + (nabChapterFilter === ch ? " active" : "");
            b.textContent = ch;
            b.addEventListener("click", function () { nabChapterFilter = ch; renderNabokov(); });
            chapBar.appendChild(b);
            if (chapDatalist) {
                const opt = document.createElement("option");
                opt.value = ch;
                chapDatalist.appendChild(opt);
            }
        });

        // 2. 性质色标筛选栏
        catBar.innerHTML = "";
        const allCat = document.createElement("button");
        allCat.type = "button";
        allCat.className = "wb-tag-pill" + (nabCatFilter === "__ALL__" ? " active" : "");
        allCat.textContent = "全部性质";
        allCat.addEventListener("click", function () { nabCatFilter = "__ALL__"; renderNabokov(); });
        catBar.appendChild(allCat);

        Object.keys(NABOKOV_CATS).forEach(function (ck) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "wb-tag-pill" + (nabCatFilter === ck ? " active" : "");
            b.textContent = NABOKOV_CATS[ck];
            b.addEventListener("click", function () { nabCatFilter = ck; renderNabokov(); });
            catBar.appendChild(b);
        });

        // 3. 卡片列表与顶部工具按钮状态
        const filtered = getFilteredNabokovCards();
        const flipAllBtn = document.getElementById("wb-nab-flip-all");
        if (flipAllBtn) {
            const allFlipped = filtered.length > 0 && filtered.every(function (c) { return nabFlippedIds.has(c.id); });
            flipAllBtn.textContent = allFlipped ? "全部翻正" : "全部翻背";
            flipAllBtn.disabled = !filtered.length;
        }
        const batchGlobalBtn = document.getElementById("wb-nab-batch-global");
        if (batchGlobalBtn) {
            batchGlobalBtn.style.display = (nabScope === "slot" && filtered.length > 0) ? "inline-block" : "none";
        }
        listEl.innerHTML = "";
        if (!filtered.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.textContent = scoped.length
                ? "当前筛选条件下没有纳博科夫卡片。"
                : (nabScope === "slot" ? "当前稿件的纳博科夫盒还是空的，随时记下一幕非线性碎片吧。" : "全局通用碎片盒还是空的。");
            listEl.appendChild(empty);
            return;
        }

        filtered.forEach(function (nc, idx) {
            const isFlipped = nabFlippedIds.has(nc.id);
            const hasBack = hasNabBackContent(nc);

            const cardEl = document.createElement("div");
            cardEl.className = "wb-nab-card cat-" + nc.category + (isFlipped ? " flipped" : "");

            // 头部：序号 + 性质色标 + 章节 + 标题 + 翻转按钮
            const head = document.createElement("div");
            head.className = "wb-zettel-head";

            const left = document.createElement("div");
            left.className = "wb-zettel-head-left";

            const idxBadge = document.createElement("span");
            idxBadge.className = "wb-nab-meta-badge";
            idxBadge.textContent = "#" + (idx + 1);

            const catBadge = document.createElement("span");
            catBadge.className = "wb-nab-meta-badge";
            catBadge.textContent = NABOKOV_CATS[nc.category] || "场景";

            left.appendChild(idxBadge);
            left.appendChild(catBadge);

            if (nc.chapter) {
                const chBadge = document.createElement("span");
                chBadge.className = "wb-nab-meta-badge";
                chBadge.textContent = nc.chapter;
                left.appendChild(chBadge);
            }

            const titleEl = document.createElement("span");
            titleEl.className = "wb-zettel-title";
            titleEl.textContent = nc.title;
            left.appendChild(titleEl);

            const flipBtn = document.createElement("button");
            flipBtn.type = "button";
            flipBtn.className = "wb-btn wb-btn-sm";
            flipBtn.innerHTML = isFlipped
                ? "翻回正面"
                : ("翻看卡背" + (hasBack ? '<span class="wb-dot" title="卡背已有记录"></span>' : ""));
            flipBtn.addEventListener("click", function () {
                if (nabFlippedIds.has(nc.id)) nabFlippedIds.delete(nc.id);
                else nabFlippedIds.add(nc.id);
                renderNabokov();
            });

            head.appendChild(left);
            head.appendChild(flipBtn);
            cardEl.appendChild(head);

            // 主体：正面正文 或 卡背控制面板
            if (!isFlipped) {
                const frontEl = document.createElement("div");
                frontEl.className = "wb-zettel-body";
                frontEl.textContent = nc.front || "（正面暂无正文）";
                cardEl.appendChild(frontEl);
            } else {
                const backEl = document.createElement("div");
                backEl.className = "wb-nab-back-view";
                const rows = [
                    ["时空顺序", nc.backTime],
                    ["精准备忘", nc.backLexicon],
                    ["伏笔呼应", nc.backForeshadow],
                    ["自我审稿批注", nc.backNote]
                ];
                let anyRow = false;
                rows.forEach(function (pair) {
                    if (!pair[1]) return;
                    anyRow = true;
                    const r = document.createElement("div");
                    r.className = "wb-nab-back-row";
                    const k = document.createElement("span");
                    k.className = "wb-nab-back-key";
                    k.textContent = "✦ " + pair[0];
                    const v = document.createElement("div");
                    v.textContent = pair[1];
                    r.appendChild(k);
                    r.appendChild(v);
                    backEl.appendChild(r);
                });
                if (!anyRow) {
                    const emptyBack = document.createElement("div");
                    emptyBack.className = "wb-hint";
                    emptyBack.textContent = "卡背目前空白，点右下角「编辑」可补充时空、词库、伏笔或审稿批注。";
                    backEl.appendChild(emptyBack);
                }
                cardEl.appendChild(backEl);
            }

            // 底部：调序（置顶/↑/↓）+ 操作（塞进草稿/编辑/删除）
            const foot = document.createElement("div");
            foot.className = "wb-zettel-foot";

            const orderBtns = document.createElement("div");
            orderBtns.className = "wb-row";

            const topBtn = document.createElement("button");
            topBtn.type = "button";
            topBtn.className = "wb-link-btn";
            topBtn.textContent = "置顶";
            topBtn.disabled = idx === 0;
            topBtn.addEventListener("click", function () { moveNabCard(filtered, idx, "top"); });

            const upBtn = document.createElement("button");
            upBtn.type = "button";
            upBtn.className = "wb-link-btn";
            upBtn.textContent = "↑ 上移";
            upBtn.disabled = idx === 0;
            upBtn.addEventListener("click", function () { moveNabCard(filtered, idx, "up"); });

            const dnBtn = document.createElement("button");
            dnBtn.type = "button";
            dnBtn.className = "wb-link-btn";
            dnBtn.textContent = "↓ 下移";
            dnBtn.disabled = idx === filtered.length - 1;
            dnBtn.addEventListener("click", function () { moveNabCard(filtered, idx, "down"); });

            orderBtns.appendChild(topBtn);
            orderBtns.appendChild(upBtn);
            orderBtns.appendChild(dnBtn);

            const actBtns = document.createElement("div");
            actBtns.className = "wb-row";

            if (nc.slotId) {
                const toGlobalBtn = document.createElement("button");
                toGlobalBtn.type = "button";
                toGlobalBtn.className = "wb-link-btn accent";
                toGlobalBtn.textContent = "转为全局";
                toGlobalBtn.title = "移入「全局通用」盒，以后所有稿件都能看到与复用";
                toGlobalBtn.addEventListener("click", function () {
                    nc.slotId = "";
                    nc.order = getNabokovNextOrder("");
                    saveState("major");
                    renderNabokov();
                    showToast("已将「" + nc.title + "」转为全局通用卡片");
                });
                actBtns.appendChild(toGlobalBtn);
            } else {
                const reuseBtn = document.createElement("button");
                reuseBtn.type = "button";
                reuseBtn.className = "wb-link-btn accent";
                reuseBtn.textContent = "复用到当前稿";
                reuseBtn.title = "复制一份进当前稿件的专属盒，保留全局母本不消失";
                reuseBtn.addEventListener("click", function () {
                    const slot = getActiveSlot();
                    state.global.nabokovCards.push({
                        id: uid("nab"),
                        slotId: slot.id,
                        category: nc.category,
                        chapter: nc.chapter,
                        title: nc.title,
                        front: nc.front,
                        backTime: nc.backTime,
                        backLexicon: nc.backLexicon,
                        backForeshadow: nc.backForeshadow,
                        backNote: nc.backNote,
                        order: getNabokovNextOrder(slot.id),
                        createdAt: nowDateTimeStr()
                    });
                    saveState("major");
                    renderNabokov();
                    showToast("已复制一份到《" + slot.title + "》的专属盒（全局母本保留）");
                });

                const moveSlotBtn = document.createElement("button");
                moveSlotBtn.type = "button";
                moveSlotBtn.className = "wb-link-btn";
                moveSlotBtn.textContent = "移入当前稿";
                moveSlotBtn.title = "直接将这张全局卡片迁入当前稿件专属盒";
                moveSlotBtn.addEventListener("click", function () {
                    const slot = getActiveSlot();
                    nc.slotId = slot.id;
                    nc.order = getNabokovNextOrder(slot.id);
                    saveState("major");
                    renderNabokov();
                    showToast("已将「" + nc.title + "」移入《" + slot.title + "》专属盒");
                });

                actBtns.appendChild(reuseBtn);
                actBtns.appendChild(moveSlotBtn);
            }

            const toDraft = document.createElement("button");
            toDraft.type = "button";
            toDraft.className = "wb-link-btn";
            toDraft.textContent = "塞进草稿";
            toDraft.title = "插入当前稿件大草稿箱上次光标处（或文末）";
            toDraft.addEventListener("click", function () {
                const snippet = "【" + nc.title + "】\n" + (nc.front || "");
                insertTextIntoDraft(snippet);
                saveState();
                showToast("已塞进当前稿件的「大草稿箱」");
            });

            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "wb-link-btn";
            editBtn.textContent = "编辑";
            editBtn.addEventListener("click", function () { openEditNabokovModal(nc); });

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "wb-link-btn danger";
            delBtn.textContent = "删除";
            delBtn.addEventListener("click", function () {
                if (!confirm("确定删除纳博科夫卡片「" + nc.title + "」吗？")) return;
                state.global.nabokovCards = state.global.nabokovCards.filter(function (x) { return x.id !== nc.id; });
                nabFlippedIds.delete(nc.id);
                saveState("major");
                renderNabokov();
            });

            actBtns.appendChild(toDraft);
            actBtns.appendChild(editBtn);
            actBtns.appendChild(delBtn);

            foot.appendChild(orderBtns);
            foot.appendChild(actBtns);
            cardEl.appendChild(foot);
            listEl.appendChild(cardEl);
        });
    }

    function renderLedger() {
        const ledger = state.global.ledger;
        let totalMins = 0, totalWords = 0, timedMins = 0, timedWords = 0;

        ledger.forEach(function (item) {
            totalMins += Number(item.minutes) || 0;
            totalWords += Number(item.words) || 0;
            if ((Number(item.minutes) || 0) > 0 && (Number(item.words) || 0) > 0) {
                timedMins += Number(item.minutes);
                timedWords += Number(item.words);
            }
        });

        document.getElementById("wb-stat-time").textContent = Math.floor(totalMins / 60) + "h " + (totalMins % 60) + "m";
        document.getElementById("wb-stat-words").textContent = fmtNum(totalWords) + " 字";
        document.getElementById("wb-stat-speed").textContent = timedMins > 0
            ? ("约 " + fmtNum(Math.round((timedWords / timedMins) * 60)) + " 字/时")
            : "-- 字/时";

        const listEl = document.getElementById("wb-ledger-list");
        listEl.innerHTML = "";
        if (!ledger.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.textContent = "还没有码字记录，请手动记录或在专注钟结束后记录。";
            listEl.appendChild(empty);
            return;
        }

        ledger.forEach(function (item) {
            const row = document.createElement("div");
            row.className = "wb-record-item";

            const main = document.createElement("div");
            main.className = "wb-record-main";

            const top = document.createElement("div");
            const parts = [item.date];
            if (item.words > 0) parts.push("+" + fmtNum(item.words) + " 字");
            if (item.minutes > 0) parts.push(item.minutes + " 分钟");
            top.style.fontFamily = "var(--font-mono)";
            top.textContent = parts.join(" · ");

            const sub = document.createElement("div");
            sub.className = "wb-hint";
            sub.textContent = item.note || "";

            main.appendChild(top);
            if (item.note) main.appendChild(sub);

            const del = document.createElement("button");
            del.type = "button";
            del.className = "wb-icon-btn";
            del.textContent = "×";
            del.addEventListener("click", function () {
                state.global.ledger = state.global.ledger.filter(function (x) { return x.id !== item.id; });
                saveState();
                renderLedger();
            });

            row.appendChild(main);
            row.appendChild(del);
            listEl.appendChild(row);
        });
    }

    // 旧手稿堆：全馆总字数 + 搜索结果实时自动合计总字数 + 支持单条编辑
    function renderArchive() {
        const archive = state.global.archive;
        const totalWords = archive.reduce(function (acc, a) { return acc + (Number(a.words) || 0); }, 0);

        document.getElementById("wb-arc-total-count").textContent = archive.length + " 篇";
        document.getElementById("wb-arc-total-words").textContent = fmtNum(totalWords) + " 字";

        const rawQuery = archiveSearchText.trim();
        const terms = rawQuery ? rawQuery.toLowerCase().split(/\s+/).filter(Boolean) : [];

        const filtered = archive.filter(function (a) {
            if (!terms.length) return true;
            const hay = (a.title + " " + a.client + " " + (a.tags || []).join(" ") + " " + a.note + " " + a.finishedAt).toLowerCase();
            return terms.every(function (t) { return hay.includes(t); });
        });

        const sumBox = document.getElementById("wb-archive-search-sum");
        const sumText = document.getElementById("wb-archive-search-sum-text");
        if (terms.length) {
            const filteredWords = filtered.reduce(function (acc, a) { return acc + (Number(a.words) || 0); }, 0);
            const share = totalWords > 0 ? Math.round((filteredWords / totalWords) * 100) : 0;
            sumText.textContent =
                "检索「" + rawQuery + "」命中 " + filtered.length + " 篇 ｜ 合计 " + fmtNum(filteredWords) + " 字（占总字数 " + share + "%）";
            sumBox.classList.add("show");
        } else {
            sumBox.classList.remove("show");
        }

        const listEl = document.getElementById("wb-archive-list");
        listEl.innerHTML = "";
        if (!filtered.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.textContent = archive.length
                ? "没有搜到匹配的旧手稿。"
                : "旧手稿堆空空如也。写完稿件记得点顶部的“完稿归档”喔。";
            listEl.appendChild(empty);
            return;
        }

        filtered.forEach(function (a) {
            const row = document.createElement("div");
            row.className = "wb-record-item";

            const main = document.createElement("div");
            main.className = "wb-record-main";

            const title = document.createElement("div");
            title.innerHTML = "<strong>" + escapeHtml(a.title) + "</strong> · <span style='font-family:var(--font-mono);'>" + fmtNum(a.words || 0) + " 字</span>";

            const meta = document.createElement("div");
            meta.className = "wb-archive-meta";
            const mParts = [];
            if (a.finishedAt) mParts.push(a.finishedAt);
            if (a.client) mParts.push("委托人:" + a.client);
            meta.textContent = mParts.join(" · ");

            main.appendChild(title);
            if (mParts.length) main.appendChild(meta);

            // 可点击的 CP/标签胶囊（点一下直接按该标签筛选并合计总字数）
            if (a.tags && a.tags.length) {
                const tagsWrap = document.createElement("div");
                tagsWrap.className = "wb-tag-bar";
                tagsWrap.style.marginTop = "2px";
                a.tags.forEach(function (t) {
                    const pill = document.createElement("button");
                    pill.type = "button";
                    pill.className = "wb-tag-pill";
                    pill.textContent = "#" + t;
                    pill.title = "点击统计该标签/CP的全部字数";
                    pill.addEventListener("click", function () {
                        archiveSearchText = t;
                        document.getElementById("wb-archive-search").value = t;
                        renderArchive();
                    });
                    tagsWrap.appendChild(pill);
                });
                main.appendChild(tagsWrap);
            }

            if (a.note) {
                const noteEl = document.createElement("div");
                noteEl.className = "wb-hint";
                noteEl.textContent = a.note;
                main.appendChild(noteEl);
            }

            const actions = document.createElement("div");
            actions.className = "wb-record-actions";

            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "wb-link-btn";
            editBtn.textContent = "编辑";
            editBtn.addEventListener("click", function () {
                openArchiveModal("edit", a);
            });

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "wb-link-btn danger";
            delBtn.textContent = "删除";
            delBtn.addEventListener("click", function () {
                if (!confirm("确定从旧手稿堆删除「" + a.title + "」吗？")) return;
                state.global.archive = state.global.archive.filter(function (x) { return x.id !== a.id; });
                state.slots.forEach(function (s) {
                    if (s.archivedRecordId === a.id) s.archivedRecordId = "";
                });
                saveState("major");
                renderDeadline();
                renderArchive();
            });

            actions.appendChild(editBtn);
            actions.appendChild(delBtn);

            row.appendChild(main);
            row.appendChild(actions);
            listEl.appendChild(row);
        });
    }

    function escapeHtml(str) {
        return String(str || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    // ==================== TXT 导出 ====================
    function exportCurrentSlotTxt() {
        const s = getActiveSlot();
        const stInfo = STAGE_INFO[s.stage] || STAGE_INFO.draft;
        const lines = [];
        lines.push("========================================");
        lines.push("《蛾的写字台》稿件备份：" + s.title);
        lines.push("截稿时间：" + (s.deadline ? s.deadline.replace("T", " ") : "未设定"));
        if (s.archivedAt) lines.push("完稿时间：" + s.archivedAt);
        lines.push("当前阶段：" + stInfo.label);
        lines.push("字数进度：" + (s.currentWords || 0) + " / " + (s.targetWords || 0) + " 字");
        lines.push("========================================\n");

        lines.push("【核心概念 / Logline】\n" + (s.coreConcept || "（空）") + "\n");
        lines.push("【老板雷点 / OOC红线】\n" + (s.redLines || "（空）") + "\n");

        lines.push("【待写要素清单】");
        if (s.checklist.length) {
            s.checklist.forEach(function (c) { lines.push((c.done ? "[已完成] " : "[待完成] ") + c.text); });
        } else lines.push("（空）");
        lines.push("");

        lines.push("【角色速查卡片】");
        if (s.characters.length) {
            s.characters.forEach(function (ch, idx) {
                lines.push((idx + 1) + ". " + (ch.name || "未命名角色") + (ch.tag ? (" — " + ch.tag) : ""));
                lines.push("   " + (ch.bio || "（空）").replace(/\n/g, "\n   "));
            });
        } else lines.push("（空）");
        lines.push("");

        lines.push("【场景 / 大纲】");
        s.outline.forEach(function (r, i) {
            lines.push((i + 1) + ". " + (r.done ? "[已完成] " : "") + (r.beat || "未命名场次"));
            lines.push("   - 显性动作：" + (r.action || "（空）"));
            lines.push("   - 意图/潜台词：" + (r.subtext || "（空）"));
        });
        lines.push("");

        lines.push("【文风基准段落】\n" + (s.styleRef || "（空）") + "\n");
        lines.push("【本篇意象 / 情绪库】\n" + (s.wordBank || "（空）") + "\n");
        lines.push("【大草稿箱】\n" + (s.notes || "（空）") + "\n");

        if (Array.isArray(s.discarded) && s.discarded.length) {
            lines.push("【暂弃段落（共 " + s.discarded.length + " 条）】");
            s.discarded.forEach(function (d, idx) {
                lines.push("\n--- 暂弃 " + (idx + 1) + "（" + countChars(d.text) + " 字 · " + (d.createdAt || "") + "）---");
                if (d.note) lines.push("备注：" + d.note);
                lines.push(d.text);
            });
            lines.push("");
        }

        downloadFile(safeFileName(s.title) + "_工作台备份.txt", lines.join("\n"));
    }

    function formatCardsLines() {
        const sorted = state.global.cards.slice().sort(function (a, b) { return compareFolgezettel(a.code, b.code); });
        const idMap = new Map();
        sorted.forEach(function (c) { idMap.set(c.id, c); });
        const lines = ["========== 卢曼卡片盒（共 " + sorted.length + " 张） =========="];
        if (!sorted.length) lines.push("（空）");
        else {
            sorted.forEach(function (c) {
                const tInfo = LUHMANN_TYPES[c.type] || LUHMANN_TYPES.permanent;
                lines.push("\n[" + c.code + "] [" + tInfo.label + "] " + c.title);
                if (c.source) lines.push("   出处：" + c.source);
                if (c.tags && c.tags.length) lines.push("   标签：" + c.tags.map(function (t) { return "#" + t; }).join(" "));
                if (c.body) lines.push("   " + c.body.replace(/\n/g, "\n   "));
                const outLinks = (c.links || []).filter(function (lk) { return idMap.has(lk.targetId); });
                if (outLinks.length) {
                    const txt = outLinks.map(function (lk) {
                        const tc = idMap.get(lk.targetId);
                        const rel = (LUHMANN_RELATIONS[lk.rel] || LUHMANN_RELATIONS.extend).out;
                        return "[" + rel + "] " + tc.code + " " + tc.title + (lk.note ? "（" + lk.note + "）" : "");
                    }).join("；");
                    lines.push("   关联链出：" + txt);
                }
            });
        }
        return lines;
    }

    function formatNabokovLines(list, includeBack, titleLabel) {
        const lines = ["========== " + (titleLabel || "纳博科夫盒") + "（共 " + list.length + " 张） =========="];
        if (!list.length) {
            lines.push("（空）");
            return lines;
        }
        list.forEach(function (nc, i) {
            const catLabel = NABOKOV_CATS[nc.category] || "场景";
            const chapLabel = nc.chapter ? (" · " + nc.chapter) : "";
            lines.push("\n--- " + (i + 1) + ". [" + catLabel + chapLabel + "] " + nc.title + " ---");
            lines.push(nc.front || "（空）");
            if (includeBack && hasNabBackContent(nc)) {
                lines.push("[卡背控制面板]");
                if (nc.backTime) lines.push("  · 时空顺序：" + nc.backTime);
                if (nc.backLexicon) lines.push("  · 精准备忘：" + nc.backLexicon);
                if (nc.backForeshadow) lines.push("  · 伏笔呼应：" + nc.backForeshadow);
                if (nc.backNote) lines.push("  · 自我审稿批注：" + nc.backNote);
            }
        });
        return lines;
    }

    function exportNabokovTxt(includeBack) {
        const list = getFilteredNabokovCards();
        const scopeName = nabScope === "slot" ? safeFileName(getActiveSlot().title) : "全局通用";
        const suffix = includeBack ? "拼合含背面" : "拼合正文";
        const content = formatNabokovLines(list, includeBack, "纳博科夫盒 · " + scopeName).join("\n");
        downloadFile("蛾的写字台_纳博科夫_" + scopeName + "_" + suffix + "_" + todayDateStr() + ".txt", content);
        showToast(includeBack ? "已按当前卡序拼合导出（含卡背）" : "已按当前卡序拼合导出正文");
    }

    function formatLedgerLines() {
        const lines = ["========== 码字手账（共 " + state.global.ledger.length + " 条） =========="];
        lines.push("累计点亮台灯：" + state.global.stats.totalLamps + " 盏");
        if (!state.global.ledger.length) lines.push("（空）");
        else {
            state.global.ledger.forEach(function (item) {
                lines.push("- " + item.date + " ｜ " + (item.words || 0) + " 字 ｜ " + (item.minutes || 0) + " 分钟 ｜ " + (item.note || ""));
            });
        }
        return lines;
    }

    function formatArchiveLines() {
        const totalW = state.global.archive.reduce(function (a, b) { return a + (Number(b.words) || 0); }, 0);
        const lines = ["========== 旧手稿堆（共 " + state.global.archive.length + " 篇，合计 " + totalW + " 字） =========="];
        if (!state.global.archive.length) lines.push("（空）");
        else {
            state.global.archive.forEach(function (a, i) {
                lines.push("\n" + (i + 1) + ". " + a.title + "（" + (a.words || 0) + " 字）");
                lines.push("   完稿日期：" + (a.finishedAt || "未填") + " ｜ 委托人：" + (a.client || "未填"));
                if (a.tags && a.tags.length) lines.push("   CP/标签：" + a.tags.join(" "));
                if (a.note) lines.push("   备注：" + a.note);
            });
        }
        return lines;
    }

    function exportCardsTxt() { downloadFile("蛾的写字台_灵感卡片盒_" + todayDateStr() + ".txt", formatCardsLines().join("\n")); }
    function exportLedgerTxt() { downloadFile("蛾的写字台_码字手账_" + todayDateStr() + ".txt", formatLedgerLines().join("\n")); }
    function exportArchiveTxt() { downloadFile("蛾的写字台_旧手稿堆_" + todayDateStr() + ".txt", formatArchiveLines().join("\n")); }
    function exportGlobalTxt() {
        const all = ["《蛾的写字台》全局抽屉汇总导出（" + nowDateTimeStr() + "）\n"]
            .concat(
                formatCardsLines(), ["\n"],
                formatNabokovLines(state.global.nabokovCards, true, "纳博科夫盒（全部卡片）"), ["\n"],
                formatLedgerLines(), ["\n"],
                formatArchiveLines()
            );
        downloadFile("蛾的写字台_全局抽屉_" + todayDateStr() + ".txt", all.join("\n"));
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", buildUI);
    } else {
        buildUI();
    }
})();
