const API_BASE = '/api/index.php';
let currentUser = null;
let currentFilter = 'all';
let currentPage = 1;
let currentSort = 'text_asc';

const pageCache = new Map();
function getPageCacheKey() { return `${currentFilter}|${currentSort}|${currentPage}`; }
function clearPageCache() { pageCache.clear(); }

function showLoader() {
    document.getElementById('list').innerHTML = '<li class="loader"></li>';
}

async function loadMessages() {
    const params = new URLSearchParams({ action: 'list', page: currentPage, sort: currentSort });
    if (currentFilter !== 'all') params.set('status', currentFilter);

    try {
        const res = await fetch(`${location.origin}${API_BASE}?${params}`);
        return await res.json();
    } catch (err) {
        showAuthError('Ошибка загрузки сообщений');
        return null;
    }
}

function renderMessages(data) {
    if (!data) return;
    const list = document.getElementById('list');
    const isAdmin = currentUser && currentUser.role === 'admin';
    const messages = data.messages;

    function renderStatus(message) {
        if (!isAdmin) return escapeHtml(message.status);
        const statuses = ['pending', 'approved', 'rejected'];
        return statuses.map(status => {
            const activeClass = message.status === status ? 'is-active' : '';
            return `<button type="button" class="status-btn ${activeClass}" data-message-id="${message.id}" data-status="${status}">${status}</button>`;
        }).join('');
    }

    list.innerHTML = messages.length !== 0
        ? messages.map(m => `
            <li class="status-${m.status}">
                ${escapeHtml(m.text)}
                <br><small>Автор: ${escapeHtml(m.created_by_username || 'Гость')}</small>
                <br><small>Статус: <span class="status-controls">${renderStatus(m)}</span></small>
                <br><small>${new Date(m.created_at).toLocaleString()}</small>
                ${isAdmin ? `<button type="button" class="delete-btn" data-message-id="${m.id}">Удалить</button>` : ''}
            </li>
        `).join('')
        : '<li class="empty-placeholder">Сообщений нет</li>';

    renderPagination(data.total, data.page, data.pageSize);
    document.getElementById('filter-controls').classList.toggle('is-hidden', !isAdmin);
}

function renderPagination(total, page, pageSize) {
    const container = document.getElementById('pagination');
    const totalPages = Math.ceil(total / pageSize);

    if (totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = `
        <button class="page-btn" ${page <= 1 ? 'disabled' : ''} id="prev-page">← Назад</button>
        <span class="page-info">Стр. ${page} из ${totalPages}</span>
        <button class="page-btn" ${page >= totalPages ? 'disabled' : ''} id="next-page">Вперёд →</button>
    `;

    document.getElementById('prev-page').onclick = async () => {
        currentPage--;
        const cached = pageCache.get(getPageCacheKey());
        if (cached) { renderMessages(cached); return; }
        showLoader();
        const data = await loadMessages();
        if (data) pageCache.set(getPageCacheKey(), data);
        renderMessages(data);
    };
    document.getElementById('next-page').onclick = async () => {
        currentPage++;
        showLoader();
        const data = await loadMessages();
        if (data) pageCache.set(getPageCacheKey(), data);
        renderMessages(data);
    };
}


async function sendMessage(text) {
    if (!text.trim()) return;
    if (!currentUser) {
        showAuthError('Сначала выполните вход');
        return;
    }
    const btn = document.getElementById('send-btn');
    btn.disabled = true;
    await fetch(`${API_BASE}?action=add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() })
    });
    btn.disabled = false;
    document.getElementById('msg-input').value = '';
    renderMessages(await loadMessages());
}

async function login(username, password) {
    const res = await fetch(`${API_BASE}?action=login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });

    const payload = await res.json();
    if (!res.ok) {
        throw new Error(payload.error || 'login failed');
    }

    return payload.user;
}

async function setMessageStatus(id, status) {
    const res = await fetch(`${API_BASE}?action=set_status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status })
    });

    const payload = await res.json();
    if (!res.ok) {
        throw new Error(payload.error || 'status update failed');
    }
}

async function deleteMessage(id) {
    let res;
    try {
        res = await fetch(`${API_BASE}?action=delete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
        });
    } catch {
        throw new Error('Ошибка соединения при удалении');
    }
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error || 'delete failed');
}

async function loadCurrentUser() {
    const res = await fetch(`${API_BASE}?action=me`);
    if (!res.ok) {
        currentUser = null;
        return;
    }
    const payload = await res.json();
    currentUser = payload.user;
}

async function logout() {
    await fetch(`${API_BASE}?action=logout`, { method: 'POST' });
    currentUser = null;
    renderAuthState();
    renderMessages(await loadMessages());
}

