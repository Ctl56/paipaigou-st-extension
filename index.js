const MODULE_NAME = 'paipaigou';
const APP_URL = new URL('./app.html', import.meta.url).href;

const BUILTIN_TEMPLATES = [
    { id: 'twitter-feed', label: 'X' },
    { id: 'instagram', label: 'IG' },
    { id: 'ao3', label: 'AO3' },
    { id: 'threads-feed', label: 'Threads' },
    { id: 'letterboxd', label: 'Letterboxd' },
    { id: 'weibo', label: '微博' },
    { id: 'threads-profile', label: '脆主页' },
    { id: 'notes', label: '备忘录' },
    { id: 'physical-book', label: '实体书' },
    { id: 'custom', label: '自定义' }
];

let modalEl = null;
let iframeEl = null;
let pickerEl = null;
let selectedTmpl = 'twitter-feed';
let currentAuthorName = '';
let currentSentences = [];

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
                    <button type="button" id="paipaigou-st-open-picker">选句 / 换模板</button>
                    <button type="button" id="paipaigou-st-reload">刷新</button>
                    <button type="button" class="paipaigou-btn-close" id="paipaigou-st-close">关闭</button>
                </div>
            </div>
            <iframe id="paipaigou-st-iframe" src="" allow="clipboard-read; clipboard-write"></iframe>
        </div>
    `;

    document.body.appendChild(modalEl);
    iframeEl = modalEl.querySelector('#paipaigou-st-iframe');

    modalEl.querySelector('#paipaigou-st-close').addEventListener('click', closeModal);
    modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) closeModal();
    });
    modalEl.querySelector('#paipaigou-st-reload').addEventListener('click', () => {
        if (iframeEl) iframeEl.src = APP_URL;
    });
    modalEl.querySelector('#paipaigou-st-open-picker').addEventListener('click', () => {
        openPickerModal();
    });

    return modalEl;
}

function sendPayloadToApp(payload) {
    if (!iframeEl || !iframeEl.contentWindow) return;
    iframeEl.contentWindow.postMessage(
        { type: 'PAIPAIGOU_APPLY_TEMPLATE', ...payload },
        window.location.origin
    );
}

function openModal(payload = null) {
    ensureModal();
    if (!iframeEl.src) {
        iframeEl.src = APP_URL;
        if (payload) {
            iframeEl.addEventListener('load', () => {
                sendPayloadToApp(payload);
            }, { once: true });
        }
    } else if (payload) {
        sendPayloadToApp(payload);
    }
    modalEl.classList.remove('paipaigou-hidden');
}

function closeModal() {
    if (modalEl) modalEl.classList.add('paipaigou-hidden');
}

function getSelectedBrowserText() {
    const sel = window.getSelection();
    return sel ? sel.toString().trim() : '';
}

function getChatMessagesList() {
    const context = SillyTavern.getContext();
    const chat = context?.chat || [];
    const list = [];
    for (let i = chat.length - 1; i >= 0; i--) {
        const msg = chat[i];
        if (msg && !msg.is_system && typeof msg.mes === 'string' && msg.mes.trim()) {
            list.push({
                index: i,
                name: msg.name || (msg.is_user ? '我' : '角色'),
                isUser: !!msg.is_user,
                mes: msg.mes
            });
        }
    }
    return list;
}

function splitIntoSentences(text) {
    if (!text) return [];
    const lines = text.split(/\r?\n+/).map(s => s.trim()).filter(Boolean);
    const result = [];
    for (const line of lines) {
        // 按中英文句末标点拆句，保留标点符号
        const parts = line.match(/[^。！？!?]+[。！？!?]*["”’」』）)]*/g);
        if (parts && parts.length > 0) {
            parts.forEach(p => {
                const trimmed = p.trim();
                if (trimmed) result.push(trimmed);
            });
        } else {
            result.push(line);
        }
    }
    return result;
}

function getCustomPresetsFromStorage() {
    try {
        return JSON.parse(localStorage.getItem('snapshot_custom_presets') || '{}');
    } catch {
        return {};
    }
}

function renderSentenceList(sentences, autoCheckAll = true) {
    currentSentences = sentences;
    const listEl = pickerEl.querySelector('#paipaigou-sentence-list');
    const textAreaEl = pickerEl.querySelector('#paipaigou-picked-text');

    if (!sentences || sentences.length === 0) {
        listEl.innerHTML = '<div style="text-align:center;color:#94a3b8;font-size:12px;padding:12px;">暂无可拆分的句子</div>';
        textAreaEl.value = '';
        return;
    }

    listEl.innerHTML = sentences.map((s, idx) => {
        const safe = s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `
            <label class="paipaigou-sent-item">
                <input type="checkbox" class="paipaigou-sent-check" data-idx="${idx}" ${autoCheckAll ? 'checked' : ''} />
                <span>${safe}</span>
            </label>
        `;
    }).join('');

    const syncText = () => {
        const checked = Array.from(listEl.querySelectorAll('.paipaigou-sent-check:checked'));
        const joined = checked.map(cb => currentSentences[Number(cb.dataset.idx)]).filter(Boolean).join('\n');
        textAreaEl.value = joined;
    };

    listEl.querySelectorAll('.paipaigou-sent-check').forEach(cb => {
        cb.addEventListener('change', syncText);
    });

    syncText();
}

function ensurePickerModal() {
    if (pickerEl) return pickerEl;

    pickerEl = document.createElement('div');
    pickerEl.id = 'paipaigou-picker-modal';
    pickerEl.className = 'paipaigou-hidden';
    pickerEl.innerHTML = `
        <div id="paipaigou-picker-dialog">
            <div class="paipaigou-picker-header">
                <span>选句排版 · 直接应用模板</span>
                <button type="button" id="paipaigou-picker-close">关闭</button>
            </div>
            <div class="paipaigou-picker-body">
                <div>
                    <div class="paipaigou-section-label">
                        <span>1. 选择消息来源（也可直接在聊天里双击某一段）</span>
                    </div>
                    <select id="paipaigou-msg-select"></select>
                    <div class="paipaigou-section-label" style="margin-top:4px;">
                        <span>勾选想要的句子（支持单选或多选）</span>
                        <div class="paipaigou-mini-actions">
                            <button type="button" id="paipaigou-sent-all">全选</button>
                            <button type="button" id="paipaigou-sent-none">清空</button>
                        </div>
                    </div>
                    <div id="paipaigou-sentence-list"></div>
                </div>
                <div>
                    <div class="paipaigou-section-label">
                        <span>2. 待导入内容（可微调）</span>
                    </div>
                    <textarea id="paipaigou-picked-text" placeholder="勾选上方句子，或直接粘贴/编辑想要的片段..."></textarea>
                </div>
                <div>
                    <div class="paipaigou-section-label">
                        <span>3. 直接选择要应用的模板</span>
                    </div>
                    <div class="paipaigou-tmpl-grid" id="paipaigou-tmpl-grid"></div>
                    <div id="paipaigou-custom-preset-wrap" style="margin-top:8px; display:none;">
                        <select id="paipaigou-custom-preset-select"></select>
                    </div>
                </div>
            </div>
            <div class="paipaigou-picker-footer">
                <label style="display:flex; align-items:center; gap:6px; font-size:12px; color:#475569; cursor:pointer;">
                    <input type="checkbox" id="paipaigou-sync-author" checked />
                    同步发送者名字
                </label>
                <button type="button" id="paipaigou-apply-go" class="paipaigou-btn-primary">应用模板并打开</button>
            </div>
        </div>
    `;

    document.body.appendChild(pickerEl);

    pickerEl.querySelector('#paipaigou-picker-close').addEventListener('click', () => {
        pickerEl.classList.add('paipaigou-hidden');
    });
    pickerEl.addEventListener('click', (e) => {
        if (e.target === pickerEl) pickerEl.classList.add('paipaigou-hidden');
    });

    pickerEl.querySelector('#paipaigou-sent-all').addEventListener('click', () => {
        pickerEl.querySelectorAll('.paipaigou-sent-check').forEach(cb => { cb.checked = true; });
        pickerEl.querySelector('.paipaigou-sent-check')?.dispatchEvent(new Event('change'));
    });
    pickerEl.querySelector('#paipaigou-sent-none').addEventListener('click', () => {
        pickerEl.querySelectorAll('.paipaigou-sent-check').forEach(cb => { cb.checked = false; });
        pickerEl.querySelector('#paipaigou-picked-text').value = '';
    });

    const tmplGrid = pickerEl.querySelector('#paipaigou-tmpl-grid');
    const customWrap = pickerEl.querySelector('#paipaigou-custom-preset-wrap');
    tmplGrid.innerHTML = BUILTIN_TEMPLATES.map(t => `
        <button type="button" class="paipaigou-tmpl-chip ${t.id === selectedTmpl ? 'active' : ''}" data-tmpl="${t.id}">${t.label}</button>
    `).join('');

    tmplGrid.querySelectorAll('.paipaigou-tmpl-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            selectedTmpl = btn.dataset.tmpl;
            tmplGrid.querySelectorAll('.paipaigou-tmpl-chip').forEach(b => b.classList.toggle('active', b === btn));
            customWrap.style.display = selectedTmpl === 'custom' ? 'block' : 'none';
        });
    });

    pickerEl.querySelector('#paipaigou-apply-go').addEventListener('click', () => {
        const text = pickerEl.querySelector('#paipaigou-picked-text').value;
        if (!text.trim()) {
            toastr.warning('请先勾选至少一句或输入内容');
            return;
        }
        const syncAuthor = pickerEl.querySelector('#paipaigou-sync-author').checked;
        const customPresetName = selectedTmpl === 'custom'
            ? (pickerEl.querySelector('#paipaigou-custom-preset-select').value || '')
            : '';

        pickerEl.classList.add('paipaigou-hidden');
        openModal({
            text,
            tmpl: selectedTmpl,
            customPresetName,
            authorName: syncAuthor ? currentAuthorName : ''
        });
    });

    return pickerEl;
}

function openPickerModal(options = {}) {
    ensurePickerModal();

    const { customText = '', authorName = '', mesIndex = null } = options;
    const browserSelected = customText || getSelectedBrowserText();
    const msgs = getChatMessagesList();
    const msgSelect = pickerEl.querySelector('#paipaigou-msg-select');

    let msgOptionsHtml = '';
    if (browserSelected) {
        msgOptionsHtml += `<option value="__custom__">当前双击 / 划选的片段</option>`;
    }
    msgOptionsHtml += msgs.map(m => {
        const snippet = m.mes.replace(/\s+/g, ' ').slice(0, 24);
        return `<option value="${m.index}">#${m.index + 1} ${m.name}：${snippet}...</option>`;
    }).join('');

    if (!msgOptionsHtml) {
        msgOptionsHtml = '<option value="">当前聊天暂无消息</option>';
    }
    msgSelect.innerHTML = msgOptionsHtml;

    if (browserSelected) {
        msgSelect.value = '__custom__';
        currentAuthorName = authorName || (msgs[0]?.name || '');
        renderSentenceList(splitIntoSentences(browserSelected), true);
    } else if (mesIndex !== null && msgs.some(m => m.index === mesIndex)) {
        msgSelect.value = String(mesIndex);
        const found = msgs.find(m => m.index === mesIndex);
        currentAuthorName = found.name;
        renderSentenceList(splitIntoSentences(found.mes), false);
    } else if (msgs.length > 0) {
        msgSelect.value = String(msgs[0].index);
        currentAuthorName = msgs[0].name;
        renderSentenceList(splitIntoSentences(msgs[0].mes), false);
    } else {
        currentAuthorName = '';
        renderSentenceList([], false);
    }

    msgSelect.onchange = () => {
        const val = msgSelect.value;
        if (val === '__custom__') {
            currentAuthorName = authorName || (msgs[0]?.name || '');
            renderSentenceList(splitIntoSentences(browserSelected), true);
        } else {
            const found = msgs.find(m => m.index === Number(val));
            if (found) {
                currentAuthorName = found.name;
                renderSentenceList(splitIntoSentences(found.mes), false);
            }
        }
    };

    const presets = getCustomPresetsFromStorage();
    const presetSelect = pickerEl.querySelector('#paipaigou-custom-preset-select');
    const keys = Object.keys(presets);
    if (keys.length === 0) {
        presetSelect.innerHTML = '<option value="">（本地暂无自定义配方，将使用当前自定义代码）</option>';
    } else {
        presetSelect.innerHTML = '<option value="">-- 可选：直接套用已保存的自定义配方 --</option>' +
            keys.map(k => `<option value="${k.replace(/"/g, '&quot;')}">${k}</option>`).join('');
    }

    pickerEl.classList.remove('paipaigou-hidden');
}

