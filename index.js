const MODULE_NAME = 'paipaigou';
const APP_URL = new URL('./app.html', import.meta.url).href;
const PENDING_IMPORT_KEY = 'paipaigou_pending_import';

let modalEl = null;
let iframeEl = null;
let iframeLoaded = false;
let floatBarEl = null;
let imgModalEl = null;
let pendingSelection = { text: '', authorName: '' };
let collectedSegments = [];
let lastExportImage = { dataUrl: '', fileName: '' };

function ensureModal() {
    if (modalEl) return modalEl;

    modalEl = document.createElement('div');
    modalEl.id = 'paipaigou-st-modal';
    modalEl.className = 'paipaigou-hidden';
    modalEl.innerHTML = `
        <div id="paipaigou-st-dialog">
            <div id="paipaigou-st-topbar">
                <span>排排狗</span>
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

function dataUrlToFile(dataUrl, fileName) {
    const arr = dataUrl.split(',');
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new File([u8arr], fileName, { type: mime });
}

function ensureImageSaveModal() {
    if (imgModalEl) return imgModalEl;

    imgModalEl = document.createElement('div');
    imgModalEl.id = 'paipaigou-img-modal';
    imgModalEl.className = 'paipaigou-hidden';
    imgModalEl.innerHTML = `
        <div id="paipaigou-img-dialog">
            <div class="paipaigou-img-head">
                <span>保存图片</span>
                <button type="button" id="paipaigou-img-close">关闭</button>
            </div>
            <div class="paipaigou-img-body">
                <div class="paipaigou-img-tip">长按下方图片可直接存储到手机相册</div>
                <img id="paipaigou-img-preview" src="" alt="排排狗出图" />
            </div>
            <div class="paipaigou-img-foot">
                <button type="button" id="paipaigou-img-download">下载文件</button>
                <button type="button" id="paipaigou-img-share" class="paipaigou-btn-primary">系统分享 / 存相册</button>
            </div>
        </div>
    `;

    document.body.appendChild(imgModalEl);

    imgModalEl.querySelector('#paipaigou-img-close').addEventListener('click', () => {
        imgModalEl.classList.add('paipaigou-hidden');
    });
    imgModalEl.addEventListener('click', (e) => {
        if (e.target === imgModalEl) imgModalEl.classList.add('paipaigou-hidden');
    });

    imgModalEl.querySelector('#paipaigou-img-download').addEventListener('click', () => {
        if (!lastExportImage.dataUrl) return;
        const a = document.createElement('a');
        a.href = lastExportImage.dataUrl;
        a.download = lastExportImage.fileName || 'paipaigou.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    });

    imgModalEl.querySelector('#paipaigou-img-share').addEventListener('click', async () => {
        if (!lastExportImage.dataUrl) return;
        try {
            const file = dataUrlToFile(lastExportImage.dataUrl, lastExportImage.fileName || 'paipaigou.png');
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file] });
            } else {
                toastr.info('请直接长按上方图片保存到相册');
            }
        } catch (e) {
            if (e?.name !== 'AbortError') {
                toastr.info('请直接长按上方图片保存到相册');
            }
        }
    });

    return imgModalEl;
}

function showImageSaveModal(dataUrl, fileName) {
    ensureImageSaveModal();
    lastExportImage = { dataUrl, fileName };
    imgModalEl.querySelector('#paipaigou-img-preview').src = dataUrl;
    imgModalEl.classList.remove('paipaigou-hidden');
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
        <div id="paipaigou-collected-list" style="display:none;"></div>
        <div class="paipaigou-float-footer">
            <div class="paipaigou-float-footer-left">
                <button type="button" class="paipaigou-btn-soft" id="paipaigou-collect-btn">+ 攒句</button>
                <button type="button" class="paipaigou-btn-danger" id="paipaigou-clear-collect-btn" style="display:none;">清空</button>
            </div>
            <div class="paipaigou-float-footer-right">
                <button type="button" class="paipaigou-btn-primary" id="paipaigou-send-editor-btn">填入正文编辑框</button>
            </div>
        </div>
    `;

    document.body.appendChild(floatBarEl);

    floatBarEl.querySelector('#paipaigou-float-close').addEventListener('click', hideFloatBar);

    floatBarEl.querySelector('#paipaigou-collect-btn').addEventListener('click', () => {
        if (!pendingSelection.text) return;
        collectedSegments.push({
            text: pendingSelection.text,
            authorName: pendingSelection.authorName
        });
        pendingSelection = { text: '', authorName: '' };
        window.getSelection()?.removeAllRanges();
        updateFloatBarUI();
    });

    floatBarEl.querySelector('#paipaigou-clear-collect-btn').addEventListener('click', () => {
        collectedSegments = [];
        updateFloatBarUI();
        if (!pendingSelection.text) hideFloatBar();
    });

    floatBarEl.querySelector('#paipaigou-send-editor-btn').addEventListener('click', () => {
        const parts = collectedSegments.map(s => s.text);
        let authorName = collectedSegments[0]?.authorName || '';
        if (pendingSelection.text) {
            parts.push(pendingSelection.text);
            if (!authorName) authorName = pendingSelection.authorName;
        }
        const finalText = parts.join('\n\n').trim();
        if (!finalText) {
            toastr.warning('请先选择句子');
            return;
        }
        collectedSegments = [];
        pendingSelection = { text: '', authorName: '' };
        hideFloatBar();
        openModal({ text: finalText, authorName });
    });

    return floatBarEl;
}

