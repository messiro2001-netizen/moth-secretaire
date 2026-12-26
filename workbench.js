/* =====================================================================
   《蛾的写字台 / The Secrétaire of Dustymoth》v2.1 工作台引擎（workbench.js）
   更新亮点：
   - 计时器常驻顶部截稿日右侧，可边开计时器边翻看人设/大纲/灵感卡片盒
   - 计时运行中标签页同步显示倒计时；结束后在顶部弹出打卡条，不打断当前页签
   - 顶部字数分配区与阶段切换重构为宽松的瑞士网格仪表盘
   - 完全兼容 v2 / v1 本地缓存与 .js 备份文件
   ===================================================================== */

(function () {
    const STORAGE_KEY_V2 = "moth_secretaire_v2";
    const STORAGE_KEY_V1 = "writing_dojo_workbench_v1";
    const ORIGINAL_DOC_TITLE = document.title || "蛾的写字台";

    const STAGE_INFO = {
        draft: {
            label: "草稿",
            hint: "草稿（建议写到目标字数的 110%，留出删改余量）"
        },
        rough: {
            label: "粗修",
            hint: "粗修（通读检查逻辑漏洞、节奏与人设一致性）"
        },
        polish: {
            label: "精修",
            hint: "精修（打磨文风、删减多余修饰与细化重要描写）"
        }
    };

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

    function createSlot(title) {
        const defaultRows = (window.OUTLINE_TEMPLATES && window.OUTLINE_TEMPLATES.blank)
            ? cloneRows(window.OUTLINE_TEMPLATES.blank.rows)
            : [{ beat: "场次 1", hint: "这一场有什么人在，发生了什么事件？", action: "", subtext: "", done: false }];
        return {
            id: uid("slot"),
            title: title || "委托 / 稿件 1",
            deadline: "",
            stage: "draft",
            targetWords: 0,
            currentWords: 0,
            planDays: 0,
            speedPer15: 500,
            coreConcept: "",
            redLines: "",
            checklist: [],
            characters: [],
            styleRef: "",
            wordBank: "",
            outline: defaultRows,
            notes: ""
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
        s.stage = STAGE_INFO[raw.stage] ? raw.stage : "draft";
        s.targetWords = Math.max(0, Number(raw.targetWords) || 0);
        s.currentWords = Math.max(0, Number(raw.currentWords) || 0);
        s.planDays = Math.max(0, Number(raw.planDays) || 0);
        s.speedPer15 = Math.max(1, Number(raw.speedPer15) || 500);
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
        return s;
    }

    function createDefaultGlobal() {
        return {
            cards: [],
            ledger: [],
            archive: [],
            stats: {
                totalLamps: 0,
                todayDate: todayDateStr(),
                todayCount: 0
            }
        };
    }

    function normalizeGlobal(raw) {
        const g = createDefaultGlobal();
        if (!raw || typeof raw !== "object") return g;
        if (Array.isArray(raw.cards)) {
            g.cards = raw.cards.map(function (c) {
                return {
                    id: c.id || uid("card"),
                    title: String(c.title || "未命名卡片"),
                    tags: Array.isArray(c.tags) ? c.tags.filter(Boolean) : [],
                    body: String(c.body || ""),
                    createdAt: c.createdAt || nowDateTimeStr()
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
            slots: [first],
            global: createDefaultGlobal()
        };
    }

    let state = loadState();
    let pendingTemplateKey = null;
    let pendingImportPayload = null;
    let activeCardTag = "__ALL__";
    let cardSearchText = "";
    let archiveSearchText = "";

    // 常驻计时器状态
    let timerPresetMin = 15;
    let timerTotalSec = 15 * 60;
    let timerRemainSec = 15 * 60;
    let timerInterval = null;
    let lastFinishedMinutes = 15;

    function getActiveSlot() {
        let slot = state.slots.find(function (s) { return s.id === state.activeSlotId; });
        if (!slot) {
            slot = state.slots[0];
            state.activeSlotId = slot.id;
        }
        return slot;
    }

    function ensureTodayStats() {
        const td = todayDateStr();
        if (state.global.stats.todayDate !== td) {
            state.global.stats.todayDate = td;
            state.global.stats.todayCount = 0;
        }
    }

    function saveState() {
        try {
            localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
            const statusEl = document.getElementById("wb-save-status");
            if (statusEl) {
                const now = new Date();
                const hh = String(now.getHours()).padStart(2, "0");
                const mm = String(now.getMinutes()).padStart(2, "0");
                const ss = String(now.getSeconds()).padStart(2, "0");
                statusEl.textContent = "已自动保存 " + hh + ":" + mm + ":" + ss;
            }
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

    function calcDaysToDeadline(dtStr) {
        const target = parseDeadlineDate(dtStr);
        if (!target) return 0;
        const diffMs = target.getTime() - Date.now();
        if (diffMs <= 0) return 1;
        return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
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

    function makeJsBackupContent(scope, dataObj) {
        const payload = {
            app: "the_secretaire_of_dustymoth",
            version: 2,
            scope: scope,
            exportedAt: nowDateTimeStr(),
            data: dataObj
        };
        return "/* 蛾的写字台 · 数据备份文件（可在网页内点击“导入恢复”直接还原） */\n" +
            "window.__MOTH_SECRETAIRE_BACKUP__ = " +
            JSON.stringify(payload, null, 2) + ";\n";
    }

    function parseBackupText(rawText) {
        const text = String(rawText || "").trim();
        const firstBrace = text.indexOf("{");
        const lastBrace = text.lastIndexOf("}");
        if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
            throw new Error("未在文件中找到有效的备份数据结构");
        }
        const parsed = JSON.parse(text.slice(firstBrace, lastBrace + 1));
        if (!parsed || typeof parsed !== "object") {
            throw new Error("备份格式无效");
        }
        if (parsed.scope && parsed.data) return parsed;
        if (Array.isArray(parsed.slots) || parsed.global) {
            return { scope: "all", version: 2, data: parsed };
        }
        throw new Error("无法识别的备份内容");
    }

    // ==================== 构建界面 ====================
    function buildUI() {
        // 1. 窄屏 / 半屏切换条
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

        // 2. 右侧工作台主容器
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

            '  <!-- Band 2：左截稿 ｜ 右常驻计时器（任何页签均可边计时边查资料） -->' +
            '  <div class="wb-instrument-grid">' +
            '    <div class="wb-inst-cell">' +
            '      <div class="wb-inst-top">' +
            '        <span class="wb-kicker">截稿时间</span>' +
            '        <span id="wb-deadline-badge" class="wb-deadline-readout">点击设置截稿日</span>' +
            '      </div>' +
            '      <input type="datetime-local" id="wb-deadline" class="wb-date-input">' +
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
            '    </div>' +
            '  </div>' +

            '  <!-- 专注结束后弹出的非阻塞打卡抽屉 -->' +
            '  <div id="wb-encourage-box" class="wb-checkin-drawer">' +
            '    <div id="wb-encourage-quote" class="wb-encourage-quote"></div>' +
            '    <div class="wb-row">' +
            '      <span class="wb-hint">这一轮写了多少字？记录字数可帮你判断自己的速度：</span>' +
            '      <input type="number" min="0" id="wb-checkin-words" class="wb-inline-num" placeholder="如 450">' +
            '      <label class="wb-hint" style="display:flex;align-items:center;gap:4px;"><input type="checkbox" id="wb-checkin-sync" checked> 同步到已写</label>' +
            '      <button type="button" class="wb-btn wb-btn-sm wb-btn-accent" id="wb-checkin-save">记入手账</button>' +
            '      <button type="button" class="wb-link-btn" id="wb-checkin-skip">这次不记</button>' +
            '    </div>' +
            '  </div>' +

            '  <!-- Band 3：写作阶段 + 宽敞字数进度与配额 -->' +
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
            '      <textarea id="wb-style-ref" class="wb-textarea wb-serif" rows="11" placeholder="将搜集而来或自己写就得参考段落粘贴在这里..."></textarea>' +
            '    </section>' +
            '    <section class="wb-section">' +
            '      <div class="wb-sec-head"><span class="wb-sec-title">本篇意象 / 情绪库</span><span class="wb-hint">天气、气味、反复回收的道具</span></div>' +
            '      <textarea id="wb-word-bank" class="wb-textarea" rows="6" placeholder="例如：冷掉的茶、结霜的叶子、入骨的寒气、汽油刺鼻的味道……"></textarea>' +
            '    </section>' +
            '  </div>' +

            '  <!-- 页签 4：大草稿箱（纯净纸面） -->' +
            '  <div class="wb-pane" data-pane="drafts">' +
            '    <div class="wb-sec-head">' +
            '      <span class="wb-sec-title">大草稿箱 <span class="wb-hint">· 写一个句子也算胜利</span></span>' +
            '      <div class="wb-row">' +
            '        <span id="wb-char-count" class="wb-hint" style="font-family:var(--font-mono);">0 字</span>' +
            '        <button type="button" class="wb-link-btn" id="wb-copy-draft">复制草稿</button>' +
            '      </div>' +
            '    </div>' +
            '    <textarea id="wb-notes" class="wb-draft-paper" placeholder="灵光一闪的台词、练笔片段都可以先扔在这里..."></textarea>' +
            '  </div>' +

            '  <!-- 页签 5：全局抽屉（跨稿件共享） -->' +
            '  <div class="wb-pane" data-pane="global">' +
            '    <div class="wb-subtabs-bar">' +
            '      <div class="wb-subtabs">' +
            '        <button type="button" class="wb-subtab" data-subtab="cards">灵感卡片盒</button>' +
            '        <button type="button" class="wb-subtab" data-subtab="ledger">码字手账</button>' +
            '        <button type="button" class="wb-subtab" data-subtab="archive">旧手稿堆</button>' +
            '      </div>' +
            '      <div class="wb-row">' +
            '        <button type="button" class="wb-link-btn" id="wb-exp-global-txt">导出全部(.txt)</button>' +
            '        <button type="button" class="wb-link-btn" id="wb-exp-global-js">备份全部(.js)</button>' +
            '        <button type="button" class="wb-link-btn accent" id="wb-imp-global-js">导入恢复</button>' +
            '      </div>' +
            '    </div>' +

            '    <!-- 子抽屉 1：灵感卡片盒 -->' +
            '    <div class="wb-subpane" data-subpane="cards">' +
            '      <section class="wb-section">' +
            '        <div class="wb-sec-head">' +
            '          <span class="wb-sec-title">收入新卡片</span>' +
            '          <div class="wb-row">' +
            '            <button type="button" class="wb-link-btn" id="wb-exp-cards-txt">单导(.txt)</button>' +
            '            <button type="button" class="wb-link-btn" id="wb-exp-cards-js">单导(.js)</button>' +
            '          </div>' +
            '        </div>' +
            '        <div class="wb-hint">存下你的灵感并打上标签，没有头绪时请来翻找你为自己积累的知识。</div>' +
            '        <input type="text" id="wb-card-title" class="wb-input" placeholder="卡片标题（一句话概括这个灵感/知识/素材）">' +
            '        <input type="text" id="wb-card-tags" class="wb-input" placeholder="标签（用空格隔开，如：冬季 红茶 食谱）">' +
            '        <textarea id="wb-card-body" class="wb-textarea wb-serif" rows="3" placeholder="记下一段比喻、一句话语、一个知识点或某种微妙的氛围..."></textarea>' +
            '        <div class="wb-row" style="justify-content:flex-end;">' +
            '          <button type="button" class="wb-btn wb-btn-primary" id="wb-card-save">收入卡片盒</button>' +
            '        </div>' +
            '      </section>' +
            '      <div class="wb-row" style="flex-direction:column;align-items:stretch;">' +
            '        <input type="text" id="wb-card-search" class="wb-input" placeholder="搜索卡片内容或标签...">' +
            '        <div id="wb-card-tagbar" class="wb-tag-bar"></div>' +
            '      </div>' +
            '      <div id="wb-card-list"></div>' +
            '    </div>' +

            '    <!-- 子抽屉 2：码字手账 -->' +
            '    <div class="wb-subpane" data-subpane="ledger">' +
            '      <div class="wb-sec-head">' +
            '        <span class="wb-sec-title">数据总览</span>' +
            '        <div class="wb-row">' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-ledger-txt">单导(.txt)</button>' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-ledger-js">单导(.js)</button>' +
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
            '        <span id="wb-archive-stats" class="wb-sec-title">累计完稿 0 篇 ｜ 合计 0 字</span>' +
            '        <div class="wb-row">' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-archive-txt">单导(.txt)</button>' +
            '          <button type="button" class="wb-link-btn" id="wb-exp-archive-js">单导(.js)</button>' +
            '        </div>' +
            '      </div>' +
            '      <div class="wb-row">' +
            '        <input type="text" id="wb-archive-search" class="wb-input" style="flex:1;" placeholder="搜老板名、CP、稿件名或标签...">' +
            '        <button type="button" class="wb-btn wb-btn-primary" id="wb-archive-manual-btn">手动补录</button>' +
            '      </div>' +
            '      <div id="wb-archive-list"></div>' +
            '    </div>' +
            '  </div>' +
            '</div>' +

            '<div class="wb-footer-wrap">' +
            '  <div class="wb-footer">' +
            '    <span id="wb-save-status">本地缓存已就绪</span>' +
            '    <div class="wb-footer-actions">' +
            '      <button type="button" class="wb-link-btn" id="wb-export-slot-txt">导出本稿(.txt)</button>' +
            '      <button type="button" class="wb-link-btn" id="wb-export-all-js">整台备份(.js)</button>' +
            '      <button type="button" class="wb-link-btn accent" id="wb-import-any-js">导入恢复</button>' +
            '    </div>' +
            '  </div>' +
            '  <div class="wb-credit-bar">' +
            '    如果想要了解蛾的其他作品和工具，请前往【蛾的珠宝柜】：<a href="https://dustymoth8.wordpress.com" target="_blank" rel="noopener noreferrer">dustymoth8.wordpress.com</a>' +
            '  </div>' +
            '</div>';

        document.body.appendChild(root);

        // 隐藏的文件选择器
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.id = "wb-file-import";
        fileInput.accept = ".js,.json,text/javascript,application/json";
        fileInput.style.display = "none";
        document.body.appendChild(fileInput);

        // 弹窗 1：写作配额计算器
        const quotaModal = document.createElement("div");
        quotaModal.id = "wb-quota-modal";
        quotaModal.className = "wb-modal-mask";
        quotaModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 class="wb-modal-title">写作配额计算</h3>' +
            '  <div><span class="wb-sub-label">总共目标字数（字）</span><input type="number" min="0" id="wb-q-target" class="wb-input" placeholder="如 5000"></div>' +
            '  <div><span class="wb-sub-label">我的平均时速（每 15 分钟大约能写多少字，如 500）</span><input type="number" min="1" id="wb-q-speed" class="wb-input" placeholder="500"></div>' +
            '  <div><span class="wb-sub-label">计划分几天写完（不填则自动按截稿日算）</span><input type="number" min="0" id="wb-q-days" class="wb-input" placeholder="留空自动按截稿日计算"></div>' +
            '  <div id="wb-q-result" class="wb-modal-result"></div>' +
            '  <div class="wb-modal-actions">' +
            '    <button type="button" class="wb-btn" id="wb-q-close">关闭</button>' +
            '    <button type="button" class="wb-btn wb-btn-primary" id="wb-q-apply">应用到当前稿件</button>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(quotaModal);

        // 弹窗 2：完稿归档 / 手动补录
        const arcModal = document.createElement("div");
        arcModal.id = "wb-archive-modal";
        arcModal.className = "wb-modal-mask";
        arcModal.innerHTML =
            '<div class="wb-modal">' +
            '  <h3 id="wb-arc-modal-title" class="wb-modal-title">完稿归档</h3>' +
            '  <div id="wb-arc-confirm-msg" class="wb-hint"></div>' +
            '  <div><span class="wb-sub-label">稿件名</span><input type="text" id="wb-arc-title" class="wb-input"></div>' +
            '  <div><span class="wb-sub-label">老板 / 委托人</span><input type="text" id="wb-arc-client" class="wb-input" placeholder="如：自用 / 某位老板"></div>' +
            '  <div><span class="wb-sub-label">CP / 题材标签（用空格分隔）</span><input type="text" id="wb-arc-tags" class="wb-input" placeholder="如：冬日 短篇 刀剑乱舞"></div>' +
            '  <div class="wb-row">' +
            '    <div style="flex:1;"><span class="wb-sub-label">最终字数</span><input type="number" min="0" id="wb-arc-words" class="wb-input"></div>' +
            '    <div style="flex:1;"><span class="wb-sub-label">完稿日期</span><input type="date" id="wb-arc-date" class="wb-input"></div>' +
            '  </div>' +
            '  <div><span class="wb-sub-label">一句话备注（选填，如：结局被夸了）</span><input type="text" id="wb-arc-note" class="wb-input"></div>' +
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

        // 轻提示条
        const toast = document.createElement("div");
        toast.id = "wb-toast";
        toast.className = "wb-toast";
        document.body.appendChild(toast);

        // 填充大纲节拍模版
        const tplSelect = document.getElementById("wb-tpl-select");
        const templates = window.OUTLINE_TEMPLATES || {};
        Object.keys(templates).forEach(function (key) {
            const opt = document.createElement("option");
            opt.value = key;
            opt.textContent = templates[key].name;
            tplSelect.appendChild(opt);
        });

        bindEvents();
        renderAll();
        setInterval(renderDeadline, 60000);
    }

    // ==================== 事件绑定 ====================
    function bindEvents() {
        document.getElementById("wb-slot-select").addEventListener("change", function (e) {
            state.activeSlotId = e.target.value;
            hideTemplateConfirm();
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
            if (!confirm("确定要删除「" + slot.title + "」的全部记录吗？删除后无法撤销。")) return;
            state.slots = state.slots.filter(function (s) { return s.id !== slot.id; });
            state.activeSlotId = state.slots[0].id;
            hideTemplateConfirm();
            saveState();
            renderAll();
        });

        document.getElementById("wb-slot-archive").addEventListener("click", function () {
            openArchiveModal(true, getActiveSlot());
        });
        document.getElementById("wb-archive-manual-btn").addEventListener("click", function () {
            openArchiveModal(false, null);
        });
        document.getElementById("wb-arc-cancel").addEventListener("click", function () {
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

            state.global.archive.unshift({
                id: uid("arc"),
                title: title,
                client: client,
                tags: tags,
                words: words,
                finishedAt: finishedAt,
                note: note
            });
            saveState();
            document.getElementById("wb-archive-modal").classList.remove("show");
            renderArchive();
            showToast("已收入「旧手稿堆」");
        });

        document.getElementById("wb-deadline").addEventListener("change", function (e) {
            const slot = getActiveSlot();
            slot.deadline = e.target.value;
            saveState();
            renderDeadline();
            renderProgress();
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

        document.getElementById("wb-target-words").addEventListener("input", function (e) {
            const slot = getActiveSlot();
            slot.targetWords = Math.max(0, Number(e.target.value) || 0);
            saveState();
            renderProgress();
        });

        document.getElementById("wb-current-words").addEventListener("input", function (e) {
            const slot = getActiveSlot();
            slot.currentWords = Math.max(0, Number(e.target.value) || 0);
            saveState();
            renderProgress();
        });

        // 配额计算器
        document.getElementById("wb-quota-open").addEventListener("click", openQuotaModal);
        document.getElementById("wb-q-close").addEventListener("click", function () {
            document.getElementById("wb-quota-modal").classList.remove("show");
        });
        ["wb-q-target", "wb-q-speed", "wb-q-days"].forEach(function (id) {
            document.getElementById(id).addEventListener("input", updateQuotaPreview);
        });
        document.getElementById("wb-q-apply").addEventListener("click", function () {
            const slot = getActiveSlot();
            const t = Math.max(0, Number(document.getElementById("wb-q-target").value) || 0);
            const sp = Math.max(1, Number(document.getElementById("wb-q-speed").value) || 500);
            const d = Math.max(0, Number(document.getElementById("wb-q-days").value) || 0);
            slot.targetWords = t;
            slot.speedPer15 = sp;
            slot.planDays = d;
            saveState();
            document.getElementById("wb-target-words").value = t || "";
            renderProgress();
            document.getElementById("wb-quota-modal").classList.remove("show");
            showToast("已应用字数配额计划");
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

        // 复制草稿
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
        });

        document.getElementById("wb-tpl-replace").addEventListener("click", function () {
            if (!pendingTemplateKey) return;
            const tpl = window.OUTLINE_TEMPLATES[pendingTemplateKey];
            const slot = getActiveSlot();
            slot.outline = cloneRows(tpl.rows);
            hideTemplateConfirm();
            saveState();
            renderOutline();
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
        });

        // 顶部常驻专注计时器
        document.querySelectorAll(".wb-preset-link").forEach(function (btn) {
            btn.addEventListener("click", function () {
                stopTimer();
                timerPresetMin = Number(btn.dataset.min) || 15;
                timerTotalSec = timerPresetMin * 60;
                timerRemainSec = timerTotalSec;
                lastFinishedMinutes = timerPresetMin;
                document.querySelectorAll(".wb-preset-link").forEach(function (b) {
                    b.classList.toggle("active", b === btn);
                });
                document.getElementById("wb-encourage-box").classList.remove("show");
                updateTimerUI();
            });
        });

        document.getElementById("wb-timer-toggle").addEventListener("click", function () {
            if (timerInterval) {
                stopTimer();
            } else {
                if (timerRemainSec <= 0) timerRemainSec = timerTotalSec;
                lastFinishedMinutes = Math.max(1, Math.round(timerTotalSec / 60));
                document.getElementById("wb-encourage-box").classList.remove("show");
                document.getElementById("wb-timer-toggle").textContent = "暂停";
                document.getElementById("wb-timer-display").classList.add("running");
                updateTimerUI();
                timerInterval = setInterval(function () {
                    timerRemainSec -= 1;
                    updateTimerUI();
                    if (timerRemainSec <= 0) {
                        onTimerFinished();
                    }
                }, 1000);
            }
        });

        document.getElementById("wb-timer-reset").addEventListener("click", function () {
            stopTimer();
            timerRemainSec = timerTotalSec;
            document.getElementById("wb-encourage-box").classList.remove("show");
            updateTimerUI();
        });

        // 打卡抽屉按钮
        document.getElementById("wb-checkin-save").addEventListener("click", function () {
            const words = Math.max(0, Number(document.getElementById("wb-checkin-words").value) || 0);
            const syncToSlot = document.getElementById("wb-checkin-sync").checked;
            const slot = getActiveSlot();
            state.global.ledger.unshift({
                id: uid("log"),
                date: todayDateStr(),
                words: words,
                minutes: lastFinishedMinutes,
                note: "专注 " + lastFinishedMinutes + " 分钟（" + slot.title + "）",
                source: "timer"
            });
            if (syncToSlot && words > 0) {
                slot.currentWords = (Number(slot.currentWords) || 0) + words;
                document.getElementById("wb-current-words").value = slot.currentWords;
                renderProgress();
            }
            document.getElementById("wb-checkin-words").value = "";
            document.getElementById("wb-encourage-box").classList.remove("show");
            saveState();
            renderLedger();
            showToast("已记入码字手账");
        });

        document.getElementById("wb-checkin-skip").addEventListener("click", function () {
            const slot = getActiveSlot();
            state.global.ledger.unshift({
                id: uid("log"),
                date: todayDateStr(),
                words: 0,
                minutes: lastFinishedMinutes,
                note: "专注 " + lastFinishedMinutes + " 分钟（未记字数 · " + slot.title + "）",
                source: "timer"
            });
            document.getElementById("wb-checkin-words").value = "";
            document.getElementById("wb-encourage-box").classList.remove("show");
            saveState();
            renderLedger();
        });

        // 灵感卡片盒
        document.getElementById("wb-card-save").addEventListener("click", function () {
            const titleEl = document.getElementById("wb-card-title");
            const tagsEl = document.getElementById("wb-card-tags");
            const bodyEl = document.getElementById("wb-card-body");
            const title = titleEl.value.trim();
            const body = bodyEl.value.trim();
            if (!title && !body) {
                showToast("先写点标题或内容再收入卡片盒吧");
                return;
            }
            const tags = tagsEl.value.trim() ? tagsEl.value.trim().split(/\s+/).filter(Boolean) : [];
            state.global.cards.unshift({
                id: uid("card"),
                title: title || "灵感碎片",
                tags: tags,
                body: body,
                createdAt: nowDateTimeStr()
            });
            titleEl.value = "";
            tagsEl.value = "";
            bodyEl.value = "";
            saveState();
            renderCards();
            showToast("已收入灵感卡片盒");
        });

        document.getElementById("wb-card-search").addEventListener("input", function (e) {
            cardSearchText = e.target.value.trim().toLowerCase();
            renderCards();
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
            saveState();
            renderLedger();
            showToast("已记入今日手账");
        });

        document.getElementById("wb-archive-search").addEventListener("input", function (e) {
            archiveSearchText = e.target.value.trim().toLowerCase();
            renderArchive();
        });

        // 各类导出 & 导入恢复
        document.getElementById("wb-export-slot-txt").addEventListener("click", exportCurrentSlotTxt);
        document.getElementById("wb-export-all-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_整台备份_" + todayDateStr() + ".js", makeJsBackupContent("all", state), "text/javascript;charset=utf-8");
            showToast("已导出整台写字台 .js 备份");
        });

        document.getElementById("wb-exp-global-txt").addEventListener("click", exportGlobalTxt);
        document.getElementById("wb-exp-global-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_全局抽屉备份_" + todayDateStr() + ".js", makeJsBackupContent("global", state.global), "text/javascript;charset=utf-8");
            showToast("已导出全局抽屉 .js 备份");
        });

        document.getElementById("wb-exp-cards-txt").addEventListener("click", exportCardsTxt);
        document.getElementById("wb-exp-cards-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_灵感卡片盒_" + todayDateStr() + ".js", makeJsBackupContent("cards", { cards: state.global.cards }), "text/javascript;charset=utf-8");
            showToast("已导出灵感卡片盒 .js");
        });

        document.getElementById("wb-exp-ledger-txt").addEventListener("click", exportLedgerTxt);
        document.getElementById("wb-exp-ledger-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_码字手账_" + todayDateStr() + ".js", makeJsBackupContent("ledger", { ledger: state.global.ledger, stats: state.global.stats }), "text/javascript;charset=utf-8");
            showToast("已导出码字手账 .js");
        });

        document.getElementById("wb-exp-archive-txt").addEventListener("click", exportArchiveTxt);
        document.getElementById("wb-exp-archive-js").addEventListener("click", function () {
            downloadFile("蛾的写字台_旧手稿堆_" + todayDateStr() + ".js", makeJsBackupContent("archive", { archive: state.global.archive }), "text/javascript;charset=utf-8");
            showToast("已导出旧手稿堆 .js");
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
                    alert("导入失败：" + err.message + "\n请确认选择的是本工具导出的 .js 或 .json 备份文件。");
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
        document.getElementById("wb-q-target").value = slot.targetWords || "";
        document.getElementById("wb-q-speed").value = slot.speedPer15 || 500;
        document.getElementById("wb-q-days").value = slot.planDays || "";
        updateQuotaPreview();
        document.getElementById("wb-quota-modal").classList.add("show");
    }

    function updateQuotaPreview() {
        const slot = getActiveSlot();
        const target = Math.max(0, Number(document.getElementById("wb-q-target").value) || 0);
        const speed15 = Math.max(1, Number(document.getElementById("wb-q-speed").value) || 500);
        const inputDays = Math.max(0, Number(document.getElementById("wb-q-days").value) || 0);
        const days = inputDays > 0 ? inputDays : (calcDaysToDeadline(slot.deadline) || 1);
        const current = Math.max(0, Number(slot.currentWords) || 0);
        const remain = Math.max(0, target - current);
        const el = document.getElementById("wb-q-result");

        if (target <= 0) {
            el.textContent = "请输入总共目标字数，蛾来帮你把大目标切成好咽下去的小块。";
            return;
        }
        if (remain <= 0) {
            el.textContent = "字数已达标！现在可以安心进入粗修或精修阶段啦。";
            return;
        }
        const totalHours = ((remain / speed15) * 0.25).toFixed(1);
        const dailyWords = Math.ceil(remain / days);
        const dailyBlocks = Math.max(1, Math.ceil(dailyWords / speed15));
        const dailyMins = Math.ceil((dailyWords / speed15) * 15);
        el.textContent =
            "按你的速度，写完剩余 " + remain + " 字大约还需要 " + totalHours + " 小时。\n" +
            "分 " + days + " 天完成的话，每天只需写 " + dailyWords + " 字（约 " + dailyMins + " 分钟，相当于 " + dailyBlocks + " 个 15 分钟专注）。";
    }

    function openArchiveModal(fromSlot, slot) {
        document.getElementById("wb-arc-modal-title").textContent = fromSlot ? "完稿归档" : "手动补录旧手稿";
        document.getElementById("wb-arc-confirm-msg").textContent = fromSlot
            ? ("确定将「" + slot.title + "」标记为完稿并收入旧手稿堆吗？（可在全局抽屉随时翻看）")
            : "补录以前写完的委托或作品，记下老板名、CP 与字数方便以后翻看。";
        document.getElementById("wb-arc-title").value = fromSlot ? slot.title : "";
        document.getElementById("wb-arc-client").value = "";
        document.getElementById("wb-arc-tags").value = "";
        document.getElementById("wb-arc-words").value = fromSlot ? (slot.currentWords || slot.targetWords || "") : "";
        document.getElementById("wb-arc-date").value = todayDateStr();
        document.getElementById("wb-arc-note").value = "";
        document.getElementById("wb-archive-modal").classList.add("show");
    }

    function openImportConfirmModal(parsed, fileName) {
        const d = parsed.data || {};
        const parts = [];
        if (parsed.scope === "all") {
            const g = d.global || {};
            parts.push("整台备份（稿件 " + (Array.isArray(d.slots) ? d.slots.length : 0) + " 份）");
            parts.push("卡片 " + (Array.isArray(g.cards) ? g.cards.length : 0) + " 张");
            parts.push("手账 " + (Array.isArray(g.ledger) ? g.ledger.length : 0) + " 条");
            parts.push("旧手稿 " + (Array.isArray(g.archive) ? g.archive.length : 0) + " 篇");
        } else if (parsed.scope === "global") {
            parts.push("全局抽屉");
            parts.push("卡片 " + (Array.isArray(d.cards) ? d.cards.length : 0) + " 张");
            parts.push("手账 " + (Array.isArray(d.ledger) ? d.ledger.length : 0) + " 条");
            parts.push("旧手稿 " + (Array.isArray(d.archive) ? d.archive.length : 0) + " 篇");
        } else if (parsed.scope === "cards") {
            parts.push("灵感卡片盒（" + (Array.isArray(d.cards) ? d.cards.length : 0) + " 张）");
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
                state.global.ledger = mergeById(state.global.ledger, incomingGlobal.ledger);
                state.global.archive = mergeById(state.global.archive, incomingGlobal.archive);
                state.global.stats.totalLamps = Math.max(state.global.stats.totalLamps, incomingGlobal.stats.totalLamps);
            }
        } else if (scope === "cards") {
            const incoming = normalizeGlobal({ cards: d.cards }).cards;
            state.global.cards = replaceMode ? incoming : mergeById(state.global.cards, incoming);
        } else if (scope === "ledger") {
            const incomingG = normalizeGlobal({ ledger: d.ledger, stats: d.stats });
            state.global.ledger = replaceMode ? incomingG.ledger : mergeById(state.global.ledger, incomingG.ledger);
            if (replaceMode) state.global.stats = incomingG.stats;
            else state.global.stats.totalLamps = Math.max(state.global.stats.totalLamps, incomingG.stats.totalLamps);
        } else if (scope === "archive") {
            const incoming = normalizeGlobal({ archive: d.archive }).archive;
            state.global.archive = replaceMode ? incoming : mergeById(state.global.archive, incoming);
        }

        pendingImportPayload = null;
        document.getElementById("wb-import-modal").classList.remove("show");
        saveState();
        renderAll();
        showToast(replaceMode ? "已覆盖恢复备份数据" : "已将备份内容合并补充");
    }

    // ==================== 计时器控制 ====================
    function onTimerFinished() {
        stopTimer();
        ensureTodayStats();
        state.global.stats.todayCount += 1;
        state.global.stats.totalLamps += 1;
        saveState();
        renderLampBar();
        const quote = ENCOURAGE_QUOTES[Math.floor(Math.random() * ENCOURAGE_QUOTES.length)];
        document.getElementById("wb-encourage-quote").textContent = quote;
        document.getElementById("wb-encourage-box").classList.add("show");
        playSoftChime();
    }

    function hideTemplateConfirm() {
        pendingTemplateKey = null;
        const box = document.getElementById("wb-tpl-confirm");
        if (box) box.classList.remove("show");
    }

    function stopTimer() {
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
        renderSlotSelector();
        renderDeadline();
        renderStage();
        renderProgress();
        renderTabs();
        renderSubTabs();
        const slot = getActiveSlot();
        document.getElementById("wb-target-words").value = slot.targetWords || "";
        document.getElementById("wb-current-words").value = slot.currentWords || "";
        document.getElementById("wb-core").value = slot.coreConcept || "";
        document.getElementById("wb-redlines").value = slot.redLines || "";
        document.getElementById("wb-style-ref").value = slot.styleRef || "";
        document.getElementById("wb-word-bank").value = slot.wordBank || "";
        document.getElementById("wb-notes").value = slot.notes || "";
        updateCharCount();
        renderChecklist();
        renderCharacters();
        renderOutline();
        renderLampBar();
        updateTimerUI();
        renderCards();
        renderLedger();
        renderArchive();
    }

    function renderSlotSelector() {
        const sel = document.getElementById("wb-slot-select");
        sel.innerHTML = "";
        state.slots.forEach(function (s) {
            const opt = document.createElement("option");
            opt.value = s.id;
            opt.textContent = s.title;
            if (s.id === state.activeSlotId) opt.selected = true;
            sel.appendChild(opt);
        });
    }

    function renderDeadline() {
        const slot = getActiveSlot();
        const input = document.getElementById("wb-deadline");
        if (input && input.value !== (slot.deadline || "")) {
            input.value = slot.deadline || "";
        }
        const badge = document.getElementById("wb-deadline-badge");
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

    function renderProgress() {
        const slot = getActiveSlot();
        const target = Math.max(0, Number(slot.targetWords) || 0);
        const current = Math.max(0, Number(slot.currentWords) || 0);
        const fill = document.getElementById("wb-progress-fill");
        const textEl = document.getElementById("wb-progress-text");
        const quotaEl = document.getElementById("wb-quota-text");

        if (target <= 0) {
            fill.style.width = "0%";
            fill.classList.remove("done");
            textEl.textContent = "尚未设定目标字数";
            quotaEl.textContent = "";
            return;
        }
        const pct = Math.min(100, Math.round((current / target) * 100));
        const remain = Math.max(0, target - current);
        fill.style.width = pct + "%";
        fill.classList.toggle("done", remain === 0);

        if (remain === 0) {
            const draftSug = slot.stage === "draft" ? ("（草稿 110% 参考线：" + Math.ceil(target * 1.1) + " 字）") : "";
            textEl.textContent = "字数已达标！" + draftSug;
            quotaEl.textContent = "";
            return;
        }

        textEl.textContent = "已完成 " + pct + "%（还差 " + remain + " 字）";
        const deadlineDate = parseDeadlineDate(slot.deadline);
        const days = slot.planDays > 0 ? slot.planDays : calcDaysToDeadline(slot.deadline);

        if (deadlineDate && (deadlineDate.getTime() - Date.now() <= 24 * 60 * 60 * 1000)) {
            quotaEl.textContent = "还差 " + remain + " 字完稿，请全力冲刺。";
        } else if (days > 0) {
            const daily = Math.ceil(remain / days);
            quotaEl.textContent = "根据计划，今天还需要写 " + daily + " 字就能下班。";
        } else {
            quotaEl.textContent = "";
        }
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
        document.getElementById("wb-char-count").textContent = countChars(slot.notes) + " 字";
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

    function renderCards() {
        const cards = state.global.cards;
        const tagBar = document.getElementById("wb-card-tagbar");
        const listEl = document.getElementById("wb-card-list");

        const tagSet = new Set();
        cards.forEach(function (c) {
            (c.tags || []).forEach(function (t) { tagSet.add(t); });
        });
        if (activeCardTag !== "__ALL__" && !tagSet.has(activeCardTag)) {
            activeCardTag = "__ALL__";
        }

        tagBar.innerHTML = "";
        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = "wb-tag-pill" + (activeCardTag === "__ALL__" ? " active" : "");
        allBtn.textContent = "全部卡片 (" + cards.length + ")";
        allBtn.addEventListener("click", function () {
            activeCardTag = "__ALL__";
            renderCards();
        });
        tagBar.appendChild(allBtn);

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

        const filtered = cards.filter(function (c) {
            if (activeCardTag !== "__ALL__" && !(c.tags || []).includes(activeCardTag)) return false;
            if (cardSearchText) {
                const hay = (c.title + " " + c.body + " " + (c.tags || []).join(" ")).toLowerCase();
                if (!hay.includes(cardSearchText)) return false;
            }
            return true;
        });

        listEl.innerHTML = "";
        if (!filtered.length) {
            const empty = document.createElement("div");
            empty.className = "wb-hint";
            empty.textContent = cards.length ? "没有找到匹配的卡片。" : "卡片盒空荡荡的，请投喂它。";
            listEl.appendChild(empty);
            return;
        }

        filtered.forEach(function (c) {
            const cardEl = document.createElement("div");
            cardEl.className = "wb-zettel-card";

            const titleEl = document.createElement("div");
            titleEl.className = "wb-zettel-title";
            titleEl.textContent = c.title;

            const bodyEl = document.createElement("div");
            bodyEl.className = "wb-zettel-body";
            bodyEl.textContent = c.body;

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
                const snippet = "【" + c.title + "】" + c.body;
                slot.wordBank = slot.wordBank ? (slot.wordBank + "\n" + snippet) : snippet;
                document.getElementById("wb-word-bank").value = slot.wordBank;
                saveState();
                showToast("已塞进当前稿件的「文风 / 词库」");
            });

            const toNotes = document.createElement("button");
            toNotes.type = "button";
            toNotes.className = "wb-link-btn";
            toNotes.textContent = "塞进草稿箱";
            toNotes.addEventListener("click", function () {
                const slot = getActiveSlot();
                const snippet = "【" + c.title + "】\n" + c.body;
                slot.notes = slot.notes ? (slot.notes + "\n\n" + snippet) : snippet;
                document.getElementById("wb-notes").value = slot.notes;
                updateCharCount();
                saveState();
                showToast("已塞进当前稿件的「大草稿箱」");
            });

            const del = document.createElement("button");
            del.type = "button";
            del.className = "wb-link-btn danger";
            del.textContent = "删除";
            del.addEventListener("click", function () {
                if (!confirm("确定删除卡片「" + c.title + "」吗？")) return;
                state.global.cards = state.global.cards.filter(function (x) { return x.id !== c.id; });
                saveState();
                renderCards();
            });

            actions.appendChild(toBank);
            actions.appendChild(toNotes);
            actions.appendChild(del);

            foot.appendChild(tagsWrap);
            foot.appendChild(actions);

            cardEl.appendChild(titleEl);
            if (c.body) cardEl.appendChild(bodyEl);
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
        document.getElementById("wb-stat-words").textContent = totalWords + " 字";
        document.getElementById("wb-stat-speed").textContent = timedMins > 0
            ? ("约 " + Math.round((timedWords / timedMins) * 60) + " 字/时")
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
            if (item.words > 0) parts.push("+" + item.words + " 字");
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

    function renderArchive() {
        const archive = state.global.archive;
        const totalWords = archive.reduce(function (acc, a) { return acc + (Number(a.words) || 0); }, 0);
        document.getElementById("wb-archive-stats").textContent =
            "累计完稿 " + archive.length + " 篇 ｜ 合计 " + totalWords + " 字";

        const filtered = archive.filter(function (a) {
            if (!archiveSearchText) return true;
            const hay = (a.title + " " + a.client + " " + (a.tags || []).join(" ") + " " + a.note + " " + a.finishedAt).toLowerCase();
            return hay.includes(archiveSearchText);
        });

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
            title.innerHTML = "<strong>" + escapeHtml(a.title) + "</strong> · <span style='font-family:var(--font-mono);'>" + (a.words || 0) + " 字</span>";

            const meta = document.createElement("div");
            meta.className = "wb-archive-meta";
            const mParts = [];
            if (a.finishedAt) mParts.push(a.finishedAt);
            if (a.client) mParts.push("委托人:" + a.client);
            if (a.tags && a.tags.length) mParts.push(a.tags.map(function (t) { return "#" + t; }).join(" "));
            meta.textContent = mParts.join(" · ");

            main.appendChild(title);
            if (mParts.length) main.appendChild(meta);
            if (a.note) {
                const noteEl = document.createElement("div");
                noteEl.className = "wb-hint";
                noteEl.textContent = a.note;
                main.appendChild(noteEl);
            }

            const del = document.createElement("button");
            del.type = "button";
            del.className = "wb-link-btn danger";
            del.textContent = "删除记录";
            del.addEventListener("click", function () {
                if (!confirm("确定从旧手稿堆删除「" + a.title + "」吗？")) return;
                state.global.archive = state.global.archive.filter(function (x) { return x.id !== a.id; });
                saveState();
                renderArchive();
            });

            row.appendChild(main);
            row.appendChild(del);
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

        downloadFile(safeFileName(s.title) + "_工作台备份.txt", lines.join("\n"));
    }

    function formatCardsLines() {
        const lines = ["========== 灵感卡片盒（共 " + state.global.cards.length + " 张） =========="];
        if (!state.global.cards.length) lines.push("（空）");
        else {
            state.global.cards.forEach(function (c, i) {
                lines.push("\n" + (i + 1) + ". " + c.title);
                if (c.tags && c.tags.length) lines.push("   标签：" + c.tags.map(function (t) { return "#" + t; }).join(" "));
                if (c.createdAt) lines.push("   时间：" + c.createdAt);
                lines.push("   " + (c.body || "").replace(/\n/g, "\n   "));
            });
        }
        return lines;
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
            .concat(formatCardsLines(), ["\n"], formatLedgerLines(), ["\n"], formatArchiveLines());
        downloadFile("蛾的写字台_全局抽屉_" + todayDateStr() + ".txt", all.join("\n"));
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", buildUI);
    } else {
        buildUI();
    }
})();
