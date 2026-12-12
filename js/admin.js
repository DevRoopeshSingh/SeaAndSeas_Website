/**
 * Sea & Seas Shipping Private Limited
 * Crewing Desk Admin Portal Controller
 */

(function () {
  'use strict';

  try { localStorage.removeItem('seaandseas_admin_token'); } catch { /* Staff authentication uses server sessions. */ }

  let csrf = '';
  let pageOffset = 0;
  let rosterRequest = 0;
  let viewMode = 'active';
  let currentUser = null;
  let currentItems = [];
  let deleteTarget = null;
  let deleteContextMode = 'delete'; // 'delete' | 'purge_archived'
  let forcedPasswordLock = false;

  // Call PHP directly so staff access also works without /api rewrite rules.
  function apiUrl(route, params = new URLSearchParams()) {
    const url = new URL('/api.php', window.location.href);
    url.search = params.toString();
    url.searchParams.set('route', route);
    return url.href;
  }

  async function responseData(response) {
    if (!response.headers.get('Content-Type')?.includes('application/json')) {
      throw new Error('The sign-in service is unavailable. Open this page through the PHP website server and check its configuration.');
    }
    return response.json();
  }

  function showLoginError(message) {
    loginError.textContent = message;
    loginError.style.display = 'block';
  }

  function showFeedback(el, type, message) {
    if (!el) return;
    el.className = `admin-feedback feedback-${type}`;
    el.textContent = message;
    el.style.display = 'block';
  }

  function hideFeedback(el) {
    if (!el) return;
    el.style.display = 'none';
    el.textContent = '';
  }

  // DOM Elements
  const loginScreen = document.getElementById('loginScreen');
  const adminApp = document.getElementById('adminApp');
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');
  const logoutBtn = document.getElementById('logoutBtn');

  const currentUserName = document.getElementById('currentUserName');
  const currentUserRoleBadge = document.getElementById('currentUserRoleBadge');
  const usersBtn = document.getElementById('usersBtn');
  const auditBtn = document.getElementById('auditBtn');
  const settingsBtn = document.getElementById('settingsBtn');
  const changePasswordBtn = document.getElementById('changePasswordBtn');

  const archiveViewBar = document.getElementById('archiveViewBar');
  const viewActiveBtn = document.getElementById('viewActiveBtn');
  const viewArchivedBtn = document.getElementById('viewArchivedBtn');
  const archivedCountBadge = document.getElementById('archivedCountBadge');
  const autoPurgeSweepNote = document.getElementById('autoPurgeSweepNote');
  const archivedNotice = document.getElementById('archivedNotice');
  const dateColHeader = document.getElementById('dateColHeader');

  const searchInput = document.getElementById('searchInput');
  const rankFilter = document.getElementById('rankFilter');
  const statusFilter = document.getElementById('statusFilter');
  const refreshBtn = document.getElementById('refreshBtn');
  const tableBody = document.getElementById('applicationsTableBody');

  const statTotal = document.getElementById('statTotal');
  const statNew = document.getElementById('statNew');
  const statReview = document.getElementById('statReview');
  const statShortlisted = document.getElementById('statShortlisted');

  const dossierModal = document.getElementById('dossierModal');
  const dossierTitle = document.getElementById('dossierTitle');
  const dossierRef = document.getElementById('dossierRef');
  const dossierBody = document.getElementById('dossierBody');
  const closeDossierBtn = document.getElementById('closeDossierBtn');

  const settingsModal = document.getElementById('settingsModal');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const cancelSettingsBtn = document.getElementById('cancelSettingsBtn');
  const settingsForm = document.getElementById('settingsForm');
  const settingPhotoToggle = document.getElementById('settingPhotoToggle');
  const settingSigToggle = document.getElementById('settingSigToggle');
  const photoStatusTag = document.getElementById('photoStatusTag');
  const sigStatusTag = document.getElementById('sigStatusTag');
  const settingsFeedback = document.getElementById('settingsFeedback');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');

  // Delete / Archive / Purge Modal Elements
  const deleteModal = document.getElementById('deleteModal');
  const deleteModalTitle = document.getElementById('deleteModalTitle');
  const deleteCandidateSummary = document.getElementById('deleteCandidateSummary');
  const deleteTargetRefBadge = document.getElementById('deleteTargetRefBadge');
  const deleteRetentionHint = document.getElementById('deleteRetentionHint');
  const deleteModeField = document.getElementById('deleteModeField');
  const deleteModeSelect = document.getElementById('deleteModeSelect');
  const deleteReasonField = document.getElementById('deleteReasonField');
  const deleteReasonSelect = document.getElementById('deleteReasonSelect');
  const deleteNoteInput = document.getElementById('deleteNoteInput');
  const deleteNoteRequiredMark = document.getElementById('deleteNoteRequiredMark');
  const deletePermanentConfirmWrap = document.getElementById('deletePermanentConfirmWrap');
  const deletePermanentCheckbox = document.getElementById('deletePermanentCheckbox');
  const deleteRefEcho = document.getElementById('deleteRefEcho');
  const deleteConfirmRefInput = document.getElementById('deleteConfirmRefInput');
  const deleteFeedback = document.getElementById('deleteFeedback');
  const deleteForm = document.getElementById('deleteForm');
  const closeDeleteBtn = document.getElementById('closeDeleteBtn');
  const cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
  const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');

  // Users Modal Elements
  const usersModal = document.getElementById('usersModal');
  const closeUsersBtn = document.getElementById('closeUsersBtn');
  const createUserForm = document.getElementById('createUserForm');
  const createUserBtn = document.getElementById('createUserBtn');
  const newUserName = document.getElementById('newUserName');
  const newUserUsername = document.getElementById('newUserUsername');
  const newUserRole = document.getElementById('newUserRole');
  const newUserStatus = document.getElementById('newUserStatus');
  const usersFeedback = document.getElementById('usersFeedback');
  const usersTableBody = document.getElementById('usersTableBody');
  const tempPasswordBanner = document.getElementById('tempPasswordBanner');
  const tempPasswordHeading = document.getElementById('tempPasswordHeading');
  const tempPasswordTargetText = document.getElementById('tempPasswordTargetText');
  const tempPasswordValue = document.getElementById('tempPasswordValue');
  const copyTempPasswordBtn = document.getElementById('copyTempPasswordBtn');
  const copyTempFeedback = document.getElementById('copyTempFeedback');

  // Change Password Modal Elements
  const changePasswordModal = document.getElementById('changePasswordModal');
  const closeChangePwdBtn = document.getElementById('closeChangePwdBtn');
  const cancelChangePwdBtn = document.getElementById('cancelChangePwdBtn');
  const forcedLogoutBtn = document.getElementById('forcedLogoutBtn');
  const forcedPasswordNotice = document.getElementById('forcedPasswordNotice');
  const changePwdSubtitle = document.getElementById('changePwdSubtitle');
  const changePasswordForm = document.getElementById('changePasswordForm');
  const currentPasswordInput = document.getElementById('currentPasswordInput');
  const newPasswordInput = document.getElementById('newPasswordInput');
  const confirmPasswordInput = document.getElementById('confirmPasswordInput');
  const changePwdFeedback = document.getElementById('changePwdFeedback');
  const savePasswordBtn = document.getElementById('savePasswordBtn');
  const chkLen = document.getElementById('chkLen');
  const chkUpper = document.getElementById('chkUpper');
  const chkLower = document.getElementById('chkLower');
  const chkNum = document.getElementById('chkNum');
  const chkSpec = document.getElementById('chkSpec');
  const chkMatch = document.getElementById('chkMatch');

  // Audit Log Modal Elements
  const auditModal = document.getElementById('auditModal');
  const closeAuditBtn = document.getElementById('closeAuditBtn');
  const auditSearchInput = document.getElementById('auditSearchInput');
  const auditEventFilter = document.getElementById('auditEventFilter');
  const refreshAuditBtn = document.getElementById('refreshAuditBtn');
  const auditTableBody = document.getElementById('auditTableBody');

  function hasCapability(cap) {
    return Boolean(currentUser?.capabilities?.[cap]);
  }

  function applySessionState(meData) {
    currentUser = meData;
    csrf = meData.csrf || csrf;
    if (currentUserName) currentUserName.textContent = meData.name || meData.user || 'Staff';
    if (currentUserRoleBadge) {
      currentUserRoleBadge.textContent = meData.roleLabel || meData.role || 'Staff';
      currentUserRoleBadge.className = `admin-badge role-badge-${meData.role || 'crewing_officer'}`;
    }
    if (usersBtn) usersBtn.style.display = hasCapability('manage_users') ? 'inline-flex' : 'none';
    if (auditBtn) auditBtn.style.display = hasCapability('view_audit') ? 'inline-flex' : 'none';
    if (settingsBtn) settingsBtn.style.display = hasCapability('manage_settings') ? 'inline-flex' : 'none';
    if (archiveViewBar) archiveViewBar.style.display = hasCapability('view_archived') ? 'flex' : 'none';
    if (!hasCapability('view_archived')) {
      setViewMode('active', false);
    }
  }

  function setViewMode(mode, reload = true) {
    viewMode = mode === 'archived' && hasCapability('view_archived') ? 'archived' : 'active';
    viewActiveBtn?.classList.toggle('active', viewMode === 'active');
    viewArchivedBtn?.classList.toggle('active', viewMode === 'archived');
    viewActiveBtn?.setAttribute('aria-selected', viewMode === 'active' ? 'true' : 'false');
    viewArchivedBtn?.setAttribute('aria-selected', viewMode === 'archived' ? 'true' : 'false');
    if (archivedNotice) archivedNotice.style.display = viewMode === 'archived' ? 'block' : 'none';
    if (dateColHeader) dateColHeader.textContent = viewMode === 'archived' ? 'Applied / Archived' : 'Date Applied';
    if (reload) {
      pageOffset = 0;
      loadApplications();
    }
  }

  async function apiFetch(route, { method = 'GET', body = null, params = new URLSearchParams() } = {}) {
    const headers = {};
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = csrf;
    }
    const res = await fetch(apiUrl(route, params), {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined
    });
    const data = await responseData(res);
    if (res.status === 401) {
      showLogin();
      showLoginError(data.error || 'Your staff session expired. Sign in again.');
      const err = new Error(data.error || 'Session expired');
      err.handled = true;
      throw err;
    }
    if (res.status === 403 && data.code === 'PASSWORD_CHANGE_REQUIRED') {
      openChangePasswordModal(true);
      const err = new Error(data.error || 'Password change required.');
      err.handled = true;
      throw err;
    }
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Request failed.');
    }
    return data;
  }

  // Initialization
  document.addEventListener('DOMContentLoaded', () => {
    verifyAndLoad();
    initListeners();
  });

  function initListeners() {
    loginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      loginError.style.display = 'none';

      const username = document.getElementById('usernameInput')?.value;
      const password = document.getElementById('passwordInput')?.value;
      const button = loginForm.querySelector('button[type="submit"]');
      if (button.disabled) return;
      const label = button.textContent;
      button.disabled = true;
      button.textContent = 'Signing in…';

      try {
        const res = await fetch(apiUrl('admin/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const data = await responseData(res);

        if (res.ok && data.success && data.csrf) {
          const session = await fetch(apiUrl('admin/me'));
          if (session.status === 401) {
            throw new Error('Your sign-in session could not be saved. Enable cookies and use HTTPS on the hosted website; localhost HTTP needs local server configuration.');
          }
          const meData = await responseData(session);
          if (!session.ok || !meData.success) throw new Error(meData.error || 'The sign-in session could not be verified.');
          applySessionState(meData);
          document.getElementById('passwordInput').value = '';
          showApp();
          if (meData.forcePasswordChange) {
            openChangePasswordModal(true);
          } else {
            loadApplications();
          }
        } else {
          showLoginError(data.error || 'Authentication failed.');
        }
      } catch (err) {
        showLoginError(err instanceof TypeError ? 'Cannot connect to the sign-in service. Open this page through the PHP website server.' : err.message);
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    });

    async function doLogout() {
      try {
        await fetch(apiUrl('admin/logout'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
          body: '{}'
        });
      } catch { /* ignore */ }
      showLogin();
    }

    logoutBtn?.addEventListener('click', doLogout);
    forcedLogoutBtn?.addEventListener('click', doLogout);
    refreshBtn?.addEventListener('click', loadApplications);

    viewActiveBtn?.addEventListener('click', () => setViewMode('active'));
    viewArchivedBtn?.addEventListener('click', () => setViewMode('archived'));

    let searchTimeout = null;
    searchInput?.addEventListener('input', () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => { pageOffset = 0; loadApplications(); }, 300);
    });

    rankFilter?.addEventListener('change', () => { pageOffset = 0; loadApplications(); });
    statusFilter?.addEventListener('change', () => { pageOffset = 0; loadApplications(); });

    // Table action delegation
    tableBody?.addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-action="status"]');
      if (!sel) return;
      updateApplicationStatus(sel.dataset.id, sel.value, sel);
    });

    tableBody?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      if (action === 'view') {
        viewDossier(id);
      } else if (action === 'delete') {
        openDeleteModal(id, 'delete');
      } else if (action === 'purge') {
        openDeleteModal(id, 'purge_archived');
      } else if (action === 'restore') {
        restoreApplication(id, btn);
      }
    });

    closeDossierBtn?.addEventListener('click', () => { dossierModal.style.display = 'none'; });
    dossierModal?.addEventListener('click', (e) => { if (e.target === dossierModal) dossierModal.style.display = 'none'; });

    // Settings Modal
    function updateToggleTags() {
      if (photoStatusTag) {
        photoStatusTag.textContent = settingPhotoToggle?.checked ? 'STATUS: ENABLED' : 'STATUS: DISABLED (OFF)';
        photoStatusTag.style.borderColor = settingPhotoToggle?.checked ? 'var(--admin-lime)' : 'var(--admin-border)';
        photoStatusTag.style.color = settingPhotoToggle?.checked ? 'var(--admin-lime)' : 'var(--admin-sub)';
      }
      if (sigStatusTag) {
        sigStatusTag.textContent = settingSigToggle?.checked ? 'STATUS: ENABLED' : 'STATUS: DISABLED (OFF)';
        sigStatusTag.style.borderColor = settingSigToggle?.checked ? 'var(--admin-lime)' : 'var(--admin-border)';
        sigStatusTag.style.color = settingSigToggle?.checked ? 'var(--admin-lime)' : 'var(--admin-sub)';
      }
    }

    settingPhotoToggle?.addEventListener('change', updateToggleTags);
    settingSigToggle?.addEventListener('change', updateToggleTags);

    settingsBtn?.addEventListener('click', async () => {
      hideFeedback(settingsFeedback);
      settingsModal.style.display = 'flex';
      try {
        const data = await apiFetch('admin/settings');
        if (data.settings) {
          if (settingPhotoToggle) settingPhotoToggle.checked = Boolean(data.settings.enable_applicant_photo);
          if (settingSigToggle) settingSigToggle.checked = Boolean(data.settings.enable_applicant_signature);
          updateToggleTags();
        }
      } catch (err) {
        if (!err.handled) showFeedback(settingsFeedback, 'error', err.message || 'Could not load current settings.');
      }
    });

    function closeSettingsModal() { settingsModal.style.display = 'none'; }
    closeSettingsBtn?.addEventListener('click', closeSettingsModal);
    cancelSettingsBtn?.addEventListener('click', closeSettingsModal);
    settingsModal?.addEventListener('click', (e) => { if (e.target === settingsModal) closeSettingsModal(); });

    settingsForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (saveSettingsBtn) saveSettingsBtn.disabled = true;
      showFeedback(settingsFeedback, 'info', 'Saving intake settings...');
      try {
        await apiFetch('admin/settings', {
          method: 'POST',
          body: {
            enable_applicant_photo: Boolean(settingPhotoToggle?.checked),
            enable_applicant_signature: Boolean(settingSigToggle?.checked)
          }
        });
        showFeedback(settingsFeedback, 'success', '✓ Settings successfully saved! Changes apply immediately to the seafarer application form.');
        updateToggleTags();
        setTimeout(closeSettingsModal, 1200);
      } catch (err) {
        if (!err.handled) showFeedback(settingsFeedback, 'error', '⚠️ ' + (err.message || 'Error saving settings.'));
      } finally {
        if (saveSettingsBtn) saveSettingsBtn.disabled = false;
      }
    });

    // Delete / Purge Confirmation Modal
    function refreshDeleteValidation() {
      if (!deleteTarget) return;
      const isPurge = deleteContextMode === 'purge_archived' || deleteModeSelect?.value === 'purge';
      if (deletePermanentConfirmWrap) deletePermanentConfirmWrap.style.display = isPurge ? 'block' : 'none';
      if (deleteReasonSelect?.value === 'Other') {
        if (deleteNoteRequiredMark) deleteNoteRequiredMark.textContent = '(required for Other)';
      } else if (deleteNoteRequiredMark) {
        deleteNoteRequiredMark.textContent = '';
      }
      if (confirmDeleteBtn) {
        confirmDeleteBtn.textContent = isPurge ? '🔥 Permanently Purge' : '🗄️ Confirm Archive';
        const refOk = deleteConfirmRefInput?.value.trim() === deleteTarget.refNumber;
        const reasonOk = deleteContextMode === 'purge_archived'
          ? (deleteReasonSelect?.value !== 'Other' || Boolean(deleteNoteInput?.value.trim()))
          : (Boolean(deleteReasonSelect?.value) && (deleteReasonSelect.value !== 'Other' || Boolean(deleteNoteInput?.value.trim())));
        const permOk = !isPurge || Boolean(deletePermanentCheckbox?.checked);
        confirmDeleteBtn.disabled = !(refOk && reasonOk && permOk);
      }
    }

    deleteModeSelect?.addEventListener('change', refreshDeleteValidation);
    deleteReasonSelect?.addEventListener('change', refreshDeleteValidation);
    deleteNoteInput?.addEventListener('input', refreshDeleteValidation);
    deletePermanentCheckbox?.addEventListener('change', refreshDeleteValidation);
    deleteConfirmRefInput?.addEventListener('input', refreshDeleteValidation);

    function closeDeleteModal() {
      deleteModal.style.display = 'none';
      deleteTarget = null;
    }
    closeDeleteBtn?.addEventListener('click', closeDeleteModal);
    cancelDeleteBtn?.addEventListener('click', closeDeleteModal);
    deleteModal?.addEventListener('click', (e) => { if (e.target === deleteModal) closeDeleteModal(); });

    deleteForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!deleteTarget) return;
      hideFeedback(deleteFeedback);
      confirmDeleteBtn.disabled = true;
      const originalLabel = confirmDeleteBtn.textContent;
      confirmDeleteBtn.textContent = 'Processing...';
      try {
        const confirmRef = deleteConfirmRefInput.value.trim();
        const reason = deleteReasonSelect.value;
        const note = deleteNoteInput.value.trim();
        if (deleteContextMode === 'purge_archived') {
          await apiFetch(`admin/applications/${deleteTarget.id}/purge`, {
            method: 'POST',
            body: {
              confirmRef,
              reason,
              note,
              confirmPermanent: Boolean(deletePermanentCheckbox?.checked)
            }
          });
        } else {
          const mode = deleteModeSelect.value;
          await apiFetch(`admin/applications/${deleteTarget.id}/delete`, {
            method: 'POST',
            body: {
              confirmRef,
              reason,
              note,
              mode,
              confirmPermanent: Boolean(deletePermanentCheckbox?.checked)
            }
          });
        }
        closeDeleteModal();
        await loadApplications();
      } catch (err) {
        if (!err.handled) showFeedback(deleteFeedback, 'error', err.message || 'Delete request failed.');
      } finally {
        confirmDeleteBtn.textContent = originalLabel;
        refreshDeleteValidation();
      }
    });

    // User Management Modal
    usersBtn?.addEventListener('click', openUsersModal);
    closeUsersBtn?.addEventListener('click', () => { usersModal.style.display = 'none'; });
    usersModal?.addEventListener('click', (e) => { if (e.target === usersModal) usersModal.style.display = 'none'; });

    copyTempPasswordBtn?.addEventListener('click', async () => {
      const val = tempPasswordValue?.textContent || '';
      if (!val) return;
      try {
        await navigator.clipboard.writeText(val);
        copyTempFeedback.textContent = 'Copied!';
      } catch {
        copyTempFeedback.textContent = 'Copy manually from box above.';
      }
    });

    createUserForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideFeedback(usersFeedback);
      if (tempPasswordBanner) tempPasswordBanner.style.display = 'none';
      createUserBtn.disabled = true;
      const oldLabel = createUserBtn.textContent;
      createUserBtn.textContent = 'Creating...';
      try {
        const data = await apiFetch('admin/users', {
          method: 'POST',
          body: {
            name: newUserName.value.trim(),
            username: newUserUsername.value.trim(),
            role: newUserRole.value,
            status: newUserStatus.value
          }
        });
        createUserForm.reset();
        showTempPasswordBanner(data.user.username, data.temporaryPassword, 'User Created — Temporary Password (Shown Once)');
        showFeedback(usersFeedback, 'success', `Created ${data.user.name} (${data.user.roleLabel}).`);
        await loadUsers();
      } catch (err) {
        if (!err.handled) showFeedback(usersFeedback, 'error', err.message || 'Failed to create user.');
      } finally {
        createUserBtn.disabled = false;
        createUserBtn.textContent = oldLabel;
      }
    });

    usersTableBody?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-user-action]');
      if (!btn || btn.disabled) return;
      const userId = btn.dataset.userId;
      const action = btn.dataset.userAction;
      hideFeedback(usersFeedback);

      if (action === 'toggle-status') {
        const nextStatus = btn.dataset.nextStatus;
        btn.disabled = true;
        try {
          await apiFetch(`admin/users/${userId}/update`, {
            method: 'POST',
            body: { status: nextStatus }
          });
          showFeedback(usersFeedback, 'success', `Updated account status to ${nextStatus}.`);
          await loadUsers();
        } catch (err) {
          if (!err.handled) showFeedback(usersFeedback, 'error', err.message || 'Failed to update user.');
          btn.disabled = false;
        }
      } else if (action === 'reset-password') {
        if (!window.confirm('Generate a new one-time temporary password and force password change on next login?')) return;
        btn.disabled = true;
        try {
          const data = await apiFetch(`admin/users/${userId}/reset-password`, {
            method: 'POST',
            body: {}
          });
          showTempPasswordBanner(data.user.username, data.temporaryPassword, 'Password Reset — One-Time Temporary Password');
          showFeedback(usersFeedback, 'success', `Temporary password issued for ${data.user.username}.`);
          await loadUsers();
        } catch (err) {
          if (!err.handled) showFeedback(usersFeedback, 'error', err.message || 'Password reset failed.');
          btn.disabled = false;
        }
      }
    });

    usersTableBody?.addEventListener('change', async (e) => {
      const sel = e.target.closest('select[data-user-role]');
      if (!sel) return;
      const userId = sel.dataset.userId;
      const originalRole = sel.dataset.originalRole;
      const newRole = sel.value;
      if (newRole === originalRole) return;
      hideFeedback(usersFeedback);
      sel.disabled = true;
      try {
        await apiFetch(`admin/users/${userId}/update`, {
          method: 'POST',
          body: { role: newRole }
        });
        sel.dataset.originalRole = newRole;
        showFeedback(usersFeedback, 'success', 'User role updated successfully.');
        await loadUsers();
      } catch (err) {
        sel.value = originalRole;
        if (!err.handled) showFeedback(usersFeedback, 'error', err.message || 'Failed to update role.');
        sel.disabled = false;
      }
    });

    // Change Password Modal
    changePasswordBtn?.addEventListener('click', () => openChangePasswordModal(false));
    closeChangePwdBtn?.addEventListener('click', () => {
      if (!forcedPasswordLock) changePasswordModal.style.display = 'none';
    });
    cancelChangePwdBtn?.addEventListener('click', () => {
      if (!forcedPasswordLock) changePasswordModal.style.display = 'none';
    });
    changePasswordModal?.addEventListener('click', (e) => {
      if (e.target === changePasswordModal && !forcedPasswordLock) changePasswordModal.style.display = 'none';
    });

    function updatePasswordChecklist() {
      const val = newPasswordInput?.value || '';
      const conf = confirmPasswordInput?.value || '';
      const rules = [
        [chkLen, val.length >= 10, '10+ characters'],
        [chkUpper, /[A-Z]/.test(val), 'Uppercase letter'],
        [chkLower, /[a-z]/.test(val), 'Lowercase letter'],
        [chkNum, /[0-9]/.test(val), 'Number (0–9)'],
        [chkSpec, /[^a-zA-Z0-9]/.test(val), 'Special character'],
        [chkMatch, val.length > 0 && val === conf, 'Passwords match']
      ];
      for (const [el, ok, label] of rules) {
        if (!el) continue;
        el.classList.toggle('ok', ok);
        el.textContent = `${ok ? '✓' : '○'} ${label}`;
      }
    }

    newPasswordInput?.addEventListener('input', updatePasswordChecklist);
    confirmPasswordInput?.addEventListener('input', updatePasswordChecklist);

    changePasswordForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideFeedback(changePwdFeedback);
      savePasswordBtn.disabled = true;
      const oldText = savePasswordBtn.textContent;
      savePasswordBtn.textContent = 'Updating...';
      try {
        const data = await apiFetch('admin/change-password', {
          method: 'POST',
          body: {
            currentPassword: currentPasswordInput.value,
            newPassword: newPasswordInput.value,
            confirmPassword: confirmPasswordInput.value
          }
        });
        if (data.csrf) csrf = data.csrf;
        const wasForced = forcedPasswordLock;
        forcedPasswordLock = false;
        if (currentUser) currentUser.forcePasswordChange = false;
        changePasswordForm.reset();
        updatePasswordChecklist();
        showFeedback(changePwdFeedback, 'success', '✓ Password updated successfully.');
        setTimeout(() => {
          changePasswordModal.style.display = 'none';
          if (wasForced) loadApplications();
        }, 900);
      } catch (err) {
        if (!err.handled) showFeedback(changePwdFeedback, 'error', err.message || 'Could not update password.');
      } finally {
        savePasswordBtn.disabled = false;
        savePasswordBtn.textContent = oldText;
      }
    });

    // Audit Modal
    auditBtn?.addEventListener('click', () => {
      auditModal.style.display = 'flex';
      loadAuditLog();
    });
    closeAuditBtn?.addEventListener('click', () => { auditModal.style.display = 'none'; });
    auditModal?.addEventListener('click', (e) => { if (e.target === auditModal) auditModal.style.display = 'none'; });
    refreshAuditBtn?.addEventListener('click', loadAuditLog);
    auditEventFilter?.addEventListener('change', loadAuditLog);
    let auditSearchTimer = null;
    auditSearchInput?.addEventListener('input', () => {
      clearTimeout(auditSearchTimer);
      auditSearchTimer = setTimeout(loadAuditLog, 300);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (changePasswordModal?.style.display === 'flex' && !forcedPasswordLock) changePasswordModal.style.display = 'none';
      else if (deleteModal?.style.display === 'flex') closeDeleteModal();
      else if (dossierModal?.style.display === 'flex') dossierModal.style.display = 'none';
      else if (settingsModal?.style.display === 'flex') closeSettingsModal();
      else if (usersModal?.style.display === 'flex') usersModal.style.display = 'none';
      else if (auditModal?.style.display === 'flex') auditModal.style.display = 'none';
    });
  }

  function showTempPasswordBanner(username, tempPwd, headingText) {
    if (!tempPasswordBanner) return;
    tempPasswordHeading.textContent = headingText;
    tempPasswordTargetText.textContent = `Account: ${username}`;
    tempPasswordValue.textContent = tempPwd;
    copyTempFeedback.textContent = '';
    tempPasswordBanner.style.display = 'block';
  }

  function openChangePasswordModal(forced) {
    forcedPasswordLock = Boolean(forced);
    if (forcedPasswordLock) {
      for (const modal of [dossierModal, settingsModal, deleteModal, usersModal, auditModal]) {
        if (modal) modal.style.display = 'none';
      }
      deleteTarget = null;
    }
    if (changePasswordForm) changePasswordForm.reset();
    hideFeedback(changePwdFeedback);
    if (forcedPasswordNotice) forcedPasswordNotice.style.display = forcedPasswordLock ? 'block' : 'none';
    if (closeChangePwdBtn) closeChangePwdBtn.style.display = forcedPasswordLock ? 'none' : 'inline-block';
    if (cancelChangePwdBtn) cancelChangePwdBtn.style.display = forcedPasswordLock ? 'none' : 'inline-flex';
    if (forcedLogoutBtn) forcedLogoutBtn.style.display = forcedPasswordLock ? 'inline-flex' : 'none';
    if (changePwdSubtitle) {
      changePwdSubtitle.textContent = forcedPasswordLock
        ? 'Action required before viewing roster records'
        : 'Update your personal portal password';
    }
    if (chkLen) {
      for (const el of [chkLen, chkUpper, chkLower, chkNum, chkSpec, chkMatch]) {
        el.classList.remove('ok');
      }
      chkLen.textContent = '○ 10+ characters';
      chkUpper.textContent = '○ Uppercase letter';
      chkLower.textContent = '○ Lowercase letter';
      chkNum.textContent = '○ Number (0–9)';
      chkSpec.textContent = '○ Special character';
      chkMatch.textContent = '○ Passwords match';
    }
    changePasswordModal.style.display = 'flex';
  }

  function openDeleteModal(id, contextMode = 'delete') {
    const item = currentItems.find((row) => row.id === id);
    if (!item) return;
    deleteTarget = item;
    deleteContextMode = contextMode;
    hideFeedback(deleteFeedback);
    deleteForm?.reset();

    const isArchivedPurge = contextMode === 'purge_archived';
    if (deleteModalTitle) {
      deleteModalTitle.textContent = isArchivedPurge ? '🔥 Permanently Purge Archived Application' : '🗑️ Delete Application Reference';
    }
    if (deleteCandidateSummary) {
      deleteCandidateSummary.textContent = `${item.fullName} — ${item.positionApplied}`;
    }
    if (deleteTargetRefBadge) deleteTargetRefBadge.textContent = item.refNumber;
    if (deleteRefEcho) deleteRefEcho.textContent = item.refNumber;
    if (deleteModeField) deleteModeField.style.display = isArchivedPurge ? 'none' : 'flex';
    if (deleteReasonField) deleteReasonField.style.display = isArchivedPurge ? 'none' : 'flex';
    if (deleteReasonSelect) {
      deleteReasonSelect.required = !isArchivedPurge;
      deleteReasonSelect.disabled = isArchivedPurge;
    }
    if (deleteRetentionHint) {
      deleteRetentionHint.textContent = isArchivedPurge
        ? `Archived by ${item.deletedBy || 'Admin'} (${item.deleteReason || 'No reason recorded'}). Permanent purge deletes the DB record and all stored files immediately.`
        : 'By default, deleting moves this record to Archive where it is excluded from active KPI counts and auto-purged after 30 days.';
    }
    if (deleteModeSelect) deleteModeSelect.value = 'archive';
    if (deletePermanentConfirmWrap) deletePermanentConfirmWrap.style.display = isArchivedPurge ? 'block' : 'none';
    if (deletePermanentCheckbox) deletePermanentCheckbox.checked = false;
    if (deleteNoteRequiredMark) deleteNoteRequiredMark.textContent = '';
    if (confirmDeleteBtn) {
      confirmDeleteBtn.disabled = true;
      confirmDeleteBtn.textContent = isArchivedPurge ? '🔥 Permanently Purge' : '🗄️ Confirm Archive';
    }
    deleteModal.style.display = 'flex';
  }

  async function restoreApplication(id, btn) {
    const item = currentItems.find((row) => row.id === id);
    if (!item) return;
    if (!window.confirm(`Restore archived application ${item.refNumber} (${item.fullName}) back to the active roster?`)) return;
    btn.disabled = true;
    try {
      await apiFetch(`admin/applications/${id}/restore`, { method: 'POST', body: {} });
      await loadApplications();
    } catch (err) {
      if (!err.handled) alert(err.message || 'Failed to restore application.');
      btn.disabled = false;
    }
  }

  async function openUsersModal() {
    hideFeedback(usersFeedback);
    if (tempPasswordBanner) tempPasswordBanner.style.display = 'none';
    usersModal.style.display = 'flex';
    await loadUsers();
  }

  async function loadUsers() {
    try {
      const data = await apiFetch('admin/users');
      renderUsersTable(data.users || []);
    } catch (err) {
      if (!err.handled) {
        usersTableBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:#fca5a5;">${escapeHtml(err.message)}</td></tr>`;
      }
    }
  }

  function renderUsersTable(users) {
    if (!users.length) {
      usersTableBody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--admin-sub);">No staff users configured.</td></tr>';
      return;
    }
    usersTableBody.innerHTML = users.map((u) => {
      const isSelf = currentUser && u.username.toLowerCase() === String(currentUser.user || '').toLowerCase();
      const lastLogin = u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never signed in';
      const pwdFlag = u.forcePasswordChange ? '<span style="display:block;font-size:11px;color:#fbbf24;margin-top:2px;">⚠ Password change pending</span>' : '';
      const nextStatus = u.status === 'active' ? 'disabled' : 'active';
      const toggleLabel = u.status === 'active' ? 'Disable' : 'Activate';

      return `
        <tr>
          <td>
            <strong style="color:#fff;display:block;">${escapeHtml(u.name)} ${isSelf ? '<span style="font-size:10px;color:var(--admin-lime);">(You)</span>' : ''}</strong>
            <span style="font-size:11.5px;color:var(--admin-sub);font-family:'IBM Plex Mono',monospace;">${escapeHtml(u.username)}</span>
          </td>
          <td>
            <select class="admin-select" style="padding:4px 8px;font-size:11.5px;" data-user-role="1" data-user-id="${u.id}" data-original-role="${escapeHtml(u.role)}" ${isSelf ? 'disabled title="Cannot change your own role"' : ''}>
              <option value="superintendent_admin" ${u.role === 'superintendent_admin' ? 'selected' : ''}>Superintendent Admin</option>
              <option value="crewing_officer" ${u.role === 'crewing_officer' ? 'selected' : ''}>Crewing Officer</option>
              <option value="auditor" ${u.role === 'auditor' ? 'selected' : ''}>Read-Only / Auditor</option>
            </select>
          </td>
          <td>
            <span class="status-tag status-${escapeHtml(u.status)}">${escapeHtml(u.status)}</span>
          </td>
          <td>
            <span style="font-size:11.5px;color:var(--admin-sub);">${escapeHtml(lastLogin)}</span>
            ${pwdFlag}
          </td>
          <td style="text-align:right;">
            <div class="action-cluster">
              <button type="button" class="btn-action" data-user-action="reset-password" data-user-id="${u.id}">🔑 Reset Password</button>
              <button type="button" class="btn-action ${u.status === 'active' ? 'btn-danger' : 'btn-restore'}" data-user-action="toggle-status" data-user-id="${u.id}" data-next-status="${nextStatus}" ${isSelf ? 'disabled title="Cannot disable your own active account"' : ''}>
                ${toggleLabel}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function loadAuditLog() {
    const params = new URLSearchParams();
    const ev = auditEventFilter?.value || '';
    const search = auditSearchInput?.value.trim() || '';
    if (ev) params.set('event', ev);
    if (search) params.set('search', search);
    try {
      const data = await apiFetch('admin/audit', { params });
      const rows = data.events || [];
      if (!rows.length) {
        auditTableBody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--admin-sub);">No matching audit records found.</td></tr>';
        return;
      }
      auditTableBody.innerHTML = rows.map((row) => {
        const ts = new Date(row.createdAt).toISOString().replace('T', ' ').slice(0, 19);
        const roleTag = row.actorRole ? `<span style="display:block;font-size:10.5px;color:var(--admin-sub);">${escapeHtml(row.actorRole)}</span>` : '';
        const detailsText = row.details ? Object.entries(row.details)
          .filter(([, v]) => v !== null && v !== undefined && v !== '')
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
          .join(' • ') : '-';
        return `
          <tr>
            <td style="font-family:'IBM Plex Mono',monospace;font-size:11px;white-space:nowrap;">${escapeHtml(ts)}</td>
            <td><span class="ref-badge">${escapeHtml(row.event)}</span></td>
            <td><strong>${escapeHtml(row.actor)}</strong>${roleTag}</td>
            <td style="font-family:'IBM Plex Mono',monospace;font-size:11.5px;">${escapeHtml(row.targetRef || row.applicationId || '-')}</td>
            <td style="font-size:11.5px;color:var(--admin-sub);max-width:300px;word-break:break-word;">${escapeHtml(detailsText)}</td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      if (!err.handled) {
        auditTableBody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:#fca5a5;">${escapeHtml(err.message)}</td></tr>`;
      }
    }
  }

  async function verifyAndLoad() {
    try {
      const res = await fetch(apiUrl('admin/me'));
      if (res.ok) {
        const data = await responseData(res);
        applySessionState(data);
        showApp();
        if (data.forcePasswordChange) {
          openChangePasswordModal(true);
        } else {
          loadApplications();
        }
      } else {
        csrf = '';
        showLogin();
        if (res.status !== 401) showLoginError((await responseData(res)).error || 'The sign-in service is unavailable.');
      }
    } catch (e) {
      showLogin();
      showLoginError(e instanceof TypeError ? 'Cannot connect to the sign-in service. Open this page through the PHP website server.' : e.message);
    }
  }

  function showLogin() {
    csrf = '';
    currentUser = null;
    currentItems = [];
    deleteTarget = null;
    forcedPasswordLock = false;
    viewMode = 'active';
    rosterRequest++;
    for (const modal of [dossierModal, settingsModal, deleteModal, usersModal, changePasswordModal, auditModal]) {
      if (modal) modal.style.display = 'none';
    }
    for (const btn of [usersBtn, auditBtn, settingsBtn, archiveViewBar, tempPasswordBanner, archivedNotice]) {
      if (btn) btn.style.display = 'none';
    }
    if (tempPasswordValue) tempPasswordValue.textContent = '';
    if (tempPasswordTargetText) tempPasswordTargetText.textContent = '';
    if (archivedCountBadge) archivedCountBadge.textContent = '0';
    if (autoPurgeSweepNote) autoPurgeSweepNote.textContent = '';
    dossierBody.textContent = '';
    tableBody.textContent = '';
    if (usersTableBody) usersTableBody.textContent = '';
    if (auditTableBody) auditTableBody.textContent = '';
    updateStats({});
    document.getElementById('applicationPager')?.replaceChildren();
    loginScreen.style.display = 'block';
    adminApp.style.display = 'none';
  }

  function showApp() {
    loginScreen.style.display = 'none';
    adminApp.style.display = 'block';
  }

  async function loadApplications() {
    if (currentUser?.forcePasswordChange) {
      openChangePasswordModal(true);
      return;
    }
    const request = ++rosterRequest;
    const search = searchInput?.value.trim() || '';
    const rank = rankFilter?.value || '';
    const status = statusFilter?.value || '';

    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (rank) params.append('rank', rank);
    if (status) params.append('status', status);
    if (viewMode === 'archived' && hasCapability('view_archived')) params.set('archived', '1');
    params.set('limit', '50');
    params.set('offset', String(pageOffset));

    try {
      const data = await apiFetch('admin/applications', { params });
      if (request !== rosterRequest) return;

      if (pageOffset > 0 && pageOffset >= data.total) {
        pageOffset = Math.max(0, Math.floor((data.total - 1) / 50) * 50);
        return loadApplications();
      }
      currentItems = data.items || [];
      if (archivedCountBadge && typeof data.archivedCount === 'number') {
        archivedCountBadge.textContent = String(data.archivedCount);
      }
      if (autoPurgeSweepNote) {
        autoPurgeSweepNote.textContent = data.autoPurgedCount > 0
          ? `Auto-purged ${data.autoPurgedCount} expired archive record(s) (>30 days).`
          : '';
      }
      renderTable(currentItems);
      updateStats(data.stats || {});
      renderPager(data.total || 0);
    } catch (err) {
      if (request !== rosterRequest || err.handled) return;
      tableBody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#ef4444;">Error: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderPager(total) {
    const pager = document.getElementById('applicationPager');
    if (!pager) return;
    pager.replaceChildren();
    const info = document.createElement('span');
    info.textContent = total
      ? `${total} applications • Showing ${Math.min(pageOffset + 1, total)}–${Math.min(pageOffset + 50, total)}`
      : '0 applications';
    const buttons = document.createElement('div');
    buttons.className = 'action-cluster';
    for (const [label, offset] of [['Previous', pageOffset - 50], ['Next', pageOffset + 50]]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-action';
      button.textContent = label;
      button.disabled = offset < 0 || offset >= total;
      button.addEventListener('click', () => { pageOffset = offset; loadApplications(); });
      buttons.appendChild(button);
    }
    pager.append(info, buttons);
  }

  function updateStats(stats) {
    if (statTotal) statTotal.textContent = stats.total ?? 0;
    if (statNew) statNew.textContent = stats.submitted ?? 0;
    if (statReview) statReview.textContent = stats.under_review ?? 0;
    if (statShortlisted) statShortlisted.textContent = stats.shortlisted ?? 0;
  }

  function statusLabel(status) {
    return {
      submitted: 'Submitted',
      under_review: 'Under Review',
      shortlisted: 'Shortlisted',
      rejected: 'Rejected'
    }[status] || status;
  }

  function renderTable(items) {
    if (!items.length) {
      const emptyMsg = viewMode === 'archived'
        ? 'No archived applications found.'
        : 'No seafarer applications found matching criteria.';
      tableBody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:36px;color:var(--admin-sub);">${emptyMsg}</td></tr>`;
      return;
    }

    const canUpdateStatus = hasCapability('update_status') && viewMode === 'active';
    const canDelete = hasCapability('delete_applications') && viewMode === 'active';
    const canRestore = hasCapability('restore_applications') && viewMode === 'archived';
    const canPurge = hasCapability('purge_applications') && viewMode === 'archived';

    tableBody.innerHTML = items.map((item) => {
      const dateFormatted = new Date(item.submittedAt).toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric'
      });

      const archiveCellDetails = viewMode === 'archived' && item.deletedAt
        ? `<div style="font-size:11px;color:#fcd34d;margin-top:3px;">Archived ${new Date(item.deletedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} by ${escapeHtml(item.deletedBy || 'Admin')}</div>
           <div style="font-size:10.5px;color:var(--admin-sub);">Purge in ${item.daysRemaining ?? 30}d (${escapeHtml(item.deleteReason || '-')})</div>`
        : '';

      const lowerAcceptable = item.rankLowerAcceptable === 'YES'
        ? '<span style="font-size:10px;color:#fbbf24;display:block;">(Accepts lower rank)</span>'
        : '';

      const docxDownloadUrl = escapeHtml(apiUrl(`admin/applications/${item.id}/download/docx`));
      const cvDownloadUrl = escapeHtml(apiUrl(`admin/applications/${item.id}/download/cv`));

      const statusCell = canUpdateStatus
        ? `<select class="admin-select" style="padding:4px 8px;font-size:11px;" data-action="status" data-id="${item.id}" data-original-status="${escapeHtml(item.status)}" ${!item.hasDocx ? 'disabled' : ''}>
            ${!item.hasDocx ? `<option>${escapeHtml(item.status)}</option>` : ''}
            <option value="submitted" ${item.status === 'submitted' ? 'selected' : ''}>Submitted</option>
            <option value="under_review" ${item.status === 'under_review' ? 'selected' : ''}>Under Review</option>
            <option value="shortlisted" ${item.status === 'shortlisted' ? 'selected' : ''}>Shortlisted</option>
            <option value="rejected" ${item.status === 'rejected' ? 'selected' : ''}>Rejected</option>
          </select>`
        : `<span class="status-tag status-${escapeHtml(item.status)}">${escapeHtml(statusLabel(item.status))}</span>`;

      const actionButtons = [
        `<button type="button" class="btn-action" data-action="view" data-id="${item.id}">👁️ View Bio-Data</button>`,
        item.hasDocx
          ? `<a href="${docxDownloadUrl}" class="btn-action btn-docx" title="Download Form RPS 01-A (Word Document)" download>📑 Form RPS 01-A (.docx)</a>`
          : '',
        `<a href="${cvDownloadUrl}" class="btn-action" title="Download Candidate Uploaded CV" download>📄 CV (${item.cvSizeKb} KB)</a>`,
        canDelete ? `<button type="button" class="btn-action btn-danger" data-action="delete" data-id="${item.id}">🗑️ Delete</button>` : '',
        canRestore ? `<button type="button" class="btn-action btn-restore" data-action="restore" data-id="${item.id}">♻️ Restore</button>` : '',
        canPurge ? `<button type="button" class="btn-action btn-danger" data-action="purge" data-id="${item.id}">🔥 Purge</button>` : ''
      ].filter(Boolean).join('');

      return `
        <tr data-id="${item.id}">
          <td><span class="ref-badge">${escapeHtml(item.refNumber)}</span></td>
          <td>
            <strong style="color:#fff;display:block;">${escapeHtml(item.fullName)}</strong>
            <span style="font-size:11px;color:var(--admin-sub);">${escapeHtml(item.email)}</span>
          </td>
          <td>
            <strong>${escapeHtml(item.positionApplied)}</strong>
            ${lowerAcceptable}
          </td>
          <td>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:11.5px;">${escapeHtml(item.indosNumber || item.cdcNumber || '-')}</span>
          </td>
          <td>${escapeHtml(item.phone)}</td>
          <td>
            ${dateFormatted}
            ${archiveCellDetails}
          </td>
          <td>${statusCell}</td>
          <td style="text-align:right;">
            <div class="action-cluster">${actionButtons}</div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function updateApplicationStatus(id, newStatus, select) {
    if (!select || select.disabled || !hasCapability('update_status')) return;
    const originalStatus = select.dataset.originalStatus;
    if (newStatus === originalStatus) return;
    select.disabled = true;
    try {
      await apiFetch(`admin/applications/${id}/status`, {
        method: 'POST',
        body: { status: newStatus }
      });
      select.dataset.originalStatus = newStatus;
      await loadApplications();
    } catch (e) {
      select.value = originalStatus;
      if (!e.handled) alert(e instanceof TypeError ? 'Error communicating with server.' : e.message);
    } finally {
      if (select.isConnected) select.disabled = false;
    }
  }

  async function viewDossier(id) {
    try {
      const data = await apiFetch(`admin/applications/${id}`);
      const app = data.application;
      const raw = app.rawData || {};
      Object.assign(app, {
        rankLowerAcceptable: raw.accept_lower_rank,
        dateAvailability: raw.date_availability,
        dob: raw.dob,
        nationality: raw.nationality,
        cdcNumber: raw.cdc_indian_no,
        passportNumber: raw.passport_no
      });

      dossierTitle.textContent = `${app.fullName} - ${app.positionApplied}`;
      dossierRef.textContent = `Ref: ${app.refNumber} • Applied: ${new Date(app.submittedAt).toLocaleString()}`;

      const archivedBanner = app.deletedAt
        ? `<div class="admin-feedback feedback-error" style="display:block;margin-top:0;">
             <strong>Archived Record:</strong> Deleted on ${escapeHtml(new Date(app.deletedAt).toLocaleString())} by <strong>${escapeHtml(app.deletedBy || 'Admin')}</strong>.
             Reason: ${escapeHtml(app.deleteReason || '-')}. Auto-purge scheduled in ${app.daysRemaining ?? 30} day(s).
           </div>`
        : '';

      dossierBody.innerHTML = `
        ${archivedBanner}
        <div class="dossier-sec">
          <div class="dossier-title">1. Position &amp; Personal Identification</div>
          <div class="dossier-grid">
            <div class="dossier-item"><span>Position Applied</span><strong>${escapeHtml(app.positionApplied)}</strong></div>
            <div class="dossier-item"><span>Accept Lower Rank</span><strong>${escapeHtml(app.rankLowerAcceptable)}</strong></div>
            <div class="dossier-item"><span>Availability Date</span><strong>${escapeHtml(app.dateAvailability || 'Immediate')}</strong></div>
            <div class="dossier-item"><span>Date of Birth</span><strong>${escapeHtml(app.dob || '-')}</strong></div>
            <div class="dossier-item"><span>Place of Birth</span><strong>${escapeHtml(raw.pob || '-')}</strong></div>
            <div class="dossier-item"><span>Nationality</span><strong>${escapeHtml(app.nationality || 'Indian')}</strong></div>
            <div class="dossier-item"><span>Marital Status</span><strong>${escapeHtml(raw.marital_status || '-')}</strong></div>
            <div class="dossier-item"><span>Nearest Airport</span><strong>${escapeHtml(raw.nearest_airport || '-')}</strong></div>
            <div class="dossier-item"><span>Height / Weight</span><strong>${escapeHtml(raw.height_cm || '-')} cm / ${escapeHtml(raw.weight_kg || '-')} kg</strong></div>
            <div class="dossier-item"><span>Boiler Suit &bull; Shoes</span><strong>Size ${escapeHtml(raw.boiler_suit_size || '-')} &bull; Shoe ${escapeHtml(raw.shoe_size || '-')}</strong></div>
          </div>
          <div style="margin-top:12px;font-size:12px;">
            <div style="color:var(--admin-sub);">Permanent Address:</div>
            <div style="color:#fff;margin-top:2px;">${escapeHtml(raw.permanent_address || '-')} (PIN: ${escapeHtml(raw.permanent_postcode || '-')})</div>
          </div>
        </div>

        <div class="dossier-sec">
          <div class="dossier-title">2. Next of Kin &amp; Family Dependents</div>
          <div class="dossier-grid">
            <div class="dossier-item"><span>Next of Kin Name</span><strong>${escapeHtml(raw.kin_name || '-')}</strong></div>
            <div class="dossier-item"><span>Relationship</span><strong>${escapeHtml(raw.kin_relationship || '-')}</strong></div>
            <div class="dossier-item"><span>Kin Telephone</span><strong>${escapeHtml(raw.kin_phone_primary || '-')}</strong></div>
            <div class="dossier-item"><span>Kin Address</span><strong>${escapeHtml(raw.kin_address || '-')}</strong></div>
          </div>
        </div>

        <div class="dossier-sec">
          <div class="dossier-title">3. Maritime Registry (INDOS, CDC &amp; CoC)</div>
          <div class="dossier-grid">
            <div class="dossier-item"><span>INDOS Number</span><strong style="color:var(--admin-lime);font-family:'IBM Plex Mono';">${escapeHtml(app.indosNumber || '-')}</strong></div>
            <div class="dossier-item"><span>Indian CDC No</span><strong>${escapeHtml(app.cdcNumber || '-')}</strong></div>
            <div class="dossier-item"><span>Passport Number</span><strong>${escapeHtml(app.passportNumber || '-')}</strong></div>
            <div class="dossier-item"><span>Passport Expiry</span><strong>${escapeHtml(raw.passport_doe || '-')}</strong></div>
            <div class="dossier-item"><span>Indian CoC</span><strong>${escapeHtml(raw.coc_indian_no || '-')} (${escapeHtml(raw.coc_indian_rank || '-')})</strong></div>
            <div class="dossier-item"><span>Panama / Foreign CoC</span><strong>${escapeHtml(raw.coc_panama_no || raw.coc_other_no || '-')}</strong></div>
          </div>
        </div>

        <div class="dossier-sec">
          <div class="dossier-title">4. Wages &amp; Banking Details</div>
          <div class="dossier-grid">
            <div class="dossier-item"><span>Last Drawn Wages</span><strong>${escapeHtml(raw.last_drawn_wages || '-')}</strong></div>
            <div class="dossier-item"><span>Expected Wages</span><strong>${escapeHtml(raw.expected_wages || '-')}</strong></div>
            <div class="dossier-item"><span>Savings Bank &amp; Account</span><strong>${escapeHtml(raw.bank_name || '-')} • A/C ${escapeHtml(raw.bank_account_no || '-')}</strong></div>
            <div class="dossier-item"><span>Bank IFSC Code</span><strong>${escapeHtml(raw.bank_ifsc || '-')}</strong></div>
            <div class="dossier-item"><span>NRI Account</span><strong>${escapeHtml(raw.nri_bank_name || 'None')} (${escapeHtml(raw.nri_account_no || '-')})</strong></div>
          </div>
        </div>

        <div class="dossier-sec">
          <div class="dossier-title">5. Technical Experience &amp; Vetting</div>
          <div class="dossier-grid">
            <div class="dossier-item"><span>Trading Areas</span><strong>${escapeHtml(raw.trading_areas || 'Worldwide')}</strong></div>
            <div class="dossier-item"><span>CDI Inspection</span><strong>${escapeHtml(raw.cdi_inspection || 'No')} (${escapeHtml(raw.cdi_details || '-')})</strong></div>
            <div class="dossier-item"><span>Oil Major Inspections</span><strong>${escapeHtml(raw.oil_major_inspections || '-')}</strong></div>
            <div class="dossier-item"><span>Drydocking Experience</span><strong>${escapeHtml(raw.drydock_experience || '-')}</strong></div>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:16px;">
          ${app.hasDocx ? `<a href="${escapeHtml(apiUrl(`admin/applications/${app.id}/download/docx`))}" class="btn-action btn-docx" style="padding:10px 18px;font-size:13px;" download>
            📥 Download Form RPS 01-A (DOCX)
          </a>` : ''}
          <a href="${escapeHtml(apiUrl(`admin/applications/${app.id}/download/cv`))}" class="btn-action" style="padding:10px 18px;font-size:13px;" download>
            📄 Download Uploaded CV
          </a>
        </div>
      `;

      const complete = document.createElement('details');
      const heading = document.createElement('summary');
      heading.textContent = 'All submitted fields and repeatable records';
      complete.appendChild(heading);
      for (const [name, value] of Object.entries(raw)) {
        if (value === '' || Array.isArray(value) && !value.length) continue;
        const block = document.createElement('div');
        block.className = 'dossier-sec';
        const label = document.createElement('strong');
        label.textContent = name.replaceAll('_', ' ');
        const content = document.createElement('pre');
        content.style.whiteSpace = 'pre-wrap';
        content.style.overflowWrap = 'anywhere';
        content.textContent = Array.isArray(value)
          ? value.map((row, i) => (i + 1) + '. ' + Object.entries(row).filter(([, v]) => v).map(([k, v]) => k.replaceAll('_', ' ') + ': ' + v).join('\n')).join('\n\n')
          : String(value);
        block.append(label, content);
        complete.appendChild(block);
      }
      dossierBody.appendChild(complete);

      dossierModal.style.display = 'flex';
    } catch (e) {
      if (!e.handled) alert(e.message || 'Error fetching dossier.');
    }
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
})();
