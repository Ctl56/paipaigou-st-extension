const APP_URL = new URL('./app.html', import.meta.url).href;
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
    // 1. 写入同源 localStorage，确保首次加载完 onload 也能 100% 读取并填入
    try {
        localStorage.setItem(PENDING_IMPORT_KEY, JSON.stringify(payload));
    } catch (e) {}

    // 2. 如果 iframe 已经加载完成，立刻发 postMessage 实时填入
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
            <button type="button" class="paipaigou-float-close" id="paipaigou-float-close" title="关闭">✕</button>
        </div>
        <div class="paipaigou-float-tmpls">
            ${QUICK_TEMPLATES.map(t => `<button type="button" class="paipaigou-float-tmpl-btn" data-tmpl="${t.id}">${t.label}</button>`).join('')}
        </div>
    `;

    document.body.appendChild(floatBarEl);

    floatBarEl.querySelector('#paipaigou-float-close').addEventListener('click', hideFloatBar);
    floatBarEl.querySelectorAll('.paipaigou-float-tmpl-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tmpl = btn.dataset.tmpl;
            const payload = {
                text: pendingSelection.text,
                authorName: pendingSelection.authorName,
                tmpl
            };
            hideFloatBar();
            openModal(payload);
        });
    });

    return floatBarEl;
}

function showFloatBar(text, authorName = '') {
    if (!text || !text.trim()) return;
    pendingSelection = { text: text.trim(), authorName };
    ensureFloatBar();
    const preview = floatBarEl.querySelector('#paipaigou-float-preview');
    const clean = pendingSelection.text.replace(/\s+/g, ' ');
    preview.textContent = `已选 (${pendingSelection.text.length}字)：${clean}`;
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

    // 1. 长按/鼠标划选聊天里的任意句子时，直接弹出模板快捷条
    document.addEventListener('selectionchange', () => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
        checkSelection();
    });
    chatEl.addEventListener('mouseup', checkSelection);
    chatEl.addEventListener('touchend', checkSelection);

    // 2. 双击聊天里的某一段，直接弹出模板快捷条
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

function mountSettingsPanel() {
    if (document.getElementById('paipaigou-st-settings')) return;
    const container = document.getElementById('extensions_settings2');
    if (!container) return;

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
            </div>
        </div>
    `;

    container.appendChild(wrapper);
    wrapper.querySelector('#paipaigou-open-btn').addEventListener('click', () => openModal());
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
