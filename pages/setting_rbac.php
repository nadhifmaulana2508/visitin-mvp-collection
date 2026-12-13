<?php
if (empty($can_manage_rbac_menu)) {
    http_response_code(403);
    ?>
    <main class="container py-5">
        <div class="alert alert-danger">Halaman Matrix Akses Menu hanya tersedia untuk developer.</div>
        <a class="btn btn-outline-primary" href="<?= BASE_APP ?>/home">Kembali ke Home</a>
    </main>
    <?php
    return;
}
?>

<main id="rbacPage" class="rbac-page">
    <section class="rbac-header">
        <div class="rbac-heading">
            <div class="rbac-heading__icon" aria-hidden="true"><i class="fa-solid fa-shield-halved"></i></div>
            <div>
                <span class="rbac-eyebrow">ADMINISTRASI AKSES</span>
                <h1>Matrix Akses Menu</h1>
                <p>Atur menu dengan prioritas pegawai, jabatan, lalu divisi.</p>
            </div>
        </div>
        <div class="rbac-state" id="rbacState" role="status">Memuat data...</div>
    </section>

    <section class="rbac-panel" aria-label="Pengaturan akses menu">
        <div class="rbac-tabs" role="tablist" aria-label="Mode pengaturan akses">
            <button type="button" class="rbac-tab" data-rbac-mode="user" role="tab" aria-selected="false">Per Pegawai</button>
            <button type="button" class="rbac-tab is-active" data-rbac-mode="role" role="tab" aria-selected="true">Per Jabatan</button>
            <button type="button" class="rbac-tab" data-rbac-mode="division" role="tab" aria-selected="false">Per Divisi</button>
        </div>

        <div class="rbac-toolbar">
            <div class="rbac-toolbar-fields rbac-role-fields">
                <label class="rbac-field rbac-field--wide">
                    <span>Jabatan</span>
                    <input id="rbacRoleSearch" type="search" placeholder="Cari jabatan..." autocomplete="off" disabled>
                </label>
                <label class="rbac-field rbac-field--wide">
                    <span>Pilih jabatan</span>
                    <select id="rbacRoleSelect" disabled><option value="">Memuat jabatan...</option></select>
                </label>
            </div>
            <div class="rbac-toolbar-fields rbac-division-fields" hidden>
                <label class="rbac-field rbac-field--wide">
                    <span>Divisi</span>
                    <input id="rbacDivisionSearch" type="search" placeholder="Cari divisi..." autocomplete="off" disabled>
                </label>
                <label class="rbac-field rbac-field--wide">
                    <span>Pilih divisi</span>
                    <select id="rbacDivisionSelect" disabled><option value="">Memuat divisi...</option></select>
                </label>
            </div>
            <div class="rbac-toolbar-fields rbac-user-fields" hidden>
                <label class="rbac-field rbac-field--wide">
                    <span>Cari pegawai</span>
                    <input id="rbacUserSearch" type="search" placeholder="Nama atau ID pegawai" autocomplete="off" disabled>
                </label>
                <div class="rbac-selection-info" id="rbacSelectionInfo">Belum ada pegawai dipilih</div>
            </div>
        </div>

        <div class="rbac-user-picker" id="rbacUserPicker" hidden>
            <div class="rbac-user-picker__head">
                <strong>Pilih satu atau beberapa pegawai</strong>
                <button type="button" id="rbacToggleUsers" class="rbac-link-button">Pilih semua hasil</button>
            </div>
            <div class="rbac-user-list" id="rbacUserList"></div>
        </div>

        <div class="rbac-note" id="rbacNote">Akses jabatan berlaku untuk seluruh pegawai dengan jabatan yang sama dan dapat ditimpa oleh override pegawai.</div>

        <div class="rbac-table-wrap">
            <table class="rbac-table">
                <thead><tr><th>Fitur / halaman</th><th>Kelompok</th><th class="rbac-access-col">Akses</th></tr></thead>
                <tbody id="rbacFeatureBody"><tr><td colspan="3" class="rbac-empty">Menyiapkan daftar fitur...</td></tr></tbody>
            </table>
        </div>

        <div class="rbac-footer">
            <span id="rbacFeatureCount">0 fitur</span>
            <div class="rbac-footer__actions">
                <button type="button" class="rbac-button rbac-button--danger" id="rbacResetUsers" hidden>Kembalikan ke jabatan dan divisi</button>
                <button type="button" class="rbac-button rbac-button--primary" id="rbacSave" disabled>Simpan akses</button>
            </div>
        </div>
    </section>
    <div id="rbacToastRegion" class="rbac-toast-region" aria-live="polite" aria-atomic="true"></div>
