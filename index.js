const MODULE_NAME = 'paipaigou';
const APP_URL = new URL('./app.html', import.meta.url).href;
const MANIFEST_URL = new URL('./manifest.json', import.meta.url).href;
const PENDING_IMPORT_KEY = 'paipaigou_pending_import';

const QUICK_TEMPLATES = [
    { id: 'twitter-feed', label: 'X' },
    { id: 'instagram', label: 'IG' },
    { id: 'weibo', label: '微博' },
    { id: 'threads-feed', label: 'Threads' },
    { id: 'ao3', label: 'AO3' },
    { id: 'notes', label: '备忘录' },
    { id: 'physical-book', label: '实体书' },
    { id: 'letterboxd', label: 'Letterboxd' },
    { id: 'threads-profile', label: '脆主页' },
    { id: 'custom', label: '自定义' }
];

let modalEl = null;
let iframeEl = null;
let iframeLoaded = false;
let floatBarEl = null;
let pendingSelection = { text: '', authorName: '' };
let collectedSegments = [];

function getExtSettings() {
    const { extensionSettings } = SillyTavern.getContext();
    if (!extensionSettings[MODULE_NAME]) {
        extensionSettings[MODULE_NAME] = { repoUrl: '' };
    }
    return extensionSettings[MODULE_NAME];
}

function ensureModal() {
    if (modalEl) return modalEl;

    modalEl = document.createElement('div');
    modalEl.id = 'paipaigou-st-modal';
    modalEl.className = 'paipaigou-hidden';
    modalEl.innerHTML = `
        <div id="paipaigou-st-dialog">
            <div id="paipaigou-st-topbar">
                <span>排排狗 (PaiPaiGou)</span>
                <div class="paipaigou-st-actions">
                    <button type="button" id="paipaigou-st-reload">刷新</button>
                    <button type="button" class="paipaigou-btn-close" id="paipaigou-st-close">关闭</button>
                </div>
            </div>
            <iframe id="paipaigou-st-iframe" allow="clipboard-read; clipboard-write"></iframe>
        </div>
    `;

    document.body.appendChild(modalEl);
    iframeEl = modalEl.querySelector('#paipaigou-st-iframe');
    iframeEl.addEventListener('load', () => {
        iframeLoaded = true;
    });

    modalEl.querySelector('#paipaigou-st-close').addEventListener('click', closeModal);
    modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) closeModal();
    });
    modalEl.querySelector('#paipaigou-st-reload').addEventListener('click', () => {
        if (iframeEl) {
            iframeLoaded = false;
            iframeEl.src = APP_URL;
        }
    });

    return modalEl;
}

function sendPayloadToApp(payload) {
    if (!payload) return;
    try {
        localStorage.setItem(PENDING_IMPORT_KEY, JSON.stringify(payload));
    } catch (e) {}

    if (iframeLoaded && iframeEl && iframeEl.contentWindow) {
        iframeEl.contentWindow.postMessage(
            { type: 'PAIPAIGOU_APPLY_TEMPLATE', ...payload },
            window.location.origin
        );
    }
}

function openModal(payload = null) {
    ensureModal();
    if (payload) {
        sendPayloadToApp(payload);
    }
    if (!iframeEl.getAttribute('src')) {
        iframeLoaded = false;
        iframeEl.src = APP_URL;
    }
    modalEl.classList.remove('paipaigou-hidden');
}

function closeModal() {
    if (modalEl) modalEl.classList.add('paipaigou-hidden');
}

