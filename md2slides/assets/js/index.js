(function () {
    const baseWidth = 1280, baseHeight = 720;
    const $ = sel => document.querySelector(sel);

    const dom = {
        body: document.body,
        themeSelect: $('#themeSelect'),
        paginationMode: $('#paginationMode'),
        markdown: $('#markdownInput'),
        preview: $('#preview'),
        stage: $('#stage'),
        currentSlide: $('#currentSlide'),
        indicator: $('#slideIndicator'),
        slideInput: $('#slideInput'),
        slideTotal: $('#slideTotal'),
        progressFill: $('#progressFill'),
        progressbar: $('.progressbar'),
        deckTitle: $('#deckTitle'),
        prev: $('#prevBtn'),
        next: $('#nextBtn'),
        fullscreenTop: $('#fullscreenTop'),
        saveContent: $('#saveContent'),
        storageStatus: $('#storageStatus'),
        exportBtnImg: $('#exportPdfImg'),
        exportBtnPrint: $('#exportPdfPrint'),
        imagePrivacyStatus: $('#imagePrivacyStatus'),
        imagePrivacyMessage: $('#imagePrivacyMessage'),
        loadImages: $('#loadDocumentImages'),
        blockImages: $('#blockDocumentImages'),
        imageAddresses: $('#documentImageAddresses'),
        stageWrapper: document.querySelector('.stage-wrapper'),
    };

    const storageFailures = new Set();
    let draftNotice = '';
    function recordStorageResult(operation, key, success) {
        const failure = operation + ':' + key;
        if (success) storageFailures.delete(failure);
        else storageFailures.add(failure);
        if (!dom.storageStatus) return;
        dom.storageStatus.hidden = storageFailures.size === 0 && !draftNotice;
        if (!storageFailures.size) {
            dom.storageStatus.textContent = draftNotice;
        } else if (storageFailures.has('write:m2s-markdown-content') || storageFailures.has('write:m2s-draft-revision')) {
            dom.storageStatus.textContent = 'Draft could not be saved to browser storage. Copy your Markdown before closing this tab.';
        } else if (storageFailures.has('read:m2s-markdown-content')) {
            dom.storageStatus.textContent = 'Saved draft could not be read. Automatic saving is paused to protect it. Copy your Markdown or choose Save to replace the saved draft.';
        } else if ([...storageFailures].some(failure => failure.startsWith('write:m2s-draft-recovery:'))) {
            dom.storageStatus.textContent = 'A recovery copy could not be saved. Copy your Markdown or Download .md before closing or replacing this document.';
        } else if ([...storageFailures].some(failure => failure.startsWith('read:'))) {
            dom.storageStatus.textContent = 'Browser storage could not be read. Saved drafts or settings may be unavailable. Copy your Markdown before closing this tab.';
        } else {
            dom.storageStatus.textContent = 'Some settings could not be saved to browser storage. Changes may be lost when you close this tab.';
        }
    }

    // Storage access itself can throw, including during startup. Keep editing
    // available and clear only the failure addressed by a successful retry.
    const safeStorage = {
        getItem(key) {
            try {
                const value = window.localStorage.getItem(key);
                recordStorageResult('read', key, true);
                return value;
            } catch {
                recordStorageResult('read', key, false);
                return null;
            }
        },
        setItem(key, value) {
            try {
                window.localStorage.setItem(key, value);
                recordStorageResult('write', key, true);
                return true;
            } catch {
                recordStorageResult('write', key, false);
                return false;
            }
        }
    };

    const SAMPLE = `# Markdown → Slides

灵感来源于：<https://github.com/openai/gpt-5-coding-examples/tree/main/apps/markdown-to-slides>

后由 [cyx](https://cyx2009.top/) 进行部分优化。

另外，如果你不希望自动分页，可以在上方选择成 Manual 模式，然后手动插入 \`\\pause\` 来分割动画。

update 2026 May 4th: 现在支持了两种导出，一种是原来笨笨的截图，一种是利用 window.print() 的方式。并添加了自定义水印。

---

# Introduction

支持了绝大多数的 Markdown 语法。

---

例如这是一个标题的例子：

# h1
## h2
### h3
#### h4
##### h5
###### h6

---

这是粗体：**test**

这是删除线：~~test~~

这是斜体：_test_

这是混搭：**~~_test_~~**

---

这是公式：$a^2+b^2=c^2$

这也是公式：

$$
\\begin{aligned}
1+1
&=2\\\\
&=3-1
\\end{aligned}
$$

---

这是链接：[cyx2009 Home](https://cyx2009.top/)

这也是链接：<https://cyx2009.top/>

这是图片：![](assets/img/favicon.ico)

---

这是图片套链接：

[![](assets/img/favicon.ico)](https://cyx2009.top/)

这是文字效果套链接 [**~~_点我_~~**](https://cyx2009.top/)

---

- 这是
- 无序
- 列表

1. 这是
1. 有序
1. 列表

1. 这是第一个
  - 这是描述
  - 这也是描述
    - 这还是描述
1. 这是第二个

---

这是 mermaid：

\`\`\`mermaid
stateDiagram
    S=1 --> 2
    S=1 --> 3
    S=1 --> 4
    2 --> 5
    2 --> 6
    2 --> 7
    3 --> 5
    3 --> 6
    3 --> 7
    4 --> 5
    4 --> 6
    4 --> 7
    5 --> T=8
    6 --> T=8
    7 --> T=8
\`\`\`

---

> [!NOTE]
>
> 这是提醒

> [!TIP]
>
> 这是建议

---

> [!IMPORTANT]
>
> 这是重要

> [!WARNING]
>
> 这是警告

> [!CAUTION]
>
> 这是注意

---

这是行内代码块：\`print(int(input()) + int(input()))\`

这是行间代码块：

\`\`\`cpp
#include <bits/stdc++.h>
using namespace std;
int main()
{
    int a, b;
    cin >> a >> b;
    cout << a + b << endl;
}
\`\`\`

\`\`\`python
a = int(input())
b = int(input())
print(a + b)
\`\`\`

---

> 这是引用
>
> 这是第二行引用

> 这是一级引用
>
> > 这是二级引用

---

| 第一列，居左 | 第二列，居中 | 第三列，居右 |
| :----------- | :----------: | -----------: |
| 第二行       |    第二行    |       第二行 |

- [ ] 这是任务列表
- [x] 这是已完成任务

---

最后关于导出 PDF，这段代码有点招笑了。

原理是，截图保存，然后拼成 PDF。

你问链接没法截图？我拼成 PDF 之后在对应位置加一个链接属性。

update on 2026 May 4th: 现在支持了 window.print() 的导出方案，体积更小，但是保存时略微麻烦，例如目录下有 slides.pdf 不会自动命名为 slides(1).pdf，保存的覆盖好像也有问题，所以最好的方案是重命名或者先删除同名文件再保存。

求求了，给 repo 点个 star 吧。

<https://github.com/Caylex09/lab>

`;

    // State
    let slides = [];
    let index = 0;
    // Never persist image approval or share it with another tab/document.
    const approvedImageAddresses = new Set();
    let documentImageAddresses = new Set();
    let imagePrivacyView = '';
    let slideLineRanges = []; // 存储每个基础幻灯片在文本中的行范围 [{start: 0, end: 10, slideIndex: 0}, ...]
    let exportingPdf = false; // 防止重复导出

    // Setup theme from preference/localStorage
    const savedTheme = safeStorage.getItem('m2s-theme');
    const normalizedSaved = (savedTheme === 'corporate') ? null : savedTheme;
    const initialTheme = normalizedSaved || 'light';
    setTheme(initialTheme);
    dom.themeSelect.value = initialTheme;

    // 自动保存功能：从 localStorage 恢复内容
    const savedContent = safeStorage.getItem('m2s-markdown-content');
    let draftAutosaveEnabled = !storageFailures.has('read:m2s-markdown-content');
    if (savedContent !== null) {
        dom.markdown.value = savedContent;
    } else {
        // Fill sample by default
        dom.markdown.value = SAMPLE;
    }

    // Only edited documents are saved. Each tab keeps its own recovery copy,
    // and checks the shared revision before updating the current draft.
    const DRAFT_KEY = 'm2s-markdown-content';
    const REVISION_KEY = 'm2s-draft-revision';
    const RECOVERY_PREFIX = 'm2s-draft-recovery:';
    const HISTORY_LIMIT = 20;
    const HISTORY_BYTES = 2 * 1024 * 1024;
    const STORAGE_TARGET_BYTES = 4 * 1024 * 1024;
    const OWNER_LOCK_PREFIX = 'm2s-draft-live:';
    const DRAFT_LEASE_MS = 24 * 60 * 60 * 1000;
    const DRAFT_HEARTBEAT_MS = 30000;
    const DRAFT_PROBE_MS = 150;
    const draftWriter = window.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
    const workingRecoveryKey = RECOVERY_PREFIX + 'working:' + draftWriter;
    let recoverySequence = 0;
    let savedEditorContent = dom.markdown.value;
    let draftDirty = false;
    let draftSaving = false;
    let draftCheckpointTimer;
    let draftFileName = 'presentation.md';
    let hasWorkingCopy = false;
    let draftLiveness = 'lease';
    let ownershipRefresh = null;
    let ownerChannel = null;
    let ownerChannelFailed = false;
    const ownerProbes = new Map();
    const retiredRecovery = new Map();
    let draftLocks = null;
    let lockAccessFailed = false;
    try { draftLocks = navigator.locks; } catch { lockAccessFailed = true; }
    const ownerReady = new Promise(resolveReady => {
        if (!draftLocks) { resolveReady(); return; }
        const timeout = setTimeout(resolveReady, 250);
        try {
            // Never release on blur/visibility or beforeunload: a frozen page or
            // cancelled navigation is still alive. The browser releases this
            // lifetime lock when the document/renderer actually goes away.
            Promise.resolve(draftLocks.request(OWNER_LOCK_PREFIX + draftWriter, () => {
                draftLiveness = 'lock';
                clearTimeout(timeout);
                resolveReady();
                checkpointWorkingCopy(); // Upgrade any early lease copy once its lock is held.
                return new Promise(() => {});
            })).catch(() => { clearTimeout(timeout); resolveReady(); });
        } catch { clearTimeout(timeout); resolveReady(); }
    });
    try {
        if (typeof BroadcastChannel === 'function') {
            ownerChannel = new BroadcastChannel('m2s-draft-liveness');
            ownerChannel.onmessage = ({ data }) => {
                if (data?.type === 'probe' && Array.isArray(data.owners) && data.owners.includes(draftWriter)) {
                    checkpointWorkingCopy();
                    try { ownerChannel.postMessage({ type: 'alive', token: data.token, owner: draftWriter }); } catch { /* Remain conservative on the probing side. */ }
                } else if (data?.type === 'alive') {
                    ownerProbes.get(data.token)?.add(data.owner);
                }
            };
            ownerChannel.onmessageerror = () => { ownerChannelFailed = true; };
        }
    } catch { ownerChannelFailed = true; }

    function currentDraftVersion(content) {
        const raw = safeStorage.getItem(REVISION_KEY);
        try {
            const revision = JSON.parse(raw);
            if (revision && revision.content === content && typeof revision.id === 'string') return revision.id;
        } catch { /* Old drafts have no revision metadata. */ }
        return 'legacy:' + content;
    }
    let savedDraftVersion = currentDraftVersion(savedContent);

    function setDraftNotice(message) {
        draftNotice = message;
        recordStorageResult('write', DRAFT_KEY, !storageFailures.has('write:' + DRAFT_KEY));
    }

    function recoveryEntries() {
        try {
            const entries = [];
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (!key?.startsWith(RECOVERY_PREFIX)) continue;
                try {
                    const value = localStorage.getItem(key);
                    const entry = JSON.parse(value);
                    if (entry && typeof entry.content === 'string' && Number.isFinite(entry.updatedAt)) entries.push({ ...entry, key, storedValue: value, bytes: 2 * (key.length + value.length) });
                } catch { /* Ignore damaged recovery records, keeping other copies usable. */ }
            }
            return entries.sort((a, b) => b.updatedAt - a.updatedAt);
        } catch {
            return [];
        }
    }

    function updateRecoveryButton() {
        const button = $('#restoreDraft');
        if (button) {
            let savedVersionAvailable = false;
            try {
                const current = localStorage.getItem(DRAFT_KEY);
                savedVersionAvailable = current !== null && current !== dom.markdown.value;
            } catch { /* Recovery copies remain usable if the main draft is denied. */ }
            button.disabled = !savedVersionAvailable && recoveryEntries().length === 0;
        }
    }

    function activeRecovery(entry) {
        if (retiredRecovery.has(entry.key) && retiredRecovery.get(entry.key) === entry.storedValue) return false;
        // Lock-backed records stay protected until an atomic lock probe proves
        // the owner is gone, even if beforeunload was cancelled after a write.
        return entry.key.includes(':working:') &&
            (entry.liveness === 'lock' || entry.active !== false);
    }

    function retireWorkingCopy(entry) {
        try {
            // A probe can overlap another tab's checkpoint. Never apply a stale
            // result to a record whose owner or contents have since changed.
            if (localStorage.getItem(entry.key) !== entry.storedValue) return;
            localStorage.setItem(entry.key, JSON.stringify({
                content: entry.content, updatedAt: entry.updatedAt, active: false,
                reason: entry.active === false ? entry.reason : 'Interrupted tab recovery',
            }));
            retiredRecovery.delete(entry.key);
        } catch (error) {
            // A full quota may prevent even adding active:false to a minimal
            // legacy record. Retire its exact bytes in memory until the usual
            // history policy can free space; denied access remains unknown.
            if (quotaExceeded(error)) retiredRecovery.set(entry.key, entry.storedValue);
        }
    }

    async function probeLeaseOwners(owners) {
        if (ownerChannelFailed) return null;
        if (!ownerChannel || !owners.length) return new Set();
        const token = draftWriter + ':' + recoverySequence++;
        const alive = new Set();
        ownerProbes.set(token, alive);
        try {
            ownerChannel.postMessage({ type: 'probe', token, owners });
            await new Promise(resolve => setTimeout(resolve, DRAFT_PROBE_MS));
            return alive;
        } catch { return null; }
        finally { ownerProbes.delete(token); }
    }

    function refreshRecoveryOwnership() {
        if (ownershipRefresh) return ownershipRefresh;
        ownershipRefresh = (async () => {
            for (const [key, value] of retiredRecovery) {
                try {
                    if (localStorage.getItem(key) !== value) retiredRecovery.delete(key);
                } catch { /* Retain the proof if storage cannot currently be read. */ }
            }
            const expired = [];
            for (const entry of recoveryEntries().filter(activeRecovery)) {
                const validOwner = typeof entry.owner === 'string' && /^[a-z0-9-]{1,128}$/i.test(entry.owner);
                const owner = validOwner ? entry.owner : entry.key.slice((RECOVERY_PREFIX + 'working:').length);
                if (owner === draftWriter) continue;
                if (entry.liveness === 'lock' && lockAccessFailed) continue;
                if (entry.liveness === 'lock' && typeof draftLocks?.request === 'function' && validOwner) {
                    try {
                        await draftLocks.request(OWNER_LOCK_PREFIX + entry.owner, { ifAvailable: true }, lock => {
                            if (lock) retireWorkingCopy(entry);
                        });
                    } catch { /* An unavailable/denied lock API cannot prove death. */ }
                } else {
                    const leaseUntil = Number.isFinite(entry.leaseUntil) ? entry.leaseUntil : entry.updatedAt + DRAFT_LEASE_MS;
                    if (Date.now() >= leaseUntil) {
                        // A page may have published a lease before its lifetime
                        // lock finished acquiring. A held lock is positive life
                        // evidence regardless of the older record schema.
                        if (typeof draftLocks?.request === 'function') {
                            let held = false;
                            try {
                                await draftLocks.request(OWNER_LOCK_PREFIX + owner, { ifAvailable: true }, lock => { held = !lock; });
                            } catch { continue; }
                            if (held) continue;
                        }
                        expired.push({ entry, owner });
                    }
                }
            }
            const alive = await probeLeaseOwners(expired.map(item => item.owner));
            if (alive) {
                for (const { entry, owner } of expired) {
                    if (!alive.has(owner)) retireWorkingCopy(entry);
                }
            }
            updateRecoveryButton();
        })().catch(() => {}).finally(() => { ownershipRefresh = null; });
        return ownershipRefresh;
    }

    function historyCandidates(entries, key, retainContents) {
        const protectedKeys = new Set([key]);
        for (const content of new Set([dom.markdown.value, ...retainContents])) {
            const matches = entries.filter(entry => entry.content === content);
            const keep = matches.find(activeRecovery) || matches[0];
            if (keep) protectedKeys.add(keep.key);
        }
        return entries.filter(entry => !activeRecovery(entry) && !protectedKeys.has(entry.key)).reverse();
    }

    function removeHistory(entry) {
        try {
            if (localStorage.getItem(entry.key) !== entry.storedValue) return false;
            localStorage.removeItem(entry.key);
            retiredRecovery.delete(entry.key);
            return true;
        } catch {
            return false;
        }
    }

    function trimDraftHistory(key, value, retainContents) {
        const entries = recoveryEntries();
        try {
            let bytes = 0;
            for (let i = 0; i < localStorage.length; i++) {
                const storageKey = localStorage.key(i);
                bytes += 2 * (storageKey.length + localStorage.getItem(storageKey).length);
            }
            const previousValue = localStorage.getItem(key);
            bytes += 2 * (key.length + value.length) - (previousValue === null ? 0 : 2 * (key.length + previousValue.length));
            const histories = entries.filter(entry => !activeRecovery(entry) && entry.key !== key);
            let count = histories.length;
            let historyBytes = histories.reduce((sum, entry) => sum + entry.bytes, 0);
            if (key.startsWith(RECOVERY_PREFIX) && !activeRecovery({ key, ...JSON.parse(value) })) {
                count++;
                historyBytes += 2 * (key.length + value.length);
            }
            for (const entry of historyCandidates(entries, key, retainContents)) {
                if (count <= HISTORY_LIMIT && historyBytes <= HISTORY_BYTES && bytes <= STORAGE_TARGET_BYTES) break;
                if (removeHistory(entry)) {
                    count--;
                    historyBytes -= entry.bytes;
                    bytes -= entry.bytes;
                }
            }
        } catch { /* A real write below reports denied storage access. */ }
    }

    function writeDraftValue(key, value, retainContents = []) {
        trimDraftHistory(key, value, retainContents);
        // Quotas vary by browser and can also include unrelated origin data.
        // Reclaim one eligible history at a time, with a fixed retry bound.
        for (let attempt = 0; attempt <= HISTORY_LIMIT; attempt++) {
            try {
                localStorage.setItem(key, value);
                recordStorageResult('write', key, true);
                return true;
            } catch (error) {
                const candidate = quotaExceeded(error) && attempt < HISTORY_LIMIT && historyCandidates(recoveryEntries(), key, retainContents)[0];
                if (!candidate || !removeHistory(candidate)) break;
            }
        }
        recordStorageResult('write', key, false);
        return false;
    }

    function quotaExceeded(error) {
        return error?.name === 'QuotaExceededError' || error?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error?.code === 22 || error?.code === 1014;
    }

    function clearRecoveryFailures(key) {
        for (const failure of storageFailures) {
            if (failure.startsWith('write:' + RECOVERY_PREFIX)) storageFailures.delete(failure);
        }
        recordStorageResult('write', key, true);
    }

    function backupDraft(content, reason, working = false, retainContents = [], release = false) {
        const entries = recoveryEntries();
        // Reuse immutable history with identical Markdown. An active copy in a
        // different tab can change, so it cannot substitute for such a history.
        const duplicate = !working && entries.find(entry => !activeRecovery(entry) && entry.content === content);
        if (duplicate) {
            clearRecoveryFailures(duplicate.key);
            return true;
        }
        const key = working ? workingRecoveryKey : RECOVERY_PREFIX + Date.now() + ':' + draftWriter + ':' + recoverySequence++;
        const existing = working && entries.find(entry => entry.key === key);
        if (existing && existing.content === content && existing.active !== false && !release &&
            existing.liveness === draftLiveness && existing.leaseUntil > Date.now() + DRAFT_LEASE_MS - DRAFT_HEARTBEAT_MS) {
            hasWorkingCopy = true;
            clearRecoveryFailures(key);
            return true;
        }
        const now = Date.now();
        const success = writeDraftValue(key, JSON.stringify({
            content, reason, updatedAt: existing?.content === content ? existing.updatedAt : now,
            ...(working ? { active: !release, owner: draftWriter, liveness: draftLiveness,
                lastSeen: now, leaseUntil: now + DRAFT_LEASE_MS } : {}),
        }), retainContents);
        if (success) {
            if (working) hasWorkingCopy = !release;
            clearRecoveryFailures(key);
        }
        updateRecoveryButton();
        return success;
    }

    function markDraftEdited() {
        draftDirty = dom.markdown.value !== savedEditorContent;
        clearTimeout(draftCheckpointTimer);
        if (draftDirty) draftCheckpointTimer = setTimeout(() => backupDraft(dom.markdown.value, 'Unsaved edits', true), 500);
    }

    function checkpointWorkingCopy() {
        if (draftDirty || hasWorkingCopy) backupDraft(dom.markdown.value, 'This tab’s latest edits', true);
    }

    async function saveDraft(manual = false) {
        if (draftSaving || (!manual && (!draftAutosaveEnabled || !draftDirty))) return false;
        draftSaving = true;
        if (dom.saveContent) dom.saveContent.disabled = true;
        const save = async () => {
            await ownerReady;
            let content = dom.markdown.value;
            // A separate key per tab preserves local work even if storage lacks
            // Web Locks or a browser closes before the shared write completes.
            if (!backupDraft(content, 'Unsaved edits', true)) {
                // Crashed owners may be occupying the space needed for this
                // first checkpoint. Retire provable or expired owners, then
                // retry while keeping the editor and shared draft unchanged.
                await refreshRecoveryOwnership();
                content = dom.markdown.value;
                if (!backupDraft(content, 'Unsaved edits', true)) {
                    recordStorageResult('write', DRAFT_KEY, false);
                    return false;
                }
            }
            await refreshRecoveryOwnership();
            // The liveness probe is asynchronous; include edits made while it
            // ran before committing a version or clearing the dirty flag.
            if (content !== dom.markdown.value) {
                content = dom.markdown.value;
                if (!backupDraft(content, 'Unsaved edits', true)) return false;
            }
            let latest = safeStorage.getItem(DRAFT_KEY);
            let readFailed = storageFailures.has('read:' + DRAFT_KEY);
            if (readFailed && draftAutosaveEnabled) {
                // After an explicit successful Save, cooperating tabs can still
                // compare the complete version record if only the legacy key's
                // reads are denied. Startup never opts into this fallback.
                try {
                    const revision = JSON.parse(safeStorage.getItem(REVISION_KEY));
                    if (typeof revision?.content === 'string' && typeof revision.id === 'string') {
                        latest = revision.content;
                        readFailed = false;
                        recordStorageResult('read', DRAFT_KEY, true);
                    }
                } catch { /* Keep autosaving paused when neither copy is readable. */ }
            }
            const latestVersion = currentDraftVersion(latest);
            const conflict = !readFailed && latestVersion !== savedDraftVersion && latest !== content;
            if (conflict) {
                setDraftNotice('Another tab saved a newer draft. Your edits are preserved separately. Download .md, use Recover draft, or choose Save to resolve the conflict.');
                if (!manual || !window.confirm('Another tab saved a newer draft. Replace it with this tab’s document? Both documents will be kept in Recover draft.')) return false;
            }
            if (readFailed && !manual) return false;
            const retainContents = [content, latest];
            if (latest !== null && latest !== content && !backupDraft(latest, conflict ? 'Other tab before conflict resolution' : 'Previous saved draft', false, retainContents)) return false;
            const version = { id: draftWriter + ':' + Date.now() + ':' + recoverySequence++, content, updatedAt: Date.now() };
            const previousRevision = safeStorage.getItem(REVISION_KEY);
            if (!writeDraftValue(REVISION_KEY, JSON.stringify(version), retainContents)) return false;
            if (!writeDraftValue(DRAFT_KEY, content, retainContents)) {
                // The Markdown write is the commit point. A failed commit keeps
                // the shared document intact and restores its revision if this
                // operation still owns the metadata.
                if (safeStorage.getItem(REVISION_KEY) === JSON.stringify(version)) {
                    if (previousRevision === null) {
                        try { localStorage.removeItem(REVISION_KEY); } catch { /* A mismatched revision is ignored when reading. */ }
                    } else writeDraftValue(REVISION_KEY, previousRevision, retainContents);
                }
                return false;
            }
            savedDraftVersion = currentDraftVersion(content);
            savedEditorContent = content;
            draftDirty = false;
            draftAutosaveEnabled = true;
            clearTimeout(draftCheckpointTimer);
            recordStorageResult('read', DRAFT_KEY, true);
            setDraftNotice('');
            // Keep one copy owned by this tab. It protects simultaneous saves
            // even on browsers without Web Locks, without duplicating every save.
            updateRecoveryButton();
            return true;
        };
        try {
            // localStorage has no compare-and-swap. Serialize cooperating tabs
            // when supported; per-tab copies also protect the fallback path.
            if (!draftLocks) return await save();
            let started = false;
            try {
                return await draftLocks.request('m2s-draft-save', () => { started = true; return save(); });
            } catch (error) {
                if (started) throw error;
                return await save();
            }
        } finally {
            draftSaving = false;
            if (dom.saveContent) dom.saveContent.disabled = false;
        }
    }

    setInterval(() => { void saveDraft(); }, 10000);
    setInterval(() => { checkpointWorkingCopy(); void refreshRecoveryOwnership(); }, DRAFT_HEARTBEAT_MS);
    const resumeDraft = () => { checkpointWorkingCopy(); void refreshRecoveryOwnership(); };
    window.addEventListener('focus', resumeDraft);
    window.addEventListener('pageshow', resumeDraft);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) checkpointWorkingCopy();
        else resumeDraft();
    });
    window.addEventListener('beforeunload', event => {
        if (!draftDirty && !hasWorkingCopy) return;
        // Unload cannot reliably await Web Locks. Write only this tab's copy;
        // never overwrite the shared draft from a closing, potentially stale tab.
        if (!backupDraft(dom.markdown.value, draftDirty ? 'Unsaved edits from a closed tab' : 'Saved document from a closed tab', true)) {
            if (draftDirty) {
                event.preventDefault();
                event.returnValue = '';
            }
        }
    });
    window.addEventListener('pagehide', event => {
        if (!event.persisted && (draftDirty || hasWorkingCopy)) {
            backupDraft(dom.markdown.value, 'Draft from a closed tab', true, [], true);
        }
    });
    window.addEventListener('storage', event => {
        if (event.key === DRAFT_KEY || event.key === REVISION_KEY) {
            const latest = safeStorage.getItem(DRAFT_KEY);
            if (latest !== savedEditorContent && latest !== dom.markdown.value) {
                setDraftNotice('Another tab saved a different draft. This tab’s content is unchanged. Use Recover draft to open the saved version, or Download .md to keep this document.');
            }
        }
        updateRecoveryButton();
    });
    updateRecoveryButton();
    void refreshRecoveryOwnership();
    if (recoveryEntries().some(entry => entry.content !== dom.markdown.value)) {
        setDraftNotice('Recovery copies are available in Recover draft. Download .md to keep a copy outside this browser.');
    }

    function replaceEditorContent(content, reason) {
        // A file read may finish after export has disabled the visible
        // controls. Do not replace its document or approvals mid-capture.
        if (exportingPdf) {
            setDraftNotice('Wait for PDF export to finish, then import or replace the document again.');
            return false;
        }
        if (dom.markdown.value !== content) {
            if (!window.confirm('Replace the current document? A recovery copy will be kept in this browser.')) return false;
            if (!backupDraft(dom.markdown.value, reason)) {
                setDraftNotice('A recovery copy could not be saved. Download .md before replacing this document.');
                return false;
            }
        }
        approvedImageAddresses.clear();
        dom.markdown.value = content;
        markDraftEdited();
        compileAndRender(true);
        return true;
    }

    $('#importMarkdown')?.addEventListener('click', () => $('#importMarkdownFile')?.click());
    $('#importMarkdownFile')?.addEventListener('change', async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
            const content = await file.text();
            if (replaceEditorContent(content, 'Before Markdown import')) draftFileName = file.name.replace(/\.(?:md|markdown|txt)$/i, '') + '.md';
        } catch {
            setDraftNotice('The Markdown file could not be read. The current document is unchanged.');
        } finally {
            event.target.value = '';
        }
    });
    $('#downloadMarkdown')?.addEventListener('click', () => {
        const url = URL.createObjectURL(new Blob([dom.markdown.value], { type: 'text/markdown;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = draftFileName;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    $('#restoreDraft')?.addEventListener('click', () => {
        const entries = recoveryEntries();
        const latest = safeStorage.getItem(DRAFT_KEY);
        if (latest !== null) entries.unshift({ content: latest, reason: 'Current saved draft', updatedAt: Date.now() });
        if (!entries.length) return;
        const choices = entries.slice(0, 21);
        const description = choices.map((entry, i) => `${i + 1}. ${new Date(entry.updatedAt).toLocaleString()} — ${entry.reason}: ${entry.content.replace(/\s+/g, ' ').slice(0, 60) || '(empty document)'}`).join('\n');
        const answer = window.prompt('Choose a draft number to recover:\n\n' + description, '1');
        if (answer === null || !/^\d+$/.test(answer.trim())) return;
        const entry = choices[Number(answer.trim()) - 1];
        if (entry && replaceEditorContent(entry.content, 'Before draft recovery')) {
            setDraftNotice('Draft recovered into the editor. Choose Save to keep it as the current saved draft.');
        }
    });

    // Render initial
    compileAndRender();
    layoutStage();

    // Event listeners
    window.addEventListener('resize', layoutStage);
    if (window.ResizeObserver) new ResizeObserver(layoutStage).observe(dom.stageWrapper);
    document.addEventListener('fullscreenchange', layoutStage);

    dom.themeSelect.addEventListener('change', (e) => setTheme(e.target.value));
    dom.paginationMode.addEventListener('change', () => compileAndRender());
    dom.loadImages?.addEventListener('click', () => {
        // Include edits still waiting for the debounce, and approve a snapshot
        // of exact URLs. An image added later cannot inherit a blanket grant.
        compileAndRender();
        documentImageAddresses.forEach(address => approvedImageAddresses.add(address));
        compileAndRender();
    });
    dom.blockImages?.addEventListener('click', () => {
        approvedImageAddresses.clear();
        compileAndRender();
    });
    $('#loadSample').addEventListener('click', () => { replaceEditorContent(SAMPLE, 'Before loading sample'); });

    // 保存按钮功能
    if (dom.saveContent) {
        const originalText = dom.saveContent.textContent;
        let saveFeedbackTimer;
        dom.saveContent.addEventListener('click', async () => {
            clearTimeout(saveFeedbackTimer);
            dom.saveContent.textContent = originalText;
            dom.saveContent.style.opacity = '1';
            dom.saveContent.disabled = true;
            let saved;
            try {
                saved = await saveDraft(true);
            } finally {
                dom.saveContent.disabled = false;
            }
            if (!saved) return;
            // 视觉反馈：临时改变按钮文本
            dom.saveContent.textContent = 'Saved!';
            dom.saveContent.style.opacity = '0.7';
            saveFeedbackTimer = setTimeout(() => {
                dom.saveContent.textContent = originalText;
                dom.saveContent.style.opacity = '1';
            }, 1000);
        });
    }

    dom.fullscreenTop.addEventListener('click', toggleFullscreen);

    dom.prev.addEventListener('click', prevSlide);
    dom.next.addEventListener('click', nextSlide);

    // 输入框跳转功能
    if (dom.slideInput) {
        dom.slideInput.addEventListener('change', (e) => {
            if (!slides || slides.length === 0) {
                e.target.value = 0;
                return;
            }
            const targetSlide = parseInt(e.target.value);
            if (!isNaN(targetSlide) && targetSlide >= 1 && targetSlide <= slides.length) {
                gotoSlide(targetSlide - 1);
            } else {
                // 如果输入无效，恢复当前值
                e.target.value = index + 1;
            }
        });

        dom.slideInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.target.blur(); // 触发 change 事件
            }
        });
    }

    // 进度条点击跳转功能
    if (dom.progressbar) {
        dom.progressbar.addEventListener('click', (e) => {
            if (!slides || slides.length === 0) return;
            const rect = dom.progressbar.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const percentage = clickX / rect.width;
            const targetSlide = Math.max(1, Math.min(slides.length, Math.ceil(percentage * slides.length)));
            gotoSlide(targetSlide - 1);
        });
    }

    // 仅在舞台区域悬停时显示左右按钮
    if (dom.stageWrapper) {
        dom.stageWrapper.addEventListener('mouseenter', () => dom.preview.classList.add('nav-visible'));
    }
    dom.preview.addEventListener('mouseleave', () => dom.preview.classList.remove('nav-visible'));

    // dom.preview.addEventListener('dblclick', toggleFullscreen);
    // dom.preview.addEventListener('keydown', handleKey);
    document.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName || '').toLowerCase();
        if (['textarea', 'input', 'select', 'button'].includes(tag) || e.target?.isContentEditable) return; // don't hijack form controls
        handleKey(e);
    });

    // Debounced input handler
    let timer = null;
    dom.markdown.addEventListener('input', () => {
        markDraftEdited();
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
            timer = null;
            if (exportingPdf) return;
            // 重新编译幻灯片
            compileAndRender();
            // 根据当前光标位置重新对齐到对应基础幻灯片的最后一个渐进步骤
            gotoSlideByCaret();
        }, 180);
    });

    // A separator line belongs to the slide after it. Ranges are derived
    // from splitSlideSections(), so --- inside either fence style is not a
    // separator, and no separate parser is needed in caret/mouse navigation.
    function getBaseSlideIndexByLineNumber(lineNumber) {
        if (!slideLineRanges.length) return -1;
        for (let i = slideLineRanges.length - 1; i > 0; i--) {
            if (lineNumber >= slideLineRanges[i].start - 1) return i;
        }
        return 0;
    }

    // 根据鼠标位置跳转到对应幻灯片
    function getSlideIndexFromMousePosition(e) {
        if (!dom.markdown || slideLineRanges.length === 0) return -1;

        const textarea = dom.markdown;
        const rect = textarea.getBoundingClientRect();
        const mouseY = e.clientY - rect.top;

        // 计算鼠标所在的行号
        // 使用更可靠的方法：通过 textarea 的 selectionStart 来计算行号
        // 首先计算鼠标点击位置对应的字符位置
        const styles = window.getComputedStyle(textarea);
        const lineHeight = parseFloat(styles.lineHeight) || 20;
        const paddingTop = parseFloat(styles.paddingTop) || 0;
        const borderTop = parseFloat(styles.borderTopWidth) || 0;
        const scrollTop = textarea.scrollTop;

        // 获取文本内容
        const lines = dom.markdown.value.replace(/\r/g, '').split('\n');

        // 计算鼠标所在的行号（从 0 开始）
        // mouseY 是相对于 textarea 顶部的位置，加上 scrollTop 得到在文本中的位置
        const textY = mouseY + scrollTop - paddingTop - borderTop;
        // 使用 Math.round 而不是 Math.floor，使计算更准确
        let lineNumber = Math.max(0, Math.round(textY / lineHeight));

        // 确保行号不超过文本的实际行数
        lineNumber = Math.min(lineNumber, lines.length - 1);

        // 如果计算出的行号是空行，尝试向上查找最近的非空行
        // 这样可以避免点击在空行时匹配错误
        if (lines[lineNumber] && lines[lineNumber].trim() === '' && lineNumber > 0) {
            // 向上查找最近的非空行
            for (let i = lineNumber - 1; i >= 0; i--) {
                if (lines[i] && lines[i].trim() !== '') {
                    lineNumber = i;
                    break;
                }
            }
        }

        // 获取点击的行内容

        // Use the compiled, fence-aware boundaries instead of reparsing with
        // a legacy backtick toggle.
        const baseSlideIndex = getBaseSlideIndexByLineNumber(lineNumber);

        const range = slideLineRanges[baseSlideIndex];
        if (!range) return -1;


        if (range.progressiveStartIndex !== undefined && range.progressiveCount !== undefined) {
            return range.progressiveStartIndex + range.progressiveCount - 1;
        }
        return range.progressiveStartIndex !== undefined ? range.progressiveStartIndex : 0;
    }

    // 基于当前渐进式索引反推所属的基础幻灯片索引
    function getBaseSlideIndexBySlideIndex(slideIdx) {
        if (!slideLineRanges || !slideLineRanges.length) return -1;
        for (let i = 0; i < slideLineRanges.length; i++) {
            const r = slideLineRanges[i];
            if (r.progressiveStartIndex == null) continue;
            const start = r.progressiveStartIndex;
            const count = r.progressiveCount || 1;
            const end = start + count - 1;
            if (slideIdx >= start && slideIdx <= end) return i;
        }
        return -1;
    }

    // 基于光标位置跳转到对应幻灯片（仅在基础幻灯片发生变化时才跳转，避免同一页内“抖动”）
    function gotoSlideByCaret() {
        if (!dom.markdown || !slideLineRanges.length) return;
        const text = dom.markdown.value.replace(/\r/g, '');
        const caret = dom.markdown.selectionStart ?? 0;
        // 计算光标所在行号
        const before = text.slice(0, caret);
        const lineNumber = before.split('\n').length - 1;
        // The same fence-aware source ranges used by compileAndRender().
        const baseSlideIndex = getBaseSlideIndexByLineNumber(lineNumber);

        const range = slideLineRanges[baseSlideIndex];
        if (!range) return;

        // 目标：始终预览“当前基础幻灯片”的最后一个渐进步骤
        const targetSlideIndex = (range.progressiveStartIndex ?? 0) + (range.progressiveCount ? range.progressiveCount - 1 : 0);

        // 如果当前渐进页已经属于同一张基础幻灯片，且就是最后一个渐进步骤，则不做任何跳转
        const currentBase = getBaseSlideIndexBySlideIndex(index);
        if (currentBase === baseSlideIndex && index === targetSlideIndex) {
            return;
        }

        // 如果当前不在该基础幻灯片，或者在该基础幻灯片但处于较早的渐进步骤，则跳到最后一步
        if (targetSlideIndex !== index) {
            gotoSlide(targetSlideIndex);
        }
    }

    // 监听 textarea 的点击和“光标移动”类按键（上下/翻页/Home/End），用于同步当前 PPT 页
    dom.markdown.addEventListener('click', () => gotoSlideByCaret());
    dom.markdown.addEventListener('keyup', (e) => {
        const navKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];
        if (navKeys.includes(e.key)) {
            gotoSlideByCaret();
        }
    });
    // 不在每次输入字符/删除字符时自动跳转，避免编辑时误判导致“跳页”

    // 在 setTheme 函数中添加代码高亮主题切换
    function setTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        safeStorage.setItem('m2s-theme', theme);

        // 切换代码高亮主题
        const highlightLight = document.getElementById('highlightLightTheme');
        const highlightDark = document.getElementById('highlightDarkTheme');

        if (theme === 'dark') {
            if (highlightLight) highlightLight.disabled = true;
            if (highlightDark) highlightDark.disabled = false;
        } else {
            if (highlightLight) highlightLight.disabled = false;
            if (highlightDark) highlightDark.disabled = true;
        }
    }

    function handleKey(e) {
        const key = e.key;
        if (e.ctrlKey || e.metaKey || e.altKey ||
            (e.shiftKey && key !== 'f' && key !== 'F')) return;
        if (key === 'ArrowRight' || key === 'PageDown' || key === ' ') { e.preventDefault(); nextSlide(); }
        else if (key === 'ArrowLeft' || key === 'PageUp') { e.preventDefault(); prevSlide(); }
        else if (key === 'Home') { e.preventDefault(); gotoSlide(0); }
        else if (key === 'End') { e.preventDefault(); gotoSlide(slides.length - 1); }
        else if (key === 'f' || key === 'F') { e.preventDefault(); toggleFullscreen(); }
    }

    function toggleFullscreen() {
        const el = dom.preview;
        if (!document.fullscreenElement) {
            el.requestFullscreen && el.requestFullscreen();
        } else {
            document.exitFullscreen && document.exitFullscreen();
        }
    }

    function layoutStage() {
        const wrap = dom.preview.querySelector('.stage-wrapper');
        const rect = wrap.getBoundingClientRect();
        const scale = Math.min(rect.width / baseWidth, rect.height / baseHeight);
        dom.stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
    }

    function prevSlide() { gotoSlide(index - 1); }
    function nextSlide() { gotoSlide(index + 1); }
    function gotoSlide(i) {
        if (!slides.length) return;
        index = Math.max(0, Math.min(slides.length - 1, i));
        mountSlide(dom.currentSlide, slides[index]);
        renderKaTeX();
        updateHud();
    }

    function updateHud() {
        const currentSlide = slides.length ? index + 1 : 0;
        const totalSlides = slides.length;

        // 更新输入框和总数
        if (dom.slideInput) {
            dom.slideInput.value = currentSlide;
            dom.slideInput.max = totalSlides;
        }
        if (dom.slideTotal) {
            dom.slideTotal.textContent = totalSlides;
        }

        const pct = slides.length ? ((index + 1) / slides.length) * 100 : 0;
        dom.progressFill.style.width = pct.toFixed(2) + '%';
        // Update deck title from first H1, if present
        dom.deckTitle.textContent = slides[0]?.base.title || 'Presentation';
    }

    // 手动分页模式：根据 \pause 标记生成幻灯片
    // Each authored section owns one detached template. Progressive pages only
    // hold a reference to that template and a reveal index; DOM expansion happens
    // when a page is viewed or exported, never once per step while compiling.
    function generateProgressiveSlides(html) {
        const mode = dom.paginationMode ? dom.paginationMode.value : 'auto';
        const template = document.createElement('div');
        template.innerHTML = html;
        const base = {
            template,
            mode,
            title: template.querySelector('h1')?.textContent || 'Presentation',
            markers: [],
            stepCount: 1,
        };

        if (mode === 'manual') {
            base.markers = Array.from(template.querySelectorAll('.pause-marker[data-pause="true"]'));
            base.stepCount = base.markers.length + 1;
        } else {
            const hasTextOrImage = el => el.textContent.trim().length > 0 || !!el.querySelector('img');
            // querySelectorAll returns DOM order, including nested list steps.
            // A single pass replaces the old code-block insertion/sorting loops.
            const candidates = template.querySelectorAll(
                'h1,h2,h3,h4,h5,h6,p,li,tbody tr,.katex-display-wrapper,blockquote,.admonition,pre.code,.mermaid'
            );
            let step = 0;
            candidates.forEach(el => {
                // These containers own their complete contents as one step.
                if (el.parentElement.closest('.admonition,pre.code,.mermaid,.katex-display-wrapper')) return;
                if (/^H[1-6]$/.test(el.tagName) && el.closest('blockquote')) return;
                if (el.tagName === 'P' && el.closest('li,blockquote')) return;
                const hasContent = el.tagName === 'TR'
                    ? Array.from(el.querySelectorAll('td')).some(hasTextOrImage)
                    : hasTextOrImage(el);
                if (hasContent) el.dataset.progressiveIndex = String(step++);
            });
            base.stepCount = Math.max(1, step);
        }
        return Array.from({ length: base.stepCount }, (_, step) => ({ base, step }));
    }

    function mountSlide(root, page) {
        if (!page) {
            root.replaceChildren();
            return;
        }
        const { base, step } = page;
        if (base.mode === 'manual' && step < base.markers.length) {
            // A Range retains ancestor boundaries for pauses inside a list,
            // blockquote, or inline element without storing cumulative copies.
            const range = document.createRange();
            range.selectNodeContents(base.template);
            range.setEndBefore(base.markers[step]);
            root.replaceChildren(range.cloneContents());
        } else {
            const clone = base.template.cloneNode(true);
            // Moving nodes one at a time avoids the argument limit on large pages.
            root.replaceChildren();
            while (clone.firstChild) root.appendChild(clone.firstChild);
        }
        root.querySelectorAll('.pause-marker[data-pause="true"]').forEach(el => el.remove());
        root.querySelectorAll('[data-progressive-index]').forEach(el => {
            if (Number(el.dataset.progressiveIndex) > step) el.remove();
            else el.removeAttribute('data-progressive-index');
        });
        root.querySelectorAll('[data-blocked-image-src]').forEach(placeholder => {
            const address = placeholder.dataset.blockedImageSrc;
            if (!approvedImageAddresses.has(address)) return;
            const img = document.createElement('img');
            img.alt = placeholder.dataset.imageAlt;
            if (placeholder.hasAttribute('title')) img.title = placeholder.title;
            img.referrerPolicy = 'no-referrer';
            placeholder.replaceWith(img);
            img.src = address;
        });
    }

    function updateImagePrivacy() {
        const addresses = new Set();
        const seen = new Set();
        for (const { base } of slides) {
            if (seen.has(base)) continue;
            seen.add(base);
            base.template.querySelectorAll('[data-blocked-image-src]').forEach(node => {
                addresses.add(node.dataset.blockedImageSrc);
            });
        }
        documentImageAddresses = addresses;
        for (const address of approvedImageAddresses) {
            if (!addresses.has(address)) approvedImageAddresses.delete(address);
        }
        const blocked = addresses.size - approvedImageAddresses.size;
        const view = JSON.stringify([[...addresses], [...approvedImageAddresses]]);
        if (view === imagePrivacyView) return;
        imagePrivacyView = view;
        dom.imagePrivacyStatus.hidden = addresses.size === 0;
        dom.loadImages.hidden = blocked === 0;
        dom.blockImages.hidden = approvedImageAddresses.size === 0;
        dom.imagePrivacyMessage.textContent = blocked
            ? `${blocked} blocked image address${blocked === 1 ? '' : 'es'}. Loading images may contact external or local network hosts. Only load images from a document you trust.`
            : `${approvedImageAddresses.size} approved image address${approvedImageAddresses.size === 1 ? '' : 'es'}. New addresses still require approval.`;
        const list = document.createDocumentFragment();
        for (const address of addresses) {
            const item = document.createElement('li');
            item.textContent = address;
            list.appendChild(item);
        }
        dom.imageAddresses.replaceChildren(list);
    }

    function compileAndRender(forceFirst = false) {
        const text = dom.markdown.value ?? '';
        // Reuse unchanged section templates across edits and
        // export. Only retain the current document so the cache stays bounded.
        const previous = compileAndRender.cache || new Map();
        const next = new Map();
        const mode = dom.paginationMode ? dom.paginationMode.value : 'auto';
        const sections = compileAndRender.source === text
            ? compileAndRender.sections
            : splitSlideSections(text);
        compileAndRender.source = text;
        compileAndRender.sections = sections;
        slides = [];
        slideLineRanges = sections.map((section, slideIndex) => {
            const key = mode + '\0' + section.markdown;
            let pages = next.get(key) || previous.get(key);
            if (!pages) pages = generateProgressiveSlides(mdToHtml(section.markdown));
            next.set(key, pages);
            const progressiveStartIndex = slides.length;
            // Avoid spreading a user-sized array into a function call.
            for (const page of pages) slides.push(page);
            return {
                start: section.start,
                end: section.end,
                slideIndex,
                progressiveStartIndex,
                progressiveCount: pages.length,
            };
        });
        compileAndRender.cache = next;
        updateImagePrivacy();
        if (forceFirst) index = 0;
        if (index >= slides.length) index = Math.max(0, slides.length - 1);
        gotoSlide(index);
    }
    // Markdown's math tokens own formula boundaries. Never re-scan normal
    // text: escapes and entities may legitimately produce literal dollars.
    function renderMathTokens(root, { strict = false } = {}) {
        const nodes = root.querySelectorAll('.katex-display-wrapper, .math-inline, .math-display');
        let firstError = null;
        nodes.forEach(node => {
            const source = node.dataset.mathSource ?? node.textContent;
            node.dataset.mathSource = source;
            const display = source.startsWith('$$') || source.startsWith('\\[');
            const delimiterLength = source.startsWith('$') && !display ? 1 : 2;
            try {
                if (typeof katex === 'undefined' || typeof katex.render !== 'function')
                    throw new Error('KaTeX is unavailable. Reload the page to load the formula renderer.');
                // A previous preview/export pass may already have rendered
                // this node. Keep its original TeX for retries and clones.
                if (node.dataset.mathRendered !== 'true') {
                    katex.render(source.slice(delimiterLength, -delimiterLength), node, {
                        displayMode: display,
                        throwOnError: true,
                        trust: false,
                        maxExpand: 1000,
                        maxSize: 100
                    });
                    node.dataset.mathRendered = 'true';
                }
                node.classList.remove('math-error');
                node.removeAttribute('title');
                node.removeAttribute('role');
                node.removeAttribute('aria-label');
            } catch (error) {
                node.dataset.mathRendered = 'false';
                node.classList.add('math-error');
                node.textContent = source;
                node.title = 'Formula could not be rendered: ' + error.message;
                node.setAttribute('role', 'status');
                node.setAttribute('aria-label', node.title);
                firstError ||= new Error('Formula could not be rendered. ' + error.message);
            }
        });
        if (strict && firstError) throw firstError;
    }

    function renderKaTeX(root = dom.currentSlide, { strict = false } = {}) {
    // Wait for the scheduled DOM mutations, not a fixed number of milliseconds.
    return new Promise((resolve, reject) => {
        requestAnimationFrame(() => {
            try {
                renderMathTokens(root, { strict });
                if (typeof hljs !== 'undefined') {
                    root.querySelectorAll('pre.code code').forEach(block => {
                        if (!block.classList.contains('hljs')) hljs.highlightElement(block);
                    });
                }
                Promise.resolve(renderMermaid(root)).then(resolve, error => {
                    console.warn('Slide diagram rendering failed', error);
                    if (strict) reject(error);
                    else resolve();
                });
            } catch (error) {
                console.warn('Slide rendering failed', error);
                if (strict) reject(error);
                else resolve();
            }
        });
    });
}

    function splitSlideSections(markdown) {
        const source = (markdown || '').replace(/\r/g, '');
        const lines = source.split('\n');
        const { separators } = window.md2slidesMarkdown.getSlideSourceRanges(source);
        const sections = [];
        let start = 0;
        for (const line of separators) {
            sections.push({ markdown: lines.slice(start, line).join('\n'), start, end: line - 1 });
            start = line + 1;
        }
        sections.push({ markdown: lines.slice(start).join('\n'), start, end: lines.length - 1 });
        return sections;
    }

    // Markdown syntax parsing is owned by markdown-it; slide-specific rules
    // are provided by assets/js/markdown-renderer.js.
    function mdToHtml(md) {
        if (!md.trim()) return '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--muted);font-size:18px;">(Empty slide)</div>';
        return window.md2slidesMarkdown.render(md);
    }

    // Mermaid rendering is async; export must await all diagram callbacks.
    let mermaidScriptPromise = null;
    let mermaidRenderSequence = 0;
    const pendingMermaidRenders = new WeakMap();

    function loadMermaidLibrary() {
        const hasApi = () => typeof mermaid !== 'undefined' &&
            typeof mermaid.initialize === 'function' && typeof mermaid.render === 'function';
        if (hasApi()) return Promise.resolve();
        if (!mermaidScriptPromise) {
            const attempt = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                let settled = false;
                const finish = error => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timeout);
                    script.onload = script.onerror = null;
                    if (error) {
                        script.remove();
                        reject(error);
                    } else resolve();
                };
                const timeout = setTimeout(() => finish(new Error('Mermaid library load timed out')), 10000);
                script.src = 'assets/js/vendor/mermaid/mermaid.min.js';
                script.onload = () => finish(hasApi() ? null : new Error('Mermaid library API is unavailable'));
                script.onerror = () => finish(new Error('Mermaid library failed to load'));
                document.head.appendChild(script);
            });
            mermaidScriptPromise = attempt;
            // Clear only this failed attempt; a later user action can retry.
            attempt.catch(() => {
                if (mermaidScriptPromise === attempt) mermaidScriptPromise = null;
            });
        }
        return mermaidScriptPromise;
    }

    function renderMermaid(root = dom.currentSlide) {
        const existing = pendingMermaidRenders.get(root);
        if (existing && existing.nodes.some(node => root.contains(node))) {
            return existing.job;
        }
        if (existing) pendingMermaidRenders.delete(root);
        // The stage element is reused. Jobs belonging to replaced slide nodes
        // must not delay or reject rendering/export of the new content.
        const blocks = Array.from(root.querySelectorAll('.mermaid'));
        if (!blocks.length) return Promise.resolve();

        const entry = { nodes: [...blocks], job: null };
        const job = renderMermaidBlocks(blocks, entry.nodes);
        entry.job = job;
        pendingMermaidRenders.set(root, entry);
        const clear = () => {
            if (pendingMermaidRenders.get(root) === entry) pendingMermaidRenders.delete(root);
        };
        // Keep a failed result while its fallback nodes remain in this slide.
        // Otherwise the preview can consume the error before strict export sees it.
        job.then(clear, () => {});
        return job;
    }

    async function renderMermaidBlocks(blocks, renderNodes) {
    try {
        await loadMermaidLibrary();
    } catch (error) {
        blocks.forEach(el => {
            const code = (el.textContent || '').trim();
            el.classList.replace('mermaid', 'mermaid-render');
            el.innerHTML = `<pre class="code"><code>${escapeHtml(code)}</code></pre>`;
        });
        throw error;
    }
    const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'default';
    const config = {
        startOnLoad: false, theme, securityLevel: 'strict',
        suppressErrorRendering: true, htmlLabels: false,
        flowchart: { htmlLabels: false },
        fontFamily: 'Arial, sans-serif', maxTextSize: 50000, maxEdges: 500,
        // Diagram frontmatter/directives must not relax the host's security
        // settings or inject styles/fonts while Mermaid measures its SVG.
        secure: ['secure', 'securityLevel', 'startOnLoad', 'suppressErrorRendering',
            'maxTextSize', 'maxEdges', 'htmlLabels', 'flowchart', 'themeCSS',
            'themeVariables', 'fontFamily', 'fontSize']
    };
    mermaid.initialize(config);
    await Promise.all(blocks.map((el, blockIndex) => new Promise((resolve, reject) => {
        const code = (el.textContent || '').trim();
        const id = `mmd-export-${++mermaidRenderSequence}`;
        const container = document.createElement('div');
        container.className = 'mermaid-render';
        // Keep SVG painting (including fixed/absolute descendants) inside
        // the diagram's own box in previews and cloned PDF pages.
        container.style.contain = 'paint';
        container.style.position = 'relative';
        el.replaceWith(container);
        renderNodes[blockIndex] = container;
        let done = false;
        const finish = svg => {
            if (done) return;
            try {
                container.replaceChildren(sanitizeMermaidSvg(svg, id));
                done = true;
                clearTimeout(timeout);
                resolve();
            } catch (error) { fallback(error); }
        };
        const fallback = error => {
            if (done) return;
            done = true;
            clearTimeout(timeout);
            console.warn('Mermaid render failed', error);
            container.innerHTML = `<pre class="code"><code>${escapeHtml(code)}</code></pre>`;
            reject(error);
        };
        // A broken Mermaid callback must not stall PDF export indefinitely.
        const timeout = setTimeout(() => fallback(new Error('Mermaid render timed out')), 10000);
        try {
            // The shipped version uses the Promise API. Keep the callback
            // adapter for controlled test doubles and older embedded clients.
            const result = mermaid.md2slidesIsolatedRuntime ? renderMermaidIsolated(id, code, config) :
                mermaid.md2slidesPromiseApi ? mermaid.render(id, code) : mermaid.render(id, code, finish);
            if (typeof result === 'string') finish(result);
            else if (result && typeof result.then === 'function') result.then(value => {
                if (value?.svg) finish(value.svg);
            }, fallback);
        } catch (error) {
            fallback(error);
        }
    })));
}

    function secureRenderToken() {
        // getRandomValues is available on ordinary HTTP as well. UUID helpers
        // require a secure context; CSP nonces must still use secure randomness.
        if (typeof window.crypto?.getRandomValues !== 'function') {
            throw new Error('Secure random generation is unavailable. Use a browser with crypto.getRandomValues to render diagrams.');
        }
        const bytes = new Uint8Array(32);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    function renderMermaidIsolated(id, code, config) {
        return new Promise((resolve, reject) => {
            const frame = document.createElement('iframe');
            frame.setAttribute('sandbox', 'allow-scripts');
            frame.setAttribute('aria-hidden', 'true');
            frame.style.cssText = 'position:fixed;left:-99999px;top:0;width:1280px;height:720px;border:0;pointer-events:none';
            const token = secureRenderToken();
            const nonce = token;
            let settled = false;
            const finish = (error, value) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                window.removeEventListener('message', receive);
                frame.onload = null;
                frame.remove();
                if (error) reject(error); else resolve(value);
            };
            const receive = event => {
                if (event.source !== frame.contentWindow || event.data?.token !== token) return;
                if (event.data.error) finish(new Error(event.data.error));
                else if (typeof event.data.svg === 'string') finish(null, { svg: event.data.svg });
            };
            const timeout = setTimeout(() => finish(new Error('Isolated Mermaid render timed out')), 9000);
            window.addEventListener('message', receive);
            // Opaque origin + CSP protects the host while Mermaid temporarily
            // attaches CSS/SVG for measurement, before final SVG sanitization.
            // Diagram input is messaged as data, never interpolated into HTML.
            const source = new URL('assets/js/vendor/mermaid/mermaid.min.js', document.baseURI).href;
            const policy = "default-src 'none'; script-src 'nonce-" + nonce + "' " + source +
                "; style-src 'unsafe-inline'; img-src 'none'; connect-src 'none'; font-src 'none'; base-uri 'none'; form-action 'none'";
            frame.srcdoc = '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="' +
                escapeHtmlAttr(policy) + '"></head><body><script src="' + escapeHtmlAttr(source) + '"><\/script><script nonce="' + nonce + '">' +
                `window.addEventListener('message', async event => {
                    if (event.source !== parent) return;
                    const {token, id, code, config} = event.data;
                    try {
                        if (!globalThis.mermaid) throw new Error('Mermaid library unavailable in isolated renderer');
                        mermaid.initialize(config);
                        const result = await mermaid.render(id, code);
                        parent.postMessage({token, svg: result.svg}, '*');
                    } catch (error) { parent.postMessage({token, error: error.message}, '*'); }
                });` + '<\/script></body></html>';
            frame.onload = () => frame.contentWindow.postMessage({ token, id, code, config }, '*');
            document.body.appendChild(frame);
        });
    }

    function sanitizeMermaidSvg(markup, id) {
        const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
        const svg = parsed.documentElement;
        if (svg.localName !== 'svg' || svg.namespaceURI !== 'http://www.w3.org/2000/svg' || parsed.querySelector('parsererror'))
            throw new Error('Mermaid returned invalid SVG');
        svg.id = id;
        const scope = '#' + CSS.escape(id);
        const decodeCss = value => value.replace(/\\([0-9a-f]{1,6})\s?|\\([^\r\n])/gi,
            (_, hex, char) => hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char);
        const safeCssValue = value => {
            const decoded = decodeCss(value).replace(/\/\*[\s\S]*?\*\//g, '');
            // CSS variables and escaped url() names must follow the same rule:
            // only an SVG-local paint/marker reference may load a resource.
            return !/(?:url|image-set|src|attr)\s*\(/i.test(decoded) ||
                /^url\(\s*(["']?)#[\w.:-]+\1\s*\)$/i.test(decoded.trim());
        };
        const cleanDeclarations = style => {
            for (const property of Array.from(style)) {
                if (/^(?:position|z-index|inset(?:-.+)?|top|right|bottom|left)$/.test(property) ||
                    !safeCssValue(style.getPropertyValue(property))) style.removeProperty(property);
            }
        };
        const blocked = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'link',
            'image', 'animate', 'animatemotion', 'animatetransform', 'set']);
        for (const element of [svg, ...svg.querySelectorAll('*')]) {
            if (element.namespaceURI !== 'http://www.w3.org/2000/svg' || blocked.has(element.localName.toLowerCase())) {
                element.remove(); continue;
            }
            for (const attribute of Array.from(element.attributes)) {
                const name = attribute.localName.toLowerCase();
                if (name.startsWith('on') || name === 'src' ||
                    (name === 'href' && !attribute.value.startsWith('#')) ||
                    (name !== 'style' && !safeCssValue(attribute.value)))
                    element.removeAttributeNode(attribute);
            }
            if (element.hasAttribute('style')) cleanDeclarations(element.style);
        }
        for (const element of svg.querySelectorAll('style')) {
            // Parse CSS in a detached stylesheet; never attach unscoped input.
            // :is() keeps selector lists/complex pseudos intact, while :where()
            // constrains every selected subject to this SVG, including root.
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(element.textContent);
            const animations = new Map();
            const collectAnimations = rules => {
                for (const rule of rules) {
                    if (rule.type === CSSRule.KEYFRAMES_RULE) {
                        animations.set(rule.name, id + '-' + rule.name);
                        rule.name = animations.get(rule.name);
                    } else if (rule.cssRules) collectAnimations(rule.cssRules);
                }
            };
            collectAnimations(sheet.cssRules);
            const cleanRules = rules => Array.from(rules).map(rule => {
                if (rule.type === CSSRule.STYLE_RULE) {
                    const scoped = ':is(' + rule.selectorText + '):where(' + scope + ', ' + scope + ' *)';
                    const check = new CSSStyleSheet();
                    check.replaceSync(scoped + '{}');
                    if (check.cssRules.length !== 1 || check.cssRules[0].type !== CSSRule.STYLE_RULE) return '';
                    const expected = check.cssRules[0].selectorText;
                    rule.selectorText = expected;
                    // Invalid namespace/pseudo-element combinations may make
                    // the CSSOM setter silently keep the original selector.
                    if (rule.selectorText !== expected) return '';
                    cleanDeclarations(rule.style);
                    const names = rule.style.animationName;
                    if (names) rule.style.animationName = names.split(',').map(name =>
                        animations.get(name.trim()) || name.trim()).join(', ');
                    return rule.cssText;
                }
                if (rule.type === CSSRule.KEYFRAMES_RULE) {
                    Array.from(rule.cssRules).forEach(frame => cleanDeclarations(frame.style));
                    return rule.cssText;
                }
                if (rule.type === CSSRule.MEDIA_RULE || rule.type === CSSRule.SUPPORTS_RULE)
                    return rule.cssText.slice(0, rule.cssText.indexOf('{') + 1) + cleanRules(rule.cssRules) + '}';
                return ''; // Never accept @import, @font-face or document-wide rules.
            }).join('\n');
            element.textContent = cleanRules(sheet.cssRules);
        }
        return document.importNode(svg, true);
    }

    // 将 > [!TYPE] ... 转换为提示块占位符
    function escapeHtml(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function escapeHtmlAttr(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function sanitizeUrl(u) {
        try {
            if (!u) return '';
            // allow anchors and relative paths
            if (u.startsWith('#') || u.startsWith('/') || u.startsWith('./') || u.startsWith('../')) return u;
            const url = new URL(u, window.location.origin);
            return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : '';
        } catch { return ''; }
    }
    function sanitizeUrlForImg(u) {
        try {
            if (!u) return '';
            if (u.startsWith('/') || u.startsWith('./') || u.startsWith('../')) return u;
            // Do not embed SVG or arbitrary data URLs as images.
            if (/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(u)) return u;
            if (/^data:/i.test(u)) return '';
            const url = new URL(u, window.location.origin);
            return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
        } catch { return ''; }
    }
    function unescapeMdLink(s) {
        return s.replace(/\((?=.*\))/g, '%28').replace(/\)/g, '%29');
    }

    async function snapshotRasterImages(root, snapshots, timeoutMs = 12000) {
        const controller = new AbortController();
        const { signal } = controller;
        const images = Array.from(root.querySelectorAll('img')).map(async img => {
            const source = img.currentSrc || img.src;
            if (!snapshots.has(source)) {
                snapshots.set(source, (async () => {
                    try {
                        // Fetch every URL in CORS mode, including same-origin
                        // URLs that may redirect to another origin. Loading in
                        // an ordinary <img> only proves that it can be displayed.
                        const response = await fetch(source, {
                            mode: 'cors', credentials: 'same-origin', referrerPolicy: 'no-referrer', signal
                        });
                        if (!response.ok) throw new Error('HTTP ' + response.status);
                        const blob = await response.blob();
                        return await new Promise((resolve, reject) => {
                            const reader = new FileReader();
                            reader.onload = () => resolve(reader.result);
                            reader.onerror = () => reject(reader.error || new Error('Image data could not be read'));
                            reader.onabort = () => reject(new Error('Image read was aborted'));
                            signal.addEventListener('abort', () => reader.abort(), { once: true });
                            reader.readAsDataURL(blob);
                        });
                    } catch (error) {
                        throw new Error(`PDF image could not be read for image export: ${source}. Cross-origin images require CORS permission; use Print PDF or a local image. (${error.message})`);
                    }
                })());
            }
            // A data URL freezes the bytes checked above. html2canvas must not
            // make a second remote request which could fail or return new data.
            const snapshot = await snapshots.get(source);
            img.removeAttribute('srcset');
            img.removeAttribute('sizes');
            img.removeAttribute('crossorigin');
            img.src = snapshot;
        });
        let timeoutId;
        const timeout = new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error('PDF export timed out waiting for readable image data')), timeoutMs);
        });
        try {
            await Promise.race([Promise.all(images), timeout]);
        } finally {
            clearTimeout(timeoutId);
            controller.abort();
        }
    }

    // Reject on a failed or still-pending resource rather than exporting a partial PDF.
    function waitForExportAssets(root, timeoutMs = 12000) {
        const controller = new AbortController();
        const { signal } = controller;
        const images = Array.from(root.querySelectorAll('img')).map((img, index) => {
            const description = img.getAttribute('src') || `image #${index + 1}`;
            return new Promise((resolve, reject) => {
                const fail = reason => reject(new Error(`PDF image ${reason}: ${description}`));
                const loaded = () => {
                    if (!img.naturalWidth) {
                        fail('failed to load');
                        return;
                    }
                    if (typeof img.decode === 'function') {
                        img.decode().then(resolve, () => fail('failed to decode'));
                    } else {
                        resolve();
                    }
                };
                if (img.complete) {
                    loaded();
                } else {
                    img.addEventListener('load', loaded, { once: true, signal });
                    img.addEventListener('error', () => fail('failed to load'), { once: true, signal });
                    // An image may complete between the first check and listener setup.
                    if (img.complete) loaded();
                }
            });
        });
        // Without KaTeX CSS, hidden MathML appears beside the formula; failed
        // webfonts also settle document.fonts.ready without rejecting. Check
        // real KaTeX markup, leaving text-only slides independent of its assets.
        // Reading computed style triggers font selection before fonts.ready.
        const renderedMath = root.querySelector('.katex .katex-html')?.closest('.katex');
        const mathStylesReady = !renderedMath || /\bKaTeX_Main\b/.test(getComputedStyle(renderedMath).fontFamily);
        const fonts = (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
            if (!renderedMath) return;
            if (!mathStylesReady)
                throw new Error('PDF export requires the KaTeX stylesheet. Reload the page to load formula styles.');
            const failedFonts = document.fonts ? Array.from(document.fonts).filter(face =>
                /^["']?KaTeX_/.test(face.family) && face.status === 'error') : [];
            if (failedFonts.length)
                throw new Error('PDF export could not load KaTeX fonts. Reload the page before exporting formulas.');
        });
        let timeoutId;
        const timeout = new Promise((_, reject) => {
            timeoutId = setTimeout(
                () => reject(new Error(`PDF export timed out after ${timeoutMs}ms waiting for images or fonts`)),
                timeoutMs
            );
        });
        return Promise.race([Promise.all([fonts, ...images]), timeout]).finally(() => {
            clearTimeout(timeoutId);
            controller.abort();
        });
    }

    function waitForPrintToFinish() {
    return new Promise((resolve, reject) => {
        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            clearTimeout(timeout);
            window.removeEventListener('afterprint', finish);
            resolve();
        };
        // Some browsers don't dispatch afterprint. Cleanup eventually, but
        // never destroy the printable DOM immediately after window.print().
        const timeout = setTimeout(finish, 30000);
        window.addEventListener('afterprint', finish, { once: true });
        try {
            window.print();
        } catch (error) {
            clearTimeout(timeout);
            window.removeEventListener('afterprint', finish);
            reject(error);
        }
    });
}

    async function handleExport(type, btn) {
        if (exportingPdf) return; // 已在导出中，直接忽略
        exportingPdf = true;
        // Export compiles the current input itself. A pending editor callback
        // must not navigate the shared stage while export awaits its assets.
        window.clearTimeout(timer);
        timer = null;

        // 记录按钮状态并禁用，避免重复点击
        const originalText = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Exporting...';

        // 创建全屏遮罩层，禁用所有交互
        const overlay = document.createElement('div');
        overlay.id = 'export-overlay'; // 赋予 ID 以便被 @media print 隐藏
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.7);
            z-index: 99999;
            display: flex;
            align-items: center;
            justify-content: center;
            color: white;
            font-size: 24px;
            user-select: none;
            pointer-events: all;
        `;
        overlay.innerHTML = `
            <div style="text-align: center;">
                <div style="font-size: 32px; margin-bottom: 20px;">Preparing Document...</div>
                <div id="export-msg-sub" style="font-size: 16px; opacity: 0.8; margin-bottom: 10px;">Please wait...</div>
            </div>
        `;
        document.body.appendChild(overlay);

        const handlers = {
            mouse: null,
            keyboard: null,
            touch: null,
        };
        const previousInteractionStates = new Map();
        const lockElement = el => {
            if (!previousInteractionStates.has(el)) {
                previousInteractionStates.set(el, {
                    disabled: 'disabled' in el ? el.disabled : null,
                    pointerEvents: el.style.pointerEvents,
                    cursor: el.style.cursor,
                    marker: el.getAttribute('data-export-disabled')
                });
            }
            el.setAttribute('data-export-disabled', 'true');
            if ('disabled' in el) el.disabled = true;
            el.style.pointerEvents = 'none';
            el.style.cursor = 'not-allowed';
        };

        const disableInteractions = () => {
            // Preserve pre-existing disabled/pointer state (including task-list checkboxes).
            document.querySelectorAll('input, textarea, select, button, a, [onclick], [role="button"], .nav-btn, .control-btn, .control-input')
                .forEach(lockElement);

            // 禁用鼠标事件（点击、拖拽等）
            handlers.mouse = (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                return false;
            };
            document.addEventListener('click', handlers.mouse, true);
            document.addEventListener('mousedown', handlers.mouse, true);
            document.addEventListener('mouseup', handlers.mouse, true);
            document.addEventListener('dblclick', handlers.mouse, true);
            document.addEventListener('contextmenu', handlers.mouse, true);
            document.addEventListener('dragstart', handlers.mouse, true);

            // 禁用键盘事件
            handlers.keyboard = (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                return false;
            };
            document.addEventListener('keydown', handlers.keyboard, true);
            document.addEventListener('keyup', handlers.keyboard, true);
            document.addEventListener('keypress', handlers.keyboard, true);

            // 禁用触摸事件（移动设备）
            handlers.touch = (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                return false;
            };
            document.addEventListener('touchstart', handlers.touch, true);
            document.addEventListener('touchmove', handlers.touch, true);
            document.addEventListener('touchend', handlers.touch, true);

            // 禁用滚动
            document.body.style.overflow = 'hidden';
        };

        // 恢复所有交互元素
        const enableInteractions = () => {
            previousInteractionStates.forEach((state, el) => {
                if (state.marker === null) el.removeAttribute('data-export-disabled');
                else el.setAttribute('data-export-disabled', state.marker);
                if (state.disabled !== null) el.disabled = state.disabled;
                el.style.pointerEvents = state.pointerEvents;
                el.style.cursor = state.cursor;
            });
            previousInteractionStates.clear();

            // 移除鼠标事件监听
            if (handlers.mouse) {
                document.removeEventListener('click', handlers.mouse, true);
                document.removeEventListener('mousedown', handlers.mouse, true);
                document.removeEventListener('mouseup', handlers.mouse, true);
                document.removeEventListener('dblclick', handlers.mouse, true);
                document.removeEventListener('contextmenu', handlers.mouse, true);
                document.removeEventListener('dragstart', handlers.mouse, true);
                handlers.mouse = null;
            }

            // 移除键盘事件监听
            if (handlers.keyboard) {
                document.removeEventListener('keydown', handlers.keyboard, true);
                document.removeEventListener('keyup', handlers.keyboard, true);
                document.removeEventListener('keypress', handlers.keyboard, true);
                handlers.keyboard = null;
            }

            // 移除触摸事件监听
            if (handlers.touch) {
                document.removeEventListener('touchstart', handlers.touch, true);
                document.removeEventListener('touchmove', handlers.touch, true);
                document.removeEventListener('touchend', handlers.touch, true);
                handlers.touch = null;
            }

        };

        // Save overflow before disableInteractions() changes it to 'hidden'.
        const originalOverflow = document.body.style.overflow;
        disableInteractions();

        let activeRasterContainer = null;
        let printContainer = null;
        try {
            compileAndRender();
            if ([...documentImageAddresses].some(address => !approvedImageAddresses.has(address))) {
                throw new Error('Load or remove blocked images before exporting. Loading images may contact external or local network hosts.');
            }
            const realStage = document.getElementById("stage");
            const originalHTML = realStage.querySelector("#currentSlide").innerHTML;

            const STAGE_W = 1280;
            const STAGE_H = 720;

            const watermarkText = document.getElementById('watermarkInput')?.value || "";

            if (type === 'raster') {
                document.getElementById('export-msg-sub').textContent = "Rendering image PDF... This might take a while and produce a large file.";

                const { jsPDF } = window.jspdf;
                const LEFT_MARGIN = 56;
                const RIGHT_MARGIN = 56;
                const TOP_MARGIN = 48;
                const BOTTOM_MARGIN = 48;
                const PDF_W = STAGE_W + LEFT_MARGIN + RIGHT_MARGIN;
                const PDF_H = STAGE_H + TOP_MARGIN + BOTTOM_MARGIN;

                const pdf = new jsPDF({
                    orientation: 'landscape',
                    unit: 'px',
                    format: [PDF_W, PDF_H]
                });
                const imageSnapshots = new Map();

                for (let i = 0; i < slides.length; i++) {
                    mountSlide(dom.currentSlide, slides[i]);
                    await renderKaTeX(dom.currentSlide, { strict: true });
                    await waitForExportAssets(realStage.querySelector('#currentSlide'));

                    const cloneStage = realStage.cloneNode(true);
                    await snapshotRasterImages(cloneStage, imageSnapshots);

                    if (watermarkText) {
                        const wm = document.createElement("div");
                        wm.className = "export-watermark";
                        wm.textContent = watermarkText;
                        cloneStage.appendChild(wm);
                    }

                    cloneStage.style.transform = "none";
                    cloneStage.style.left = "0";
                    cloneStage.style.top = "0";
                    cloneStage.style.position = "relative";
                    cloneStage.style.width = STAGE_W + "px";
                    cloneStage.style.height = STAGE_H + "px";

                    const container = document.createElement("div");
                    container.style.position = "fixed";
                    container.style.left = "-99999px";
                    container.style.top = "0";
                    container.style.width = PDF_W + "px";
                    container.style.height = PDF_H + "px";
                    container.style.background = "white";
                    container.style.overflow = "hidden";
                    container.style.padding = `${TOP_MARGIN}px ${RIGHT_MARGIN}px ${BOTTOM_MARGIN}px ${LEFT_MARGIN}px`;

                    container.appendChild(cloneStage);
                    document.body.appendChild(container);
                    activeRasterContainer = container;
                    // Cloned images may start a fresh network request.
                    await waitForExportAssets(container);

                    const canvas = await html2canvas(container, {
                        useCORS: true,
                        backgroundColor: "#fff",
                        scale: 3
                    });

                    const imgData = canvas.toDataURL("image/jpeg", 0.98);
                    if (i > 0) pdf.addPage([PDF_W, PDF_H], "landscape");
                    pdf.addImage(imgData, "JPEG", 0, 0, PDF_W, PDF_H);

                    const containerRect = container.getBoundingClientRect();
                    const anchors = cloneStage.querySelectorAll('a[href]');
                    anchors.forEach(a => {
                        try {
                            const authoredHref = a.getAttribute('href');
                            if (!authoredHref || /^\s*#/.test(authoredHref)) return;
                            const target = new URL(authoredHref, a.baseURI);
                            if (!['http:', 'https:', 'mailto:'].includes(target.protocol)) return;
                            const img = a.querySelector('img');
                            let rect = img ? img.getBoundingClientRect() : a.getBoundingClientRect();
                            const pdfX = ((rect.left - containerRect.left) / containerRect.width) * PDF_W;
                            const pdfY = ((rect.top - containerRect.top) / containerRect.height) * PDF_H;
                            const pdfW = (rect.width / containerRect.width) * PDF_W;
                            const pdfH = (rect.height / containerRect.height) * PDF_H;
                            pdf.link(pdfX, pdfY, pdfW, pdfH, { url: target.href });
                        } catch (e) {
                            console.warn('add link failed', e);
                        }
                    });
                    container.remove();
                    activeRasterContainer = null;
                }

                realStage.querySelector("#currentSlide").innerHTML = originalHTML;
                pdf.save("slides.pdf");

            } else if (type === 'vector') {
                document.getElementById('export-msg-sub').textContent = "Preparing print window... Please manually select 'Save as PDF' from the dialog.";

                printContainer = document.createElement("div");
                printContainer.id = "print-container";
                document.body.appendChild(printContainer);

                for (let i = 0; i < slides.length; i++) {
                    mountSlide(dom.currentSlide, slides[i]);
                    await renderKaTeX(dom.currentSlide, { strict: true });
                    await waitForExportAssets(realStage.querySelector('#currentSlide'));

                    const cloneStage = realStage.cloneNode(true);

                    if (watermarkText) {
                        const wm = document.createElement("div");
                        wm.className = "export-watermark";
                        wm.textContent = watermarkText;
                        cloneStage.appendChild(wm);
                    }

                    // Chromium prints ignore pointer-events: none on links
                    cloneStage.querySelectorAll('a').forEach(a => {
                        a.style.pointerEvents = 'auto';
                        a.style.cursor = 'pointer';
                    });

                    cloneStage.style.transform = "none";
                    cloneStage.style.left = "0";
                    cloneStage.style.top = "0";
                    cloneStage.style.position = "relative";
                    cloneStage.style.width = STAGE_W + "px";
                    cloneStage.style.height = STAGE_H + "px";

                    const page = document.createElement("div");
                    page.className = "print-slide-page";

                    const innerWrapper = document.createElement("div");
                    innerWrapper.style.width = STAGE_W + "px";
                    innerWrapper.style.height = STAGE_H + "px";
                    innerWrapper.style.transform = "scale(1)";
                    innerWrapper.style.transformOrigin = "center center";

                    innerWrapper.appendChild(cloneStage);
                    page.appendChild(innerWrapper);
                    printContainer.appendChild(page);
                    // Wait for resources in the actual printable DOM as well.
                    await waitForExportAssets(page);
                }

                realStage.querySelector("#currentSlide").innerHTML = originalHTML;

                const oldTitle = document.title;
                try {
                    document.title = "slides";
                    await waitForPrintToFinish();
                } finally {
                    document.title = oldTitle;
                }
            }

        } catch (err) {
            console.error('导出 PDF 失败', err);
            const error = document.createElement('div');
            error.setAttribute('role', 'alert');
            error.textContent = 'PDF export failed: ' + (err?.message || String(err));
            error.style.cssText = 'position:fixed;bottom:24px;left:24px;z-index:100000;padding:12px 18px;border-radius:8px;background:#7f1d1d;color:white;max-width:80vw;';
            document.body.appendChild(error);
            setTimeout(() => error.remove(), 8000);
        } finally {
            activeRasterContainer?.remove();
            printContainer?.remove();
            try {
                compileAndRender();
            } finally {
                enableInteractions();
                document.body.style.overflow = originalOverflow;
            }
            if (overlay && overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
            btn.disabled = false;
            btn.textContent = originalText;
            exportingPdf = false;
        }
    }

    if (dom.exportBtnImg) {
        dom.exportBtnImg.addEventListener('click', () => handleExport('raster', dom.exportBtnImg));
    }
    if (dom.exportBtnPrint) {
        dom.exportBtnPrint.addEventListener('click', () => handleExport('vector', dom.exportBtnPrint));
    }

    // Watermark Modal logic
    const watermarkBtn = document.getElementById('watermarkBtn');
    const watermarkModal = document.getElementById('watermarkModal');
    const watermarkCancel = document.getElementById('watermarkCancel');
    const watermarkSave = document.getElementById('watermarkSave');
    const watermarkInput = document.getElementById('watermarkInput');

    // 页面加载时从 localStorage 恢复水印
    const savedWatermark = safeStorage.getItem('m2s-watermark');
    if (savedWatermark && watermarkInput) {
        watermarkInput.value = savedWatermark;
    }

    if (watermarkBtn && watermarkModal) {
        watermarkBtn.addEventListener('click', () => {
            watermarkModal.style.display = 'flex';
            watermarkInput.focus();
            watermarkInput.select();
        });
        watermarkCancel.addEventListener('click', () => {
            watermarkModal.style.display = 'none';
        });
        watermarkSave.addEventListener('click', () => {
            // 保存水印到 localStorage
            if (watermarkInput) {
                safeStorage.setItem('m2s-watermark', watermarkInput.value);
            }
            watermarkModal.style.display = 'none';
        });
        // Click outside to close
        watermarkModal.addEventListener('click', (e) => {
            if (e.target === watermarkModal) {
                watermarkModal.style.display = 'none';
            }
        });
        // ESC/Enter to close
        watermarkInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') watermarkModal.style.display = 'none';
            if (e.key === 'Enter') {
                safeStorage.setItem('m2s-watermark', watermarkInput.value);
                watermarkModal.style.display = 'none';
            }
        });
    }

})();