function updateFloatBarUI() {
    if (!floatBarEl) return;
    const preview = floatBarEl.querySelector('#paipaigou-float-preview');
    const listEl = floatBarEl.querySelector('#paipaigou-collected-list');
    const clearBtn = floatBarEl.querySelector('#paipaigou-clear-collect-btn');
    const collectBtn = floatBarEl.querySelector('#paipaigou-collect-btn');

    const count = collectedSegments.length;
    clearBtn.style.display = count > 0 ? 'inline-block' : 'none';
    collectBtn.style.display = pendingSelection.text ? 'inline-block' : 'none';
    listEl.style.display = count > 0 ? 'flex' : 'none';

    const clean = (pendingSelection.text || '').replace(/\s+/g, ' ');
    if (clean) {
        preview.textContent = `当前选中：${clean}`;
    } else if (count > 0) {
        preview.textContent = `已选 ${count} 段，可调整顺序或继续在聊天里选句`;
    } else {
        preview.textContent = '';
    }

    listEl.innerHTML = collectedSegments.map((item, idx) => {
        const safe = item.text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return `
            <div class="paipaigou-collected-item" data-idx="${idx}">
                <span class="paipaigou-collected-text">${idx + 1}. ${safe}</span>
                <div class="paipaigou-collected-ops">
                    <button type="button" class="paipaigou-move-up" ${idx === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="paipaigou-move-down" ${idx === count - 1 ? 'disabled' : ''}>↓</button>
                    <button type="button" class="paipaigou-remove-item">✕</button>
                </div>
            </div>
        `;
    }).join('');

    listEl.querySelectorAll('.paipaigou-move-up').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idx = Number(e.target.closest('.paipaigou-collected-item').dataset.idx);
            if (idx > 0) {
                [collectedSegments[idx - 1], collectedSegments[idx]] = [collectedSegments[idx], collectedSegments[idx - 1]];
                updateFloatBarUI();
            }
        });
    });

    listEl.querySelectorAll('.paipaigou-move-down').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idx = Number(e.target.closest('.paipaigou-collected-item').dataset.idx);
            if (idx < collectedSegments.length - 1) {
                [collectedSegments[idx], collectedSegments[idx + 1]] = [collectedSegments[idx + 1], collectedSegments[idx]];
                updateFloatBarUI();
            }
        });
    });

    listEl.querySelectorAll('.paipaigou-remove-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idx = Number(e.target.closest('.paipaigou-collected-item').dataset.idx);
            collectedSegments.splice(idx, 1);
            updateFloatBarUI();
            if (collectedSegments.length === 0 && !pendingSelection.text) hideFloatBar();
        });
    });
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
            showFloatBar(text, getMessageAuthorFromNode(anchorEl));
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
        showFloatBar(text, getMessageAuthorFromNode(targetEl));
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