function ensureFloatBar() {
    if (floatBarEl) return floatBarEl;

    floatBarEl = document.createElement('div');
    floatBarEl.id = 'paipaigou-float-bar';
    floatBarEl.className = 'paipaigou-hidden';
    floatBarEl.innerHTML = `
        <div class="paipaigou-float-head">
            <span class="paipaigou-float-preview" id="paipaigou-float-preview"></span>
            <div class="paipaigou-float-actions">
                <button type="button" class="paipaigou-collect-btn" id="paipaigou-collect-btn" title="先把这句攒起来，再去别处选下一句">+ 攒句</button>
                <button type="button" class="paipaigou-clear-btn" id="paipaigou-clear-collect-btn" style="display:none;">清空</button>
                <button type="button" class="paipaigou-float-close" id="paipaigou-float-close" title="关闭">✕</button>
            </div>
        </div>
        <div class="paipaigou-float-tmpls">
            ${QUICK_TEMPLATES.map(t => `<button type="button" class="paipaigou-float-tmpl-btn" data-tmpl="${t.id}">${t.label}</button>`).join('')}
        </div>
    `;

    document.body.appendChild(floatBarEl);

    floatBarEl.querySelector('#paipaigou-float-close').addEventListener('click', hideFloatBar);

    floatBarEl.querySelector('#paipaigou-collect-btn').addEventListener('click', () => {
        if (!pendingSelection.text) return;
        if (!collectedSegments.includes(pendingSelection.text)) {
            collectedSegments.push(pendingSelection.text);
        }
        window.getSelection()?.removeAllRanges();
        updateFloatBarUI();
        toastr.info(`已攒入第 ${collectedSegments.length} 段，可继续划选其他句子`);
    });

    floatBarEl.querySelector('#paipaigou-clear-collect-btn').addEventListener('click', () => {
        collectedSegments = [];
        updateFloatBarUI();
        if (!pendingSelection.text) hideFloatBar();
    });

    floatBarEl.querySelectorAll('.paipaigou-float-tmpl-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tmpl = btn.dataset.tmpl;
            let finalParts = [...collectedSegments];
            if (pendingSelection.text && !finalParts.includes(pendingSelection.text)) {
                finalParts.push(pendingSelection.text);
            }
            const finalText = finalParts.join('\n\n');
            const authorName = pendingSelection.authorName;

            collectedSegments = [];
            pendingSelection = { text: '', authorName: '' };
            hideFloatBar();

            openModal({
                text: finalText,
                authorName,
                tmpl
            });
        });
    });

    return floatBarEl;
}

function updateFloatBarUI() {
    if (!floatBarEl) return;
    const preview = floatBarEl.querySelector('#paipaigou-float-preview');
    const clearBtn = floatBarEl.querySelector('#paipaigou-clear-collect-btn');
    const collectBtn = floatBarEl.querySelector('#paipaigou-collect-btn');

    const count = collectedSegments.length;
    clearBtn.style.display = count > 0 ? 'inline-block' : 'none';
    collectBtn.textContent = count > 0 ? `+ 攒句 (已攒${count})` : '+ 攒句';

    const clean = (pendingSelection.text || '').replace(/\s+/g, ' ');
    if (count > 0 && clean) {
        preview.textContent = `已攒 ${count} 句 + 当前：${clean}`;
    } else if (count > 0) {
        preview.textContent = `已攒 ${count} 句，可直接选模板或继续划选`;
    } else {
        preview.textContent = `已选 (${pendingSelection.text.length}字)：${clean}`;
    }
}

function showFloatBar(text, authorName = '') {
    if (!text || !text.trim()) return;
    pendingSelection = { text: text.trim(), authorName };
    ensureFloatBar();
    updateFloatBarUI();
    floatBarEl.classList.remove('paipaigou-hidden');
}

function hideFloatBar() {
    if (floatBarEl) floatBarEl.classList.add('paipaigou-hidden');
}

function getMessageAuthorFromNode(node) {
    if (!node) return '';
    const el = node.nodeType === 1 ? node : node.parentElement;
    const mesEl = el?.closest?.('.mes');
    if (!mesEl) return '';
    const mesId = Number(mesEl.getAttribute('mesid'));
    const context = SillyTavern.getContext();
    return context?.chat?.[mesId]?.name || '';
}