function bindChatDoubleTap() {
    const chatEl = document.getElementById('chat');
    if (!chatEl || chatEl.dataset.paipaiDblBound) return;
    chatEl.dataset.paipaiDblBound = '1';

    const handleTrigger = (targetEl) => {
        const mesEl = targetEl.closest('.mes');
        const mesTextEl = targetEl.closest('.mes_text');
        if (!mesEl || !mesTextEl) return;

        const mesId = Number(mesEl.getAttribute('mesid'));
        const context = SillyTavern.getContext();
        const msg = context?.chat?.[mesId];
        const authorName = msg?.name || '';

        // 优先提取双击到的那一段（p / li / blockquote），没有则取整条消息
        const blockEl = targetEl.closest('.mes_text p, .mes_text li, .mes_text blockquote');
        const clickedText = (blockEl ? blockEl.innerText : mesTextEl.innerText || '').trim();
        if (!clickedText) return;

        openPickerModal({
            customText: clickedText,
            authorName,
            mesIndex: Number.isNaN(mesId) ? null : mesId
        });
    };

    // 电脑端双击聊天段落
    chatEl.addEventListener('dblclick', (e) => {
        if (e.target.closest('.mes_text')) {
            handleTrigger(e.target);
        }
    });

    // 移动端双击聊天段落
    let lastTap = 0;
    let lastTarget = null;
    chatEl.addEventListener('touchend', (e) => {
        if (!e.target.closest('.mes_text')) return;
        const now = Date.now();
        if (lastTarget === e.target && now - lastTap < 320 && now - lastTap > 0) {
            e.preventDefault();
            handleTrigger(e.target);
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
                <button type="button" id="paipaigou-open-picker-btn" class="menu_button">选句排版并应用模板</button>
                <button type="button" id="paipaigou-open-btn" class="menu_button">直接打开排排狗工作台</button>
            </div>
        </div>
    `;

    container.appendChild(wrapper);
    wrapper.querySelector('#paipaigou-open-picker-btn').addEventListener('click', () => openPickerModal());
    wrapper.querySelector('#paipaigou-open-btn').addEventListener('click', () => openModal());
}

function mountExtensionsMenuButton() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu) return;

    if (!document.getElementById('paipaigou-wand-picker-btn')) {
        const pickItem = document.createElement('div');
        pickItem.id = 'paipaigou-wand-picker-btn';
        pickItem.className = 'list-group-item flex-container flexGap5 interactable';
        pickItem.tabIndex = 0;
        pickItem.innerHTML = `
            <div class="fa-solid fa-paw extensionsMenuExtensionButton"></div>
            <span>排排狗 · 选句排版</span>
        `;
        pickItem.addEventListener('click', () => openPickerModal());
        menu.appendChild(pickItem);
    }

    if (!document.getElementById('paipaigou-wand-btn')) {
        const item = document.createElement('div');
        item.id = 'paipaigou-wand-btn';
        item.className = 'list-group-item flex-container flexGap5 interactable';
        item.tabIndex = 0;
        item.innerHTML = `
            <div class="fa-solid fa-wand-magic-sparkles extensionsMenuExtensionButton"></div>
            <span>打开排排狗工作台</span>
        `;
        item.addEventListener('click', () => openModal());
        menu.appendChild(item);
    }
}

function registerSlashCommand() {
    const context = SillyTavern.getContext();
    if (!context?.SlashCommandParser || !context?.SlashCommand) return;

    context.SlashCommandParser.addCommandObject(
        context.SlashCommand.fromProps({
            name: 'paipaigou',
            callback: () => {
                openPickerModal();
                return '';
            },
            helpString: '打开排排狗选句排版窗口',
        })
    );
}

jQuery(async () => {
    const context = SillyTavern.getContext();
    context.eventSource.on(context.event_types.APP_READY, () => {
        mountSettingsPanel();
        mountExtensionsMenuButton();
        registerSlashCommand();
        bindChatDoubleTap();
    });
});