function showAuthError(message) {
    const errorBox = document.getElementById('auth-error');
    errorBox.textContent = message;
    errorBox.classList.remove('is-hidden');
}

function clearAuthError() {
    const errorBox = document.getElementById('auth-error');
    errorBox.textContent = '';
    errorBox.classList.add('is-hidden');
}

function renderAuthState() {
    const authForm = document.getElementById('auth-form');
    const authUser = document.getElementById('auth-user');
    const logoutBtn = document.getElementById('logout-btn');

    if (currentUser) {
        authForm.classList.add('is-hidden');
        authUser.classList.remove('is-hidden');
        logoutBtn.classList.remove('is-hidden');
        authUser.textContent = `Вы вошли как: ${currentUser.username} (${currentUser.role})`;
    } else {
        authForm.classList.remove('is-hidden');
        authUser.classList.add('is-hidden');
        logoutBtn.classList.add('is-hidden');
        authUser.textContent = '';
    }
}

function toggleAuthPanel() {
    const panel = document.getElementById('auth-panel');
    const body = document.getElementById('auth-panel-body');
    const button = document.getElementById('auth-toggle-btn');
    const collapsed = panel.classList.toggle('is-collapsed');

    body.classList.toggle('is-hidden', collapsed);
    button.textContent = collapsed ? 'Развернуть' : 'Свернуть';
    button.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    localStorage.setItem('authPanelCollapsed', collapsed ? '1' : '0');
}

function restoreAuthPanel() {
    if (localStorage.getItem('authPanelCollapsed') === '1') {
        const panel = document.getElementById('auth-panel');
        const body = document.getElementById('auth-panel-body');
        const button = document.getElementById('auth-toggle-btn');

        panel.classList.add('is-collapsed');
        body.classList.add('is-hidden');
        button.textContent = 'Развернуть';
        button.setAttribute('aria-expanded', 'false');
    }
}

async function onLogin() {
    const username = document.getElementById('username-input').value.trim();
    const password = document.getElementById('password-input').value;

    try {
        clearAuthError();
        currentUser = await login(username, password);
        renderAuthState();
        document.getElementById('password-input').value = '';
        renderMessages(await loadMessages());
    } catch (err) {
        showAuthError(err.message);
    }
}

function escapeHtml(str) {
    return str.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

function bindFilterButtons() {
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.onclick = async () => {
            currentFilter = btn.dataset.filter;
            currentPage = 1;
            clearPageCache();
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('is-active'));
            btn.classList.add('is-active');
            showLoader();
            const data = await loadMessages();
            if (data) pageCache.set(getPageCacheKey(), data);
            renderMessages(data);
        };
    });
}

function bindSortButtons() {
    document.querySelectorAll('.sort-btn').forEach(btn => {
        btn.onclick = async () => {
            currentSort = btn.dataset.sort;
            currentPage = 1;
            clearPageCache();
            document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('is-active'));
            btn.classList.add('is-active');
            showLoader();
            const data = await loadMessages();
            if (data) pageCache.set(getPageCacheKey(), data);
            renderMessages(data);
        };
    });
}

document.getElementById('send-btn').onclick = () => sendMessage(document.getElementById('msg-input').value);
document.getElementById('msg-input').onkeypress = e => { if (e.key === 'Enter') sendMessage(e.target.value); };
document.getElementById('login-btn').onclick = onLogin;
document.getElementById('logout-btn').onclick = logout;
document.getElementById('auth-toggle-btn').onclick = toggleAuthPanel;
document.getElementById('password-input').onkeypress = e => { if (e.key === 'Enter') onLogin(); };
restoreAuthPanel();
bindFilterButtons();
bindSortButtons();

document.getElementById('list').addEventListener('click', async e => {
    const statusBtn = e.target.closest('.status-btn');
    if (statusBtn) {
        try {
            await setMessageStatus(Number(statusBtn.dataset.messageId), statusBtn.dataset.status);
            renderMessages(await loadMessages());
        } catch (err) {
            showAuthError(err.message);
        }
        return;
    }
    const deleteBtn = e.target.closest('.delete-btn');
    if (deleteBtn) {
        try {
            await deleteMessage(Number(deleteBtn.dataset.messageId));
            renderMessages(await loadMessages());
        } catch (err) {
            showAuthError(err.message);
        }
    }
});
loadCurrentUser().then(renderAuthState);
showLoader();
loadMessages().then(data => { if (data) pageCache.set(getPageCacheKey(), data); renderMessages(data); });
setInterval(async () => {
    const data = await loadMessages();
    if (data) pageCache.set(getPageCacheKey(), data);
    renderMessages(data);
}, 5000);