</main>

<style>
    #rbacPage{--rbac-ink:#17324d;--rbac-muted:#6e8294;--rbac-line:#dce6ed;--rbac-blue:#1565d8;color:var(--rbac-ink);font-family:Roboto,"Segoe UI",Arial,sans-serif;padding:14px;min-height:calc(100vh - 68px)}
    .rbac-header,.rbac-panel{border:1px solid var(--rbac-line);background:#fff;border-radius:15px;box-shadow:0 5px 18px rgba(19,54,79,.055)}.rbac-header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 22px}.rbac-heading{display:flex;align-items:center;gap:14px;min-width:0}.rbac-heading__icon{display:grid;place-items:center;width:52px;height:52px;flex:0 0 auto;border-radius:15px;background:#e8f1ff;color:var(--rbac-blue);font-size:22px}.rbac-eyebrow{display:block;margin-bottom:5px;color:#5e7fa5;font-size:10px;font-weight:900;letter-spacing:.14em}.rbac-heading h1{margin:0;font-size:24px;line-height:1.2;font-weight:900;letter-spacing:-.02em}.rbac-heading p{margin:5px 0 0;color:var(--rbac-muted);font-size:13px;font-weight:600}.rbac-state{padding:8px 12px;border:1px solid #dce7ef;border-radius:9px;color:#668096;font-size:12px;font-weight:800;white-space:nowrap}.rbac-state[data-state="success"]{border-color:#b7e6ce;background:#f0fff7;color:#087648}.rbac-state[data-state="error"]{border-color:#fecaca;background:#fff5f5;color:#b42318}
    .rbac-panel{margin-top:16px;padding:18px}.rbac-tabs{display:flex;gap:5px;border-bottom:1px solid var(--rbac-line);margin:-4px -2px 16px}.rbac-tab{min-height:48px;padding:0 18px;border:0;border-bottom:3px solid transparent;background:transparent;color:#6c8295;font:800 13px Roboto,"Segoe UI",sans-serif;cursor:pointer}.rbac-tab:hover{color:var(--rbac-blue)}.rbac-tab.is-active{border-bottom-color:var(--rbac-blue);color:var(--rbac-blue)}
    .rbac-toolbar{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap}.rbac-toolbar-fields{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap}.rbac-field{display:flex;flex-direction:column;gap:6px;min-width:270px}.rbac-field--wide{width:min(100%,390px)}.rbac-field span{padding-left:1px;color:#627c93;font-size:10px;font-weight:900;letter-spacing:.06em;text-transform:uppercase}.rbac-field select,.rbac-field input{height:44px;min-width:0;border:1px solid #cbdbe7;border-radius:9px;padding:0 12px;background:#fbfdff;color:#173b5b;font:700 13px Roboto,"Segoe UI",sans-serif;outline:0}.rbac-field select:focus,.rbac-field input:focus{border-color:#6ea5e7;box-shadow:0 0 0 3px rgba(21,101,216,.1)}.rbac-selection-info{padding:0 0 12px;color:#5c7690;font-size:12px;font-weight:750}
    .rbac-note{margin:14px 0;padding:12px 14px;border-left:3px solid #91b7df;background:#f5f9fd;color:#567188;font-size:12px;line-height:1.5}.rbac-user-picker{margin-top:14px;border:1px solid var(--rbac-line);border-radius:10px;background:#fbfdff}.rbac-user-picker__head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px;border-bottom:1px solid var(--rbac-line);font-size:12px}.rbac-link-button{border:0;background:transparent;color:var(--rbac-blue);font:800 11px Roboto,"Segoe UI",sans-serif;cursor:pointer}.rbac-user-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;max-height:210px;overflow:auto;padding:8px}.rbac-user-option{display:flex;align-items:center;gap:9px;min-width:0;padding:9px;border:1px solid transparent;border-radius:8px;background:#fff;cursor:pointer}.rbac-user-option:hover{border-color:#cfe0ed;background:#f6faff}.rbac-user-option input{width:17px;height:17px;flex:0 0 auto;accent-color:var(--rbac-blue)}.rbac-user-option__text{display:flex;flex-direction:column;min-width:0}.rbac-user-option strong,.rbac-user-option small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rbac-user-option strong{font-size:11px}.rbac-user-option small{color:#7890a2;font-size:10px}
    .rbac-table-wrap{max-height:calc(100vh - 390px);min-height:300px;overflow:auto;border:1px solid var(--rbac-line);border-radius:10px;scrollbar-color:#b3c5d1 #f4f7f9;scrollbar-width:thin}.rbac-table{width:100%;min-width:610px;border-collapse:separate;border-spacing:0;table-layout:fixed}.rbac-table th,.rbac-table td{border-right:1px solid var(--rbac-line);border-bottom:1px solid var(--rbac-line)}.rbac-table th:last-child,.rbac-table td:last-child{border-right:0}.rbac-table thead{position:sticky;top:0;z-index:2}.rbac-table th{height:42px;padding:9px 13px;background:#edf4fb;color:#45647d;text-align:left;font-size:12px;font-weight:900}.rbac-table th:nth-child(1){width:47%}.rbac-table th:nth-child(2){width:33%}.rbac-table th:nth-child(3){width:20%;text-align:center}.rbac-table td{height:46px;padding:9px 13px;background:#fff;font-size:12px}.rbac-table tbody tr:nth-child(even) td{background:#fbfdff}.rbac-table tbody tr:hover td{background:#f2f8fe}.rbac-table td:first-child{font-weight:800}.rbac-table td:nth-child(2){color:#6c8498}.rbac-access-col{text-align:center!important}.rbac-check{display:grid;place-items:center}.rbac-check input,.rbac-module-toggle input{width:18px;height:18px;accent-color:var(--rbac-blue);cursor:pointer}.rbac-module-row td{background:#eaf3ff!important;color:#234d78;font-weight:900}.rbac-module-toggle{display:flex;align-items:center;gap:10px;cursor:pointer}.rbac-module-toggle__text{display:flex;flex-direction:column;gap:2px}.rbac-module-toggle__text small{color:#6c8498;font-size:10px;font-weight:700}.rbac-module-status{color:#52708a;font-size:11px;font-weight:850;text-align:center}.rbac-empty{text-align:center!important;color:#7890a2!important;height:120px!important}.rbac-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 2px 1px;color:#6c8498;font-size:12px;font-weight:800}.rbac-footer__actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}.rbac-button{min-height:42px;padding:0 17px;border:1px solid transparent;border-radius:9px;font:850 12px Roboto,"Segoe UI",sans-serif;cursor:pointer;transition:background .15s,border-color .15s,color .15s}.rbac-button:disabled{opacity:.55;cursor:not-allowed}.rbac-button--primary{background:var(--rbac-blue);color:#fff;box-shadow:0 4px 10px rgba(21,101,216,.18)}.rbac-button--primary:hover:not(:disabled){background:#0e56bd}.rbac-button--danger{border-color:#f1b8b8;background:#fff7f7;color:#b42318}.rbac-button--danger:hover:not(:disabled){background:#fff0f0}.rbac-toast-region{position:fixed;right:18px;bottom:18px;z-index:1200;display:grid;gap:8px;width:min(340px,calc(100vw - 36px));pointer-events:none}.rbac-toast{border:1px solid var(--rbac-line);border-left:3px solid #6c8498;border-radius:9px;background:#fff;color:#17324d;box-shadow:0 10px 28px rgba(19,54,79,.16);padding:11px 13px;font-size:12px;font-weight:750;line-height:1.45;opacity:0;transform:translateY(8px);transition:opacity .16s ease,transform .16s ease}.rbac-toast.is-visible{opacity:1;transform:translateY(0)}.rbac-toast--success{border-left-color:#0b8f61}.rbac-toast--error{border-left-color:#c0392b;color:#8d241b}
    @media(max-width:700px){#rbacPage{padding:8px}.rbac-header{align-items:flex-start;flex-direction:column;padding:15px}.rbac-heading h1{font-size:20px}.rbac-state{align-self:stretch}.rbac-panel{padding:12px}.rbac-toolbar,.rbac-toolbar-fields{width:100%;align-items:stretch;flex-direction:column}.rbac-field,.rbac-field--wide{width:100%;min-width:0}.rbac-selection-info{padding-bottom:0}.rbac-user-list{grid-template-columns:1fr}.rbac-table-wrap{max-height:calc(100vh - 425px);min-height:260px}.rbac-footer{align-items:stretch;flex-direction:column}.rbac-footer__actions{width:100%;flex-direction:column}.rbac-footer__actions .rbac-button{width:100%}.rbac-tab{padding:0 10px;font-size:11px}}
</style>

<script>
(() => {
    const API = <?= json_encode(BASE_APP . '/api/index.php?action=', JSON_UNESCAPED_SLASHES) ?>;
    const el = id => document.getElementById(id);
    const ui = {
        state: el('rbacState'), tabs: [...document.querySelectorAll('[data-rbac-mode]')],
        roleFields: document.querySelector('.rbac-role-fields'), divisionFields: document.querySelector('.rbac-division-fields'), userFields: document.querySelector('.rbac-user-fields'),
        roleSearch: el('rbacRoleSearch'), roleSelect: el('rbacRoleSelect'), divisionSearch: el('rbacDivisionSearch'), divisionSelect: el('rbacDivisionSelect'),
        userSearch: el('rbacUserSearch'), userPicker: el('rbacUserPicker'), userList: el('rbacUserList'), selectionInfo: el('rbacSelectionInfo'), toggleUsers: el('rbacToggleUsers'),
        note: el('rbacNote'), body: el('rbacFeatureBody'), count: el('rbacFeatureCount'), save: el('rbacSave'), resetUsers: el('rbacResetUsers')
    };
    const state = { mode: 'role', jobs: [], divisions: [], users: [], menus: [], selectedUsers: new Set(), ready: false };
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
    const setState = (message, kind = '') => { ui.state.textContent = message; ui.state.dataset.state = kind; };

    async function request(url, options = {}) {
        const response = await fetch(url, { credentials: 'same-origin', ...options });
        const raw = await response.text();
        let json = {};
        try { json = raw ? JSON.parse(raw) : {}; } catch (error) {}
        if (!response.ok || Number(json.status) >= 400) throw new Error(json.message || `Permintaan gagal (${response.status}).`);
        return json.data || {};
    }

    function fillSelect(select, values, query, current, emptyLabel) {
        const needle = String(query || '').trim().toLocaleLowerCase('id');
        const filtered = values.filter(value => String(value).toLocaleLowerCase('id').includes(needle));
        select.innerHTML = filtered.length
            ? filtered.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('')
            : `<option value="">${escapeHtml(emptyLabel)}</option>`;
        select.disabled = filtered.length === 0;
        select.value = filtered.includes(current) ? current : (filtered[0] || '');
        return select.value;
    }

    function visibleUsers() {
        const query = ui.userSearch.value.trim().toLocaleLowerCase('id');
        return state.users.filter(user => [user.employee_id, user.full_name, user.job_position, user.unit_kerja, user.branch_name]
            .some(value => String(value || '').toLocaleLowerCase('id').includes(query)));
    }

    function renderUsers() {
        const users = visibleUsers();
        ui.userList.innerHTML = users.length ? users.map(user => {
            const id = String(user.employee_id || '');
            const detail = [id, user.job_position || 'Jabatan belum diisi', user.unit_kerja || ''].filter(Boolean).join(' · ');
            return `<label class="rbac-user-option"><input type="checkbox" data-user-id="${escapeHtml(id)}" ${state.selectedUsers.has(id) ? 'checked' : ''}><span class="rbac-user-option__text"><strong>${escapeHtml(user.full_name || id)}</strong><small>${escapeHtml(detail)}</small></span></label>`;
        }).join('') : '<div class="rbac-empty">Pegawai tidak ditemukan.</div>';
        ui.selectionInfo.textContent = state.selectedUsers.size ? `${state.selectedUsers.size} pegawai dipilih` : 'Belum ada pegawai dipilih';
        ui.toggleUsers.textContent = users.length && users.every(user => state.selectedUsers.has(String(user.employee_id))) ? 'Lepas semua hasil' : 'Pilih semua hasil';
    }

    function sourceText(source) {
        return ({ default: ['Mengikuti default jabatan', 'default jabatan'], jabatan: ['Akses jabatan tersimpan', 'jabatan tersimpan'],
            divisi: ['Akses divisi tersimpan', 'divisi tersimpan'], empty: ['Belum ada override divisi', 'belum ada pengaturan divisi'],
            effective: ['Menampilkan akses efektif pegawai', 'akses efektif pegawai'], override: ['Override pegawai aktif', 'override pegawai aktif'] })[source]
            || ['Siap disimpan', 'siap disimpan'];
    }

    function hasScope() {
        if (state.mode === 'user') return state.selectedUsers.size > 0;
        if (state.mode === 'division') return Boolean(ui.divisionSelect.value);
        return Boolean(ui.roleSelect.value);
    }

    function updateButtons() {
        ui.save.disabled = !state.ready || !hasScope();
        ui.resetUsers.disabled = state.selectedUsers.size === 0;
    }

    function updateModuleCounts() {
        ui.body.querySelectorAll('[data-module-toggle]').forEach(toggle => {
            const name = toggle.dataset.module;
            const boxes = [...ui.body.querySelectorAll('[data-feature-key]')].filter(box => box.dataset.module === name);
            const checked = boxes.filter(box => box.checked).length;
            toggle.checked = boxes.length > 0 && checked === boxes.length;
            toggle.indeterminate = checked > 0 && checked < boxes.length;
            const row = toggle.closest('tr');
            const status = row?.querySelector('.rbac-module-status');
            const summary = row?.querySelector('small');
            if (status) status.textContent = `${checked}/${boxes.length}`;
            if (summary) summary.textContent = `${checked}/${boxes.length} halaman`;
        });
    }

    function renderMatrix(permissions, source) {
        const allowed = new Map(permissions.map(row => [row.feature_key, Number(row.can_view) === 1 || row.can_view === true]));
        const groups = new Map();
        state.menus.forEach(menu => {
            const group = menu.module_name || 'Lainnya';
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push(menu);
        });
        let html = '';
        for (const [group, menus] of groups) {
            const count = menus.filter(menu => allowed.get(menu.feature_key)).length;
            html += `<tr class="rbac-module-row"><td><label class="rbac-module-toggle"><input type="checkbox" data-module-toggle data-module="${escapeHtml(group)}"><span class="rbac-module-toggle__text"><strong>${escapeHtml(group)}</strong><small>${count}/${menus.length} halaman</small></span></label></td><td></td><td class="rbac-module-status">${count}/${menus.length}</td></tr>`;
            menus.forEach(menu => {
                html += `<tr><td>${escapeHtml(menu.feature_label)}</td><td>${escapeHtml(menu.module_name)}</td><td class="rbac-access-col"><label class="rbac-check"><input type="checkbox" data-feature-key="${escapeHtml(menu.feature_key)}" data-module="${escapeHtml(group)}" ${allowed.get(menu.feature_key) ? 'checked' : ''} aria-label="Akses ${escapeHtml(menu.feature_label)}"></label></td></tr>`;
            });
        }
        ui.body.innerHTML = html || '<tr><td colspan="3" class="rbac-empty">Belum ada fitur yang dapat diatur.</td></tr>';
        updateModuleCounts();
        const [status, label] = sourceText(source);
        ui.count.textContent = `${state.menus.length} fitur · ${label}`;
        state.ready = true;
        updateButtons();
        setState(status, source === 'default' || source === 'empty' ? '' : 'success');
    }

    function emptyMatrix(message) {
        state.ready = false;
        ui.body.innerHTML = `<tr><td colspan="3" class="rbac-empty">${escapeHtml(message)}</td></tr>`;
        updateButtons();
    }

    async function loadMatrix() {
        let params;
        if (state.mode === 'role') {
            if (!ui.roleSelect.value) return emptyMatrix('Pilih jabatan terlebih dahulu.');
            params = { scope: 'role', job_position: ui.roleSelect.value };
        } else if (state.mode === 'division') {
            if (!ui.divisionSelect.value) return emptyMatrix('Pilih divisi terlebih dahulu.');
            params = { scope: 'division', unit_kerja: ui.divisionSelect.value };
        } else {
            const ids = [...state.selectedUsers];
            if (!ids.length) return emptyMatrix('Pilih pegawai terlebih dahulu.');
            params = { scope: 'user', employee_id: ids[0] };
        }
        state.ready = false;
        updateButtons();
        setState(state.mode === 'user' ? 'Memuat akses pegawai...' : state.mode === 'division' ? 'Memuat matrix divisi...' : 'Memuat matrix jabatan...');
        try {
            const query = new URLSearchParams(params);
            const result = await request(`${API}rbac_matrix&${query.toString()}`);
            renderMatrix(result.permissions || [], result.source || 'default');
            if (state.mode === 'user' && state.selectedUsers.size > 1) setState('Matrix pegawai pertama menjadi acuan untuk semua pilihan', 'success');
        } catch (error) {
            setState(error.message, 'error');
            emptyMatrix(error.message);
        }
    }

    function applyMode() {
        ui.tabs.forEach(tab => {
            const active = tab.dataset.rbacMode === state.mode;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        ui.roleFields.hidden = state.mode !== 'role';
        ui.divisionFields.hidden = state.mode !== 'division';
        ui.userFields.hidden = state.mode !== 'user';
        ui.userPicker.hidden = state.mode !== 'user';
        ui.resetUsers.hidden = state.mode !== 'user';
        ui.save.textContent = state.mode === 'user' ? 'Simpan override' : 'Simpan akses';
        ui.note.textContent = state.mode === 'user'
            ? 'Matrix menampilkan akses efektif pegawai. Simpan untuk membuat override; reset mengembalikan akses ke jabatan dan divisi. Jika beberapa pegawai dipilih, matrix pegawai pertama diterapkan ke semua pilihan.'
            : state.mode === 'division'
                ? 'Akses divisi menjadi lapisan dasar dan dapat ditimpa pengaturan jabatan atau pegawai.'
                : 'Akses jabatan berlaku untuk seluruh pegawai dengan jabatan yang sama dan dapat ditimpa oleh override pegawai.';
        loadMatrix();
    }

    async function bootstrap() {
        try {
            const result = await request(`${API}rbac_bootstrap`);
            state.jobs = Array.isArray(result.jobs) ? result.jobs : [];
            state.divisions = Array.isArray(result.divisions) ? result.divisions : [];
            state.users = Array.isArray(result.users) ? result.users : [];
            state.menus = Array.isArray(result.menus) ? result.menus : [];
            ui.roleSearch.disabled = false;
            ui.divisionSearch.disabled = false;
            ui.userSearch.disabled = false;
            ui.roleSelect.value = fillSelect(ui.roleSelect, state.jobs, '', '', 'Tidak ada jabatan aktif');
            ui.divisionSelect.value = fillSelect(ui.divisionSelect, state.divisions, '', '', 'Tidak ada divisi aktif');
            renderUsers();
            if (!state.jobs.length && !state.divisions.length && !state.users.length) {
                setState('Data SIMPEG belum tersedia', 'error');
                return emptyMatrix('Tidak ada jabatan, divisi, atau pegawai aktif dari SIMPEG.');
            }
            await loadMatrix();
        } catch (error) {
            setState(error.message, 'error');
            emptyMatrix(error.message);
        }
    }

    ui.tabs.forEach(tab => tab.addEventListener('click', () => {
        if (state.mode === tab.dataset.rbacMode) return;
        state.mode = tab.dataset.rbacMode;
        applyMode();
    }));
    ui.roleSearch.addEventListener('input', () => {
        const old = ui.roleSelect.value;
        fillSelect(ui.roleSelect, state.jobs, ui.roleSearch.value, old, 'Jabatan tidak ditemukan');
        updateButtons();
        if (state.mode === 'role' && old !== ui.roleSelect.value) loadMatrix();
    });
    ui.divisionSearch.addEventListener('input', () => {
        const old = ui.divisionSelect.value;
        fillSelect(ui.divisionSelect, state.divisions, ui.divisionSearch.value, old, 'Divisi tidak ditemukan');
        updateButtons();
        if (state.mode === 'division' && old !== ui.divisionSelect.value) loadMatrix();
    });
    ui.roleSelect.addEventListener('change', loadMatrix);
    ui.divisionSelect.addEventListener('change', loadMatrix);
    ui.userSearch.addEventListener('input', renderUsers);
    ui.userList.addEventListener('change', event => {
        const checkbox = event.target.closest('[data-user-id]');
        if (!checkbox) return;
        const id = checkbox.dataset.userId;
        if (checkbox.checked) state.selectedUsers.add(id); else state.selectedUsers.delete(id);
        renderUsers();
        updateButtons();
        if (state.mode === 'user') loadMatrix();
    });
    ui.toggleUsers.addEventListener('click', () => {
        const users = visibleUsers();
        const allSelected = users.length > 0 && users.every(user => state.selectedUsers.has(String(user.employee_id)));
        users.forEach(user => {
            const id = String(user.employee_id);
            if (allSelected) state.selectedUsers.delete(id); else state.selectedUsers.add(id);
        });
        renderUsers();
        updateButtons();
        if (state.mode === 'user') loadMatrix();
    });
    ui.body.addEventListener('change', event => {
        const target = event.target;
        if (target.matches('[data-module-toggle]')) {
            ui.body.querySelectorAll('[data-feature-key]').forEach(box => {
                if (box.dataset.module === target.dataset.module) box.checked = target.checked;
            });
        }
        updateModuleCounts();
        updateButtons();
        setState('Ada perubahan belum disimpan');
    });
    ui.save.addEventListener('click', async () => {
        if (!state.ready || !hasScope()) return;
        const featureKeys = [...ui.body.querySelectorAll('[data-feature-key]:checked')].map(input => input.dataset.featureKey);
        let payload;
        if (state.mode === 'user') payload = { scope: 'user', employee_ids: [...state.selectedUsers], feature_keys: featureKeys };
        else if (state.mode === 'division') payload = { scope: 'division', unit_kerja: ui.divisionSelect.value, feature_keys: featureKeys };
        else payload = { scope: 'role', job_position: ui.roleSelect.value, feature_keys: featureKeys };
        ui.save.disabled = true;
        setState('Menyimpan akses...');
        try {
            await request(`${API}rbac_save`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(payload) });
            await loadMatrix();
            setState(state.mode === 'user' ? 'Override pegawai berhasil disimpan' : state.mode === 'division' ? 'Akses divisi berhasil disimpan' : 'Akses jabatan berhasil disimpan', 'success');
        } catch (error) {
            setState(error.message, 'error');
            updateButtons();
        }
    });
    ui.resetUsers.addEventListener('click', async () => {
        if (!state.selectedUsers.size) return;
        ui.resetUsers.disabled = true;
        setState('Menghapus override pegawai...');
        try {
            await request(`${API}rbac_reset_users`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify({ employee_ids: [...state.selectedUsers] }) });
            await loadMatrix();
            setState('Override dihapus; pegawai kembali mengikuti jabatan dan divisi', 'success');
        } catch (error) {
            setState(error.message, 'error');
        } finally {
            updateButtons();
        }
    });

    bootstrap();
})();
</script>