function bindChatSelectionAndDoubleTap() {
    const chatEl = document.getElementById('chat');
    if (!chatEl || chatEl.dataset.paipaiBound) return;
    chatEl.dataset.paipaiBound = '1';

    let selTimer = null;
    const checkSelection = () => {
        clearTimeout(selTimer);
        selTimer = setTimeout(() => {
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed) return;
            const text = sel.toString().trim();
            if (!text) return;
            const anchorEl = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
            if (!anchorEl?.closest?.('#chat .mes_text')) return;
            const authorName = getMessageAuthorFromNode(anchorEl);
            showFloatBar(text, authorName);
        }, 120);
    };

    document.addEventListener('selectionchange', () => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
        checkSelection();
    });
    chatEl.addEventListener('mouseup', checkSelection);
    chatEl.addEventListener('touchend', checkSelection);

    const triggerParagraph = (targetEl) => {
        const mesTextEl = targetEl.closest('.mes_text');
        if (!mesTextEl) return;
        const blockEl = targetEl.closest('.mes_text p, .mes_text li, .mes_text blockquote');
        const text = (blockEl ? blockEl.innerText : mesTextEl.innerText || '').trim();
        if (!text) return;
        const authorName = getMessageAuthorFromNode(targetEl);
        showFloatBar(text, authorName);
    };

    chatEl.addEventListener('dblclick', (e) => {
        if (e.target.closest('.mes_text')) {
            triggerParagraph(e.target);
        }
    });

    let lastTap = 0;
    let lastTarget = null;
    chatEl.addEventListener('touchend', (e) => {
        if (!e.target.closest('.mes_text')) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) return;
        const now = Date.now();
        if (lastTarget === e.target && now - lastTap < 320 && now - lastTap > 0) {
            e.preventDefault();
            triggerParagraph(e.target);
            lastTap = 0;
            lastTarget = null;
        } else {
            lastTap = now;
            lastTarget = e.target;
        }
    });
}

function getExtensionNameForApi() {
    // 从 import.meta.url 推导扩展路径名，例如 third-party/paipaigou-st-extension 或 paipaigou
    const urlPath = new URL('./', import.meta.url).pathname;
    const marker = '/scripts/extensions/';
    const idx = urlPath.indexOf(marker);
    if (idx !== -1) {
        return urlPath.slice(idx + marker.length).replace(/\/$/, '');
    }
    return MODULE_NAME;
}

function parseGithubRawManifestUrl(repoUrl) {
    const clean = (repoUrl || '').trim().replace(/\.git$/, '').replace(/\/$/, '');
    const m = clean.match(/github\.com\/([^/]+)\/([^/]+)/i);
    if (!m) return null;
    return [
        `https://raw.githubusercontent.com/${m[1]}/${m[2]}/main/manifest.json`,
        `https://raw.githubusercontent.com/${m[1]}/${m[2]}/master/manifest.json`
    ];
}