function getExtensionInfo() {
    const urlPath = new URL('./', import.meta.url).pathname;
    const marker = '/scripts/extensions/';
    const idx = urlPath.indexOf(marker);
    if (idx !== -1) {
        const name = urlPath.slice(idx + marker.length).replace(/\/$/, '');
        return { name, global: name.startsWith('third-party/') };
    }
    return { name: MODULE_NAME, global: false };
}

async function checkExtensionUpdate(statusEl, updateNowBtn) {
    const context = SillyTavern.getContext();
    const { name, global } = getExtensionInfo();
    statusEl.textContent = '正在检查更新...';
    updateNowBtn.style.display = 'none';

    try {
        const res = await fetch('/api/extensions/version', {
            method: 'POST',
            headers: context.getRequestHeaders(),
            body: JSON.stringify({ extensionName: name, global })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '检查失败');

        if (data.isUpToDate === false) {
            statusEl.textContent = '检测到新版本，可立即更新';
            updateNowBtn.style.display = 'inline-block';
        } else {
            statusEl.textContent = '当前已是最新版本';
        }
    } catch (err) {
        statusEl.textContent = '未检测到 Git 仓库信息，若为本地解压安装请通过链接重装';
    }
}

async function performExtensionUpdate(statusEl) {
    const context = SillyTavern.getContext();
    const { name, global } = getExtensionInfo();
    statusEl.textContent = '正在更新...';
    try {
        const res = await fetch('/api/extensions/update', {
            method: 'POST',
            headers: context.getRequestHeaders(),
            body: JSON.stringify({ extensionName: name, global })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || '更新失败');
        toastr.success('排排狗更新成功，正在刷新页面');
        setTimeout(() => location.reload(), 700);
    } catch (err) {
        statusEl.textContent = '更新失败，请检查网络连接';
        toastr.error('更新失败');
    }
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
            <b>排排狗</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <div style="display: flex; flex-direction: column; gap: 8px; padding: 6px 0;">
                <button type="button" id="paipaigou-open-btn" class="menu_button">打开排排狗工作台</button>
                <div style="display: flex; gap: 6px; align-items: center;">
                    <button type="button" id="paipaigou-check-update-btn" class="menu_button" style="flex:1;">检查更新</button>
                    <button type="button" id="paipaigou-do-update-btn" class="menu_button" style="flex:1; display:none;">立即更新</button>
                </div>
                <div id="paipaigou-update-status" style="font-size: 11px; opacity: 0.75;"></div>
            </div>
        </div>
    `;

    container.appendChild(wrapper);
    const statusEl = wrapper.querySelector('#paipaigou-update-status');
    const checkBtn = wrapper.querySelector('#paipaigou-check-update-btn');
    const updateNowBtn = wrapper.querySelector('#paipaigou-do-update-btn');

    wrapper.querySelector('#paipaigou-open-btn').addEventListener('click', () => openModal());
    checkBtn.addEventListener('click', () => checkExtensionUpdate(statusEl, updateNowBtn));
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
            helpString: '打开排排狗工作台',
        })
    );
}

window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data && event.data.type === 'PAIPAIGOU_EXPORT_IMAGE' && event.data.dataUrl) {
        showImageSaveModal(event.data.dataUrl, event.data.fileName);
    }
});

jQuery(async () => {
    const context = SillyTavern.getContext();
    context.eventSource.on(context.event_types.APP_READY, () => {
        mountSettingsPanel();
        mountExtensionsMenuButton();
        registerSlashCommand();
        bindChatSelectionAndDoubleTap();
    });
});