async function checkAndPromptUpdate(statusEl, updateNowBtn) {
    const settings = getExtSettings();
    let localVer = '1.4.0';
    try {
        const localRes = await fetch(MANIFEST_URL, { cache: 'no-store' });
        const localJson = await localRes.json();
        localVer = localJson.version || localVer;
    } catch (e) {}

    const rawUrls = parseGithubRawManifestUrl(settings.repoUrl);
    if (!rawUrls) {
        statusEl.textContent = `当前 v${localVer}（填入 GitHub 仓库链接后可一键检查更新）`;
        return;
    }

    statusEl.textContent = '正在检查 GitHub 更新...';
    let remoteJson = null;
    for (const u of rawUrls) {
        try {
            const res = await fetch(`${u}?t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                remoteJson = await res.json();
                break;
            }
        } catch (e) {}
    }

    if (!remoteJson || !remoteJson.version) {
        statusEl.textContent = `当前 v${localVer} · 检查失败，请确认仓库公开且链接正确`;
        return;
    }

    if (remoteJson.version !== localVer) {
        statusEl.textContent = `发现新版本 v${remoteJson.version}（当前 v${localVer}）`;
        updateNowBtn.style.display = 'inline-block';
    } else {
        statusEl.textContent = `已是最新版本 v${localVer}`;
        updateNowBtn.style.display = 'none';
    }
}

async function performExtensionUpdate(statusEl) {
    const context = SillyTavern.getContext();
    const extName = getExtensionNameForApi();
    statusEl.textContent = '正在拉取更新...';
    try {
        const res = await fetch('/api/extensions/update', {
            method: 'POST',
            headers: context.getRequestHeaders(),
            body: JSON.stringify({ extensionName: extName, global: extName.startsWith('third-party/') })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '更新失败');
        toastr.success('排排狗已更新，正在刷新页面...');
        setTimeout(() => location.reload(), 800);
    } catch (err) {
        statusEl.textContent = '自动更新未成功，请点击「管理扩展」里的 Update';
        toastr.warning('自动更新接口不可用，请到扩展管理里点 Update');
    }
}

function mountSettingsPanel() {
    if (document.getElementById('paipaigou-st-settings')) return;
    const container = document.getElementById('extensions_settings2');
    if (!container) return;

    const settings = getExtSettings();
    const wrapper = document.createElement('div');
    wrapper.id = 'paipaigou-st-settings';
    wrapper.className = 'inline-drawer';
    wrapper.innerHTML = `
        <div class="inline-drawer-toggle inline-drawer-header">
            <b>排排狗 (PaiPaiGou)</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <div style="display: flex; flex-direction: column; gap: 8px; padding: 6px 0;">
                <button type="button" id="paipaigou-open-btn" class="menu_button">打开排排狗工作台</button>
                <div style="display: flex; gap: 6px; align-items: center;">
                    <input type="text" id="paipaigou-repo-url" class="text_pole" placeholder="粘贴你的 GitHub 仓库链接以检查更新" value="${(settings.repoUrl || '').replace(/"/g, '&quot;')}" style="flex:1; font-size:12px;" />
                    <button type="button" id="paipaigou-check-update-btn" class="menu_button" style="width:auto; white-space:nowrap;">检查更新</button>
                    <button type="button" id="paipaigou-do-update-btn" class="menu_button" style="width:auto; white-space:nowrap; display:none;">立即更新</button>
                </div>
                <div id="paipaigou-update-status" style="font-size: 11px; opacity: 0.75;">当前版本 v1.4.0</div>
            </div>
        </div>
    `;

    container.appendChild(wrapper);

    const repoInp = wrapper.querySelector('#paipaigou-repo-url');
    const statusEl = wrapper.querySelector('#paipaigou-update-status');
    const checkBtn = wrapper.querySelector('#paipaigou-check-update-btn');
    const updateNowBtn = wrapper.querySelector('#paipaigou-do-update-btn');

    wrapper.querySelector('#paipaigou-open-btn').addEventListener('click', () => openModal());
    repoInp.addEventListener('change', () => {
        const s = getExtSettings();
        s.repoUrl = repoInp.value.trim();
        SillyTavern.getContext().saveSettingsDebounced();
    });
    checkBtn.addEventListener('click', () => {
        const s = getExtSettings();
        s.repoUrl = repoInp.value.trim();
        SillyTavern.getContext().saveSettingsDebounced();
        checkAndPromptUpdate(statusEl, updateNowBtn);
    });
    updateNowBtn.addEventListener('click', () => performExtensionUpdate(statusEl));
}

function mountExtensionsMenuButton() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu || document.getElementById('paipaigou-wand-btn')) return;

    const item = document.createElement('div');
    item.id = 'paipaigou-wand-btn';
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.tabIndex = 0;
    item.innerHTML = `
        <div class="fa-solid fa-paw extensionsMenuExtensionButton"></div>
        <span>排排狗</span>
    `;
    item.addEventListener('click', () => {
        const sel = window.getSelection();
        const text = sel ? sel.toString().trim() : '';
        if (text) {
            const anchorEl = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
            showFloatBar(text, getMessageAuthorFromNode(anchorEl));
        } else {
            openModal();
        }
    });
    menu.appendChild(item);
}

function registerSlashCommand() {
    const context = SillyTavern.getContext();
    if (!context?.SlashCommandParser || !context?.SlashCommand) return;

    context.SlashCommandParser.addCommandObject(
        context.SlashCommand.fromProps({
            name: 'paipaigou',
            callback: () => {
                openModal();
                return '';
            },
            helpString: '打开排排狗 (PaiPaiGou) 工作台',
        })
    );
}

jQuery(async () => {
    const context = SillyTavern.getContext();
    context.eventSource.on(context.event_types.APP_READY, () => {
        mountSettingsPanel();
        mountExtensionsMenuButton();
        registerSlashCommand();
        bindChatSelectionAndDoubleTap();
    });
});
