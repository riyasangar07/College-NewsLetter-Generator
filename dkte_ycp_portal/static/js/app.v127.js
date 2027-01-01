
function getActiveDepartmentId() {
    return state.adminEditingDepartment || (state.currentUser && state.currentUser.department_id) || '';
}

function exitAdminEditorMode() {
    state.adminEditingDepartment = null;
    navigateTo('admin-dashboard');
}

const _activeActionLocks = new Set();

async function withFormLock(form, loadingText, asyncFn) {
    if (!form) return;
    if (form.dataset.submitting === 'true') return;
    form.dataset.submitting = 'true';
    const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
    const origHtml = submitBtn ? submitBtn.innerHTML : '';
    const origDisabled = submitBtn ? submitBtn.disabled : false;
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('opacity-60', 'cursor-not-allowed');
        if (submitBtn.tagName === 'BUTTON') {
            submitBtn.innerHTML = `<span class="inline-flex items-center justify-center gap-1.5"><svg class="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path></svg><span>${loadingText}</span></span>`;
        }
    }
    try {
        await asyncFn();
    } finally {
        form.dataset.submitting = 'false';
        if (submitBtn) {
            submitBtn.disabled = origDisabled;
            submitBtn.classList.remove('opacity-60', 'cursor-not-allowed');
            if (submitBtn.tagName === 'BUTTON') {
                submitBtn.innerHTML = origHtml;
            }
        }
    }
}

async function withActionLock(lockKey, btn, loadingText, asyncFn) {
    if (_activeActionLocks.has(lockKey)) return;
    _activeActionLocks.add(lockKey);
    const origHtml = btn ? btn.innerHTML : '';
    const origDisabled = btn ? btn.disabled : false;
    if (btn) {
        btn.disabled = true;
        btn.classList.add('opacity-60', 'cursor-not-allowed');
        if (loadingText) btn.innerHTML = loadingText;
    }
    try {
        await asyncFn();
    } finally {
        _activeActionLocks.delete(lockKey);
        if (btn) {
            btn.disabled = origDisabled;
            btn.classList.remove('opacity-60', 'cursor-not-allowed');
            btn.innerHTML = origHtml;
        }
    }
}

async function compressImageFile(file, maxDim = 1600, quality = 0.82) {
    if (!file || !file.type || !file.type.startsWith('image/') || file.size <= 400 * 1024) {
        return file;
    }
    return new Promise((resolve) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
            URL.revokeObjectURL(url);
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
                if (width >= height) {
                    height = Math.round((height * maxDim) / width);
                    width = maxDim;
                } else {
                    width = Math.round((width * maxDim) / height);
                    height = maxDim;
                }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) { resolve(file); return; }
            ctx.drawImage(img, 0, 0, width, height);
            canvas.toBlob((blob) => {
                if (blob && blob.size < file.size) {
                    const outName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
                    resolve(new File([blob], outName, { type: 'image/jpeg' }));
                } else {
                    resolve(file);
                }
            }, 'image/jpeg', quality);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve(file);
        };
        img.src = url;
    });
}

async function prepareFormDataForUpload(formData) {
    for (const [key, value] of Array.from(formData.entries())) {
        if (value instanceof File) {
            if (value.size === 0) {
                formData.delete(key);
                continue;
            }
            const processed = await compressImageFile(value);
            if (processed.size > 4.2 * 1024 * 1024) {
                return `File "${processed.name}" is larger than 4 MB. Please upload a smaller file.`;
            }
            formData.set(key, processed, processed.name);
        }
    }
    return null;
}

function canManageDepartment(deptId) {
    if (!state.currentUser) return false;
    const role = state.currentUser.role;
    if (['MAIN_ADMIN', 'PRINCIPAL', 'SUPER_ADMIN'].includes(role)) return true;
    if (['HOD', 'EDITOR', 'FACULTY', 'STAFF'].includes(role)) {
        if (!deptId) return true;
        return String(state.currentUser.department_id) === String(deptId);
    }
    return false;
}

function getCookie(name) {
    let cookieValue = null;
    if (document.cookie && document.cookie !== '') {
        const cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            const cookie = cookies[i].trim();
            if (cookie.substring(0, name.length + 1) === (name + '=')) {
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
                break;
            }
        }
    }
    return cookieValue;
}

// DKTE YCP Diploma Newsletter Portal - Application Engine

// Global State
const state = {
    currentView: 'landing',
    historyStack: ['landing'],
    currentUser: null,
    departments: [],
    selectedDepartment: null,
    selectedDepartmentData: null,
    newsletters: [],
    activeDashboardTab: 'about',
    activeStaffTab: 'details',
    activeAdminTab: 'analytics',
    deptSubViews: {
        activities: 'cards',
        toppers: 'cards',
        alumni_talks: 'cards',
        mous: 'cards',
        placements: 'cards'
    },
    activityFilterType: 'all',
    cachedActivities: null,
    cachedDeptActivities: {},
    cachedDepartmentDetails: {},
    cachedStaffDeptData: {},
    cachedSubmissions: {},
    cachedStudents: {},
    cachedAdminStats: null,
    cachedAllFaculty: null,
    cachedAdminStaff: null,
    cachedGlobalItems: null,
    cachedOfficeLoaded: false,
    searchQuery: '',
    charts: {}
};

function invalidatePortalCaches(deptCode = null) {
    state.cachedActivities = null;
    state.cachedSubmissions = {};
    state.cachedStudents = {};
    state.cachedAdminStats = null;
    state.cachedAllFaculty = null;
    state.cachedAdminStaff = null;
    state.cachedGlobalItems = null;
    state.cachedOfficeLoaded = false;
    if (deptCode) {
        delete state.cachedDepartmentDetails[deptCode];
        delete state.cachedStaffDeptData[deptCode];
        delete state.cachedDeptActivities[deptCode];
    } else {
        state.cachedDepartmentDetails = {};
        state.cachedStaffDeptData = {};
        state.cachedDeptActivities = {};
    }
}

async function fetchDepartmentSubmissions(deptId, statusFilter = '') {
    const allKey = `${deptId}:ALL`;
    if (state.cachedSubmissions[allKey]) {
        const all = state.cachedSubmissions[allKey];
        return statusFilter ? all.filter(item => item.status === statusFilter) : all;
    }
    const key = `${deptId}:${statusFilter || 'ALL'}`;
    if (state.cachedSubmissions[key]) {
        return state.cachedSubmissions[key];
    }
    const qs = statusFilter ? `status=${encodeURIComponent(statusFilter)}&department=${deptId}` : `department=${deptId}`;
    const res = await fetch(`/api/staff/submissions/?${qs}`);
    if (!res.ok) return [];
    const data = await res.json();
    state.cachedSubmissions[key] = data;
    return data;
}

function mapDepartmentActivitiesPayload(payload) {
    const activities = [];
    (payload.expert_lectures || []).forEach(item => activities.push({ ...item, _modelType: 'expert-lectures', _typeLabel: 'Expert Lecture', _title: item.topic, _desc: `Conducted by <span class="font-semibold text-slate-800 dark:text-slate-200">${item.expert_name}</span> for ${item.year_semester || ''} students.`, date_of_lecture: item.date_of_lecture }));
    (payload.industrial_visits || []).forEach(item => activities.push({ ...item, _modelType: 'industrial-visits', _typeLabel: 'Industrial Visit', _title: item.name_of_industry, _desc: `Visit to ${item.name_of_industry} (${item.year_semester || item.class_year || ''}). Beneficiaries: <span class="font-semibold text-slate-800 dark:text-slate-200">${item.no_of_beneficiary}</span>`, date_of_lecture: item.date_of_visit }));
    (payload.cocurricular || []).forEach(item => activities.push({ ...item, _modelType: 'cocurricular', _typeLabel: 'Co-Curricular', _title: item.type_of_activity, _desc: `Participant: <span class="font-semibold text-slate-800 dark:text-slate-200">${(item.participant_name || '') + (item.participant_enrollment_no ? ' (' + item.participant_enrollment_no + ')' : '')}</span> ${(item.award_prize || item.prize) ? '• 🏆 Prize: ' + (item.award_prize || item.prize) : ''}`, date_of_lecture: item.date }));
    (payload.extracurricular || []).forEach(item => activities.push({ ...item, _modelType: 'extracurricular', _typeLabel: 'Extra-Curricular', _title: item.type_of_activity, _desc: `Participant: <span class="font-semibold text-slate-800 dark:text-slate-200">${(item.participant_name || '') + (item.participant_enrollment_no ? ' (' + item.participant_enrollment_no + ')' : '')}</span> ${(item.award_prize || item.prize) ? '• 🏆 Prize: ' + (item.award_prize || item.prize) : ''}`, date_of_lecture: item.date }));
    (payload.alumni_talks || []).forEach(item => activities.push({ ...item, _modelType: 'alumni-talks', _typeLabel: 'Alumni Talk', _title: item.topic, _desc: `Alumni Speaker: <span class="font-semibold text-slate-800 dark:text-slate-200">${item.alumni_name}</span> (${item.designation_organization || 'Alumni'})`, date_of_lecture: item.date_of_talk }));
    activities.sort((a, b) => b.id - a.id);
    return activities;
}

// UI Elements Cache
const elements = {
    mainContent: document.getElementById('main-content'),
    body: document.getElementById('body-root'),
    toastContainer: document.getElementById('toast-container'),
    mobileMenu: document.getElementById('mobile-menu'),
    modalWrapper: document.getElementById('global-modal-wrapper'),
    modalBox: document.getElementById('global-modal-box'),
    authNavContainer: document.getElementById('auth-nav-container'),
    mobileAuthContainer: document.getElementById('mobile-auth-container')
};

// ==========================================
// INITIALIZATION
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    checkAuthStatus();
    loadDepartments();
    
    // Set up popstate or initial render
    navigateTo('landing');
});

// ==========================================
// NAVIGATION & ROUTING
// ==========================================
function navigateTo(viewName, params = {}) {
    // Hide all views
    document.querySelectorAll('.view-section').forEach(section => {
        section.classList.add('hidden');
    });

    state.currentView = viewName;
    if (state.historyStack[state.historyStack.length - 1] !== viewName) {
        state.historyStack.push(viewName);
    }

    const viewElement = document.getElementById(`view-${viewName}`);
    if (viewElement) {
        viewElement.classList.remove('hidden');
        viewElement.classList.add('animate-fade-in');
    }

    // Custom view trigger handlers
    if (viewName === 'landing') {
        renderLanding();
    } else if (viewName === 'all-newsletters') {
        renderAllNewsletters();
    } else if (viewName === 'dept-dashboard' && (params.code || (state.selectedDepartment && state.selectedDepartment.code))) {
        loadDepartmentDashboard(params.code || state.selectedDepartment.code);
    } else if (viewName === 'admin-dashboard') {
        loadAdminDashboard();
    } else if (viewName === 'office-dashboard') {
        loadOfficeDashboard(true);
    } else if (viewName === 'temp-dashboard') {
        loadTempDashboard();
    } else if (viewName === 'staff-dashboard') {
        loadStaffDashboard();
    } else if (viewName === 'contact-general') {
        renderGeneralContactForm();
    }

    // Refresh icons
    if (window.lucide) {
        window.lucide.createIcons();
    }

    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function navigateBack() {
    if (state.historyStack.length > 1) {
        state.historyStack.pop(); // Remove current view
        const prevView = state.historyStack[state.historyStack.length - 1];
        navigateTo(prevView);
    } else {
        navigateTo('landing');
    }
}

function scrollToSection(id) {
    // If not on landing page, go to landing page first
    if (state.currentView !== 'landing') {
        navigateTo('landing');
        setTimeout(() => {
            const el = document.getElementById(id);
            if (el) el.scrollIntoView({ behavior: 'smooth' });
        }, 100);
    } else {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
}

// ==========================================
// TOAST ALERT SYSTEM
// ==========================================
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `pointer-events-auto w-full sm:w-auto flex items-center gap-3 px-4 py-3 sm:px-5 sm:py-4 bg-white border rounded-2xl shadow-xl animate-fade-in transition-all duration-300 max-w-sm dark:bg-dkte-darkCard ${
        type === 'success' ? 'border-green-500/30 bg-green-50/50 dark:bg-green-950/20' :
        type === 'error' ? 'border-red-500/30 bg-red-50/50 dark:bg-red-950/20' :
        'border-blue-500/30 bg-blue-50/50 dark:bg-blue-950/20'
    }`;

    let icon = 'info';
    let iconColor = 'text-blue-500';
    if (type === 'success') {
        icon = 'check-circle';
        iconColor = 'text-green-500';
    } else if (type === 'error') {
        icon = 'alert-triangle';
        iconColor = 'text-red-500';
    }

    toast.innerHTML = `
        <i data-lucide="${icon}" class="w-5 h-5 ${iconColor}"></i>
        <div class="flex-grow text-xs font-semibold text-slate-800 dark:text-slate-200">${message}</div>
        <button onclick="this.parentElement.remove()" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
    `;

    elements.toastContainer.appendChild(toast);
    
    if (window.lucide) {
        window.lucide.createIcons();
    }

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-10px)';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// ==========================================
// THEME CONTROL (DARK/LIGHT MODE)
// ==========================================
function initTheme() {
    if (localStorage.theme === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
        document.getElementById('theme-sun-icon').classList.remove('hidden');
        document.getElementById('theme-moon-icon').classList.add('hidden');
    } else {
        document.documentElement.classList.remove('dark');
        document.getElementById('theme-sun-icon').classList.add('hidden');
        document.getElementById('theme-moon-icon').classList.remove('hidden');
    }
}

function toggleDarkMode() {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.theme = isDark ? 'dark' : 'light';
    
    if (isDark) {
        document.getElementById('theme-sun-icon').classList.remove('hidden');
        document.getElementById('theme-moon-icon').classList.add('hidden');
        showToast('Switched to Dark Mode', 'info');
    } else {
        document.getElementById('theme-sun-icon').classList.add('hidden');
        document.getElementById('theme-moon-icon').classList.remove('hidden');
        showToast('Switched to Light Mode', 'info');
    }
}

function toggleMobileMenu() {
    const isHidden = elements.mobileMenu.classList.toggle('hidden');
    document.getElementById('menu-burger-icon').classList.toggle('hidden', !isHidden);
    document.getElementById('menu-close-icon').classList.toggle('hidden', isHidden);
}

// ==========================================
// AUTHENTICATION FLOW
// ==========================================
async function checkAuthStatus() {
    try {
        const response = await fetch('/api/auth/status/');
        if (response.ok) {
            const data = await response.json();
            state.currentUser = data;
            renderAuthNavbar(true);
        } else {
            state.currentUser = null;
            renderAuthNavbar(false);
        }
    } catch (err) {
        state.currentUser = null;
        renderAuthNavbar(false);
    }
}

function renderAuthNavbar(isLoggedIn) {
    if (isLoggedIn && state.currentUser) {
        const dashboardBtn = (state.currentUser.role === 'MAIN_ADMIN' || state.currentUser.role === 'PRINCIPAL')
            ? `<button onclick="navigateTo('admin-dashboard')" class="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white rounded-xl shadow-md transition-all flex items-center gap-1.5"><i data-lucide="shield-check" class="w-3.5 h-3.5"></i> ${state.currentUser.role === 'PRINCIPAL' ? 'Principal Dashboard' : 'Super Admin Panel'}</button>`
            : (state.currentUser.role === 'OFFICE_DEAN' 
                ? `<button onclick="navigateTo('office-dashboard')" class="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-blue-700 to-blue-800 hover:from-blue-800 hover:to-blue-950 text-white rounded-xl shadow-md transition-all flex items-center gap-1.5"><i data-lucide="building" class="w-3.5 h-3.5"></i> Office Dashboard</button>`
                : `<button onclick="navigateTo('staff-dashboard')" class="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-blue-700 to-blue-800 hover:from-blue-800 hover:to-blue-950 text-white rounded-xl shadow-md transition-all flex items-center gap-1.5"><i data-lucide="sliders" class="w-3.5 h-3.5"></i> ${state.currentUser.role} Dashboard ${state.currentUser.department_code ? '(' + state.currentUser.department_code + ')' : ''}</button>`);

        const navHtml = `
            <div class="flex items-center gap-3">
                ${dashboardBtn}
                <button onclick="handleLogout()" class="p-2 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-500 hover:text-red-500 transition-colors" title="Log Out">
                    <i data-lucide="log-out" class="w-4 h-4"></i>
                </button>
            </div>
        `;
        elements.authNavContainer.innerHTML = navHtml;
        elements.mobileAuthContainer.innerHTML = `
            <div class="w-full space-y-2">
                ${(state.currentUser.role === 'MAIN_ADMIN' || state.currentUser.role === 'PRINCIPAL') 
                    ? `<button onclick="toggleMobileMenu(); navigateTo('admin-dashboard')" class="w-full py-2.5 bg-orange-500 text-white rounded-xl text-xs font-semibold">${state.currentUser.role === 'PRINCIPAL' ? 'Principal Dashboard' : 'Super Admin Panel'}</button>`
                    : (state.currentUser.role === 'OFFICE_DEAN'
                        ? `<button onclick="toggleMobileMenu(); navigateTo('office-dashboard')" class="w-full py-2.5 bg-blue-700 text-white rounded-xl text-xs font-semibold">Office Dashboard</button>`
                        : `<button onclick="toggleMobileMenu(); navigateTo('staff-dashboard')" class="w-full py-2.5 bg-blue-700 text-white rounded-xl text-xs font-semibold">${state.currentUser.role} Dashboard</button>`)
                }
                <button onclick="toggleMobileMenu(); handleLogout()" class="w-full py-2.5 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold">Log Out</button>
            </div>
        `;
    } else {
        elements.authNavContainer.innerHTML = `
            <button onclick="navigateTo('login')" class="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-blue-700 to-blue-850 hover:from-blue-800 hover:to-blue-900 text-white rounded-xl shadow-md shadow-blue-500/10 hover:shadow-lg transition-all flex items-center gap-2">
                <i data-lucide="log-in" class="w-3.5 h-3.5"></i> Staff Login
            </button>
        `;
        elements.mobileAuthContainer.innerHTML = `
            <button onclick="toggleMobileMenu(); navigateTo('login')" class="w-full py-2.5 bg-blue-700 text-white rounded-xl text-xs font-semibold text-center flex items-center justify-center gap-2">
                <i data-lucide="log-in" class="w-4 h-4"></i> Staff Login
            </button>
        `;
    }
    if (window.lucide) {
        window.lucide.createIcons();
    }
}

async function handleLoginSubmit(event) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Signing in...', async () => {
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());

    try {
        const response = await fetch('/api/auth/login/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            const data = await response.json();
            invalidatePortalCaches();
            state.currentUser = data.user;
            showToast(`Welcome back, ${data.user.username}!`, 'success');
            renderAuthNavbar(true);
            form.reset();
            
            if ((data.user.role === 'MAIN_ADMIN' || data.user.role === 'PRINCIPAL')) {
                navigateTo('admin-dashboard');
            } else if (data.user.role === 'EDITOR' || data.user.role === 'HOD' || data.user.role === 'FACULTY') {
                navigateTo('staff-dashboard');
            } else if (data.user.role === 'OFFICE_DEAN') {
                navigateTo('office-dashboard');
            } else {
                navigateTo('temp-dashboard');
            }
        } else {
            const err = await response.json();
            showToast(err.error || 'Login failed.', 'error');
        }
    } catch (err) {
        showToast('Server communication error during login.', 'error');
    }
    });
}

async function handleLogout() {
    try {
        const response = await fetch('/api/auth/logout/', { method: 'POST', headers: {'X-CSRFToken': getCookie('csrftoken')} });
        if (response.ok) {
            invalidatePortalCaches();
            state.currentUser = null;
            showToast('Logged out successfully.', 'success');
            renderAuthNavbar(false);
            navigateTo('landing');
        }
    } catch (err) {
        showToast('Logout communication failed.', 'error');
    }
}

// ==========================================
// API DATA RETRIEVAL
// ==========================================
async function loadDepartments(forceRefresh = false) {
    if (!forceRefresh && state.departments && state.departments.length > 0) {
        renderLanding();
        populateContactDeptDropdown();
        return;
    }
    try {
        const url = forceRefresh ? `/api/departments/?_t=${Date.now()}` : '/api/departments/';
        const response = await fetch(url, forceRefresh ? { cache: 'no-store' } : undefined);
        if (response.ok) {
            state.departments = await response.json();
            renderLanding();
            populateContactDeptDropdown();
            if (!state.cachedDepartmentDetails['CSE']) {
                setTimeout(() => {
                    if (!state.cachedDepartmentDetails['CSE']) {
                        fetch('/api/departments/CSE/')
                            .then(r => r.ok ? r.json() : null)
                            .then(d => { if (d && !state.cachedDepartmentDetails['CSE']) state.cachedDepartmentDetails['CSE'] = d; })
                            .catch(() => {});
                    }
                    if (!state.cachedDeptActivities['CSE']) {
                        fetch('/api/departments/CSE/activities/')
                            .then(r => r.ok ? r.json() : null)
                            .then(p => { if (p && !state.cachedDeptActivities['CSE']) state.cachedDeptActivities['CSE'] = mapDepartmentActivitiesPayload(p); })
                            .catch(() => {});
                    }
                }, 250);
            }
        }
    } catch (err) {
        console.error('Failed to load departments.', err);
    }
}

async function loadAllNewsletters() {
    state.newsletters = [];
}

function populateContactDeptDropdown() {
    const select = document.getElementById('contact-dept-dropdown');
    if (!select) return;
    select.innerHTML = '<option value="">Global (General Enquiry)</option>' + 
        state.departments.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
}

// ==========================================
// LANDING PAGE RENDER
// ==========================================
function renderLanding() {
    const grid = document.getElementById('departments-cards-grid');

    // Fetch and render global announcements (cached)
    const renderGlobalAnnouncements = (data) => {
            const section = document.getElementById('global-announcements-section');
            const noticesCont = document.getElementById('global-notices-container');
            const downloadsCont = document.getElementById('global-downloads-container');
            
            if (section && noticesCont && downloadsCont) {
                if (data.notices.length > 0 || data.downloads.length > 0) {
                    section.classList.remove('hidden');
                    
                    if (data.notices.length > 0) {
                        noticesCont.innerHTML = data.notices.map(n => `
                            <div class="p-4 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-800">
                                <div class="flex justify-between items-start mb-2">
                                    <h4 class="text-sm font-bold text-slate-800 dark:text-slate-200">${n.title}</h4>
                                    <span class="text-[10px] font-bold text-slate-400 bg-white dark:bg-slate-800 px-2 py-1 rounded">${n.date}</span>
                                </div>
                                <p class="text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap">${n.content}</p>
                                ${n.file_attachment ? `<a href="${n.file_attachment}" target="_blank" class="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-orange-400 mt-2 hover:underline"><i data-lucide="external-link" class="w-3.5 h-3.5"></i> View Attachment</a>` : ''}
                            </div>
                        `).join('');
                    } else {
                        noticesCont.innerHTML = '<div class="p-4 text-xs text-slate-400 text-center">No announcements right now.</div>';
                    }
                    
                    if (data.downloads.length > 0) {
                        downloadsCont.innerHTML = data.downloads.map(d => `
                            <div class="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-blue-500/50 transition-colors">
                                <div class="flex items-center gap-3">
                                    <div class="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
                                        <i data-lucide="file-text" class="w-4 h-4"></i>
                                    </div>
                                    <div>
                                        <h4 class="text-xs font-bold text-slate-800 dark:text-slate-200">${d.title}</h4>
                                        <p class="text-[10px] text-slate-500">${d.category}</p>
                                    </div>
                                </div>
                                <a href="${d.file}" target="_blank" class="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"><i data-lucide="download" class="w-4 h-4"></i></a>
                            </div>
                        `).join('');
                    } else {
                        downloadsCont.innerHTML = '<div class="p-4 text-xs text-slate-400 text-center">No forms available.</div>';
                    }
                    
                    if (window.lucide) window.lucide.createIcons();
                }
            }
    };
    if (state.cachedGlobalItems) {
        renderGlobalAnnouncements(state.cachedGlobalItems);
    } else {
        fetch('/api/public/global_items/')
            .then(res => res.json())
            .then(data => {
                state.cachedGlobalItems = data;
                renderGlobalAnnouncements(data);
            })
            .catch(() => {});
    }

    if (!grid) return;

    // Bring CSE to the first position
    state.departments.sort((a, b) => {
        if (a.code === 'CSE') return -1;
        if (b.code === 'CSE') return 1;
        return 0; // maintain relative order for others
    });

    if (state.departments.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-10 text-center text-slate-400 font-semibold">No departments found. Please run seed_data.py or add departments.</div>`;
        return;
    }

    // Set fallback local department images for beautiful aesthetics
    const images = {
        'CSE': '/static/images/cse.jpg',
        'AIML': '/static/images/aiml.jpg',
        'ENTC': '/static/images/entc.jpg',
        'MECH': '/static/images/mech.jpg',
        'CIVIL': '/static/images/civil.jpg',
        'EE': '/static/images/ee.jpg',
        'MECHATRONICS': '/static/images/mechatronics.jpg',
    };

    grid.innerHTML = state.departments.map(dept => {
        const bgImg = dept.logo || images[dept.code] || '/static/images/cse.jpg';
        return `
            <div class="group relative flex flex-col h-[320px] bg-slate-900 text-white rounded-2xl overflow-hidden shadow-lg hover-lift">
                <!-- Background Image Overlay -->
                <div class="absolute inset-0 bg-cover bg-center opacity-40 group-hover:scale-105 transition-transform duration-500" style="background-image: url('${bgImg}')"></div>
                <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent"></div>
                
                <!-- Card content -->
                <div class="relative z-10 flex-grow p-6 flex flex-col justify-end">
                    <span class="inline-block self-start px-2 py-0.5 text-[11px] font-extrabold text-orange-400 bg-orange-500/10 border border-orange-500/20 rounded uppercase tracking-wider mb-2">${dept.code}</span>
                    <h4 class="text-xl font-bold tracking-tight text-white group-hover:text-orange-400 transition-colors mb-2">${dept.name}</h4>
                    
                    <button onclick="navigateTo('dept-dashboard', {code: '${dept.code}'})" class="w-full py-2.5 bg-white/10 hover:bg-orange-500 text-white text-xs font-bold rounded-xl border border-white/20 hover:border-transparent transition-all flex items-center justify-center gap-1.5 uppercase tracking-wider">
                        View Department <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

// ==========================================
// ALL NEWSLETTERS LIST & SEARCH
// ==========================================
function renderAllNewsletters() {
    const grid = document.getElementById('all-newsletters-grid');
    if (!grid) return;

    const query = document.getElementById('newsletter-search-input').value.toLowerCase();
    
    // Filter newsletters
    const filtered = state.newsletters.filter(nl => {
        return nl.title.toLowerCase().includes(query) || 
               nl.description.toLowerCase().includes(query) || 
               nl.department_name.toLowerCase().includes(query) ||
               nl.department_code.toLowerCase().includes(query);
    });

    if (filtered.length === 0) {
        grid.innerHTML = `<div class="col-span-full py-16 text-center text-slate-400 font-medium"><i data-lucide="alert-circle" class="w-8 h-8 mx-auto mb-2 text-slate-300"></i> No newsletters match your search query.</div>`;
        if (window.lucide) window.lucide.createIcons();
        return;
    }

    grid.innerHTML = filtered.map(nl => {
        const publishDate = new Date(nl.publish_date).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
        return `
            <div class="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm dark:bg-dkte-darkCard dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex flex-col justify-between h-[300px]">
                <div class="space-y-3">
                    <div class="flex items-center justify-between">
                        <span class="px-2 py-0.5 text-[11px] font-extrabold text-blue-700 bg-blue-100 rounded dark:bg-orange-500/10 dark:text-orange-400 uppercase tracking-wider">${nl.department_code}</span>
                        <span class="text-[10px] text-slate-400 font-semibold"><i data-lucide="calendar" class="w-3.5 h-3.5 inline mr-1"></i>${publishDate}</span>
                    </div>
                    <h4 class="text-md font-bold tracking-tight text-slate-900 dark:text-white line-clamp-1">${nl.title}</h4>
                    <p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-4 leading-relaxed">${nl.description}</p>
                </div>
                
                <button onclick="readNewsletter(${nl.id})" class="w-full mt-4 py-2.5 bg-slate-50 hover:bg-blue-600 dark:bg-slate-900 dark:hover:bg-orange-500 text-slate-700 dark:text-slate-300 hover:text-white text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 hover:border-transparent transition-all flex items-center justify-center gap-1.5 uppercase tracking-wider">
                    Read Newsletter <i data-lucide="book-open" class="w-3.5 h-3.5"></i>
                </button>
            </div>
        `;
    }).join('');

    if (window.lucide) {
        window.lucide.createIcons();
    }
}

function searchNewsletters() {
    renderAllNewsletters();
}

async function readNewsletter(nlId) {
    try {
        const response = await fetch(`/api/newsletters/`);
        if (response.ok) {
            const list = await response.json();
            const nl = list.find(item => item.id === nlId);
            if (!nl) return;

            navigateTo('newsletter-reader');
            const readerContent = document.getElementById('newsletter-reader-content');
            
            const publishDate = new Date(nl.publish_date).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
            
            let pdfLink = '';
            if (nl.pdf_attachment) {
                pdfLink = `
                    <div class="p-5 rounded-2xl bg-blue-50 border border-blue-100 dark:bg-slate-900 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div class="flex items-center gap-3">
                            <div class="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center text-blue-600 dark:text-orange-400"><i data-lucide="file-text" class="w-5 h-5"></i></div>
                            <div>
                                <h5 class="text-xs font-bold text-slate-900 dark:text-white">Newsletter PDF Attachment</h5>
                                <p class="text-[10px] text-slate-400">Download and read full newsletter offline.</p>
                            </div>
                        </div>
                        <a href="${nl.pdf_attachment}" download class="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 dark:bg-orange-500 dark:hover:bg-orange-600 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 uppercase tracking-wider shadow-md">
                            <i data-lucide="download" class="w-3.5 h-3.5"></i> Download Attachment
                        </a>
                    </div>
                `;
            }

            readerContent.innerHTML = `
                <div class="space-y-6">
                    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-6">
                        <div class="space-y-1.5">
                            <span class="px-2.5 py-1 text-[11px] font-extrabold text-blue-700 bg-blue-50 dark:bg-orange-500/10 dark:text-orange-400 rounded uppercase tracking-wider">${nl.department_name} (${nl.department_code})</span>
                            <h3 class="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">${nl.title}</h3>
                        </div>
                        <div class="text-xs font-semibold text-slate-400"><i data-lucide="clock" class="w-4 h-4 inline mr-1"></i>Published: ${publishDate}</div>
                    </div>
                    
                    <div class="prose max-w-none text-slate-600 dark:text-slate-300 space-y-4">
                        <h4 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-2">Overview & Faculty Desk</h4>
                        <p class="leading-relaxed text-sm">${nl.description}</p>
                    </div>

                    ${nl.event_details ? `
                        <div class="prose max-w-none text-slate-600 dark:text-slate-300 space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                            <h4 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider mb-2">Event Highlights & Industrial visits</h4>
                            <p class="leading-relaxed text-sm">${nl.event_details}</p>
                        </div>
                    ` : ''}

                    ${pdfLink}
                </div>
            `;
            if (window.lucide) window.lucide.createIcons();
        }
    } catch (err) {
        showToast('Could not fetch newsletter details.', 'error');
    }
}

// ==========================================
// GENERAL COLLEGE CONTACT SUBMISSION
// ==========================================
function renderGeneralContactForm() {
    populateContactDeptDropdown();
}

async function submitGeneralContact(event) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Sending...', async () => {
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    
    // Set blank to null for general enquiries
    if (payload.department === '') {
        delete payload.department;
    } else {
        payload.department = parseInt(payload.department);
    }

    try {
        const response = await fetch('/api/contact/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            showToast('Your message has been submitted. Thank you!', 'success');
            form.reset();
        } else {
            const err = await response.json();
            showToast('Could not submit message. Please check the fields.', 'error');
        }
    } catch (err) {
        showToast('Communication issue with server.', 'error');
    }
    });
}

// ==========================================
// DEPARTMENT DASHBOARD (STUDENT PORTAL)
// ==========================================
async function loadDepartmentDashboard(code, forceRefresh = false) {
    try {
        let data = !forceRefresh ? state.cachedDepartmentDetails[code] : null;
        if (!data) {
            const knownDept = (state.departments || []).find(d => d.code === code);
            const codeEl = document.getElementById('dashboard-dept-code');
            const nameEl = document.getElementById('dashboard-dept-name');
            const panelsEl = document.getElementById('dept-dashboard-panels');
            if (codeEl) codeEl.innerText = code;
            if (nameEl) nameEl.innerText = knownDept ? knownDept.name : code;
            if (panelsEl) {
                panelsEl.innerHTML = `<div class="py-20 text-center text-slate-400 text-sm font-medium animate-pulse">Loading ${knownDept ? knownDept.name : code} dashboard...</div>`;
            }
            const url = forceRefresh ? `/api/departments/${code}/?_t=${Date.now()}` : `/api/departments/${code}/`;
            const response = await fetch(url, forceRefresh ? { cache: 'no-store' } : undefined);
            if (!response.ok) return;
            data = await response.json();
            state.cachedDepartmentDetails[code] = data;
        }
        {
            state.selectedDepartment = data.department;
            state.selectedDepartmentData = data;
            state.cachedActivities = (!forceRefresh && state.cachedDeptActivities[code]) ? state.cachedDeptActivities[code] : null;
            state.activityFilterType = 'all';
            state.selectedAcademicYear = 'all';
            if (forceRefresh || !state.cachedDeptActivities[code]) {
                fetch(`/api/departments/${code}/activities/`)
                    .then(r => r.ok ? r.json() : null)
                    .then(payload => {
                        if (!payload) return;
                        const mapped = mapDepartmentActivitiesPayload(payload);
                        state.cachedDeptActivities[code] = mapped;
                        if (state.selectedDepartment && state.selectedDepartment.code === code) {
                            state.cachedActivities = mapped;
                        }
                    })
                    .catch(() => {});
            }
            
            document.getElementById('dashboard-dept-code').innerText = data.department.code;
            document.getElementById('dashboard-dept-name').innerText = data.department.name;
            
            // Set academic files links (keep always visible on department dashboard)
            const calLink = document.getElementById('download-academic-cal');
            const ttLink = document.getElementById('download-timetable');

            if (calLink) {
                calLink.style.display = 'flex';
                if (data.department.academic_calendar_pdf) {
                    calLink.href = data.department.academic_calendar_pdf;
                    calLink.target = '_blank';
                    calLink.onclick = null;
                    calLink.classList.remove('opacity-65');
                    calLink.innerHTML = `<span class="truncate mr-1">Academic Calendar</span> <i data-lucide="calendar" class="w-4 h-4 text-blue-600 shrink-0"></i>`;
                } else {
                    calLink.href = '#';
                    calLink.removeAttribute('target');
                    calLink.onclick = (e) => {
                        e.preventDefault();
                        showToast('Academic Calendar is not uploaded yet. Staff/HOD can upload it in Department Details.', 'info');
                    };
                    calLink.classList.add('opacity-65');
                    calLink.innerHTML = `<span class="truncate mr-1.5">Academic Calendar <span class="text-[10px] font-bold text-amber-500">(Pending)</span></span> <i data-lucide="calendar" class="w-4 h-4 text-slate-400 shrink-0"></i>`;
                }
            }

            if (ttLink) {
                ttLink.style.display = 'flex';
                if (data.department.time_table_pdf) {
                    ttLink.href = data.department.time_table_pdf;
                    ttLink.target = '_blank';
                    ttLink.onclick = null;
                    ttLink.classList.remove('opacity-65');
                    ttLink.innerHTML = `<span class="truncate mr-1">Class Time Table</span> <i data-lucide="clock" class="w-4 h-4 text-blue-600 shrink-0"></i>`;
                } else {
                    ttLink.href = '#';
                    ttLink.removeAttribute('target');
                    ttLink.onclick = (e) => {
                        e.preventDefault();
                        showToast('Class Time Table is not uploaded yet. Staff/HOD can upload it in Department Details.', 'info');
                    };
                    ttLink.classList.add('opacity-65');
                    ttLink.innerHTML = `<span class="truncate mr-1.5">Class Time Table <span class="text-[10px] font-bold text-amber-500">(Pending)</span></span> <i data-lucide="clock" class="w-4 h-4 text-slate-400 shrink-0"></i>`;
                }
            }

            renderDeptDashboardSidebar();
            
            // Render first tab ('about') by default
            switchDeptDashboardTab('about');
        }
    } catch (err) {
        showToast('Could not load department dashboard.', 'error');
    }
}

function renderDeptDashboardSidebar() {
    const sidebarNav = document.getElementById('dept-sidebar-menu');
    if (!sidebarNav) return;

    const tabs = [
        { id: 'about', label: 'About & Vision', icon: 'info' },
        { id: 'toppers', label: 'Academic Toppers', icon: 'award' },
        { id: 'activities', label: 'Activities & News', icon: 'activity' },
        { id: 'alumni_talks', label: 'Alumni Talks', icon: 'user-check' },
        { id: 'mous', label: 'Industry MoUs', icon: 'briefcase' },
        { id: 'students', label: 'Students / Roll Call', icon: 'graduation-cap' },
        { id: 'faculty', label: 'Faculty & HOD', icon: 'users' },
        { id: 'placements', label: 'Placements', icon: 'award' }
    ];

    sidebarNav.innerHTML = tabs.map(tab => `
        <a href="#" onclick="switchDeptDashboardTab('${tab.id}'); return false;" id="dept-tab-btn-${tab.id}" class="sidebar-tab-btn flex items-center justify-between px-3 py-2 md:p-3 rounded-xl border border-slate-200/70 md:border-transparent dark:border-slate-800/70 md:dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors text-slate-700 dark:text-slate-300 text-xs font-semibold whitespace-nowrap shrink-0 md:whitespace-normal md:w-full">
            <span class="flex items-center gap-2"><i data-lucide="${tab.icon}" class="w-4 h-4 shrink-0"></i> ${tab.label}</span>
            <i data-lucide="chevron-right" class="hidden md:inline-block w-3.5 h-3.5 opacity-40"></i>
        </a>
    `).join('');

    if (window.lucide) window.lucide.createIcons();
}

function switchDeptDashboardTab(tabId) {
    state.activeDashboardTab = tabId;
    
    // Toggle active state in sidebar
    document.querySelectorAll('.sidebar-tab-btn').forEach(btn => {
        btn.classList.remove('sidebar-active');
    });
    const activeBtn = document.getElementById(`dept-tab-btn-${tabId}`);
    if (activeBtn) activeBtn.classList.add('sidebar-active');
    
    // Render the selected tab content inside panels container
    renderDeptDashboardPanel();
}

// ==========================================
// CSV EXPORT & TAB SUBVIEW HELPERS
// ==========================================
function escapeCSVCell(val) {
    if (val === null || val === undefined) return '""';
    let str = String(val).trim();
    // Strip HTML tags if any
    str = str.replace(/<[^>]*>/g, '');
    // Escape double quotes
    str = str.replace(/"/g, '""');
    return `"${str}"`;
}

function downloadCSV(csvContent, fileName) {
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function setDeptTabSubView(tabKey, subView) {
    if (!state.deptSubViews) state.deptSubViews = {};
    state.deptSubViews[tabKey] = subView;
    renderDeptDashboardPanel();
}

function filterDepartmentActivities(filterType) {
    state.activityFilterType = filterType;
    if (state.cachedActivities) {
        renderDepartmentActivitiesContent(state.cachedActivities);
    } else {
        renderDeptDashboardPanel();
    }
}

function filterDepartmentAcademicYear(year) {
    state.selectedAcademicYear = year;
    if (state.activeDashboardTab === 'activities' && state.cachedActivities) {
        renderDepartmentActivitiesContent(state.cachedActivities);
    } else {
        renderDeptDashboardPanel();
    }
}

function getDefaultAcademicYear() {
    const now = new Date();
    const startYear = (now.getMonth() + 1) >= 6 ? now.getFullYear() : (now.getFullYear() - 1);
    const endShort = String((startYear + 1) % 100).padStart(2, '0');
    return `${startYear}-${endShort}`;
}

function normalizeAcademicYear(val) {
    if (!val) return getDefaultAcademicYear();
    const m = String(val).trim().match(/(20\d{2})\s*[-/]\s*(20)?(\d{2})/);
    return m ? `${m[1]}-${m[3]}` : String(val).trim();
}

function getAcademicYearOptionsHtml(selectedValue = getDefaultAcademicYear()) {
    const normSelected = normalizeAcademicYear(selectedValue);
    const years = ['2024-25', '2025-26', '2026-27', '2027-28', '2028-29', '2029-30'];
    return years.map(y => `<option value="${y}" ${normSelected === y ? 'selected' : ''}>${y}</option>`).join('');
}


// Interactive In-Tab Image Modal / Lightbox with Direct Download and Close (X)
function openImageModal(imageUrl, title = '', category = '', date = '') {
    const decodedUrl = decodeURIComponent(imageUrl);
    const decodedTitle = decodeURIComponent(title);
    const decodedCategory = decodeURIComponent(category);
    const decodedDate = decodeURIComponent(date);
    const downloadFileName = (decodedTitle || 'activity_photo').replace(/[^a-zA-Z0-9_-]/g, '_') + '.jpg';
    
    // Enlarge modal wrapper container for comfortable full-screen image viewing
    if (elements.modalBox) {
        elements.modalBox.classList.remove('max-w-xl');
        elements.modalBox.classList.add('max-w-4xl');
    }
    
    const html = `
        <div class="relative bg-white dark:bg-dkte-darkCard rounded-2xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 animate-fade-in flex flex-col max-h-[92vh]">
            <!-- Header: Title, Category Badge, Download Button, and Close (X) Button -->
            <div class="flex items-center justify-between px-5 py-3.5 border-b border-slate-150 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/90 backdrop-blur-sm flex-shrink-0">
                <div class="flex items-center gap-2.5 overflow-hidden pr-3">
                    <span class="px-2.5 py-1 rounded text-[10px] font-black uppercase tracking-wider bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300 flex-shrink-0">
                        ${decodedCategory || 'Activity Photo'}
                    </span>
                    <h3 class="text-sm font-bold text-slate-900 dark:text-white truncate" title="${decodedTitle}">
                        ${decodedTitle || 'Event Photo Preview'}
                    </h3>
                </div>
                <div class="flex items-center gap-2 flex-shrink-0">
                    <a href="${decodedUrl}" download="${downloadFileName}" class="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 hover:scale-105 active:scale-95" title="Download Image to Device">
                        <i data-lucide="download" class="w-3.5 h-3.5"></i>
                        <span>Download Image</span>
                    </a>
                    <button onclick="closeImageModal()" class="w-8 h-8 rounded-xl bg-slate-100 hover:bg-red-500 hover:text-white dark:bg-slate-800 dark:hover:bg-red-600 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors text-sm font-bold shadow-sm" title="Close (X)">
                        <i data-lucide="x" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>

            <!-- Image Canvas: Perfect Aspect Ratio Scaling with Dark Backdrop -->
            <div class="p-3 sm:p-6 bg-slate-950/95 flex items-center justify-center min-h-[320px] flex-grow overflow-auto">
                <img src="${decodedUrl}" alt="${decodedTitle}" class="max-h-[68vh] max-w-full w-auto h-auto object-contain rounded-lg shadow-2xl transition-all">
            </div>

            <!-- Footer: Event Date & Close Instructions -->
            <div class="flex items-center justify-between px-5 py-2.5 border-t border-slate-150 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 flex-shrink-0">
                <span class="text-[11px] font-medium text-slate-400">
                    ${decodedDate ? `Event Date: <strong class="text-slate-700 dark:text-slate-300">${decodedDate}</strong>` : 'DKTE Yashwantrao Chavan Polytechnic'}
                </span>
                <span class="text-[11px] text-slate-400 hidden sm:inline">Press <kbd class="px-1.5 py-0.5 bg-slate-200 dark:bg-slate-800 rounded text-[10px] font-mono">Esc</kbd> or click <strong>X</strong> to close</span>
            </div>
        </div>
    `;

    openModal(html);
}

function closeImageModal() {
    closeModal();
    setTimeout(() => {
        if (elements.modalBox) {
            elements.modalBox.classList.remove('max-w-4xl');
            elements.modalBox.classList.add('max-w-xl');
        }
    }, 250);
}

function renderDeptTabHeader(tabKey, title, subtitle, icon, showActivityDropdown = false) {
    const currentSubView = (state.deptSubViews && state.deptSubViews[tabKey]) || 'cards';
    const selectedYear = state.selectedAcademicYear || 'all';
    
    return `
        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-150 dark:border-slate-800 pb-4 mb-6">
            <div>
                <h3 class="text-md md:text-lg font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                    <i data-lucide="${icon}" class="w-5 h-5 text-orange-500"></i>
                    ${title}
                </h3>
                <p class="text-xs text-slate-500 mt-0.5">${subtitle}</p>
            </div>
            
            <div class="flex items-center gap-2.5 flex-wrap w-full sm:w-auto">
                ${showActivityDropdown ? `
                    <div class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                        <label for="activity-type-filter" class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Activity:</label>
                        <select id="activity-type-filter" onchange="filterDepartmentActivities(this.value)" class="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-300 outline-none cursor-pointer">
                            <option value="all" ${(state.activityFilterType || 'all') === 'all' ? 'selected' : ''}>📌 All Activities</option>
                            <option value="expert-lectures" ${state.activityFilterType === 'expert-lectures' ? 'selected' : ''}>🎤 Expert Lectures</option>
                            <option value="industrial-visits" ${state.activityFilterType === 'industrial-visits' ? 'selected' : ''}>🏭 Industrial Visits</option>
                            <option value="cocurricular" ${state.activityFilterType === 'cocurricular' ? 'selected' : ''}>🏆 Co-Curricular</option>
                            <option value="extracurricular" ${state.activityFilterType === 'extracurricular' ? 'selected' : ''}>🎯 Extra-Curricular</option>
                            <option value="alumni-talks" ${state.activityFilterType === 'alumni-talks' ? 'selected' : ''}>🎓 Alumni Talks</option>
                        </select>
                    </div>
                ` : ''}

                <!-- Academic Year Filter Dropdown -->
                <div class="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                    <label for="dept-academic-year-filter" class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">AY:</label>
                    <select id="dept-academic-year-filter" onchange="filterDepartmentAcademicYear(this.value)" class="bg-transparent text-xs font-bold text-slate-700 dark:text-slate-300 outline-none cursor-pointer">
                        <option value="all" ${selectedYear === 'all' ? 'selected' : ''}>📅 All Years</option>
                        <option value="2024-25" ${selectedYear === '2024-25' ? 'selected' : ''}>2024-25</option>
                        <option value="2025-26" ${selectedYear === '2025-26' ? 'selected' : ''}>2025-26</option>
                        <option value="2026-27" ${selectedYear === '2026-27' ? 'selected' : ''}>2026-27</option>
                        <option value="2027-28" ${selectedYear === '2027-28' ? 'selected' : ''}>2027-28</option>
                        <option value="2028-29" ${selectedYear === '2028-29' ? 'selected' : ''}>2028-29</option>
                    </select>
                </div>

                <!-- View Switcher Tabs: Card View | Table View -->
                <div class="inline-flex p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-inner">
                    <button onclick="setDeptTabSubView('${tabKey}', 'cards')" class="px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${currentSubView === 'cards' ? 'bg-white dark:bg-dkte-darkCard text-orange-600 dark:text-orange-400 shadow-sm' : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'}">
                        <i data-lucide="layout-grid" class="w-3.5 h-3.5"></i> Card View
                    </button>
                    <button onclick="setDeptTabSubView('${tabKey}', 'table')" class="px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${currentSubView === 'table' ? 'bg-white dark:bg-dkte-darkCard text-orange-600 dark:text-orange-400 shadow-sm' : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'}">
                        <i data-lucide="table" class="w-3.5 h-3.5"></i> Table View
                    </button>
                </div>

                <!-- Export CSV Button -->
                <button onclick="exportDeptTabCSV('${tabKey}')" class="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 transition-all hover:scale-[1.02] active:scale-[0.98]" title="Export this table to CSV spreadsheet for newsletter / reporting">
                    <i data-lucide="download" class="w-3.5 h-3.5"></i> Export CSV
                </button>
            </div>
        </div>
    `;
}

function renderDepartmentActivitiesContent(activities) {
    const cont = document.getElementById('dept-activities-content');
    if (!cont) return;

    const dept = (state.selectedDepartmentData && state.selectedDepartmentData.department) || state.selectedDepartment || {};
    const filter = state.activityFilterType || 'all';
    const selectedYear = state.selectedAcademicYear || 'all';

    let filtered = activities || [];
    if (filter !== 'all') {
        filtered = filtered.filter(a => a._modelType === filter);
    }
    if (selectedYear !== 'all') {
        filtered = filtered.filter(a => normalizeAcademicYear(a.academic_year || '2025-26') === selectedYear);
    }

    const subView = (state.deptSubViews && state.deptSubViews.activities) || 'cards';

    if (filtered.length === 0) {
        cont.innerHTML = `
            <div class="col-span-full py-16 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl bg-slate-50/50 dark:bg-slate-900/30">
                <i data-lucide="newspaper" class="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3"></i>
                <p class="text-slate-600 dark:text-slate-400 font-semibold text-sm">No activity records found</p>
                <p class="text-xs text-slate-400 mt-1">Try selecting a different filter or academic year.</p>
            </div>
        `;
    } else if (subView === 'cards') {
        // Cards View: Perfect 16:9 Aspect Ratio with Click-to-Modal and Direct Download
        cont.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                ${filtered.map(item => `
                    <div class="bg-white dark:bg-dkte-darkCard border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group flex flex-col justify-between">
                        <div class="absolute top-0 left-0 w-1.5 h-full bg-gradient-to-b from-orange-500 to-amber-500"></div>
                        <div>
                            ${item.photo ? `
                                <div class="mb-4 overflow-hidden rounded-xl aspect-[16/9] w-full bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 cursor-pointer relative group/img shadow-sm" onclick="openImageModal('${encodeURIComponent(item.photo)}', '${encodeURIComponent(item._title || item.topic || 'Event Photo')}', '${encodeURIComponent(item._typeLabel || 'Activity')}', '${encodeURIComponent(item.date_of_lecture || item.date_of_visit || item.date || item.date_of_talk || '')}')">
                                    <img src="${item.photo}" alt="${item._title || 'Activity Photo'}" class="w-full h-full object-cover group-hover/img:scale-105 transition-transform duration-300">
                                    <div class="absolute inset-0 bg-slate-950/40 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-2 backdrop-blur-[2px]">
                                        <span class="px-3 py-1.5 bg-white/95 text-slate-900 rounded-lg text-xs font-bold shadow-lg flex items-center gap-1.5 transform translate-y-2 group-hover/img:translate-y-0 transition-transform">
                                            <i data-lucide="zoom-in" class="w-3.5 h-3.5 text-orange-500"></i> View Photo
                                        </span>
                                        <a href="${item.photo}" download="${(item._title || 'activity_photo').replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg" onclick="event.stopPropagation();" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-lg flex items-center gap-1.5 transform translate-y-2 group-hover/img:translate-y-0 transition-transform" title="Download Image Directly">
                                            <i data-lucide="download" class="w-3.5 h-3.5"></i> Download
                                        </a>
                                    </div>
                                </div>
                            ` : ''}
                            <div class="flex items-center gap-3 mb-3">
                                <div class="w-8 h-8 rounded-full bg-orange-500/10 flex items-center justify-center text-orange-500">
                                    <i data-lucide="mic" class="w-4 h-4"></i>
                                </div>
                                <div>
                                    <span class="text-[10px] font-bold text-slate-500 uppercase tracking-widest">${item.department_name || dept.name || 'Department'}</span>
                                    <p class="text-xs font-semibold text-slate-800 dark:text-slate-200">${item._typeLabel || 'Activity'}</p>
                                </div>
                            </div>
                            <h4 class="text-sm font-bold text-slate-900 dark:text-white mb-2 leading-snug">"${item._title || item.topic}"</h4>
                            <p class="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mb-3">${item._desc || ''}</p>
                        </div>
                        <div class="flex items-center justify-between mt-auto pt-3 border-t border-slate-100 dark:border-slate-800/60">
                            <span class="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded">Date: ${item.date_of_lecture || item.date_of_visit || item.date || item.date_of_talk || 'N/A'}</span>
                            <span class="text-[10px] font-extrabold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40 px-2.5 py-0.5 rounded border border-orange-200 dark:border-orange-800/40">AY: ${item.academic_year || '2025-26'}</span>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    } else {
        // Table View: Clean Table without large image bloat, providing View & Download Actions
        cont.innerHTML = `
            <div class="bg-white dark:bg-dkte-darkCard rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div class="overflow-x-auto">
                    <table class="w-full text-left text-xs">
                        <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800 uppercase font-bold tracking-wider">
                            <tr>
                                <th class="px-4 py-3.5 text-center w-12">Sr.</th>
                                <th class="px-4 py-3.5 w-32">Category</th>
                                <th class="px-4 py-3.5">Title / Topic / Event</th>
                                <th class="px-4 py-3.5">Resource Person / Participant</th>
                                <th class="px-4 py-3.5 w-24">Date</th>
                                <th class="px-4 py-3.5 text-center w-36">Photo / Attachment</th>
                                <th class="px-4 py-3.5">Target / Beneficiaries / Details</th>
                                <th class="px-4 py-3.5 text-center w-20">AY</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                            ${filtered.map((item, idx) => {
                                let person = item.expert_name || item.name_of_industry || item.alumni_name || item.participant_name || '-';
                                let details = '-';
                                if (item._modelType === 'expert-lectures') details = `${item.year_semester || ''} (${item.number_of_students_attended || item.no_of_beneficiary || 0} students)`;
                                else if (item._modelType === 'industrial-visits') details = `${item.year_semester || item.class_year || ''} (${item.no_of_beneficiary || 0} students)`;
                                else if (item._modelType === 'alumni-talks') details = `${item.target_audience || ''} (${item.number_of_students_attended || 0} attended)`;
                                else if (item._modelType === 'cocurricular' || item._modelType === 'extracurricular') details = `${(item.award_prize || item.prize) ? '🏆 Prize: ' + (item.award_prize || item.prize) : ''} ${(item.organizing_body || item.organizing_institute) ? '@ ' + (item.organizing_body || item.organizing_institute) : ''}`.trim() || '-';

                                let badgeColor = 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300';
                                if (item._modelType === 'industrial-visits') badgeColor = 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
                                if (item._modelType === 'cocurricular' || item._modelType === 'extracurricular') badgeColor = 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300';
                                if (item._modelType === 'alumni-talks') badgeColor = 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';

                                return `
                                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${idx + 1}</td>
                                        <td class="px-4 py-3.5"><span class="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${badgeColor}">${item._typeLabel}</span></td>
                                        <td class="px-4 py-3.5 font-bold text-slate-800 dark:text-slate-100">${item._title || item.topic || item.type_of_activity || '-'}</td>
                                        <td class="px-4 py-3.5 text-slate-600 dark:text-slate-300 font-medium">${person}</td>
                                        <td class="px-4 py-3.5 text-slate-500 font-mono text-[11px]">${item.date_of_lecture || item.date_of_visit || item.date || item.date_of_talk || 'N/A'}</td>
                                        <td class="px-4 py-3.5 text-center">
                                            ${item.photo ? `
                                                <div class="inline-flex items-center gap-1.5">
                                                    <button onclick="openImageModal('${encodeURIComponent(item.photo)}', '${encodeURIComponent(item._title || item.topic || 'Event Photo')}', '${encodeURIComponent(item._typeLabel || 'Activity')}', '${encodeURIComponent(item.date_of_lecture || item.date_of_visit || item.date || item.date_of_talk || '')}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-600 dark:bg-orange-950/60 dark:text-orange-300 font-bold text-[10px] border border-orange-200 dark:border-orange-800/40 transition-colors" title="View Full Photo">
                                                        <i data-lucide="eye" class="w-3.5 h-3.5"></i> View
                                                    </button>
                                                    <a href="${item.photo}" download="${(item._title || 'activity_photo').replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-600 dark:bg-slate-800 dark:hover:bg-blue-950/60 dark:text-slate-300 dark:hover:text-blue-300 font-bold text-[10px] border border-slate-200 dark:border-slate-700 transition-colors" title="Download Image File">
                                                        <i data-lucide="download" class="w-3.5 h-3.5"></i> DL
                                                    </a>
                                                </div>
                                            ` : '<span class="text-slate-300 dark:text-slate-600 text-[11px] font-medium">-</span>'}
                                        </td>
                                        <td class="px-4 py-3.5 text-slate-500">${details}</td>
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${item.academic_year || '2025-26'}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }
    if (window.lucide) window.lucide.createIcons();
}

function exportDeptTabCSV(tabKey) {
    const data = state.selectedDepartmentData || {};
    const dept = data.department || state.selectedDepartment || {};
    const deptCode = dept.code || 'DEPT';
    const selectedYear = state.selectedAcademicYear || 'all';
    const yearTag = selectedYear === 'all' ? 'AllYears' : selectedYear;
    let csvRows = [];
    let fileName = `${deptCode}_data_${yearTag}.csv`;

    if (tabKey === 'activities') {
        const activities = state.cachedActivities || [];
        const filter = state.activityFilterType || 'all';
        let filtered = filter === 'all' 
            ? activities 
            : activities.filter(a => a._modelType === filter);

        if (selectedYear !== 'all') {
            filtered = filtered.filter(a => normalizeAcademicYear(a.academic_year || '2025-26') === selectedYear);
        }

        if (filtered.length === 0) {
            showToast(`No activities found to export for ${selectedYear === 'all' ? 'any academic year' : 'AY ' + selectedYear}.`, 'info');
            return;
        }

        fileName = `${deptCode}_Activities_${filter}_${yearTag}.csv`;

        if (filter === 'expert-lectures') {
            csvRows.push(['Sr No', 'Topic', 'Resource Person / Expert', 'Date of Lecture', 'Year / Semester', 'Beneficiaries Count', 'Coordinator', 'PO/PSO Relevance', 'Academic Year'].map(escapeCSVCell).join(','));
            filtered.forEach((item, idx) => {
                csvRows.push([
                    idx + 1,
                    item.topic || item._title || '',
                    item.expert_name || '',
                    item.date_of_lecture || '',
                    item.year_semester || '',
                    item.number_of_students_attended || item.no_of_beneficiary || 0,
                    item.name_of_coordinator || '',
                    item.relevance_po_pso || '',
                    item.academic_year || '2025-26'
                ].map(escapeCSVCell).join(','));
            });
        } else if (filter === 'industrial-visits') {
            csvRows.push(['Sr No', 'Name of Industry', 'Date of Visit', 'Class / Year', 'Beneficiaries Count', 'Coordinator', 'Academic Year'].map(escapeCSVCell).join(','));
            filtered.forEach((item, idx) => {
                csvRows.push([
                    idx + 1,
                    item.name_of_industry || item._title || '',
                    item.date_of_visit || '',
                    item.year_semester || item.class_year || '',
                    item.no_of_beneficiary || 0,
                    item.name_of_coordinator || '',
                    item.academic_year || '2025-26'
                ].map(escapeCSVCell).join(','));
            });
        } else if (filter === 'cocurricular' || filter === 'extracurricular') {
            csvRows.push(['Sr No', 'Activity Type', 'Competition / Activity Name', 'Participant Student Name', 'Enrollment No', 'Class / Year', 'Date', 'Prize / Rank', 'Organizing Institute', 'Academic Year'].map(escapeCSVCell).join(','));
            filtered.forEach((item, idx) => {
                csvRows.push([
                    idx + 1,
                    item._typeLabel || (filter === 'cocurricular' ? 'Co-Curricular' : 'Extra-Curricular'),
                    item.type_of_activity || item._title || '',
                    item.participant_name || '',
                    item.participant_enrollment_no || '',
                    item.year_semester || item.class_year || '',
                    item.date || '',
                    item.award_prize || item.prize || '',
                    item.organizing_body || item.organizing_institute || '',
                    item.academic_year || '2025-26'
                ].map(escapeCSVCell).join(','));
            });
        } else if (filter === 'alumni-talks') {
            csvRows.push(['Sr No', 'Alumni Speaker Name', 'Designation & Organization', 'Passout Batch', 'Topic of Talk', 'Date of Talk', 'Target Audience', 'Students Attended', 'Coordinator', 'Academic Year'].map(escapeCSVCell).join(','));
            filtered.forEach((item, idx) => {
                csvRows.push([
                    idx + 1,
                    item.alumni_name || '',
                    item.designation_organization || '',
                    item.passout_batch || '',
                    item.topic || item._title || '',
                    item.date_of_talk || '',
                    item.target_audience || '',
                    item.number_of_students_attended || 0,
                    item.name_of_coordinator || '',
                    item.academic_year || '2025-26'
                ].map(escapeCSVCell).join(','));
            });
        } else {
            // All Activities
            csvRows.push(['Sr No', 'Activity Category', 'Title / Topic', 'Resource Person / Industry / Student', 'Date', 'Class / Beneficiaries / Details', 'Academic Year'].map(escapeCSVCell).join(','));
            filtered.forEach((item, idx) => {
                let person = item.expert_name || item.name_of_industry || item.alumni_name || item.participant_name || '';
                let details = '';
                if (item._modelType === 'expert-lectures') details = `${item.year_semester || ''} (${item.number_of_students_attended || item.no_of_beneficiary || 0} students)`;
                else if (item._modelType === 'industrial-visits') details = `${item.year_semester || item.class_year || ''} (${item.no_of_beneficiary || 0} students)`;
                else if (item._modelType === 'alumni-talks') details = `${item.target_audience || ''} (${item.number_of_students_attended || 0} attended)`;
                else if (item._modelType === 'cocurricular' || item._modelType === 'extracurricular') details = `${(item.award_prize || item.prize) ? 'Prize: ' + (item.award_prize || item.prize) : ''} ${(item.organizing_body || item.organizing_institute) ? '@ ' + (item.organizing_body || item.organizing_institute) : ''}`.trim();
                
                csvRows.push([
                    idx + 1,
                    item._typeLabel || 'Activity',
                    item._title || item.topic || item.type_of_activity || '',
                    person,
                    item.date_of_lecture || item.date_of_visit || item.date || item.date_of_talk || '',
                    details,
                    item.academic_year || '2025-26'
                ].map(escapeCSVCell).join(','));
            });
        }
    } else if (tabKey === 'toppers') {
        let toppers = data.toppers || [];
        if (selectedYear !== 'all') {
            toppers = toppers.filter(t => normalizeAcademicYear(t.academic_year || '2025-26') === selectedYear);
        }
        if (toppers.length === 0) {
            showToast(`No toppers found to export for ${selectedYear === 'all' ? 'any academic year' : 'AY ' + selectedYear}.`, 'info');
            return;
        }
        fileName = `${deptCode}_Academic_Toppers_${yearTag}.csv`;
        csvRows.push(['Sr No', 'Class / Year', 'Rank', 'Student Full Name', 'Percentage Score', 'Examination Name', 'Academic Year'].map(escapeCSVCell).join(','));
        toppers.forEach((t, idx) => {
            csvRows.push([
                idx + 1,
                t.class_year || '',
                t.rank || '',
                t.student_name || '',
                t.percentage || '',
                t.exam_name || 'Board Exam',
                t.academic_year || '2025-26'
            ].map(escapeCSVCell).join(','));
        });
    } else if (tabKey === 'alumni_talks') {
        let talks = data.alumni_talks || [];
        if (selectedYear !== 'all') {
            talks = talks.filter(at => normalizeAcademicYear(at.academic_year || '2025-26') === selectedYear);
        }
        if (talks.length === 0) {
            showToast(`No alumni talks found to export for ${selectedYear === 'all' ? 'any academic year' : 'AY ' + selectedYear}.`, 'info');
            return;
        }
        fileName = `${deptCode}_Alumni_Talks_${yearTag}.csv`;
        csvRows.push(['Sr No', 'Alumni Speaker Name', 'Designation & Organization', 'Passout Batch', 'Topic of Talk', 'Date of Talk', 'Target Audience', 'Students Attended', 'Coordinator', 'Academic Year'].map(escapeCSVCell).join(','));
        talks.forEach((at, idx) => {
            csvRows.push([
                idx + 1,
                at.alumni_name || '',
                at.designation_organization || '',
                at.passout_batch || '',
                at.topic || '',
                at.date_of_talk || '',
                at.target_audience || '',
                at.number_of_students_attended || 0,
                at.name_of_coordinator || '',
                at.academic_year || '2025-26'
            ].map(escapeCSVCell).join(','));
        });
    } else if (tabKey === 'mous') {
        let mous = data.mous || [];
        if (selectedYear !== 'all') {
            mous = mous.filter(m => normalizeAcademicYear(m.academic_year || '2025-26') === selectedYear);
        }
        if (mous.length === 0) {
            showToast(`No MOUs found to export for ${selectedYear === 'all' ? 'any academic year' : 'AY ' + selectedYear}.`, 'info');
            return;
        }
        fileName = `${deptCode}_Industry_MOUs_${yearTag}.csv`;
        csvRows.push(['Sr No', 'Company / Industry Partner', 'Validity Duration', 'Start Date', 'End Date', 'Scope & Objective', 'Academic Year'].map(escapeCSVCell).join(','));
        mous.forEach((m, idx) => {
            csvRows.push([
                idx + 1,
                m.company_name || '',
                m.validity_duration || 'Active',
                m.start_date || '',
                m.end_date || '',
                m.objective_scope || '',
                m.academic_year || '2025-26'
            ].map(escapeCSVCell).join(','));
        });
    } else if (tabKey === 'placements') {
        let placements = data.placements || [];
        if (selectedYear !== 'all') {
            placements = placements.filter(p => normalizeAcademicYear(p.academic_year || '2025-26') === selectedYear);
        }
        if (placements.length === 0) {
            showToast(`No placements found to export for ${selectedYear === 'all' ? 'any academic year' : 'AY ' + selectedYear}.`, 'info');
            return;
        }
        fileName = `${deptCode}_Placements_${yearTag}.csv`;
        csvRows.push(['Sr No', 'Student Full Name', 'Company Name', 'Package (LPA)', 'Passing Year', 'Academic Year'].map(escapeCSVCell).join(','));
        placements.forEach((p, idx) => {
            csvRows.push([
                idx + 1,
                p.student_name || '',
                p.company_name || '',
                p.package || '',
                p.year || '',
                p.academic_year || '2025-26'
            ].map(escapeCSVCell).join(','));
        });
    } else if (tabKey === 'students') {
        if (!publicStudentsData || publicStudentsData.length === 0) {
            showToast('No students found to export.', 'info');
            return;
        }
        const classSelect = document.getElementById('public-class-select');
        const className = classSelect ? classSelect.value : 'SY';
        fileName = `${deptCode}_RollCall_${className}_${yearTag}.csv`;
        csvRows.push(['Sr No', 'Enrollment No', 'Roll No', 'Student Full Name', 'Class / Year', 'Contact No'].map(escapeCSVCell).join(','));
        publicStudentsData.forEach((s, idx) => {
            csvRows.push([
                idx + 1,
                s.enroll_no || '',
                s.roll_no || '',
                s.name || '',
                s.class_name || className,
                s.contact_no || ''
            ].map(escapeCSVCell).join(','));
        });
    }

    if (csvRows.length > 0) {
        const csvString = csvRows.join('\r\n');
        downloadCSV(csvString, fileName);
        showToast(`Exported ${fileName} successfully!`, 'success');
    }
}

function renderDeptDashboardPanel() {
    const panels = document.getElementById('dept-dashboard-panels');
    if (!panels) return;

    const data = state.selectedDepartmentData;
    const dept = data.department;

    if (state.activeDashboardTab === 'about') {
        let bgStyle = 'background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);';
        let decorationHtml = '';
        const deptCode = dept.code;
        
        if (deptCode === 'CSE' || deptCode === 'AIML') {
            const localImg = deptCode === 'AIML' ? '/static/images/aiml.jpg' : '/static/images/cse.jpg';
            bgStyle = `background: linear-gradient(135deg, rgba(15,23,42,0.88) 0%, rgba(30,41,59,0.88) 100%), url('${localImg}') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-green-500 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
const init = async () => {
  await system.boot();
  console.log("Welcome User");
};
                    </div>
                </div>
            `;
        } else if (deptCode === 'ENTC') {
            bgStyle = `background: linear-gradient(135deg, rgba(6,78,59,0.88) 0%, rgba(2,44,34,0.88) 100%), url('/static/images/entc.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-emerald-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Initializing Telecom Protocols...
[OK]  Bandwidth Allocation: Max
                    </div>
                </div>
            `;
        } else if (deptCode === 'MECH') {
            bgStyle = `background: linear-gradient(135deg, rgba(23,23,23,0.88) 0%, rgba(67,20,7,0.88) 100%), url('/static/images/mech.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-orange-500 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Activating Machinery Systems...
[OK]  Engine Diagnostics: Nominal
                    </div>
                </div>
            `;
        } else if (deptCode === 'MECHATRONICS') {
            bgStyle = `background: linear-gradient(135deg, rgba(15,23,42,0.88) 0%, rgba(139,92,246,0.35) 100%), url('/static/images/mechatronics.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-purple-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Initializing Robotics AI...
[OK]  Sensors Calibrated
                    </div>
                </div>
            `;
        } else if (deptCode === 'CIVIL') {
            bgStyle = `background: linear-gradient(135deg, rgba(15,23,42,0.88) 0%, rgba(14,116,144,0.88) 100%), url('/static/images/civil.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-cyan-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Loading Structural Blueprints...
[OK]  Material Strength: Certified
                    </div>
                </div>
            `;
        } else if (deptCode === 'EE') {
            bgStyle = `background: linear-gradient(135deg, rgba(23,37,84,0.88) 0%, rgba(88,28,135,0.88) 100%), url('/static/images/ee.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-yellow-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Power Grid Connecting...
[OK]  Voltage Output: High
                    </div>
                </div>
            `;
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                
                <!-- Themed Full-Page Style Banner -->
                <div class="relative w-full min-h-[60vh] rounded-2xl shadow-2xl flex flex-col justify-center items-center text-center p-8 text-white border border-slate-700/50" style="${bgStyle}">
                    ${decorationHtml}
                    <div class="z-10 relative">
                        <span class="px-3 py-1 text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-500/10 border border-orange-500/30 rounded-md mb-4 inline-block shadow-lg">
                            Welcome To
                        </span>
                        <h2 class="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight mb-4 drop-shadow-2xl leading-tight">
                            <span class="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">${dept.name}</span>
                        </h2>
                        
                        ${(() => {
                            const activeHod = (data.faculties || []).find(f => f.is_hod && f.status === 'APPROVED') || (data.faculties || []).find(f => f.is_hod);
                            const hodDisplayName = dept.hod_name || (activeHod ? activeHod.name : 'Not Assigned');
                            return `
                        <div class="mt-8 flex justify-center gap-4 flex-wrap">
                            <div class="bg-white/10 backdrop-blur-md border border-white/20 px-6 py-4 rounded-2xl flex items-center gap-4 shadow-xl">
                                <div class="bg-blue-500/20 p-3 rounded-full text-blue-400"><i data-lucide="user-check" class="w-6 h-6"></i></div>
                                <div class="text-left">
                                    <div class="text-[10px] text-slate-300 uppercase tracking-wider font-bold">Head of Department</div>
                                    <div class="text-base font-black text-white">${hodDisplayName}</div>
                                </div>
                            </div>`;
                        })()}
                            <div class="bg-white/10 backdrop-blur-md border border-white/20 px-6 py-4 rounded-2xl flex items-center gap-4 shadow-xl">
                                <div class="bg-orange-500/20 p-3 rounded-full text-orange-400"><i data-lucide="calendar" class="w-6 h-6"></i></div>
                                <div class="text-left">
                                    <div class="text-[10px] text-slate-300 uppercase tracking-wider font-bold">Establishment Year</div>
                                    <div class="text-base font-black text-white">${dept.established_year || 'N/A'}</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                
                <div class="p-8 rounded-2xl bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 shadow-sm mt-6 relative overflow-hidden">
                    <div class="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
                    <h3 class="text-xl font-black text-slate-900 dark:text-white mb-4 uppercase tracking-widest">Department Overview</h3>
                    <p class="text-sm font-medium text-slate-600 dark:text-slate-300 leading-relaxed">${dept.overview || 'Welcome to our department.'}</p>
                </div>
                
                <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div class="p-6 rounded-2xl bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 shadow-sm space-y-3 relative overflow-hidden group hover:border-blue-500/50 transition-colors">
                        <div class="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity"><i data-lucide="target" class="w-24 h-24 text-blue-500"></i></div>
                        <div class="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-sm uppercase tracking-widest"><i data-lucide="target" class="w-5 h-5"></i> Vision</div>
                        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium relative z-10">${dept.vision || 'To achieve academic excellence.'}</p>
                    </div>
                    <div class="p-6 rounded-2xl bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 shadow-sm space-y-3 relative overflow-hidden group hover:border-orange-500/50 transition-colors">
                        <div class="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity"><i data-lucide="compass" class="w-24 h-24 text-orange-500"></i></div>
                        <div class="flex items-center gap-2 text-orange-600 dark:text-orange-400 font-bold text-sm uppercase tracking-widest"><i data-lucide="compass" class="w-5 h-5"></i> Mission</div>
                        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium relative z-10">${dept.mission || 'Provide quality based knowledge.'}</p>
                    </div>
                </div>

                <div id="public-dept-docs-container" class="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <div class="p-6 rounded-2xl bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 shadow-sm flex items-center justify-between gap-4">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 shrink-0"><i data-lucide="calendar" class="w-5 h-5"></i></div>
                            <div class="min-w-0">
                                <h4 class="text-sm font-bold text-slate-900 dark:text-white">Academic Calendar</h4>
                                <p class="text-[11px] text-slate-500 dark:text-slate-400">${dept.academic_calendar_pdf ? 'Official semester schedule' : 'Not uploaded yet (upload from Staff/HOD Details)'}</p>
                            </div>
                        </div>
                        ${dept.academic_calendar_pdf
                            ? `<div class="flex items-center gap-2 shrink-0"><a href="${dept.academic_calendar_pdf}" target="_blank" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors">View</a><a href="${dept.academic_calendar_pdf}" download class="px-3 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold transition-colors">Download</a></div>`
                            : `<span class="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 rounded-lg shrink-0">Pending</span>`
                        }
                    </div>
                    <div class="p-6 rounded-2xl bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 shadow-sm flex items-center justify-between gap-4">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="p-3 rounded-xl bg-orange-50 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 shrink-0"><i data-lucide="clock" class="w-5 h-5"></i></div>
                            <div class="min-w-0">
                                <h4 class="text-sm font-bold text-slate-900 dark:text-white">Class Time Table</h4>
                                <p class="text-[11px] text-slate-500 dark:text-slate-400">${dept.time_table_pdf ? 'Department lecture & lab timetable' : 'Not uploaded yet (upload from Staff/HOD Details)'}</p>
                            </div>
                        </div>
                        ${dept.time_table_pdf
                            ? `<div class="flex items-center gap-2 shrink-0"><a href="${dept.time_table_pdf}" target="_blank" class="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-bold transition-colors">View</a><a href="${dept.time_table_pdf}" download class="px-3 py-1.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold transition-colors">Download</a></div>`
                            : `<span class="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 rounded-lg shrink-0">Pending</span>`
                        }
                    </div>
                </div>
            </div>
        `;
    } else if (state.activeDashboardTab === 'faculty') {
        const hod = data.faculties.find(f => f.is_hod);
        const regularFaculty = data.faculties.filter(f => !f.is_hod);

        let hodHtml = `<div class="p-4 text-center text-slate-400">Head of Department details are not set.</div>`;
        if (hod) {
            const photoUrl = hod.photo || 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80';
            hodHtml = `
                <div class="relative bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm max-w-xl mx-auto flex flex-col sm:flex-row items-center gap-6 hod-card overflow-hidden">
                    <div class="w-24 h-24 rounded-full overflow-hidden border-2 border-orange-500 shadow-md flex-shrink-0">
                        <img src="${photoUrl}" alt="${hod.name}" class="w-full h-full object-cover">
                    </div>
                    <div class="space-y-2 text-center sm:text-left flex-grow">
                        <h4 class="text-md font-bold text-slate-900 dark:text-white">${hod.name}</h4>
                        <p class="text-xs font-semibold text-orange-500 uppercase tracking-widest">${hod.designation}</p>
                        <div class="w-12 h-[2px] bg-slate-200 dark:bg-slate-700 mx-auto sm:mx-0"></div>
                        <p class="text-xs text-slate-500 dark:text-slate-400"><strong>Qualification:</strong> ${hod.qualification}</p>
                        <p class="text-xs text-slate-500 dark:text-slate-400"><strong>Experience:</strong> ${hod.experience}</p>
                        ${hod.email ? `<p class="text-xs text-slate-400 mt-2 font-medium"><i data-lucide="mail" class="w-3.5 h-3.5 inline mr-1 text-slate-400"></i> ${hod.email}</p>` : ''}
                    </div>
                </div>
            `;
        }

        let facultyHtml = `<div class="col-span-full p-4 text-center text-slate-400 font-medium">No other faculty records added yet.</div>`;
        if (regularFaculty.length > 0) {
            facultyHtml = regularFaculty.map(f => {
                const photoUrl = f.photo || 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&w=400&q=80';
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-4 shadow-sm flex items-center gap-4 hover:border-slate-350 dark:hover:border-slate-750 transition-colors">
                        <div class="w-16 h-16 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 flex-shrink-0">
                            <img src="${photoUrl}" alt="${f.name}" class="w-full h-full object-cover">
                        </div>
                        <div class="space-y-1">
                            <h5 class="text-xs font-bold text-slate-900 dark:text-white">${f.name}</h5>
                            <p class="text-[10px] font-bold text-blue-600 dark:text-orange-400 uppercase tracking-wider">${f.designation}</p>
                            <p class="text-[10px] text-slate-500 dark:text-slate-400">${f.qualification} | ${f.experience}</p>
                            ${f.email ? `<p class="text-[10px] text-slate-400"><i data-lucide="mail" class="w-3.5 h-3.5 inline"></i> ${f.email}</p>` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }

        panels.innerHTML = `
            <div class="space-y-10 animate-fade-in">
                <div>
                    <h3 class="text-md font-bold text-slate-900 dark:text-white mb-4 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Head of Department</h3>
                    ${hodHtml}
                </div>
                <div>
                    <h3 class="text-md font-bold text-slate-900 dark:text-white mb-6 uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Faculty Members</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        ${facultyHtml}
                    </div>
                </div>
            </div>
        `;
    }

    else if (state.activeDashboardTab === 'labs') {
        let labsHtml = `<div class="col-span-full py-10 text-center text-slate-400">No laboratory records added.</div>`;
        if ((data.labs || []).length > 0) {
            labsHtml = (data.labs || []).map(lab => {
                const labImg = lab.image || 'https://images.unsplash.com/photo-1518152006812-edab29b069ac?auto=format&fit=crop&w=600&q=80';
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm flex flex-col md:flex-row hover:border-slate-350 dark:hover:border-slate-750 transition-colors">
                        <div class="w-full md:w-48 h-36 md:h-full relative flex-shrink-0 bg-slate-900">
                            <img src="${labImg}" alt="${lab.name}" class="w-full h-full object-cover opacity-75">
                        </div>
                        <div class="p-6 space-y-3 flex-grow">
                            <h4 class="text-sm font-bold text-slate-900 dark:text-white">${lab.name}</h4>
                            <div class="w-10 h-[2px] bg-blue-500"></div>
                            <div>
                                <h5 class="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest mb-1.5">Equipments & Tools</h5>
                                <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${lab.equipment || 'General lab setups.'}</p>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Department Laboratories</h3>
                <div class="grid grid-cols-1 gap-6">
                    ${labsHtml}
                </div>
            </div>
        `;
    }

    else if (state.activeDashboardTab === 'newsletters') {
        let nlsHtml = `<div class="col-span-full py-12 text-center text-slate-400 font-medium">No published newsletters available for this department.</div>`;
        if ((data.newsletters || []).length > 0) {
            nlsHtml = (data.newsletters || []).map(nl => {
                const publishDate = new Date(nl.publish_date).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between h-[280px]">
                        <div class="space-y-3">
                            <div class="flex items-center justify-between">
                                <span class="px-2 py-0.5 text-[10px] font-extrabold text-orange-500 bg-orange-500/10 rounded uppercase tracking-wider">${nl.publish_date}</span>
                                <i data-lucide="newspaper" class="w-4 h-4 text-slate-400"></i>
                            </div>
                            <h4 class="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">${nl.title}</h4>
                            <p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-4 leading-relaxed">${nl.description}</p>
                        </div>
                        <button onclick="readNewsletter(${nl.id})" class="w-full mt-4 py-2 bg-slate-50 hover:bg-blue-600 dark:bg-slate-900 dark:hover:bg-orange-500 text-slate-700 dark:text-slate-300 hover:text-white text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 hover:border-transparent transition-all flex items-center justify-center gap-1.5 uppercase tracking-wider">
                            Open Newsletter <i data-lucide="book-open" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                `;
            }).join('');
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Academic & Event Newsletters</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    ${nlsHtml}
                </div>
            </div>
        `;
    }

    else if (state.activeDashboardTab === 'events') {
        let eventsHtml = `<div class="py-6 text-center text-slate-400">No upcoming events listed.</div>`;
        if ((data.events || []).length > 0) {
            eventsHtml = (data.events || []).map(ev => {
                const dateStr = new Date(ev.date).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm flex items-start gap-4">
                        <div class="p-3 bg-blue-100 dark:bg-slate-900 rounded-xl text-blue-600 dark:text-orange-400 flex-shrink-0"><i data-lucide="calendar" class="w-5 h-5"></i></div>
                        <div class="space-y-1">
                            <h4 class="text-xs font-bold text-slate-900 dark:text-white">${ev.title}</h4>
                            <p class="text-[10px] text-slate-400 font-semibold">${dateStr}</p>
                            <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-1.5">${ev.description}</p>
                        </div>
                    </div>
                `;
            }).join('');
        }

        let workshopsHtml = `<div class="py-6 text-center text-slate-400">No workshop details added.</div>`;
        if ((data.workshops || []).length > 0) {
            workshopsHtml = (data.workshops || []).map(ws => {
                const dateStr = new Date(ws.date).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm flex items-start gap-4">
                        <div class="p-3 bg-orange-100 dark:bg-slate-900 rounded-xl text-orange-600 dark:text-orange-400 flex-shrink-0"><i data-lucide="cpu" class="w-5 h-5"></i></div>
                        <div class="space-y-1">
                            <h4 class="text-xs font-bold text-slate-900 dark:text-white">${ws.title}</h4>
                            <p class="text-[10px] text-slate-400 font-semibold">Resource Person: <strong>${ws.resource_person}</strong> | ${dateStr}</p>
                        </div>
                    </div>
                `;
            }).join('');
        }

        let visitsHtml = `<div class="py-6 text-center text-slate-400">No industrial visits listed.</div>`;
        if (data.visits.length > 0) {
            visitsHtml = data.visits.map(vi => {
                const dateStr = new Date(vi.date).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm flex items-start gap-4">
                        <div class="p-3 bg-green-100 dark:bg-slate-900 rounded-xl text-green-600 dark:text-orange-400 flex-shrink-0"><i data-lucide="map-pin" class="w-5 h-5"></i></div>
                        <div class="space-y-1">
                            <h4 class="text-xs font-bold text-slate-900 dark:text-white">Visit to ${vi.industry_name}</h4>
                            <p class="text-[10px] text-slate-400 font-semibold">${vi.location} | Date: ${dateStr}</p>
                        </div>
                    </div>
                `;
            }).join('');
        }

        panels.innerHTML = `
            <div class="space-y-10 animate-fade-in">
                <div>
                    <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-4">Upcoming Events</h3>
                    <div class="grid grid-cols-1 gap-4">${eventsHtml}</div>
                </div>
                <div>
                    <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-4">Workshops Conducted</h3>
                    <div class="grid grid-cols-1 gap-4">${workshopsHtml}</div>
                </div>
                <div>
                    <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-4">Industrial Visits</h3>
                    <div class="grid grid-cols-1 gap-4">${visitsHtml}</div>
                </div>
            </div>
        `;
    }

    else if (state.activeDashboardTab === 'activities') {
        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                ${renderDeptTabHeader('activities', 'Activities & News', 'Academic guest lectures, industrial visits, alumni talks & student achievements', 'newspaper', true)}
                <div id="dept-activities-content">
                    <p class="text-slate-500 py-10 text-center font-medium">Loading activities...</p>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();

        const preCachedAct = state.cachedActivities || state.cachedDeptActivities[dept.code];
        if (preCachedAct) {
            state.cachedActivities = preCachedAct;
            renderDepartmentActivitiesContent(preCachedAct);
        } else {
            fetch(`/api/departments/${dept.code}/activities/`)
            .then(r => r.ok ? r.json() : {})
            .then(payload => {
                const activities = mapDepartmentActivitiesPayload(payload);
                state.cachedDeptActivities[dept.code] = activities;
                state.cachedActivities = activities;
                renderDepartmentActivitiesContent(activities);
            })
            .catch(err => {
                const cont = document.getElementById('dept-activities-content');
                if (cont) cont.innerHTML = `<p class="text-red-500 col-span-full py-8 text-center font-medium">Failed to load activities.</p>`;
            });
        }
    }
    
    else if (state.activeDashboardTab === 'placements') {
        const subView = (state.deptSubViews && state.deptSubViews.placements) || 'cards';
        const selectedYear = state.selectedAcademicYear || 'all';
        const rawPlc = data.placements || [];
        const plcList = selectedYear === 'all' ? rawPlc : rawPlc.filter(p => normalizeAcademicYear(p.academic_year || '2025-26') === selectedYear);
        let plcContent = '';
        
        if (plcList.length === 0) {
            plcContent = `<div class="py-12 text-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">No placements recorded for ${selectedYear === 'all' ? 'this department' : 'AY ' + selectedYear}.</div>`;
        } else if (subView === 'cards') {
            plcContent = `
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    ${plcList.map(plc => {
                        const photoUrl = plc.photo || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80';
                        return `
                            <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-4 shadow-sm flex items-center gap-4">
                                <div class="w-14 h-14 rounded-full overflow-hidden border border-slate-250 flex-shrink-0 bg-slate-100">
                                    <img src="${photoUrl}" alt="${plc.student_name}" class="w-full h-full object-cover">
                                </div>
                                <div class="space-y-1">
                                    <h5 class="text-xs font-bold text-slate-900 dark:text-white">${plc.student_name}</h5>
                                    <p class="text-[10px] font-bold text-green-600 dark:text-orange-400 uppercase tracking-widest">${plc.company_name}</p>
                                    <p class="text-[10px] text-slate-500 dark:text-slate-400">Package: <strong>${plc.package}</strong> | Year: ${plc.year} • <span class="font-semibold text-orange-500">AY ${plc.academic_year || '2025-26'}</span></p>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        } else {
            // Table View
            plcContent = `
                <div class="bg-white dark:bg-dkte-darkCard rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs">
                            <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800 uppercase font-bold tracking-wider">
                                <tr>
                                    <th class="px-4 py-3.5 text-center w-12">Sr.</th>
                                    <th class="px-4 py-3.5">Student Full Name</th>
                                    <th class="px-4 py-3.5">Company / Employer</th>
                                    <th class="px-4 py-3.5">Package (LPA)</th>
                                    <th class="px-4 py-3.5 text-center w-28">Passing Year</th>
                                    <th class="px-4 py-3.5 text-center w-28">Academic Year</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                                ${plcList.map((plc, idx) => `
                                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${idx + 1}</td>
                                        <td class="px-4 py-3.5 font-bold text-slate-800 dark:text-slate-100">${plc.student_name}</td>
                                        <td class="px-4 py-3.5 font-semibold text-emerald-600 dark:text-orange-400">${plc.company_name}</td>
                                        <td class="px-4 py-3.5 font-bold text-slate-700 dark:text-slate-300">${plc.package || '-'}</td>
                                        <td class="px-4 py-3.5 text-center text-slate-600 dark:text-slate-400">${plc.year || '-'}</td>
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${plc.academic_year || '2025-26'}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                ${renderDeptTabHeader('placements', 'Student Placement Records', 'Campus placement achievers and corporate recruitment offers', 'briefcase', false)}
                <div>${plcContent}</div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    }

    else if (state.activeDashboardTab === 'toppers') {
        const rawToppers = data.toppers || [];
        const selectedYear = state.selectedAcademicYear || 'all';
        const toppersList = selectedYear === 'all' ? rawToppers : rawToppers.filter(t => normalizeAcademicYear(t.academic_year || '2025-26') === selectedYear);
        const subView = (state.deptSubViews && state.deptSubViews.toppers) || 'cards';
        let toppersContent = '';

        if (toppersList.length === 0) {
            toppersContent = `<div class="py-12 text-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">No topper records published for ${selectedYear === 'all' ? 'this department' : 'AY ' + selectedYear}.</div>`;
        } else if (subView === 'cards') {
            // Group by class_year
            const grouped = {};
            toppersList.forEach(t => {
                const grp = t.class_year || 'General';
                if (!grouped[grp]) grouped[grp] = [];
                grouped[grp].push(t);
            });

            toppersContent = Object.entries(grouped).map(([className, list]) => `
                <div class="bg-white dark:bg-dkte-darkCard border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm mb-6">
                    <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 mb-4">
                        <div class="flex items-center gap-2">
                            <span class="p-1.5 bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400 rounded-lg"><i data-lucide="award" class="w-4 h-4"></i></span>
                            <h4 class="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">${className}</h4>
                        </div>
                        <span class="text-[10px] font-bold text-slate-400 uppercase tracking-widest">${list[0].exam_name || 'Board Exam'} (${list[0].academic_year || '2025-26'})</span>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                        ${list.map(t => {
                            let rankColor = 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border-amber-300';
                            if (t.rank === 'II') rankColor = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300';
                            if (t.rank === 'III') rankColor = 'bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300 border-orange-300';
                            return `
                                <div class="p-4 rounded-xl border border-slate-150 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 relative flex flex-col justify-between hover:border-orange-500/50 transition-all">
                                    <div class="flex items-start justify-between mb-2">
                                        <span class="px-2 py-0.5 rounded text-[10px] font-black border uppercase tracking-wider ${rankColor}">Rank ${t.rank || '-'}</span>
                                        <span class="text-lg font-black text-blue-700 dark:text-orange-400">${t.percentage}</span>
                                    </div>
                                    <h5 class="text-xs font-bold text-slate-800 dark:text-slate-100 mt-2 line-clamp-2">${t.student_name}</h5>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `).join('');
        } else {
            // Table View
            toppersContent = `
                <div class="bg-white dark:bg-dkte-darkCard rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs">
                            <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800 uppercase font-bold tracking-wider">
                                <tr>
                                    <th class="px-4 py-3.5 text-center w-12">Sr.</th>
                                    <th class="px-4 py-3.5 w-28">Class / Year</th>
                                    <th class="px-4 py-3.5 text-center w-24">Rank</th>
                                    <th class="px-4 py-3.5">Student Full Name</th>
                                    <th class="px-4 py-3.5 text-center w-28">Score (%)</th>
                                    <th class="px-4 py-3.5">Examination Name</th>
                                    <th class="px-4 py-3.5 text-center w-28">Academic Year</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                                ${toppersList.map((t, idx) => `
                                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${idx + 1}</td>
                                        <td class="px-4 py-3.5 font-bold text-slate-800 dark:text-slate-200">${t.class_year || '-'}</td>
                                        <td class="px-4 py-3.5 text-center"><span class="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">Rank ${t.rank || '-'}</span></td>
                                        <td class="px-4 py-3.5 font-bold text-slate-900 dark:text-white">${t.student_name}</td>
                                        <td class="px-4 py-3.5 text-center font-black text-blue-700 dark:text-orange-400">${t.percentage}</td>
                                        <td class="px-4 py-3.5 text-slate-600 dark:text-slate-300">${t.exam_name || 'Board Exam'}</td>
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${t.academic_year || '2025-26'}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                ${renderDeptTabHeader('toppers', 'Academic Toppers & Rank Holders', 'Department board and semester examination rank achievers', 'award', false)}
                <div>${toppersContent}</div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    }

    else if (state.activeDashboardTab === 'alumni_talks') {
        const rawTalks = data.alumni_talks || [];
        const selectedYear = state.selectedAcademicYear || 'all';
        const talksList = selectedYear === 'all' ? rawTalks : rawTalks.filter(at => normalizeAcademicYear(at.academic_year || '2025-26') === selectedYear);
        const subView = (state.deptSubViews && state.deptSubViews.alumni_talks) || 'cards';
        let talksContent = '';

        if (talksList.length === 0) {
            talksContent = `<div class="py-12 text-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">No alumni talks recorded for ${selectedYear === 'all' ? 'this department' : 'AY ' + selectedYear}.</div>`;
        } else if (subView === 'cards') {
            talksContent = `
                <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    ${talksList.map(at => `
                        <div class="bg-white dark:bg-dkte-darkCard border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm hover:border-blue-500/50 transition-all space-y-3 relative overflow-hidden">
                            <div class="flex justify-between items-start gap-4">
                                <div class="flex items-center gap-3">
                                    <div class="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-sm"><i data-lucide="user-check" class="w-5 h-5"></i></div>
                                    <div>
                                        <h4 class="text-sm font-bold text-slate-900 dark:text-white">${at.alumni_name}</h4>
                                        <p class="text-[10px] text-slate-500 dark:text-slate-400">${at.designation_organization || 'Alumni'} ${at.passout_batch ? `• Batch of ${at.passout_batch}` : ''}</p>
                                    </div>
                                </div>
                                <span class="px-2 py-0.5 rounded text-[11px] font-extrabold uppercase bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">${at.academic_year || '2025-26'}</span>
                            </div>
                            <div class="pt-2">
                                <p class="text-xs font-bold text-slate-800 dark:text-slate-200">"${at.topic}"</p>
                                <p class="text-[10px] text-slate-400 mt-1">Target Audience: <strong>${at.target_audience || 'All Students'}</strong> • Coordinator: <strong>${at.name_of_coordinator || 'Faculty'}</strong></p>
                            </div>
                            <div class="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-400 font-semibold">
                                <span><i data-lucide="calendar" class="w-3.5 h-3.5 inline mr-1"></i>Date: ${at.date_of_talk || 'N/A'}</span>
                                <span><i data-lucide="users" class="w-3.5 h-3.5 inline mr-1"></i>${at.number_of_students_attended} Attended</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            // Table View
            talksContent = `
                <div class="bg-white dark:bg-dkte-darkCard rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs">
                            <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800 uppercase font-bold tracking-wider">
                                <tr>
                                    <th class="px-4 py-3.5 text-center w-12">Sr.</th>
                                    <th class="px-4 py-3.5">Alumni Speaker</th>
                                    <th class="px-4 py-3.5">Designation & Org</th>
                                    <th class="px-4 py-3.5 text-center w-24">Batch</th>
                                    <th class="px-4 py-3.5">Topic / Session Title</th>
                                    <th class="px-4 py-3.5 text-center w-28">Date</th>
                                    <th class="px-4 py-3.5">Target Audience</th>
                                    <th class="px-4 py-3.5 text-center w-24">Attended</th>
                                    <th class="px-4 py-3.5">Coordinator</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                                ${talksList.map((at, idx) => `
                                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${idx + 1}</td>
                                        <td class="px-4 py-3.5 font-bold text-slate-800 dark:text-slate-100">${at.alumni_name}</td>
                                        <td class="px-4 py-3.5 text-slate-600 dark:text-slate-300 font-medium">${at.designation_organization || 'Alumni'}</td>
                                        <td class="px-4 py-3.5 text-center text-slate-500 font-mono text-[11px]">${at.passout_batch || '-'}</td>
                                        <td class="px-4 py-3.5 font-semibold text-slate-800 dark:text-slate-200">"${at.topic}"</td>
                                        <td class="px-4 py-3.5 text-center text-slate-500 font-mono text-[11px]">${at.date_of_talk || 'N/A'}</td>
                                        <td class="px-4 py-3.5 text-slate-600 dark:text-slate-400">${at.target_audience || 'All Students'}</td>
                                        <td class="px-4 py-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">${at.number_of_students_attended}</td>
                                        <td class="px-4 py-3.5 text-slate-600 dark:text-slate-300">${at.name_of_coordinator || 'Faculty'}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                ${renderDeptTabHeader('alumni_talks', 'Alumni Interaction & Expert Talks', 'Inspiring career mentorship, leadership insights, and technology sessions by alumni', 'user-check', false)}
                <div>${talksContent}</div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    }

    else if (state.activeDashboardTab === 'mous') {
        const rawMous = data.mous || [];
        const selectedYear = state.selectedAcademicYear || 'all';
        const mousList = selectedYear === 'all' ? rawMous : rawMous.filter(m => normalizeAcademicYear(m.academic_year || '2025-26') === selectedYear);
        const subView = (state.deptSubViews && state.deptSubViews.mous) || 'cards';
        let mousContent = '';

        if (mousList.length === 0) {
            mousContent = `<div class="py-12 text-center text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">No MOUs listed for ${selectedYear === 'all' ? 'this department' : 'AY ' + selectedYear}.</div>`;
        } else if (subView === 'cards') {
            mousContent = `
                <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    ${mousList.map(m => `
                        <div class="bg-white dark:bg-dkte-darkCard border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm hover:border-emerald-500/50 transition-all space-y-3">
                            <div class="flex justify-between items-start gap-4">
                                <div class="flex items-center gap-3">
                                    <div class="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center"><i data-lucide="handshake" class="w-5 h-5"></i></div>
                                    <div>
                                        <h4 class="text-sm font-bold text-slate-900 dark:text-white">${m.company_name}</h4>
                                        <p class="text-[10px] text-slate-400 font-semibold">Validity: <strong class="text-slate-700 dark:text-slate-300">${m.validity_duration || 'Active'}</strong></p>
                                    </div>
                                </div>
                                <span class="px-2 py-0.5 rounded text-[11px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">Active MOU</span>
                            </div>
                            <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${m.objective_scope || 'Student training, live projects and internships.'}</p>
                            <div class="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-400 font-semibold">
                                <span><i data-lucide="calendar" class="w-3.5 h-3.5 inline mr-1"></i>Established: ${m.start_date || 'N/A'}</span>
                                <span>Academic Year: ${m.academic_year || '2025-26'}</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            // Table View
            mousContent = `
                <div class="bg-white dark:bg-dkte-darkCard rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs">
                            <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800 uppercase font-bold tracking-wider">
                                <tr>
                                    <th class="px-4 py-3.5 text-center w-12">Sr.</th>
                                    <th class="px-4 py-3.5">Company / Industry Partner</th>
                                    <th class="px-4 py-3.5">Validity Duration</th>
                                    <th class="px-4 py-3.5 text-center w-28">Start Date</th>
                                    <th class="px-4 py-3.5 text-center w-28">End Date</th>
                                    <th class="px-4 py-3.5">Scope & Objective</th>
                                    <th class="px-4 py-3.5 text-center w-28">Academic Year</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                                ${mousList.map((m, idx) => `
                                    <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${idx + 1}</td>
                                        <td class="px-4 py-3.5 font-bold text-slate-800 dark:text-slate-100">${m.company_name}</td>
                                        <td class="px-4 py-3.5 font-semibold text-emerald-600 dark:text-emerald-400">${m.validity_duration || 'Active'}</td>
                                        <td class="px-4 py-3.5 text-center text-slate-500 font-mono text-[11px]">${m.start_date || 'N/A'}</td>
                                        <td class="px-4 py-3.5 text-center text-slate-500 font-mono text-[11px]">${m.end_date || 'N/A'}</td>
                                        <td class="px-4 py-3.5 text-slate-600 dark:text-slate-300">${m.objective_scope || 'Student training, live projects and internships.'}</td>
                                        <td class="px-4 py-3.5 text-center font-bold text-slate-400">${m.academic_year || '2025-26'}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                ${renderDeptTabHeader('mous', 'Industry Collaborations & MOUs', 'Institutional partnerships for student internships, training, and curriculum synergy', 'handshake', false)}
                <div>${mousContent}</div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    }

    else if (state.activeDashboardTab === 'students') {
        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-dkte-darkCard p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                    <div>
                        <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                            <i data-lucide="graduation-cap" class="w-5 h-5 text-blue-600 dark:text-orange-400"></i>
                            Students Roll Call
                        </h3>
                        <p class="text-xs text-slate-500 mt-1">Official enrolled students list and academic roll call</p>
                    </div>
                    <div class="flex items-center gap-3 w-full sm:w-auto flex-wrap">
                        <select id="public-class-select" onchange="loadPublicStudents()" class="px-4 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 focus:ring-2 focus:ring-blue-500">
                            <option value="FY">First Year (FY)</option>
                            <option value="SY" selected>Second Year (SY)</option>
                            <option value="TY">Third Year (TY)</option>
                        </select>
                        <div class="relative flex-1 sm:w-56">
                            <i data-lucide="search" class="w-4 h-4 absolute left-3 top-2.5 text-slate-400"></i>
                            <input type="text" id="public-student-search" oninput="filterPublicStudents()" placeholder="Search enrollment no, roll, name..." class="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 rounded-xl text-slate-800 dark:text-white focus:ring-2 focus:ring-blue-500">
                        </div>
                        <button onclick="exportDeptTabCSV('students')" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 transition-all hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap" title="Export this class roll call to CSV">
                            <i data-lucide="download" class="w-3.5 h-3.5"></i> Export CSV
                        </button>
                    </div>
                </div>

                <div class="bg-white dark:bg-dkte-darkCard rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs">
                            <thead class="bg-slate-50 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200 dark:border-slate-800 uppercase font-bold tracking-wider">
                                <tr>
                                    <th class="px-6 py-3.5 w-44">Enrollment No</th>
                                    <th class="px-6 py-3.5 text-center w-24">Roll No</th>
                                    <th class="px-6 py-3.5">Student Full Name</th>
                                </tr>
                            </thead>
                            <tbody id="public-student-list" class="divide-y divide-slate-100 dark:divide-slate-800">
                                <tr><td colspan="3" class="px-6 py-8 text-center text-slate-500">Loading students...</td></tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        loadPublicStudents();
    }

    else if (state.activeDashboardTab === 'notices') {
        let noticesHtml = `<div class="py-10 text-center text-slate-400">No active notices posted.</div>`;
        if (data.notices.length > 0) {
            noticesHtml = data.notices.map(no => {
                const dateStr = new Date(no.date).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
                let fileBtn = '';
                if (no.file_attachment) {
                    fileBtn = `<a href="${no.file_attachment}" download class="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-orange-400 hover:underline mt-2"><i data-lucide="download" class="w-3.5 h-3.5"></i> Download Notice Attachment</a>`;
                }
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-2">
                        <div class="flex items-center justify-between">
                            <h4 class="text-xs font-bold text-slate-900 dark:text-white">${no.title}</h4>
                            <div class="flex items-center gap-2">
                                <span class="text-[10px] text-slate-400 font-semibold">${dateStr}</span>
                            </div>
                        </div>
                        <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">${no.content}</p>
                        ${fileBtn}
                    </div>
                `;
            }).join('');
        }

        panels.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Important Notices & Circulars</h3>
                <div class="grid grid-cols-1 gap-4">
                    ${noticesHtml}
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    }

    else if (state.activeDashboardTab === 'downloads') {
        const cats = {
            'NOTES': 'Syllabus Notes / PDF Files',
            'SYLLABUS': 'Department Curriculum & Syllabus',
            'PAPERS': 'Previous Semester Examination Papers'
        };

        let downloadsHtml = '';
        for (const [key, label] of Object.entries(cats)) {
            const list = data.downloads.filter(d => d.category === key);
            let itemsHtml = `<div class="text-xs text-slate-400 p-2">No documents available.</div>`;
            if (list.length > 0) {
                itemsHtml = list.map(d => `
                    <div class="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-250 dark:bg-slate-900/40 dark:border-slate-800 rounded-xl">
                        <div class="flex items-center gap-2">
                            <i data-lucide="file" class="w-4 h-4 text-slate-400"></i>
                            <span class="text-xs font-bold text-slate-700 dark:text-slate-300">${d.title}</span>
                        </div>
                        <a href="${d.file}" download class="p-1.5 bg-white border border-slate-200 hover:border-blue-500 rounded-lg text-slate-500 hover:text-blue-600 dark:bg-slate-900 dark:border-slate-800 dark:hover:text-orange-400 transition-colors">
                            <i data-lucide="download" class="w-3.5 h-3.5"></i>
                        </a>
                    </div>
                `).join('');
            }

            downloadsHtml += `
                <div class="space-y-3">
                    <h4 class="text-xs font-bold text-slate-450 dark:text-slate-400 uppercase tracking-widest">${label}</h4>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">${itemsHtml}</div>
                </div>
            `;
        }

        panels.innerHTML = `
            <div class="space-y-8 animate-fade-in">
                <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Academic Resources</h3>
                ${downloadsHtml}
            </div>
        `;
    }

    if (window.lucide) window.lucide.createIcons();
}

// ==========================================
// SUPER ADMIN DASHBOARD
// ==========================================
async function loadAdminDashboard() {
    if (!state.currentUser || !(state.currentUser.role === 'MAIN_ADMIN' || state.currentUser.role === 'PRINCIPAL')) {
        showToast('Access Denied. Main Admin privileges required.', 'error');
        navigateTo('landing');
        return;
    }
    
    
    document.getElementById('admin-panel-title').innerText = state.currentUser.role === 'PRINCIPAL' ? 'Principal Dashboard' : 'Super Admin Panel';
    document.getElementById('admin-panel-badge').innerText = state.currentUser.role === 'PRINCIPAL' ? 'Head of Institute' : 'Portal Owner';
    
    
    const backupActions = document.getElementById('admin-sidebar-actions');
    if (backupActions) {
        backupActions.style.display = 'block'; // Make sure the container is visible for Export Reports
    }
    
    if (state.currentUser.role === 'PRINCIPAL') {
        document.querySelectorAll('button[onclick="triggerDbBackup()"]').forEach(btn => {
            btn.style.display = 'none';
        });
    }
    renderAdminSidebar();
    switchAdminTab('analytics');
}

function renderAdminSidebar() {
    const nav = document.getElementById('admin-sidebar-nav');
    if (!nav) return;

    let tabs = [
        { id: 'overview', label: 'Dashboard Home', icon: 'home' },
        { id: 'analytics', label: 'Analytics Dashboard', icon: 'bar-chart-3' },
        { id: 'departments', label: 'Manage Departments', icon: 'building' },
        { id: 'all-faculty', label: 'College Faculty Directory', icon: 'graduation-cap' },
        { id: 'staff', label: 'Manage Staff Accounts', icon: 'users' },
        { id: 'logs', label: 'Activity Logs', icon: 'history' },
        { id: 'contacts', label: 'Contact Queries', icon: 'mail' },
        { id: 'settings', label: 'My Settings', icon: 'settings' }
    ];
    
    if (state.currentUser.role === 'PRINCIPAL') {
        tabs = tabs.filter(t => t.id !== 'approvals' && t.id !== 'staff');
    }

    
    nav.innerHTML = tabs.map(tab => `
        <a href="#" onclick="switchAdminTab('${tab.id}'); return false;" id="admin-tab-btn-${tab.id}" class="admin-tab-btn flex items-center justify-between px-3 py-2 md:p-3 rounded-xl border border-slate-200/70 md:border-transparent dark:border-slate-800/70 md:dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors text-slate-700 dark:text-slate-300 text-xs font-semibold whitespace-nowrap shrink-0 md:whitespace-normal md:w-full">
            <span class="flex items-center gap-2"><i data-lucide="${tab.icon}" class="w-4 h-4 shrink-0"></i> ${tab.label}</span>
            <i data-lucide="chevron-right" class="hidden md:inline-block w-3.5 h-3.5 opacity-40"></i>
        </a>
    `).join('');


    if (window.lucide) window.lucide.createIcons();
}

function switchAdminTab(tabId) {
    state.activeAdminTab = tabId;
    
    document.querySelectorAll('.admin-tab-btn').forEach(btn => btn.classList.remove('sidebar-active'));
    const activeBtn = document.getElementById(`admin-tab-btn-${tabId}`);
    if (activeBtn) activeBtn.classList.add('sidebar-active');
    
    renderAdminDashboardPanel();
}

async function renderAdminDashboardPanel(forceRefresh = false) {
    const container = document.getElementById('admin-dashboard-content');
    if (!container) return;
    
    let adminBanner = '';

    // Load dynamic data from Backend API (cached across tab switches)
    try {
        let stats = !forceRefresh ? state.cachedAdminStats : null;
        if (!stats) {
            const response = await fetch('/api/admin/stats/');
            if (!response.ok) {
                container.innerHTML = `<div class="p-6 text-center text-red-500 font-medium">Failed to retrieve administrative statistics.</div>`;
                return;
            }
            stats = await response.json();
            state.cachedAdminStats = stats;
        }

        if (state.activeAdminTab === 'overview') {
            const roleName = state.currentUser.role === 'MAIN_ADMIN' ? 'Super Admin' : (state.currentUser.role === 'PRINCIPAL' ? 'Principal' : 'Office Dean');
            const bgStyle = `background: linear-gradient(135deg, rgba(15,23,42,0.85) 0%, rgba(30,58,138,0.85) 100%), url('/static/images/clg_photo.png') center/cover;`;
            
            container.innerHTML = `
                <div class="relative w-full min-h-[75vh] h-full rounded-2xl shadow-2xl flex flex-col justify-center items-center text-center p-10 animate-fade-in text-white border border-slate-700/50" style="${bgStyle}">
                    <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                        <div class="text-[10px] text-blue-200 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[PORTAL] Central Hub Online
[AUTH] ${roleName} Authenticated
                        </div>
                    </div>
                    <div class="z-10 relative">
                        <span class="px-3 py-1 text-[10px] font-black uppercase tracking-widest text-blue-400 bg-blue-500/10 border border-blue-500/30 rounded-md mb-4 inline-block shadow-lg">
                            Institutional Authority
                        </span>
                        <h2 class="text-4xl md:text-5xl font-black tracking-tight mb-4 drop-shadow-lg leading-tight">
                            Welcome, <span class="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-400">${roleName}</span>!
                        </h2>
                        <p class="text-base text-slate-200 max-w-2xl mx-auto leading-relaxed drop-shadow-md">
                            Monitor college-wide analytics, oversee departmental activities, and manage the central infrastructure from this administrative portal.
                        </p>
                        
                        <div class="mt-10 flex justify-center gap-6">
                            <div class="bg-white/10 backdrop-blur-md border border-white/20 px-6 py-4 rounded-2xl flex items-center gap-4 shadow-xl">
                                <div class="bg-blue-500/30 p-3 rounded-full text-blue-300"><i data-lucide="shield-check" class="w-6 h-6"></i></div>
                                <div class="text-left">
                                    <div class="text-2xl font-black">${stats.total_departments ?? (stats.departments ? stats.departments.length : state.departments.length) ?? 0}</div>
                                    <div class="text-[10px] text-slate-300 uppercase tracking-wider">Active Depts</div>
                                </div>
                            </div>
                            <div class="bg-white/10 backdrop-blur-md border border-white/20 px-6 py-4 rounded-2xl flex items-center gap-4 shadow-xl">
                                <div class="bg-blue-500/30 p-3 rounded-full text-blue-300"><i data-lucide="users" class="w-6 h-6"></i></div>
                                <div class="text-left">
                                    <div class="text-2xl font-black">${stats.total_faculty_count ?? stats.total_faculty ?? 0}</div>
                                    <div class="text-[10px] text-slate-300 uppercase tracking-wider">Total Faculty</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            if (window.lucide) window.lucide.createIcons();
        } else if (state.activeAdminTab === 'analytics') {
            container.innerHTML = `
                <div class="space-y-8 animate-fade-in">
                    <!-- Widget Stats Cards -->
                                            <div class="grid grid-cols-2 md:grid-cols-4 gap-6">
                        <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 p-5 rounded-2xl shadow-sm text-center">
                            <span class="text-2xl font-black text-blue-700 dark:text-orange-400">${stats.total_students}</span>
                            <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total Students</p>
                        </div>
                        <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 p-5 rounded-2xl shadow-sm text-center">
                            <span class="text-2xl font-black text-blue-700 dark:text-orange-400">${stats.total_faculty}</span>
                            <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total Faculty</p>
                        </div>
                        <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 p-5 rounded-2xl shadow-sm text-center">
                            <span class="text-2xl font-black text-blue-700 dark:text-orange-400">${stats.total_placements}</span>
                            <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total Placements</p>
                        </div>
                        <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 p-5 rounded-2xl shadow-sm text-center">
                            <span class="text-2xl font-black text-blue-700 dark:text-orange-400">${stats.total_expert_lectures + stats.total_industrial_visits + stats.total_cocurricular + stats.total_extracurricular}</span>
                            <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total Activities</p>
                        </div>
                        
                        <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 p-5 rounded-2xl shadow-sm text-center relative">
                            <span class="text-2xl font-black text-orange-500">${stats.total_departments ?? 0}</span>
                            <p class="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Active Departments</p>
                        </div>
                    </div>

                    <!-- Charts Area -->
                    <div class="grid grid-cols-1 md:grid-cols-1 gap-8 pt-4">

                        <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 p-6 rounded-2xl shadow-sm">
                            <h4 class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">Events & Placements recorded</h4>
                            <div class="relative h-64"><canvas id="chart-activities"></canvas></div>
                        </div>
                    </div>
                </div>
            `;
            // Trigger Chart.js rendering
            setTimeout(() => drawAdminCharts(stats.department_wise_stats), 50);
        }

        else if (state.activeAdminTab === 'approvals') {
            const pendingRes = await fetch('/api/admin/newsletters/pending/');
            const pending = pendingRes.ok ? await pendingRes.json() : [];

            let listHtml = `<div class="p-8 text-center text-slate-400 font-semibold"><i data-lucide="check-circle" class="w-8 h-8 text-green-500 mx-auto mb-2"></i> All caught up! No pending newsletters to approve.</div>`;
            if (pending.length > 0) {
                listHtml = pending.map(nl => `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                        <div class="space-y-1.5 flex-grow">
                            <div class="flex items-center gap-2">
                                <span class="px-2 py-0.5 text-[10px] font-extrabold text-blue-700 bg-blue-100 rounded dark:bg-orange-500/10 dark:text-orange-400 uppercase tracking-wider">${nl.department_code}</span>
                                <h4 class="text-xs font-bold text-slate-900 dark:text-white">${nl.title}</h4>
                            </div>
                            <p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">${nl.description}</p>
                            ${nl.pdf_attachment ? `<a href="${nl.pdf_attachment}" download class="inline-flex items-center gap-1 text-[10px] text-blue-600 font-bold hover:underline"><i data-lucide="download" class="w-3.5 h-3.5"></i> Download PDF Attachment</a>` : ''}
                        </div>
                        <div class="flex gap-2 w-full md:w-auto">
                            <button onclick="reviewNewsletter(${nl.id}, 'APPROVE')" class="flex-grow md:flex-grow-0 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 uppercase tracking-wider"><i data-lucide="check" class="w-4 h-4"></i> Approve</button>
                            <button onclick="reviewNewsletter(${nl.id}, 'REJECT')" class="flex-grow md:flex-grow-0 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 uppercase tracking-wider"><i data-lucide="x" class="w-4 h-4"></i> Reject</button>
                        </div>
                    </div>
                `).join('');
            }

            container.innerHTML = adminBanner + `
                <div class="space-y-6 animate-fade-in">
                    <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Pending Newsletters Approvals</h3>
                    <div class="grid grid-cols-1 gap-4">${listHtml}</div>
                </div>
            `;
        }

        else if (state.activeAdminTab === 'departments') {
            const deptsList = state.departments.map(d => `
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm flex items-center justify-between">
                    <div>
                        <h4 class="text-xs font-bold text-slate-900 dark:text-white">${d.name}</h4>
                        <p class="text-[10px] text-slate-400 mt-1 uppercase font-semibold">Code: <strong>${d.code}</strong></p>
                    </div>
                    <div class="flex gap-2">
                        <button onclick="navigateTo('dept-dashboard', {code: '${d.code}'})" class="px-3 py-1 text-xs border border-slate-250 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400 transition-colors font-bold flex items-center gap-1"><i data-lucide="eye" class="w-3.5 h-3.5"></i> View Data</button>
                        <button onclick="openDepartmentModal(${d.id})" class="p-2 border border-slate-250 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400 transition-colors"><i data-lucide="edit" class="w-4 h-4"></i></button>
                        ${state.currentUser.role !== 'PRINCIPAL' ? `<button onclick="deleteDepartment(${d.id})" class="p-2 border border-slate-250 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500 transition-colors"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : ''}
                    </div>
                </div>
            `).join('');

            container.innerHTML = adminBanner + `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                        <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest">Manage Departments</h3>
                        <button onclick="openDepartmentModal()" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Department</button>
                    </div>
                    <div class="grid grid-cols-1 gap-4">${deptsList}</div>
                </div>
            `;
        }

        else if (state.activeAdminTab === 'all-faculty') {
        try {
            let facList = !forceRefresh ? state.cachedAllFaculty : null;
            if (!facList) {
                const facRes = await fetch('/api/faculties/?status=APPROVED');
                facList = facRes.ok ? await facRes.json() : [];
                state.cachedAllFaculty = facList;
            }
            const facCards = facList.map(f => `
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 p-4 rounded-xl flex items-center gap-4">
                    <img src="${f.photo || '/static/images/logo.png'}" class="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700">
                    <div>
                        <h4 class="text-sm font-bold text-slate-900 dark:text-white">${f.name}</h4>
                        <p class="text-[10px] text-slate-500 font-semibold uppercase tracking-widest">${f.designation} | Dept ID: ${f.department}</p>
                    </div>
                </div>
            `).join('');
            
            container.innerHTML = adminBanner + `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                        <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest">College Faculty Directory</h3>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        ${facCards || '<p class="text-xs text-slate-500">No faculty members found.</p>'}
                    </div>
                </div>
            `;
        } catch (err) {
            console.error(err);
        }
    }
        else if (state.activeAdminTab === 'staff') {
            let staff = !forceRefresh ? state.cachedAdminStaff : null;
            if (!staff) {
                const staffRes = await fetch('/api/admin/staff/');
                staff = staffRes.ok ? await staffRes.json() : [];
                state.cachedAdminStaff = staff;
            }

            const staffList = staff.map(st => `
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm flex items-center justify-between">
                    <div>
                        <h4 class="text-xs font-bold text-slate-900 dark:text-white">${st.username}</h4>
                        <p class="text-[10px] text-slate-400 mt-1 uppercase font-semibold">Department: <strong>${st.department_code || 'General'}</strong></p>
                    </div>
                    <div class="flex gap-2">
                        <button onclick="openStaffModal(${st.id})" class="p-2 border border-slate-250 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400 transition-colors"><i data-lucide="edit" class="w-4 h-4"></i></button>
                        <button onclick="deleteStaff(${st.id})" class="p-2 border border-slate-250 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500 transition-colors"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                    </div>
                </div>
            `).join('');

            container.innerHTML = adminBanner + `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                        <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest">Staff Accounts</h3>
                        <button onclick="openStaffModal()" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Create Staff</button>
                    </div>
                    <div class="grid grid-cols-1 gap-4">${staffList}</div>
                </div>
            `;
        }

        else if (state.activeAdminTab === 'logs') {
            const logsRows = stats.recent_activities.map(log => {
                const logTime = new Date(log.timestamp).toLocaleString();
                return `
                    <tr class="border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                        <td class="px-4 py-3.5 text-xs font-bold text-slate-850 dark:text-white">${log.username}</td>
                        <td class="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">${log.action}</td>
                        <td class="px-4 py-3.5 text-[10px] text-slate-400 font-semibold">${logTime}</td>
                    </tr>
                `;
            }).join('');

            container.innerHTML = adminBanner + `
                <div class="space-y-6 animate-fade-in">
                    <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Global Activity Logs</h3>
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                        <table class="w-full text-left">
                            <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-150 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                                <tr>
                                    <th class="px-4 py-3">User</th>
                                    <th class="px-4 py-3">Activity</th>
                                    <th class="px-4 py-3">Timestamp</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${logsRows || '<tr><td colspan="3" class="p-4 text-center text-slate-400">No logs found.</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        }


        else if (state.activeAdminTab === 'settings') {
            container.innerHTML = `
                <div class="max-w-2xl mx-auto space-y-6 animate-fade-in">
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                        <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Change My Password</h3>
                        <form onsubmit="changeMyPassword(event)" class="space-y-4">
                            <div>
                                <label class="block text-xs font-bold text-slate-500 mb-1">Current Password</label>
                                <input type="password" id="settings-old-pass" required class="w-full text-sm border p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 dark:border-slate-700">
                            </div>
                            <div>
                                <label class="block text-xs font-bold text-slate-500 mb-1">New Password</label>
                                <input type="password" id="settings-new-pass" required class="w-full text-sm border p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 dark:border-slate-700">
                            </div>
                            <div class="pt-2">
                                <button type="submit" class="w-full py-3 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-xl text-sm font-bold transition-colors">Change Password</button>
                            </div>
                        </form>
                    </div>
                </div>
            `;
        }

        else if (state.activeAdminTab === 'contacts') {
            const messagesHtml = stats.contact_messages.map(msg => {
                const dateStr = new Date(msg.submitted_at).toLocaleDateString();
                return `
                    <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
                        <div class="flex items-center justify-between border-b border-slate-50 dark:border-slate-900 pb-2">
                            <div>
                                <div class="flex items-center gap-2">
                                    <h4 class="text-xs font-bold text-slate-900 dark:text-white">${msg.subject}</h4>
                                    ${msg.department_name ? `<span class="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 text-[11px] font-bold uppercase tracking-widest">${msg.department_name}</span>` : `<span class="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 text-[11px] font-bold uppercase tracking-widest">Global</span>`}
                                </div>
                                <p class="text-[10px] text-slate-400 font-semibold mt-1">From: <strong>${msg.name}</strong> (${msg.email})</p>
                            </div>
                            <span class="text-[10px] text-slate-400 font-bold">${dateStr}</span>
                        </div>
                        <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">${msg.message}</p>
                    </div>
                `;
            }).join('');

            container.innerHTML = adminBanner + `
                <div class="space-y-6 animate-fade-in">
                    <h3 class="text-md font-bold text-slate-900 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Contact Queries</h3>
                    <div class="grid grid-cols-1 gap-4">${messagesHtml || '<p class="text-center text-slate-400 py-6">No contact messages received.</p>'}</div>
                </div>
            `;
        }

        if (window.lucide) window.lucide.createIcons();
    } catch (err) {
        console.error(err); showToast('Admin Panel Error: ' + err.message, 'error');
    }
}

// Draw Dashboard ChartJS Visualization
function drawAdminCharts(deptStats) {
    const labels = deptStats.map(d => d.code);
    const placementsData = deptStats.map(d => d.placements_count || 0);
    const eventsData = deptStats.map(d => d.events_count ?? ((d.expert_lectures_count || 0) + (d.industrial_visits_count || 0)));

    // Destroy existing charts if they exist to prevent memory leaks
    
    if (state.charts.activities) state.charts.activities.destroy();

    const ctxAct = document.getElementById('chart-activities').getContext('2d');
    state.charts.activities = new Chart(ctxAct, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Events Organised',
                    data: eventsData,
                    borderColor: '#f97316',
                    backgroundColor: 'rgba(249, 115, 22, 0.05)',
                    tension: 0.3,
                    borderWidth: 2
                },
                {
                    label: 'Students Placed',
                    data: placementsData,
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.05)',
                    tension: 0.3,
                    borderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, ticks: { precision: 0 } }
            }
        }
    });
}

// Super Admin Approval Action
async function reviewNewsletter(nlId, action) {
    try {
        const response = await fetch(`/api/admin/newsletters/${nlId}/review/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
            body: JSON.stringify({ action: action })
        });
        
        if (response.ok) {
            showToast(`Newsletter has been ${action === 'APPROVE' ? 'Approved' : 'Rejected'}.`, 'success');
            renderAdminDashboardPanel(); // Refresh
            loadAllNewsletters(); // Refresh global list
        } else {
            showToast('Review action failed.', 'error');
        }
    } catch (err) {
        showToast('Communication issue.', 'error');
    }
}

// Backup Actions
function triggerDbBackup() {
    window.open('/api/admin/backup/', '_blank');
    showToast('Database backup bundle downloading...', 'success');
}

async function exportReports() {
    try {
        let stats = state.cachedAdminStats;
        if (!stats) {
            const response = await fetch('/api/admin/stats/');
            if (!response.ok) throw new Error('Failed to fetch stats');
            stats = await response.json();
            state.cachedAdminStats = stats;
        }
        
        let csvRows = [["Department Code", "Department Name", "Faculty Count", "Events & Activities", "Placements"].map(escapeCSVCell).join(',')];
        (stats.department_wise_stats || []).forEach(d => {
            const facCount = d.faculty_count ?? d.faculties_count ?? 0;
            const evCount = d.events_count ?? ((d.expert_lectures_count || 0) + (d.industrial_visits_count || 0));
            csvRows.push([d.code, d.name, facCount, evCount, d.placements_count || 0].map(escapeCSVCell).join(','));
        });
        downloadCSV(csvRows.join('\n'), 'dkte_ycp_college_analytics.csv');
        showToast('CSV Analytics report exported successfully.', 'success');
    } catch (err) {
        showToast('Could not generate report.', 'error');
    }
}

// ==========================================
// STAFF DASHBOARD PANEL
// ==========================================
function loadStaffDashboard() {
    const roleTitle = state.currentUser ? state.currentUser.role.replace('_', ' ') : 'Staff';
    const deptCode = state.currentUser ? state.currentUser.department_code : '';

    if (!state.currentUser || ((state.currentUser.role === 'MAIN_ADMIN' || state.currentUser.role === 'PRINCIPAL') || state.currentUser.role === 'STUDENT' || state.currentUser.role === 'OFFICE_DEAN')) {
        showToast('Access Denied. Departmental role required.', 'error');
        navigateTo('landing');
        return;
    }
    
    document.getElementById('staff-dept-badge').innerText = `${state.currentUser.role.replace('_', ' ')} - ${state.currentUser.department_code}`;
    renderStaffSidebar();
    
    if (state.currentUser.role === 'EDITOR' || (state.currentUser.role === 'MAIN_ADMIN' && state.adminEditingDepartment)) {
        switchStaffTab('overview');
    } else if (state.currentUser.role === 'HOD') {
        switchStaffTab('overview');
    } else {
        switchStaffTab('overview');
    }
}

function renderStaffSidebar() {
    const nav = document.getElementById('staff-sidebar-nav');
    if (!nav) return;

    let tabs = [];
    
    if (state.currentUser.role === 'EDITOR' || (state.currentUser.role === 'MAIN_ADMIN' && state.adminEditingDepartment)) {
        tabs = [
            { id: 'overview', label: 'Dashboard Home', icon: 'home' },
            { id: 'expert_lecture', label: 'Expert Lecture', icon: 'mic' },
            { id: 'alumni_talk', label: 'Alumni Talks', icon: 'user-check' },
            { id: 'academic_topper', label: 'Academic Toppers', icon: 'medal' },
            { id: 'mous', label: 'MOUs & Industry', icon: 'handshake' },
            { id: 'extracurricular', label: 'Extracurricular Activities', icon: 'award' },
            { id: 'cocurricular', label: 'Co-curricular Activities', icon: 'star' },
            { id: 'industrial_visit', label: 'Industrial Visit', icon: 'briefcase' },
            { id: 'roll_call', label: 'Roll Call / Student Info', icon: 'users' },
            { id: 'editor_status', label: 'My Submissions Status', icon: 'clock' },
            { id: 'details', label: 'Department Details', icon: 'info' },
            { id: 'faculty', label: 'Faculty Members', icon: 'users' },
            { id: 'placements', label: 'Placements', icon: 'award' }
        ];
    } else if (state.currentUser.role === 'HOD') {
        tabs = [
            { id: 'overview', label: 'Dashboard Home', icon: 'home' },
            { id: 'hod_pending', label: 'Pending Approvals', icon: 'check-square' },
            { id: 'hod_approved', label: 'Approved Data', icon: 'database' },
            { id: 'expert_lecture', label: 'Expert Lecture', icon: 'mic' },
            { id: 'alumni_talk', label: 'Alumni Talks', icon: 'user-check' },
            { id: 'academic_topper', label: 'Academic Toppers', icon: 'medal' },
            { id: 'mous', label: 'MOUs & Industry', icon: 'handshake' },
            { id: 'extracurricular', label: 'Extracurricular Activities', icon: 'award' },
            { id: 'cocurricular', label: 'Co-curricular Activities', icon: 'star' },
            { id: 'industrial_visit', label: 'Industrial Visit', icon: 'briefcase' },
            { id: 'roll_call', label: 'Roll Call / Student Info', icon: 'users' },
            { id: 'details', label: 'Department Details', icon: 'info' },
            { id: 'faculty', label: 'Faculty Members', icon: 'users' },
            { id: 'placements', label: 'Placements', icon: 'award' }
        ];
    } else {
        tabs = [
            { id: 'faculty_view', label: 'Department View', icon: 'eye' },
            { id: 'details', label: 'Department Details', icon: 'info' },
            { id: 'faculty', label: 'Faculty Members', icon: 'users' }
        ];
    }

    nav.innerHTML = tabs.map(tab => `
        <a href="#" onclick="switchStaffTab('${tab.id}'); return false;" id="staff-tab-btn-${tab.id}" class="staff-tab-btn flex items-center justify-between px-3 py-2 md:p-3 rounded-xl border border-slate-200/70 md:border-transparent dark:border-slate-800/70 md:dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors text-slate-700 dark:text-slate-300 text-xs font-semibold whitespace-nowrap shrink-0 md:whitespace-normal md:w-full">
            <span class="flex items-center gap-2"><i data-lucide="${tab.icon}" class="w-4 h-4 shrink-0"></i> ${tab.label}</span>
            <i data-lucide="chevron-right" class="hidden md:inline-block w-3.5 h-3.5 opacity-40"></i>
        </a>
    `).join('');

    if (window.lucide) window.lucide.createIcons();
}

function switchStaffTab(tabId) {
    state.activeStaffTab = tabId;
    
    document.querySelectorAll('.staff-tab-btn').forEach(btn => btn.classList.remove('sidebar-active'));
    const activeBtn = document.getElementById(`staff-tab-btn-${tabId}`);
    if (activeBtn) activeBtn.classList.add('sidebar-active');
    
    renderStaffDashboardPanel();
}

// Helper: Program Outcome (PO / PSO) Selection & Input Component (Dedicated for CSE)
function renderPOInputHtml(fieldName, labelText, isCSE, defaultValue = '') {
    if (!isCSE) {
        return `
            <div>
                <label class="block text-xs font-bold mb-1">${labelText}</label>
                <input type="text" name="${fieldName}" value="${defaultValue}" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700" placeholder="e.g. PO1, PO2">
            </div>
        `;
    }

    const selectId = `po-select-${fieldName}-${Math.random().toString(36).substr(2, 4)}`;
    const inputId = `po-input-${fieldName}`;

    return `
        <div>
            <label class="block text-xs font-bold mb-1 flex items-center justify-between">
                <span>${labelText}</span>
                <span class="text-[10px] text-orange-600 dark:text-orange-400 font-extrabold bg-orange-100 dark:bg-orange-950/60 px-2 py-0.5 rounded border border-orange-200 dark:border-orange-800/40">CSE PO / PSO List</span>
            </label>
            <div class="space-y-1.5">
                <select id="${selectId}" onchange="const inp = document.getElementById('${inputId}'); if(this.value){ inp.value = this.value; }" class="w-full px-3 py-2 border border-orange-300 dark:border-orange-700 rounded-lg dark:bg-slate-900 dark:text-orange-200 text-xs font-bold bg-orange-50/70 dark:bg-slate-900 focus:ring-2 focus:ring-orange-500 outline-none cursor-pointer">
                    <option value="">📌 Select PO / PSO Mapping</option>
                    <optgroup label="Official College Register Combinations (as in Document Images)">
                        <option value="PO1, PO2">PO1, PO2</option>
                        <option value="PO1, PO3">PO1, PO3</option>
                        <option value="PO1, PO5">PO1, PO5</option>
                        <option value="PO1, PO7">PO1, PO7</option>
                        <option value="PO1, PO2, PO5">PO1, PO2, PO5</option>
                        <option value="PO1, PO3, PO5">PO1, PO3, PO5</option>
                        <option value="PO1, PO4, PO7">PO1, PO4, PO7</option>
                        <option value="PO1, PO2, PO3, PO4, PO5, PO6, PO7">PO1, PO2, PO3, PO4, PO5, PO6, PO7</option>
                    </optgroup>
                    <optgroup label="Individual PO / PSO (MSBTE)">
                        <option value="PO1">PO1 - Basic and Discipline Specific Knowledge</option>
                        <option value="PO2">PO2 - Problem Analysis</option>
                        <option value="PO3">PO3 - Design / Development of Solutions</option>
                        <option value="PO4">PO4 - Engineering Tools, Experimentation and Testing</option>
                        <option value="PO5">PO5 - Engineering Practices for Society & Environment</option>
                        <option value="PO6">PO6 - Project Management</option>
                        <option value="PO7">PO7 - Life-long Learning</option>
                        <option value="PSO1">PSO1 - Computer Hardware, Networking & Cloud</option>
                        <option value="PSO2">PSO2 - Software Development & Web Technologies</option>
                    </optgroup>
                </select>
                <div class="relative">
                    <input type="text" id="${inputId}" name="${fieldName}" value="${defaultValue}" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white" placeholder="Selected PO will appear here or type custom PO...">
                </div>
                <p class="text-[10px] text-slate-400">💡 Select from the dropdown or type custom PO/PSO (Type & Select supported).</p>
            </div>
        </div>
    `;
}

// Helper: Faculty Coordinator Dropdown + Type Input Component (Dynamically populated from added faculties)
function renderCoordinatorInputHtml(isCSE, data, defaultValue = '') {
    // Dynamic list strictly from database / current department state (no extra hardcoded names)
    let facultiesList = [];
    if (data && Array.isArray(data.faculties) && data.faculties.length > 0) {
        facultiesList = data.faculties;
    } else if (state.selectedDepartmentData && Array.isArray(state.selectedDepartmentData.faculties) && state.selectedDepartmentData.faculties.length > 0) {
        facultiesList = state.selectedDepartmentData.faculties;
    }

    const deptFaculties = facultiesList.map(f => {
        const rawName = (f.name || '').trim();
        const hodTag = f.is_hod ? ' (HOD)' : '';
        return {
            val: rawName,
            display: `${rawName}${hodTag}`
        };
    }).filter(f => f.val);

    const selectId = `coord-select-${Math.random().toString(36).substr(2, 4)}`;
    const inputId = `coord-input-${Math.random().toString(36).substr(2, 4)}`;

    if (deptFaculties.length === 0) {
        return `<input type="text" name="name_of_coordinator" value="${defaultValue}" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white" placeholder="Enter Coordinator Name...">`;
    }

    let optionsHtml = deptFaculties.map(f => `<option value="${f.val}">${f.display}</option>`).join('');

    return `
        <div class="space-y-1.5">
            <select id="${selectId}" onchange="const inp = document.getElementById('${inputId}'); if(this.value){ inp.value = this.value; }" class="w-full px-3 py-2 border border-blue-300 dark:border-blue-700 rounded-lg dark:bg-slate-900 dark:text-blue-200 text-xs font-bold bg-blue-50/70 dark:bg-slate-900 focus:ring-2 focus:ring-blue-500 outline-none cursor-pointer">
                <option value="">👤 Select Faculty Coordinator</option>
                ${optionsHtml}
            </select>
            <div class="relative">
                <input type="text" id="${inputId}" name="name_of_coordinator" value="${defaultValue}" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white" placeholder="Selected faculty appears here or type manually...">
            </div>
            <p class="text-[10px] text-slate-400">💡 Select faculty from dropdown or type a custom coordinator name.</p>
        </div>
    `;
}

async function renderStaffDashboardPanel() {
    const container = document.getElementById('staff-dashboard-content');
    if (!container) return;
    
    // Dynamic styling for full-page overview
    if (state.activeStaffTab === 'overview') {
        container.classList.remove('p-6', 'md:p-10', 'max-w-5xl', 'mx-auto');
        container.classList.add('p-0', 'max-w-none');
    } else {
        container.classList.add('p-6', 'md:p-10', 'max-w-5xl', 'mx-auto');
        container.classList.remove('p-0', 'max-w-none');
    }
    
    let adminBanner = '';
    if (state.currentUser.role === 'MAIN_ADMIN' && state.adminEditingDepartment) {
        const dept = state.departments.find(d => d.id === state.adminEditingDepartment);
        adminBanner = `
        <div class="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-3 mb-6 flex justify-between items-center animate-fade-in">
            <div class="flex items-center gap-2 text-blue-800 dark:text-blue-300">
                <i data-lucide="shield-alert" class="w-5 h-5"></i>
                <span class="text-sm font-bold">Admin Editor Mode: <span class="font-black">${dept ? dept.name : 'Unknown Department'}</span></span>
            </div>
            <button onclick="exitAdminEditorMode()" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors">Exit Editor Mode</button>
        </div>`;
    }

    const deptCode = state.currentUser ? state.currentUser.department_code : '';
    const deptId = getActiveDepartmentId();
    const activeDeptCode = (state.adminEditingDepartment 
        ? (state.departments && state.departments.find(d => d.id === state.adminEditingDepartment)?.code)
        : (state.selectedDepartment ? state.selectedDepartment.code : deptCode)) || deptCode || 'CSE';
    const isCSE = (activeDeptCode === 'CSE');

    // Load department data for tabs (cached across tab switches)
    let data = null;
    let dept = null;
    if (['details', 'faculty', 'labs', 'placements', 'events', 'notices', 'downloads', 'contacts', 'expert_lecture', 'industrial_visit', 'alumni_talk', 'academic_topper', 'mous', 'cocurricular', 'extracurricular', 'roll_call'].includes(state.activeStaffTab)) {
        try {
            data = state.cachedStaffDeptData[activeDeptCode] || state.cachedDepartmentDetails[activeDeptCode] || null;
            if (!data) {
                const response = await fetch(`/api/departments/${activeDeptCode}/`);
                if (response.ok) {
                    data = await response.json();
                    state.cachedStaffDeptData[activeDeptCode] = data;
                    state.cachedDepartmentDetails[activeDeptCode] = data;
                }
            }
            if (data) dept = data.department;
        } catch(e) {
            console.error(e);
        }
    }

    // Dynamic Coordinator Input (For CSE Department with both Select and Type capability)
    let coordinatorInputHtml = renderCoordinatorInputHtml(isCSE, data);

    if (state.activeStaffTab === 'overview') {
        // Attractive Computer Theme Home Page
        let bgStyle = 'background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);';
        let decorationHtml = '';
        
        if (deptCode === 'CSE' || deptCode === 'AIML') {
            const localImg = deptCode === 'AIML' ? '/static/images/aiml.jpg' : '/static/images/cse.jpg';
            bgStyle = `background: linear-gradient(135deg, rgba(15,23,42,0.92) 0%, rgba(30,41,59,0.92) 100%), url('${localImg}') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-green-500 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
const init = async () => {
  await system.boot();
  console.log("Welcome HOD");
};
                    </div>
                </div>
            `;
        } else if (deptCode === 'ENTC') {
            bgStyle = `background: linear-gradient(135deg, rgba(6,78,59,0.92) 0%, rgba(2,44,34,0.92) 100%), url('/static/images/entc.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-emerald-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Initializing Telecom Protocols...
[OK]  Bandwidth Allocation: Max
[OK]  Hardware Connected
                    </div>
                </div>
            `;
        } else if (deptCode === 'MECH') {
            bgStyle = `background: linear-gradient(135deg, rgba(23,23,23,0.92) 0%, rgba(67,20,7,0.92) 100%), url('/static/images/mech.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-orange-500 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Activating Machinery Systems...
[OK]  Engine Diagnostics: Nominal
[OK]  Hydraulics: Stable
                    </div>
                </div>
            `;
        } else if (deptCode === 'MECHATRONICS') {
            bgStyle = `background: linear-gradient(135deg, rgba(15,23,42,0.92) 0%, rgba(139,92,246,0.35) 100%), url('/static/images/mechatronics.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-purple-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Initializing Robotics AI...
[OK]  Sensors Calibrated
[OK]  Automation Sequence: Active
                    </div>
                </div>
            `;
        } else if (deptCode === 'CIVIL') {
            bgStyle = `background: linear-gradient(135deg, rgba(15,23,42,0.92) 0%, rgba(14,116,144,0.92) 100%), url('/static/images/civil.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-cyan-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Loading Structural Blueprints...
[OK]  Material Strength: Certified
[OK]  Load Distribution: Optimal
                    </div>
                </div>
            `;
        } else if (deptCode === 'EE') {
            bgStyle = `background: linear-gradient(135deg, rgba(23,37,84,0.92) 0%, rgba(88,28,135,0.92) 100%), url('/static/images/ee.jpg') center/cover;`;
            decorationHtml = `
                <div class="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl opacity-20">
                    <div class="text-[10px] text-yellow-400 font-mono whitespace-pre absolute top-4 left-4 opacity-50">
[SYS] Power Grid Connecting...
[OK]  Voltage Output: High
[OK]  Energy Flow: Regulated
                    </div>
                </div>
            `;
        }

        container.innerHTML = `
            <div class="relative w-full min-h-[75vh] h-full rounded-2xl shadow-2xl flex flex-col justify-center items-center text-center p-10 animate-fade-in text-white border border-slate-700/50" style="${bgStyle}">
                ${decorationHtml}
                <div class="z-10 relative">
                    <span class="px-3 py-1 text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-500/10 border border-orange-500/30 rounded-md mb-4 inline-block">
                        ${deptCode} ${state.currentUser.role === 'HOD' ? 'Head of Department' : 'Data Editor'}
                    </span>
                    <h2 class="text-4xl md:text-5xl font-black tracking-tight mb-4 drop-shadow-lg">
                        Welcome back, <span class="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">${state.currentUser.name || state.currentUser.username}</span>!
                    </h2>
                    <p class="text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
                        Manage your department records, faculty profiles, placements, and student roll calls efficiently. Select an option from the sidebar to get started.
                    </p>
                    
                    <div class="mt-8 flex justify-center gap-4">
                        <div class="bg-white/10 backdrop-blur-sm border border-white/20 px-6 py-4 rounded-2xl flex items-center gap-4">
                            <div class="bg-blue-500/20 p-3 rounded-full text-blue-400"><i data-lucide="bar-chart-2" class="w-6 h-6"></i></div>
                            <div class="text-left">
                                <div class="text-2xl font-black">Ready</div>
                                <div class="text-[10px] text-slate-400 uppercase tracking-wider">System Status</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    } else if (state.activeStaffTab === 'expert_lecture') {
        container.innerHTML = `
            <div class="space-y-6">
                <!-- Single Form Entry -->
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm animate-fade-in">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Add Single Expert Lecture</h3>
                    <p class="text-xs text-slate-500 mb-6">Submit a new expert lecture record. It will be sent to the HOD for approval.</p>
                    <form id="expert-lecture-form" onsubmit="submitExpertLecture(event)" class="space-y-4">
                          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Name of Expert</label><input type="text" name="expert_name" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
<div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Designation</label><input type="text" name="expert_designation" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
<div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Organisation</label><input type="text" name="expert_organization" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
<div class="md:col-span-1"><label class="block text-xs font-bold mb-1">Contact Details</label><input type="text" name="expert_contact" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
<div class="md:col-span-1"><label class="block text-xs font-bold mb-1">Email ID</label><input type="email" name="expert_email" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                              <div><label class="block text-xs font-bold mb-1">Date of Expert Lecture</label><input type="date" name="date_of_lecture" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                              <div><label class="block text-xs font-bold mb-1">Topic</label><input type="text" name="topic" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                              <div><label class="block text-xs font-bold mb-1">Year / Semester</label><input type="text" name="year_semester" required placeholder="e.g. SY / Sem 3" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                              <div><label class="block text-xs font-bold mb-1">No. of Students Attended</label><input type="number" name="number_of_students_attended" required min="1" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                              <div><label class="block text-xs font-bold mb-1">Name of Coordinator</label>${coordinatorInputHtml}</div>
                              ${renderPOInputHtml('relevance_po_pso', "Relevance to PO's & PSO (only nos.)", isCSE)}
                              <div>
                                  <label class="block text-xs font-bold mb-1">Academic Year</label>
                                  <select name="academic_year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                      ${getAcademicYearOptionsHtml(getDefaultAcademicYear())}
                                  </select>
                              </div>
                              <div class="md:col-span-2">
                                  <label class="block text-xs font-bold mb-1">📸 Event / Lecture Photo (Optional)</label>
                                  <input type="file" name="photo" accept="image/*" class="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                              </div>
                          </div>
                          <button type="submit" id="el-submit-btn" class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-bold transition-colors mt-2">Submit to HOD</button>
                      </form>
                </div>

                <!-- Bulk CSV Upload -->
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm animate-fade-in">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Bulk Upload via CSV</h3>
                      <p class="text-xs text-slate-500 mb-4">Upload multiple records at once using the official college format.</p>
                      <div class="flex flex-col sm:flex-row items-center gap-4">
                          <button onclick="downloadExpertLectureTemplate()" class="whitespace-nowrap text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors border border-orange-200">
                              <i data-lucide="download" class="w-4 h-4 inline-block mr-1"></i> Download Format
                          </button>
                          <input type="file" id="el-csv" accept=".csv" class="block w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                          <button onclick="uploadExpertLectureCSV()" id="el-csv-btn" class="whitespace-nowrap bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold transition-colors shadow-sm">Upload CSV</button>
                      </div>
                </div>
            </div>
        `;
    } else if (state.activeStaffTab === 'alumni_talk') {
        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Add Alumni Talk Session</h3>
                    <p class="text-xs text-slate-500 mb-6">Record a guest lecture or career guidance talk conducted by department alumni.</p>
                    <form onsubmit="submitAlumniTalk(event)" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div><label class="block text-xs font-bold mb-1">Name of Alumni</label><input type="text" name="alumni_name" required placeholder="e.g. Mr. Aditya Bora" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Passout Batch / Year</label><input type="text" name="passout_batch" placeholder="e.g. 2020" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Designation & Current Organization</label><input type="text" name="designation_organization" placeholder="e.g. Senior Software Engineer at TechCorp" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Date of Talk</label><input type="date" name="date_of_talk" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Topic</label><input type="text" name="topic" required placeholder="e.g. Modern Cloud Computing & DevOps" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Target Audience</label><input type="text" name="target_audience" placeholder="e.g. Third Year / Second Year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">No. of Students Attended</label><input type="number" name="number_of_students_attended" required min="1" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Name of Coordinator</label>${coordinatorInputHtml}</div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Academic Year</label>
                                <select name="academic_year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                    ${getAcademicYearOptionsHtml(getDefaultAcademicYear())}
                                </select>
                            </div>
                            <div class="md:col-span-2">
                                <label class="block text-xs font-bold mb-1">📸 Alumni Session Photo (Optional)</label>
                                <input type="file" name="photo" accept="image/*" class="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                            </div>
                        </div>
                        <button type="submit" class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-bold transition-colors mt-2">Submit to HOD</button>
                    </form>
                </div>

                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Bulk Upload via CSV</h3>
                    <p class="text-xs text-slate-500 mb-4">Upload multiple alumni talk records simultaneously.</p>
                    <div class="flex flex-col sm:flex-row items-center gap-4">
                        <button onclick="downloadAlumniTalkTemplate()" class="whitespace-nowrap text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors border border-orange-200"><i data-lucide="download" class="w-4 h-4 inline-block mr-1"></i> Download Format</button>
                        <input type="file" id="at-csv" accept=".csv" class="block w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                        <button onclick="uploadAlumniTalkCSV()" class="whitespace-nowrap bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold transition-colors shadow-sm">Upload CSV</button>
                    </div>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    } else if (state.activeStaffTab === 'academic_topper') {
        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Add Academic Topper</h3>
                    <p class="text-xs text-slate-500 mb-6">Record exam rank holders and toppers for college newsletters and recognition.</p>
                    <form onsubmit="submitAcademicTopper(event)" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div><label class="block text-xs font-bold mb-1">Exam Name</label><input type="text" name="exam_name" required placeholder="e.g. Summer 2026 Exam" value="Summer 2026 Exam" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Class / Division</label><input type="text" name="class_year" required placeholder="e.g. Second Year (A) or Third Year (B)" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Rank</label>
                                <select name="rank" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                    <option value="I">Rank I (First)</option>
                                    <option value="II">Rank II (Second)</option>
                                    <option value="III">Rank III (Third)</option>
                                </select>
                            </div>
                            <div><label class="block text-xs font-bold mb-1">Student Full Name</label><input type="text" name="student_name" required placeholder="e.g. INGALE DIVYA SATISH" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Percentage / Marks</label><input type="text" name="percentage" required placeholder="e.g. 98.00%" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Academic Year</label>
                                <select name="academic_year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                    ${getAcademicYearOptionsHtml(getDefaultAcademicYear())}
                                </select>
                            </div>
                            <div class="md:col-span-2">
                                <label class="block text-xs font-bold mb-1">📸 Student Photo (Optional)</label>
                                <input type="file" name="photo" accept="image/*" class="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                            </div>
                        </div>
                        <button type="submit" class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-bold transition-colors mt-2">Submit to HOD</button>
                    </form>
                </div>

                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Bulk Upload via CSV</h3>
                    <p class="text-xs text-slate-500 mb-4">Upload all class toppers in bulk via CSV format.</p>
                    <div class="flex flex-col sm:flex-row items-center gap-4">
                        <button onclick="downloadAcademicTopperTemplate()" class="whitespace-nowrap text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors border border-orange-200"><i data-lucide="download" class="w-4 h-4 inline-block mr-1"></i> Download Format</button>
                        <input type="file" id="top-csv" accept=".csv" class="block w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                        <button onclick="uploadAcademicTopperCSV()" class="whitespace-nowrap bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold transition-colors shadow-sm">Upload CSV</button>
                    </div>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    } else if (state.activeStaffTab === 'mous') {
        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Add Industry MOU</h3>
                    <p class="text-xs text-slate-500 mb-6">Record signed Memorandum of Understanding with industries and partner companies.</p>
                    <form onsubmit="submitMOU(event)" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Name of Company / Institution</label><input type="text" name="company_name" required placeholder="e.g. iGAP Technologies Private Limited, Kolhapur" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">MOU Signed Date</label><input type="date" name="start_date" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Expiry / Valid Till Date</label><input type="date" name="end_date" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Validity Duration</label><input type="text" name="validity_duration" placeholder="e.g. 5 Years or 2026 to 2030" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div>
                                <label class="block text-xs font-bold mb-1">Academic Year</label>
                                <select name="academic_year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                    ${getAcademicYearOptionsHtml(getDefaultAcademicYear())}
                                </select>
                            </div>
                            <div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Objective & Scope</label><textarea name="objective_scope" rows="3" placeholder="e.g. Student training, live industrial projects, and technical workshops" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></textarea></div>
                        </div>
                        <button type="submit" class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-bold transition-colors mt-2">Submit to HOD</button>
                    </form>
                </div>

                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Bulk Upload via CSV</h3>
                    <p class="text-xs text-slate-500 mb-4">Upload multiple company MOUs in bulk via CSV format.</p>
                    <div class="flex flex-col sm:flex-row items-center gap-4">
                        <button onclick="downloadMOUTemplate()" class="whitespace-nowrap text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors border border-orange-200"><i data-lucide="download" class="w-4 h-4 inline-block mr-1"></i> Download Format</button>
                        <input type="file" id="mou-csv" accept=".csv" class="block w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                        <button onclick="uploadMOUCSV()" class="whitespace-nowrap bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold transition-colors shadow-sm">Upload CSV</button>
                    </div>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
    } else if (state.activeStaffTab === 'industrial_visit') {
        container.innerHTML = `
            <div class="space-y-8 animate-fade-in">
                <!-- CSV Upload -->
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Bulk Upload via CSV</h3>
                    <p class="text-xs text-slate-500 mb-4">Upload multiple records at once using the official college format.</p>
                    <div class="flex flex-col sm:flex-row items-center gap-4">
                        <button onclick="downloadIndustrialVisitTemplate()" class="whitespace-nowrap text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors border border-orange-200"><i data-lucide="download" class="w-4 h-4 inline-block mr-1"></i> Download Format</button>
                        <input type="file" id="iv-csv" accept=".csv" class="block w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                        <button onclick="uploadIndustrialVisitCSV()" id="iv-csv-btn" class="whitespace-nowrap bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold transition-colors shadow-sm">Upload CSV</button>
                    </div>
                </div>
                
                <!-- Single Entry -->
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Single Entry Form</h3>
                    <form onsubmit="submitIndustrialVisit(event)" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Name of industry</label><input type="text" name="name_of_industry" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Date of visit</label><input type="date" name="date_of_visit" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Year / Semester</label><input type="text" name="year_semester" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Name of Coordinator/s</label>${coordinatorInputHtml}</div>
                            <div><label class="block text-xs font-bold mb-1">No. of Beneficiary</label><input type="number" name="no_of_beneficiary" required min="1" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Relevant to Course</label><input type="text" name="relevant_to_course" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            ${renderPOInputHtml('mapping_po_pso', 'Mapping with PO / PSO / Level', isCSE)}
                            <div>
                                <label class="block text-xs font-bold mb-1">Academic Year</label>
                                <select name="academic_year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                    ${getAcademicYearOptionsHtml(getDefaultAcademicYear())}
                                </select>
                            </div>
                            <div class="md:col-span-2">
                                <label class="block text-xs font-bold mb-1">📸 Industrial Visit Photo (Optional)</label>
                                <input type="file" name="photo" accept="image/*" class="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                            </div>
                        </div>
                        <button type="submit" id="iv-submit-btn" class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-bold mt-4 transition-colors">Submit to HOD</button>
                    </form>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        
    } else if (state.activeStaffTab === 'cocurricular') {
        container.innerHTML = `
            <div class="space-y-8 animate-fade-in">
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Bulk Upload via CSV</h3>
                    <p class="text-xs text-slate-500 mb-4">Upload multiple records at once using the official college format.</p>
                    <div class="flex flex-col sm:flex-row items-center gap-4">
                        <button onclick="downloadCoCurricularTemplate()" class="whitespace-nowrap text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors border border-orange-200"><i data-lucide="download" class="w-4 h-4 inline-block mr-1"></i> Download Format</button>
                        <input type="file" id="co-csv" accept=".csv" class="block w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                        <button onclick="uploadCoCurricularCSV()" id="co-csv-btn" class="whitespace-nowrap bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold transition-colors shadow-sm">Upload CSV</button>
                    </div>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Single Entry Form</h3>
                    <form onsubmit="submitCoCurricular(event)" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div><label class="block text-xs font-bold mb-1">Date</label><input type="date" name="date" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Type of Activity & Details</label><textarea name="type_of_activity" rows="2" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></textarea></div>
                            <div><label class="block text-xs font-bold mb-1">Organizing Body/ Level</label><input type="text" name="organizing_body" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Award/Prize</label><input type="text" name="award_prize" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div class="md:col-span-1"><label class="block text-xs font-bold mb-1">Name of Participant(s)</label><textarea name="participant_name" rows="2" required placeholder="e.g. Rahul Patil" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></textarea></div><div class="md:col-span-1"><label class="block text-xs font-bold mb-1">Enrollment No(s)</label><textarea name="participant_enrollment_no" rows="2" required placeholder="e.g. 21001" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></textarea></div>
                            ${renderPOInputHtml('relevance_po_pso', "Relevance to PO's / PSO's", isCSE)}
                            <div>
                                <label class="block text-xs font-bold mb-1">Academic Year</label>
                                <select name="academic_year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                    ${getAcademicYearOptionsHtml(getDefaultAcademicYear())}
                                </select>
                            </div>
                            <div class="md:col-span-2">
                                <label class="block text-xs font-bold mb-1">📸 Event / Certificate Photo (Optional)</label>
                                <input type="file" name="photo" accept="image/*" class="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                            </div>
                        </div>
                        <button type="submit" id="co-submit-btn" class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-bold mt-4 transition-colors">Submit to HOD</button>
                    </form>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        
    } else if (state.activeStaffTab === 'extracurricular') {
        container.innerHTML = `
            <div class="space-y-8 animate-fade-in">
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Bulk Upload via CSV</h3>
                    <p class="text-xs text-slate-500 mb-4">Upload multiple records at once using the official college format.</p>
                    <div class="flex flex-col sm:flex-row items-center gap-4">
                        <button onclick="downloadExtracurricularTemplate()" class="whitespace-nowrap text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors border border-orange-200"><i data-lucide="download" class="w-4 h-4 inline-block mr-1"></i> Download Format</button>
                        <input type="file" id="ex-csv" accept=".csv" class="block w-full text-sm text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                        <button onclick="uploadExtracurricularCSV()" id="ex-csv-btn" class="whitespace-nowrap bg-orange-500 hover:bg-orange-600 text-white px-6 py-2.5 rounded-lg text-sm font-bold transition-colors shadow-sm">Upload CSV</button>
                    </div>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Single Entry Form</h3>
                    <form onsubmit="submitExtracurricular(event)" class="space-y-4">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div><label class="block text-xs font-bold mb-1">Date</label><input type="date" name="date" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div class="md:col-span-2"><label class="block text-xs font-bold mb-1">Type of Activity & Details</label><textarea name="type_of_activity" rows="2" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></textarea></div>
                            <div><label class="block text-xs font-bold mb-1">Organizing Body/ Level</label><input type="text" name="organizing_body" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div><label class="block text-xs font-bold mb-1">Award/Prize</label><input type="text" name="award_prize" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></div>
                            <div class="md:col-span-1"><label class="block text-xs font-bold mb-1">Name of Participant(s)</label><textarea name="participant_name" rows="2" required placeholder="e.g. Rahul Patil" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></textarea></div><div class="md:col-span-1"><label class="block text-xs font-bold mb-1">Enrollment No(s)</label><textarea name="participant_enrollment_no" rows="2" required placeholder="e.g. 21001" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700"></textarea></div>
                            ${renderPOInputHtml('relevance_po_pso', "Relevance to PO's / PSO's", isCSE)}
                            <div>
                                <label class="block text-xs font-bold mb-1">Academic Year</label>
                                <select name="academic_year" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700">
                                    ${getAcademicYearOptionsHtml(getDefaultAcademicYear())}
                                </select>
                            </div>
                            <div class="md:col-span-2">
                                <label class="block text-xs font-bold mb-1">📸 Event / Certificate Photo (Optional)</label>
                                <input type="file" name="photo" accept="image/*" class="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 dark:file:bg-slate-800 dark:file:text-slate-300">
                            </div>
                        </div>
                        <button type="submit" id="ex-submit-btn" class="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-bold mt-4 transition-colors">Submit to HOD</button>
                    </form>
                </div>
            </div>
        `;
        if (window.lucide) window.lucide.createIcons();
        
    } else if (state.activeStaffTab === 'roll_call') {
        container.innerHTML = `
        <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm animate-fade-in">
            <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-3 mb-6">
                <h3 class="text-sm sm:text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Add Student / Roll Call</h3>
                <div class="flex gap-2 items-center w-full sm:w-auto">
                    <select id="rollcall-class-select" onchange="loadEditorStudents()" class="w-full sm:w-auto px-3 py-1.5 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-xs sm:text-sm font-bold">
                        <option value="FY">FY (First Year)</option>
                        <option value="SY">SY (Second Year)</option>
                        <option value="TY">TY (Third Year)</option>
                    </select>
                </div>
            </div>
            
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
                <!-- Single Entry Form -->
                <div>
                    <h4 class="font-bold text-slate-800 dark:text-white mb-4">Single Entry</h4>
                    <form onsubmit="submitStudent(event)" class="space-y-4">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div><label class="block text-xs font-bold mb-1">Roll No</label><input type="number" name="roll_no" required min="1" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-sm"></div>
                            <div><label class="block text-xs font-bold mb-1">Enrollment No</label><input type="text" name="enroll_no" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-sm"></div>
                        </div>
                        <div><label class="block text-xs font-bold mb-1">Full Name</label><input type="text" name="name" required class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-sm"></div>
                        <div><label class="block text-xs font-bold mb-1">Address</label><textarea name="address" rows="2" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-sm"></textarea></div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div><label class="block text-xs font-bold mb-1">Contact No</label><input type="text" name="contact_no" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-sm"></div>
                            <div><label class="block text-xs font-bold mb-1">Parents Contact</label><input type="text" name="parents_no" class="w-full px-3 py-2 border rounded-lg dark:bg-slate-900 dark:border-slate-700 text-sm"></div>
                        </div>
                        <button type="submit" id="student-submit-btn" class="w-full bg-slate-950 hover:bg-slate-800 text-white dark:bg-dkte-primary dark:hover:bg-blue-600 font-bold py-2.5 rounded-lg text-sm transition-colors mt-2">Add Student</button>
                    </form>
                </div>
                
                <!-- Bulk Upload & List -->
                <div class="min-w-0">
                    <div class="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 mb-6">
                        <h4 class="font-bold text-slate-800 dark:text-white mb-2 text-sm">Bulk Upload (CSV)</h4>
                        <div class="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center mb-3">
                            <input type="file" id="student-csv" accept=".csv" class="flex-1 min-w-0 text-xs sm:text-sm border p-1.5 rounded bg-white dark:bg-slate-800 dark:border-slate-700">
                            <button onclick="uploadStudentCSV()" id="student-csv-btn" class="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors shrink-0">Upload</button>
                        </div>
                        <button onclick="downloadStudentTemplate()" class="text-xs text-blue-600 dark:text-blue-400 font-bold hover:underline">Download CSV Format</button>
                    </div>
                    
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div class="flex items-center gap-2">
                            <h4 class="font-bold text-slate-800 dark:text-white text-sm">Current Class List</h4>
                            <span id="rollcall-count-badge" class="px-2 py-0.5 text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 rounded-full">0</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                            <button id="btn-delete-selected-students" onclick="deleteSelectedStudents()" class="hidden px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold transition-colors items-center gap-1">
                                <i data-lucide="trash" class="w-3.5 h-3.5 inline"></i> Delete Selected (<span id="rollcall-selected-count">0</span>)
                            </button>
                            <button id="btn-delete-full-class" onclick="deleteFullClassList()" class="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1" title="Delete entire uploaded class list">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Delete Full Class List
                            </button>
                        </div>
                    </div>
                    <div class="overflow-x-auto overflow-y-auto max-h-72 border border-slate-200 dark:border-slate-700 rounded-lg">
                        <table class="w-full text-left text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                            <thead class="bg-slate-50 dark:bg-slate-800/50 text-[11px] uppercase font-bold sticky top-0 z-10">
                                <tr>
                                    <th class="px-3 py-2 w-8 text-center">
                                        <input type="checkbox" id="rollcall-select-all" onchange="toggleAllRollCallCheckboxes(this)" class="rounded border-slate-300 cursor-pointer" title="Select All">
                                    </th>
                                    <th class="px-3 py-2">Enrollment No</th>
                                    <th class="px-3 py-2 w-16 text-center">Roll No</th>
                                    <th class="px-3 py-2">Student Name</th>
                                    <th class="px-3 py-2 w-14 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody id="editor-student-list" class="divide-y divide-slate-100 dark:divide-slate-800">
                                <tr><td colspan="5" class="px-4 py-4 text-center text-xs text-slate-500">Loading...</td></tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
`;
    loadEditorStudents();
        } else if (state.activeStaffTab === 'editor_status') {
          container.innerHTML = `
              <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm animate-fade-in">
                  <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Submissions Status</h3>
                  <div id="editor-status-list" class="space-y-4">
                      <p class="text-slate-500 text-center">Loading status...</p>
                  </div>
              </div>
          `;
          loadEditorStatusItems();
      } else if (state.activeStaffTab === 'hod_pending') {
        container.innerHTML = adminBanner + `
            <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm animate-fade-in">
                <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Pending Approvals from Editor</h3>
                <div id="hod-pending-list" class="space-y-4">
                    <p class="text-slate-500 text-center">Loading pending items...</p>
                </div>
            </div>
        `;
        loadHodPendingItems();
    } else if (state.activeStaffTab === 'hod_approved') {
          container.innerHTML = `
              <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm animate-fade-in">
                  <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2 mb-6">Published Data</h3>
                  <div id="hod-approved-list" class="space-y-4">
                      <p class="text-slate-500 text-center">Loading approved items...</p>
                  </div>
              </div>
          `;
          loadHodApprovedItems();
      } else if (state.activeStaffTab === 'details') {
        container.innerHTML = adminBanner + `
            <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl p-6 shadow-sm animate-fade-in space-y-6">
                <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">Department Constants</h3>
                
                <form id="staff-dept-details-form" onsubmit="updateDeptDetails(event)" class="space-y-6">
                    <div>
                        <label class="block text-xs font-semibold text-slate-450 dark:text-slate-400 mb-2 uppercase tracking-wider">Vision Statement</label>
                        <textarea name="vision" rows="3" required class="w-full bg-slate-50 border border-slate-200 dark:bg-slate-900/50 dark:border-slate-800 rounded-xl px-4 py-3 text-xs outline-none focus:border-blue-500 transition-colors">${dept.vision || ''}</textarea>
                    </div>
                    <div>
                        <label class="block text-xs font-semibold text-slate-450 dark:text-slate-400 mb-2 uppercase tracking-wider">Mission Statement</label>
                        <textarea name="mission" rows="3" required class="w-full bg-slate-50 border border-slate-200 dark:bg-slate-900/50 dark:border-slate-800 rounded-xl px-4 py-3 text-xs outline-none focus:border-blue-500 transition-colors">${dept.mission || ''}</textarea>
                    </div>
                    <div>
                        <label class="block text-xs font-semibold text-slate-450 dark:text-slate-400 mb-2 uppercase tracking-wider">Overview Description</label>
                        <textarea name="overview" rows="4" required class="w-full bg-slate-50 border border-slate-200 dark:bg-slate-900/50 dark:border-slate-800 rounded-xl px-4 py-3 text-xs outline-none focus:border-blue-500 transition-colors">${dept.overview || ''}</textarea>
                    </div>
                    <div>
                        <label class="block text-xs font-semibold text-slate-450 dark:text-slate-400 mb-2 uppercase tracking-wider">Establishment Year</label>
                        <input type="text" name="established_year" placeholder="e.g. 1983" value="${dept.established_year || ''}" class="w-full bg-slate-50 border border-slate-200 dark:bg-slate-900/50 dark:border-slate-800 rounded-xl px-4 py-3 text-xs outline-none focus:border-blue-500 transition-colors">
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div>
                            <label class="block text-xs font-semibold text-slate-450 dark:text-slate-400 mb-2 uppercase tracking-wider">Class Time Table / Syllabus PDF</label>
                            <input type="file" name="time_table_pdf" class="w-full bg-slate-50 border border-slate-200 dark:bg-slate-900/50 dark:border-slate-800 rounded-xl px-4 py-3 text-xs">
                            ${dept.time_table_pdf ? `<a href="${dept.time_table_pdf}" target="_blank" class="inline-flex items-center gap-1 mt-1.5 text-[11px] font-bold text-blue-600 dark:text-orange-400 hover:underline"><i data-lucide="external-link" class="w-3.5 h-3.5"></i> View Current Time Table</a>` : '<p class="text-[10px] text-slate-400 mt-1">No time table uploaded yet.</p>'}
                        </div>
                        <div>
                            <label class="block text-xs font-semibold text-slate-450 dark:text-slate-400 mb-2 uppercase tracking-wider">Academic Calendar PDF</label>
                            <input type="file" name="academic_calendar_pdf" class="w-full bg-slate-50 border border-slate-200 dark:bg-slate-900/50 dark:border-slate-800 rounded-xl px-4 py-3 text-xs">
                            ${dept.academic_calendar_pdf ? `<a href="${dept.academic_calendar_pdf}" target="_blank" class="inline-flex items-center gap-1 mt-1.5 text-[11px] font-bold text-blue-600 dark:text-orange-400 hover:underline"><i data-lucide="external-link" class="w-3.5 h-3.5"></i> View Current Academic Calendar</a>` : '<p class="text-[10px] text-slate-400 mt-1">No academic calendar uploaded yet.</p>'}
                        </div>
                    </div>
                    
                    <button type="submit" class="w-full py-3 bg-gradient-to-r from-blue-700 to-blue-800 hover:from-blue-800 hover:to-blue-900 text-white rounded-xl text-xs font-semibold transition-all">Update Department Parameters</button>
                </form>
            </div>
        `;
    }

    else if (state.activeStaffTab === 'faculty') {
        const rows = data.faculties.map(f => `
            <tr class="border-b border-slate-100 dark:border-slate-850 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${f.name}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${f.designation} ${f.is_hod ? '<span class="ml-1 px-1.5 py-0.5 text-[10px] bg-orange-500 text-white font-extrabold rounded">HOD</span>' : ''} ${f.status !== 'APPROVED' ? `<span class="ml-1 px-1.5 py-0.5 text-[10px] bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-500 font-bold uppercase tracking-widest rounded-full">${f.status}</span>` : ''}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${f.qualification}</td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openItemModal('faculty', ${f.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteItem('faculty', ${f.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Faculty Management</h3>
                    <button onclick="openItemModal('faculty')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Member</button>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                                <th class="px-4 py-3">Name</th>
                                <th class="px-4 py-3">Designation</th>
                                <th class="px-4 py-3">Qualification</th>
                                <th class="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="4" class="p-4 text-center text-slate-400">No faculty members found.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    else if (state.activeStaffTab === 'labs') {
        const rows = (data.labs || []).map(lab => `
            <tr class="border-b border-slate-100 dark:border-slate-850 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${lab.name}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 line-clamp-1 max-w-[240px]">${lab.equipment || 'No equipment listed.'}</td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openItemModal('labs', ${lab.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteItem('labs', ${lab.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Laboratory Units</h3>
                    <button onclick="openItemModal('labs')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Lab</button>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                                <th class="px-4 py-3">Lab Name</th>
                                <th class="px-4 py-3">Equipments</th>
                                <th class="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="3" class="p-4 text-center text-slate-400">No laboratories added yet.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    else if (state.activeStaffTab === 'placements') {
        const rows = data.placements.map(plc => `
            <tr class="border-b border-slate-100 dark:border-slate-850 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${plc.student_name}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${plc.company_name}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${plc.package}</td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openItemModal('placements', ${plc.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteItem('placements', ${plc.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Placements Board</h3>
                    <button onclick="openItemModal('placements')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Record</button>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                                <th class="px-4 py-3">Student Name</th>
                                <th class="px-4 py-3">Company</th>
                                <th class="px-4 py-3">Package</th>
                                <th class="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="4" class="p-4 text-center text-slate-400">No placements added yet.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    else if (state.activeStaffTab === 'events') {
        const rows = (data.events || []).map(ev => `
            <tr class="border-b border-slate-100 dark:border-slate-850 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${ev.title}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${ev.date}</td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openItemModal('events', ${ev.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteItem('events', ${ev.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Events & Activities</h3>
                    <button onclick="openItemModal('events')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Event</button>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                                <th class="px-4 py-3">Event Title</th>
                                <th class="px-4 py-3">Date</th>
                                <th class="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="3" class="p-4 text-center text-slate-400">No events listed.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    else if (state.activeStaffTab === 'notices') {
        const rows = data.notices.map(no => `
            <tr class="border-b border-slate-100 dark:border-slate-850 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${no.title}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${no.date}</td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openItemModal('notices', ${no.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteItem('notices', ${no.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Department Circulars</h3>
                    <button onclick="openItemModal('notices')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Notice</button>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                                <th class="px-4 py-3">Notice Title</th>
                                <th class="px-4 py-3">Date</th>
                                <th class="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="3" class="p-4 text-center text-slate-400">No active notices.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    else if (state.activeStaffTab === 'newsletters') {
        // Staff can see all their department newsletters including pending ones
        const nlRes = await fetch(`/api/newsletters/`);
        const allNls = nlRes.ok ? await nlRes.json() : [];
        const deptNls = allNls.filter(n => n.department_id === deptId);

        const rows = deptNls.map(nl => {
            let badge = '';
            if (nl.status === 'APPROVED') {
                badge = '<span class="px-1.5 py-0.5 text-[10px] bg-green-500 text-white font-extrabold rounded">Published</span>';
            } else if (nl.status === 'PENDING') {
                badge = '<span class="px-1.5 py-0.5 text-[10px] bg-orange-500 text-white font-extrabold rounded">Pending Approval</span>';
            } else {
                badge = '<span class="px-1.5 py-0.5 text-[10px] bg-red-500 text-white font-extrabold rounded">Rejected</span>';
            }
            return `
                <tr class="border-b border-slate-100 dark:border-slate-850 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                    <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${nl.title}</td>
                    <td class="px-4 py-3 text-xs">${badge}</td>
                    <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${nl.publish_date}</td>
                    <td class="px-4 py-3 flex gap-2 justify-end">
                        <button onclick="openItemModal('newsletters', ${nl.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                        <button onclick="deleteItem('newsletters', ${nl.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                    </td>
                </tr>
            `;
        }).join('');

        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Newsletters Panel</h3>
                    <button onclick="openItemModal('newsletters')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Create Newsletter</button>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                                <th>Title</th>
                                <th>Status</th>
                                <th>Publish Date</th>
                                <th class="text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="4" class="p-4 text-center text-slate-400 font-semibold">No newsletters drafted yet.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    else if (state.activeStaffTab === 'downloads') {
        const rows = data.downloads.map(d => `
            <tr class="border-b border-slate-100 dark:border-slate-850 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${d.title}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${d.category_display}</td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openItemModal('downloads', ${d.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteItem('downloads', ${d.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        container.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Resource Downloads</h3>
                    <button onclick="openItemModal('downloads')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add File</button>
                </div>
                
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr>
                                <th class="px-4 py-3">Document Title</th>
                                <th class="px-4 py-3">Category</th>
                                <th class="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="3" class="p-4 text-center text-slate-400">No resources files added.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    }

    if (window.lucide) window.lucide.createIcons();
}

// Update basic department details
async function updateDeptDetails(event) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Updating...', async () => {
    const formData = new FormData(form);
    const prepErr = await prepareFormDataForUpload(formData);
    if (prepErr) { showToast(prepErr, 'error'); return; }
    
    try {
        const response = await fetch(`/api/departments/${getActiveDepartmentId()}/update/`, {
            method: 'POST',
            headers: { 'X-CSRFToken': getCookie('csrftoken') },
            body: formData
        });

        if (response.ok) {
            const isEditorOnly = state.currentUser && state.currentUser.role === 'EDITOR';
            showToast(
                isEditorOnly
                    ? 'Department update submitted to HOD for approval!'
                    : 'Department details & documents updated successfully!',
                'success'
            );
            state.departments = [];
            invalidatePortalCaches();
            await loadDepartments(true);
            const targetCode = (state.selectedDepartment && state.selectedDepartment.code) || (state.currentUser && state.currentUser.department_code);
            if (!isEditorOnly && targetCode) {
                await loadDepartmentDashboard(targetCode, true);
            }
            renderStaffDashboardPanel();
        } else {
            let errMsg = 'Could not submit department update.';
            try {
                const err = await response.json();
                if (err && (err.error || err.detail)) errMsg = err.error || err.detail;
            } catch (_) {}
            showToast(errMsg, 'error');
        }
    } catch (err) {
        showToast('Communication fail.', 'error');
    }
    });
}

// Delete item generic
async function deleteItem(modelType, itemId) {
    if (!confirm('Are you sure you want to delete this record?')) return;
    try {
        let url = `/api/items/${modelType}/${itemId}/`;
        if (modelType === 'faculty' || modelType === 'faculties') url = `/api/faculties/${itemId}/`;
        if (modelType === 'placements' || modelType === 'placement') url = `/api/placements/${itemId}/`;
        let response = await fetch(url, {
            method: 'DELETE',
            headers: { 'X-CSRFToken': getCookie('csrftoken'), 'X-Department-Id': getActiveDepartmentId() }
        });

        if (!response.ok) {
            response = await fetch(`/api/${modelType}/${itemId}/`, {
                method: 'DELETE',
                headers: { 'X-CSRFToken': getCookie('csrftoken'), 'X-Department-Id': getActiveDepartmentId() }
            });
        }

        if (response.ok) {
            showToast('Record deleted successfully.', 'success');
            invalidatePortalCaches();
            renderStaffDashboardPanel();
        } else {
            showToast('Could not delete record.', 'error');
        }
    } catch (err) {
        showToast('Server error.', 'error');
    }
}

// ==========================================
// SHARED CRUD MODALS & DIALOGS
// ==========================================
function openModal(htmlContent) {
    elements.modalBox.innerHTML = htmlContent;
    elements.modalWrapper.classList.remove('hidden');
    setTimeout(() => {
        elements.modalBox.classList.remove('scale-95', 'opacity-0');
        elements.modalBox.classList.add('scale-100', 'opacity-100');
    }, 50);
    if (window.lucide) window.lucide.createIcons();
}

function closeModal() {
    elements.modalBox.classList.remove('scale-100', 'opacity-100');
    elements.modalBox.classList.add('scale-95', 'opacity-0');
    setTimeout(() => {
        elements.modalWrapper.classList.add('hidden');
    }, 200);
}

// Open Modal for adding/editing a department (Super Admin)
async function openDepartmentModal(deptId = null) {
    let dept = { name: '', code: '', vision: '', mission: '', overview: '' };
    if (deptId) {
        const response = await fetch('/api/departments/');
        if (response.ok) {
            const list = await response.json();
            dept = list.find(d => d.id === deptId) || dept;
        }
    }

    const html = `
        <div class="p-6 space-y-6">
            <div class="flex justify-between items-center">
                <h4 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">${deptId ? 'Edit Department' : 'Create Department'}</h4>
                <button onclick="closeModal()" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            
            <form onsubmit="submitDepartmentForm(event, ${deptId})" class="space-y-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Department Name</label>
                    <input type="text" name="name" required value="${dept.name}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs outline-none focus:border-blue-500 transition-colors dark:bg-slate-900/60 dark:border-slate-800">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Code (Short representation)</label>
                    <input type="text" name="code" required value="${dept.code}" ${deptId ? 'disabled' : ''} class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs outline-none focus:border-blue-500 transition-colors dark:bg-slate-900/60 dark:border-slate-800">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Vision</label>
                    <textarea name="vision" rows="2" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none dark:bg-slate-900/60 dark:border-slate-800">${dept.vision || ''}</textarea>
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Mission</label>
                    <textarea name="mission" rows="2" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none dark:bg-slate-900/60 dark:border-slate-800">${dept.mission || ''}</textarea>
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Overview</label>
                    <textarea name="overview" rows="3" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none dark:bg-slate-900/60 dark:border-slate-800">${dept.overview || ''}</textarea>
                </div>
                
                <button type="submit" class="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors">Submit</button>
            </form>
        </div>
    `;
    openModal(html);
}

async function submitDepartmentForm(event, deptId = null) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Saving...', async () => {
    const formData = new FormData(form);
    const url = deptId ? `/api/admin/departments/${deptId}/` : `/api/admin/departments/`;
    const method = deptId ? 'PUT' : 'POST';
    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'X-CSRFToken': getCookie('csrftoken') },
            body: formData
        });

        if (response.ok) {
            showToast('Department configuration updated successfully!', 'success');
            closeModal();
            state.departments = [];
            invalidatePortalCaches();
            loadDepartments(true);
            renderAdminDashboardPanel(true);
        } else {
            const err = await response.json();
            showToast(err.error || 'Failed to save department details.', 'error');
        }
    } catch (err) {
        showToast('Communication fail.', 'error');
    }
    });
}

async function deleteDepartment(deptId) {
    if (!confirm('Are you sure you want to delete this department? All staff, faculty and notices will be deleted.')) return;
    try {
        const response = await fetch(`/api/admin/departments/${deptId}/`, {
            method: 'DELETE',
            headers: { 'X-CSRFToken': getCookie('csrftoken') }
        });
        if (response.ok) {
            showToast('Department deleted successfully.', 'success');
            state.departments = [];
            invalidatePortalCaches();
            loadDepartments(true);
            renderAdminDashboardPanel(true);
        } else {
            showToast('Could not delete department.', 'error');
        }
    } catch (err) {
        showToast('Server error.', 'error');
    }
}

// Staff Modal Setup (Super Admin)
async function openStaffModal(staffId = null) {
    let staff = { username: '', email: '', department: '' };
    if (staffId) {
        const staffRes = await fetch('/api/admin/staff/');
        const staffList = staffRes.ok ? await staffRes.json() : [];
        staff = staffList.find(st => st.id === staffId) || staff;
    }

    const deptOptions = `<option value="" ${!staff.department_id ? 'selected' : ''}>General (No Department)</option>` + state.departments.map(d => `
        <option value="${d.id}" ${staff.department_id === d.id ? 'selected' : ''}>${d.name} (${d.code})</option>
    `).join('');

    const html = `
        <div class="p-6 space-y-6">
            <div class="flex justify-between items-center">
                <h4 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">${staffId ? 'Edit Staff Account' : 'Create Staff Account'}</h4>
                <button onclick="closeModal()" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            
            <form onsubmit="submitStaffForm(event, ${staffId})" class="space-y-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Username</label>
                    <input type="text" name="username" required value="${staff.username}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs outline-none focus:border-blue-500 transition-colors dark:bg-slate-900/60 dark:border-slate-800">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Email Address</label>
                    <input type="email" name="email" required value="${staff.email || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs outline-none focus:border-blue-500 transition-colors dark:bg-slate-900/60 dark:border-slate-800">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Password ${staffId ? '(Leave blank to keep current)' : ''}</label>
                    <input type="password" name="password" ${staffId ? '' : 'required'} class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs outline-none focus:border-blue-500 transition-colors dark:bg-slate-900/60 dark:border-slate-800">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Link to Department</label>
                    <select name="department" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs outline-none focus:border-blue-500 transition-colors dark:bg-slate-900/60 dark:border-slate-800">
                        <option value="">Choose department...</option>
                        ${deptOptions}
                    </select>
                </div>
                
                <button type="submit" class="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors">Submit</button>
            </form>
        </div>
    `;
    openModal(html);
}

async function submitStaffForm(event, staffId = null) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Saving...', async () => {
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());

    if (payload.department) {
        payload.department = parseInt(payload.department);
    }

    const url = staffId ? `/api/admin/staff/${staffId}/` : `/api/admin/staff/`;
    const method = staffId ? 'PUT' : 'POST';

    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
            body: JSON.stringify(payload)
        });

        if (response.ok) {
            showToast('Staff user profile updated.', 'success');
            closeModal();
            invalidatePortalCaches();
            renderAdminDashboardPanel(true);
        } else {
            const err = await response.json();
            showToast(err.error || 'Failed to modify staff details.', 'error');
        }
    } catch (err) {
        showToast('Communication error.', 'error');
    }
    });
}

async function deleteStaff(staffId) {
    if (!confirm('Are you sure you want to delete this staff account?')) return;
    try {
        const response = await fetch(`/api/admin/staff/${staffId}/`, {
            method: 'DELETE',
            headers: { 'X-CSRFToken': getCookie('csrftoken') }
        });
        if (response.ok) {
            showToast('Staff account deleted.', 'success');
            invalidatePortalCaches();
            renderAdminDashboardPanel(true);
        } else {
            showToast('Failed to delete staff account.', 'error');
        }
    } catch (err) {
        showToast('Server error.', 'error');
    }
}

// Generic Staff Item Add / Edit Modal
async function openItemModal(modelType, itemId = null) {
    const deptId = getActiveDepartmentId();
    let item = {};
    
    if (itemId) {
        const activeDeptObj = state.departments && state.departments.find(d => String(d.id) === String(deptId));
        const activeDeptCode = (activeDeptObj && activeDeptObj.code) || (state.selectedDepartment && state.selectedDepartment.code) || (state.currentUser && state.currentUser.department_code) || 'CSE';
        let data = (state.cachedStaffDeptData && state.cachedStaffDeptData[activeDeptCode]) || null;
        if (!data) {
            const response = await fetch(`/api/departments/${activeDeptCode}/`);
            if (response.ok) {
                data = await response.json();
                state.cachedStaffDeptData[activeDeptCode] = data;
            }
        }
        if (data) {
            const maps = {
                'faculty': data.faculties || [],
                'labs': data.labs || [],
                'placements': data.placements || [],
                'events': data.events || [],
                'notices': data.notices || [],
                'downloads': data.downloads || [],
                'newsletters': data.newsletters || []
            };
            
            let list = maps[modelType] || [];
            if (modelType === 'newsletters') {
                const nlRes = await fetch(`/api/newsletters/`);
                if (nlRes.ok) {
                    const all = await nlRes.json();
                    list = all.filter(n => n.department_id === deptId);
                }
            }
            
            item = list.find(x => x.id === itemId) || {};
        }
    }

    // Modal forms HTML factory
    let formFieldsHtml = '';
    
    if (modelType === 'faculty') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Full Name</label>
                <input type="text" name="name" required value="${item.name || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Designation</label>
                <input type="text" name="designation" required value="${item.designation || ''}" placeholder="Assistant Professor / Lecturer" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Qualification</label>
                    <input type="text" name="qualification" required value="${item.qualification || ''}" placeholder="M.Tech / B.E." class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Experience</label>
                    <input type="text" name="experience" required value="${item.experience || ''}" placeholder="8 Years" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
                </div>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Email</label>
                <input type="email" name="email" value="${item.email || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div class="flex items-center gap-2">
                <input type="checkbox" name="is_hod" value="true" ${item.is_hod ? 'checked' : ''} class="rounded text-blue-600 focus:ring-blue-500 h-4 w-4">
                <label class="text-xs font-semibold text-slate-600">Is Head of Department (HOD)</label>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Photo Upload</label>
                <input type="file" name="photo" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    else if (modelType === 'labs') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Laboratory Name</label>
                <input type="text" name="name" required value="${item.name || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Equipments & Infrastructure</label>
                <textarea name="equipment" rows="3" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none">${item.equipment || ''}</textarea>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Lab Photo</label>
                <input type="file" name="image" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    else if (modelType === 'placements') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Student Name</label>
                <input type="text" name="student_name" required value="${item.student_name || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Recruiting Company</label>
                <input type="text" name="company_name" required value="${item.company_name || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div class="grid grid-cols-2 gap-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Salary Package</label>
                    <input type="text" name="package" required value="${item.package || ''}" placeholder="4.2 LPA" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-500 mb-1">Passing Year</label>
                    <input type="number" name="year" required value="${item.year || 2026}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
                </div>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Academic Year</label>
                <select name="academic_year" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
                    ${getAcademicYearOptionsHtml(item.academic_year || getDefaultAcademicYear())}
                </select>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Photo Upload</label>
                <input type="file" name="photo" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    else if (modelType === 'events') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Event / Seminar Title</label>
                <input type="text" name="title" required value="${item.title || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Description / Brief Report</label>
                <textarea name="description" rows="3" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none">${item.description || ''}</textarea>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Date of Expert Lecture</label>
                <input type="date" name="date" required value="${item.date || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Cover Photo</label>
                <input type="file" name="image" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    else if (modelType === 'notices') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Notice / Circular Title</label>
                <input type="text" name="title" required value="${item.title || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Content details</label>
                <textarea name="content" rows="4" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none">${item.content || ''}</textarea>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">File Attachment (PDF / Document)</label>
                <input type="file" name="file_attachment" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    else if (modelType === 'downloads') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Document Title</label>
                <input type="text" name="title" required value="${item.title || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Category Type</label>
                <select name="category" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
                    <option value="NOTES" ${item.category === 'NOTES' ? 'selected' : ''}>Syllabus Notes / PDF</option>
                    <option value="SYLLABUS" ${item.category === 'SYLLABUS' ? 'selected' : ''}>Academic Curriculum / Syllabus</option>
                    <option value="PAPERS" ${item.category === 'PAPERS' ? 'selected' : ''}>Previous Semester papers</option>
                </select>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Upload File (PDF / Word)</label>
                <input type="file" name="file" ${itemId ? '' : 'required'} class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    else if (modelType === 'newsletters') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Newsletter Title / Volume</label>
                <input type="text" name="title" required value="${item.title || ''}" placeholder="e.g. ByteQuest Volume 12, Issue 2" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Newsletter Description (Faculty, labs updates etc.)</label>
                <textarea name="description" rows="4" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none">${item.description || ''}</textarea>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Event details (Hackathons, Workshops, Visits highlights)</label>
                <textarea name="event_details" rows="3" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none">${item.event_details || ''}</textarea>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Newsletter PDF Attachment (Mandatory)</label>
                <input type="file" name="pdf_attachment" ${itemId ? '' : 'required'} class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    const html = `
        <div class="p-6 space-y-6">
            <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                <h4 class="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-widest">${itemId ? 'Edit Item' : 'Add Item'}</h4>
                <button onclick="closeModal()" class="text-slate-400 hover:text-slate-650"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            <form onsubmit="submitItemForm(event, '${modelType}', ${itemId})" class="space-y-4" id="item-dialog-form">
                ${formFieldsHtml}
                <button type="submit" class="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors uppercase tracking-widest">Save Record</button>
            </form>
        </div>
    `;
    openModal(html);
}

async function submitItemForm(event, modelType, itemId = null) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Saving Record...', async () => {
    const formData = new FormData(form);
    const deptId = getActiveDepartmentId();
    
    // Convert checkbox value to boolean for django serializer
    if (modelType === 'faculty') {
        const isHod = form.querySelector('[name="is_hod"]');
        if (isHod) {
            formData.set('is_hod', isHod.checked ? 'true' : 'false');
        }
    }

    // Compress images & strip empty File instances
    const prepErr = await prepareFormDataForUpload(formData);
    if (prepErr) { showToast(prepErr, 'error'); return; }

    let url = itemId 
        ? `/api/items/${modelType}/${itemId}/` 
        : `/api/departments/${deptId}/add/${modelType}/`;
        
    if (modelType === 'faculty') {
        url = itemId ? `/api/faculties/${itemId}/` : `/api/faculties/`;
        formData.append('department', deptId);
    } else if (modelType === 'placements') {
        url = itemId ? `/api/placements/${itemId}/` : `/api/placements/`;
        formData.append('department', deptId);
    }
    
    const method = itemId ? 'PUT' : 'POST';

    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'X-CSRFToken': getCookie('csrftoken'), 'X-Department-Id': getActiveDepartmentId() },
            body: formData
        });

        if (response.ok) {
            showToast(`${modelType} records successfully saved!`, 'success');
            closeModal();
            invalidatePortalCaches();
            renderStaffDashboardPanel();
        } else {
            const err = await response.json();
            showToast('Field validation failed. Please check inputs.', 'error');
        }
    } catch (err) {
        showToast('Server update communication issue.', 'error');
    }
    });
}

function loadTempDashboard() {
    document.getElementById('view-temp-dashboard').innerHTML = `
        <div class="max-w-4xl mx-auto px-4 py-16 text-center">
            <h2 class="text-3xl font-bold text-slate-800 dark:text-white mb-4">Dashboard Under Construction</h2>
            <p class="text-slate-600 dark:text-slate-400">The dashboard for your role (${state.currentUser ? state.currentUser.role : 'User'}) is currently being built. Please check back later.</p>
        </div>
    `;
}




let globalItems = { notices: [], downloads: [], contact_messages: [] };

async function loadOfficeDashboard(forceRefresh = false) {
    if (!state.activeOfficeTab) state.activeOfficeTab = 'notices';
    
    // Fetch global items (cached across office tab switches)
    if (forceRefresh || !state.cachedOfficeLoaded) {
        try {
            const response = await fetch('/api/office/global_items/');
            if (response.ok) {
                globalItems = await response.json();
                state.cachedOfficeLoaded = true;
            }
        } catch (e) { console.error("Error fetching global items", e); }
    }

    const container = document.getElementById('view-office-dashboard');
    if (!container) return;

    let contentHtml = '';

    if (state.activeOfficeTab === 'notices') {
        const rows = globalItems.notices.map(n => `
            <tr class="border-b border-slate-100 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${n.title}</td>
                <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">${n.date}</td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openGlobalItemModal('notices', ${n.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600 dark:hover:text-orange-400"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteGlobalItem('notices', ${n.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        contentHtml = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Global Notices</h3>
                    <button onclick="openGlobalItemModal('notices')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Notice</button>
                </div>
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr><th class="px-4 py-3">Title</th><th class="px-4 py-3">Date</th><th class="text-right px-4 py-3">Actions</th></tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="3" class="p-4 text-center text-slate-400 font-semibold">No global notices available.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    } else if (state.activeOfficeTab === 'downloads') {
        const rows = globalItems.downloads.map(d => `
            <tr class="border-b border-slate-100 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-900/40">
                <td class="px-4 py-3 text-xs font-bold text-slate-900 dark:text-white">${d.title}</td>
                <td class="px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400">${d.category}</td>
                <td class="px-4 py-3 text-xs"><a href="${d.file}" target="_blank" class="text-blue-600 dark:text-orange-400 hover:underline">View File</a></td>
                <td class="px-4 py-3 flex gap-2 justify-end">
                    <button onclick="openGlobalItemModal('downloads', ${d.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-blue-600"><i data-lucide="edit" class="w-4 h-4"></i></button>
                    <button onclick="deleteGlobalItem('downloads', ${d.id})" class="p-1.5 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500 hover:text-red-500"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                </td>
            </tr>
        `).join('');

        contentHtml = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">Global Downloads</h3>
                    <button onclick="openGlobalItemModal('downloads')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i> Add Download</button>
                </div>
                <div class="bg-white border border-slate-200 dark:bg-dkte-darkCard dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                    <table class="w-full text-left">
                        <thead class="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase text-slate-400">
                            <tr><th class="px-4 py-3">Title</th><th class="px-4 py-3">Category</th><th class="px-4 py-3">File</th><th class="text-right px-4 py-3">Actions</th></tr>
                        </thead>
                        <tbody>${rows || '<tr><td colspan="4" class="p-4 text-center text-slate-400 font-semibold">No global downloads available.</td></tr>'}</tbody>
                    </table>
                </div>
            </div>
        `;
    } else if (state.activeOfficeTab === 'contact_messages') {
        const rows = globalItems.contact_messages.map(m => `
            <div class="bg-white dark:bg-dkte-darkCard border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm mb-4">
                <div class="flex justify-between items-start mb-2">
                    <div>
                        <h4 class="text-sm font-bold text-slate-900 dark:text-white">${m.subject}</h4>
                        <p class="text-xs text-slate-500 dark:text-slate-400">From: ${m.name} (${m.email})</p>
                    </div>
                    <span class="text-[10px] font-bold text-slate-400">${new Date(m.submitted_at).toLocaleDateString()}</span>
                </div>
                <p class="text-sm text-slate-700 dark:text-slate-300 mt-2 whitespace-pre-wrap">${m.message}</p>
            </div>
        `).join('');

        contentHtml = `
            <div class="space-y-6 animate-fade-in">
                <div class="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                    <h3 class="text-md font-bold text-slate-950 dark:text-white uppercase tracking-widest">General Inquiries</h3>
                </div>
                <div>${rows || '<div class="p-8 text-center text-slate-400 font-semibold">No general inquiries received yet.</div>'}</div>
            </div>
        `;
    }

    container.innerHTML = `
        <div class="flex flex-col lg:flex-row min-h-screen bg-slate-50/50 dark:bg-[#0B1120]">
            <!-- Sidebar -->
            <div class="w-full lg:w-64 shrink-0 bg-white dark:bg-[#0F172A] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800/60 p-4 lg:p-6 flex flex-col gap-4 lg:gap-8 shadow-sm z-10 relative">
                <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-lg bg-orange-100 dark:bg-orange-500/20 flex items-center justify-center shrink-0">
                        <i data-lucide="building" class="w-4 h-4 text-orange-600 dark:text-orange-400"></i>
                    </div>
                    <h3 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">Office Dean</h3>
                </div>
                <div class="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-x-visible">
                    <button onclick="switchOfficeTab('notices')" class="whitespace-nowrap shrink-0 lg:w-full text-left px-4 py-2.5 lg:py-3 rounded-xl text-xs font-bold transition-all ${state.activeOfficeTab === 'notices' ? 'bg-orange-500 text-white shadow-md shadow-orange-500/20' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-slate-200 lg:border-transparent dark:border-slate-800'}">Global Notices</button>
                    <button onclick="switchOfficeTab('downloads')" class="whitespace-nowrap shrink-0 lg:w-full text-left px-4 py-2.5 lg:py-3 rounded-xl text-xs font-bold transition-all ${state.activeOfficeTab === 'downloads' ? 'bg-orange-500 text-white shadow-md shadow-orange-500/20' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-slate-200 lg:border-transparent dark:border-slate-800'}">Global Downloads</button>
                    <button onclick="switchOfficeTab('contact_messages')" class="whitespace-nowrap shrink-0 lg:w-full text-left px-4 py-2.5 lg:py-3 rounded-xl text-xs font-bold transition-all ${state.activeOfficeTab === 'contact_messages' ? 'bg-orange-500 text-white shadow-md shadow-orange-500/20' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-slate-200 lg:border-transparent dark:border-slate-800'}">General Inquiries</button>
                </div>
            </div>
            
            <!-- Main Content Area -->
            <div class="flex-1 p-4 lg:p-8 overflow-y-auto">
                <div class="max-w-6xl mx-auto">${contentHtml}</div>
            </div>
        </div>
    `;
    lucide.createIcons();
}

function switchOfficeTab(tab) {
    state.activeOfficeTab = tab;
    loadOfficeDashboard(false);
}

function openGlobalItemModal(modelType, itemId = null) {
    let item = {};
    if (itemId) {
        item = globalItems[modelType].find(x => x.id === itemId) || {};
    }

    let formFieldsHtml = '';
    
    if (modelType === 'notices') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Notice Title</label>
                <input type="text" name="title" required value="${item.title || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Notice Content</label>
                <textarea name="content" rows="4" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs outline-none">${item.content || ''}</textarea>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Upload File (Optional PDF / Word)</label>
                <input type="file" name="file_attachment" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
            <label class="flex items-center gap-2 mt-2">
                <input type="checkbox" name="is_active" ${item.is_active !== false ? 'checked' : ''} class="rounded border-slate-300 text-blue-600 focus:ring-blue-500">
                <span class="text-xs font-semibold text-slate-600 dark:text-slate-300">Is Active?</span>
            </label>
        `;
    } else if (modelType === 'downloads') {
        formFieldsHtml = `
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Title</label>
                <input type="text" name="title" required value="${item.title || ''}" class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Category Type</label>
                <select name="category" required class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
                    <option value="NOTES" ${item.category === 'NOTES' ? 'selected' : ''}>Syllabus Notes / PDF</option>
                    <option value="SYLLABUS" ${item.category === 'SYLLABUS' ? 'selected' : ''}>Academic Curriculum / Syllabus</option>
                    <option value="PAPERS" ${item.category === 'PAPERS' ? 'selected' : ''}>Previous Semester papers</option>
                    <option value="FORMS" ${item.category === 'FORMS' ? 'selected' : ''}>Admission / General Forms</option>
                </select>
            </div>
            <div>
                <label class="block text-xs font-semibold text-slate-500 mb-1">Upload File (PDF / Word)</label>
                <input type="file" name="file" ${itemId ? '' : 'required'} class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs">
            </div>
        `;
    }

    const html = `
        <div class="p-6 space-y-6">
            <div class="flex justify-between items-center">
                <h4 class="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">${itemId ? 'Edit' : 'Add'} ${modelType}</h4>
                <button onclick="closeModal()" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><i data-lucide="x" class="w-4 h-4"></i></button>
            </div>
            
            <form onsubmit="submitGlobalItem(event, '${modelType}', ${itemId})" class="space-y-4">
                ${formFieldsHtml}
                <button type="submit" class="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors">Submit</button>
            </form>
        </div>
    `;
    openModal(html);
}

async function submitGlobalItem(event, modelType, itemId = null) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Saving...', async () => {
    const formData = new FormData(form);
    
    if (modelType === 'notices') {
        const isActive = form.querySelector('[name="is_active"]');
        if (isActive) formData.set('is_active', isActive.checked ? 'true' : 'false');
    }

    const prepErr = await prepareFormDataForUpload(formData);
    if (prepErr) { showToast(prepErr, 'error'); return; }

    const url = itemId ? `/api/office/update/${modelType}/${itemId}/` : `/api/office/add/${modelType}/`;
    const method = itemId ? 'PUT' : 'POST';

    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'X-CSRFToken': getCookie('csrftoken') },
            body: formData
        });

        if (response.ok) {
            state.cachedGlobalItems = null;
            showToast('Global records successfully saved!', 'success');
            closeModal();
            loadOfficeDashboard(true);
        } else {
            showToast('Validation failed. Please check inputs.', 'error');
        }
    } catch (err) {
        showToast('Communication fail.', 'error');
    }
    });
}

async function deleteGlobalItem(modelType, itemId) {
    if (!confirm('Are you sure you want to delete this global item?')) return;
    try {
        const res = await fetch(`/api/office/update/${modelType}/${itemId}/`, {
            method: 'DELETE',
            headers: { 'X-CSRFToken': getCookie('csrftoken') }
        });
        if (res.ok) {
            state.cachedGlobalItems = null;
            showToast('Global item deleted.', 'success');
            loadOfficeDashboard(true);
        } else {
            showToast('Failed to delete global item.', 'error');
        }
    } catch (e) {
        showToast('Communication issue.', 'error');
    }
}


async function changeMyPassword(event) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Updating Password...', async () => {
    const oldPass = document.getElementById('settings-old-pass').value;
    const newPass = document.getElementById('settings-new-pass').value;
    
    if (newPass.length < 8) {
        showToast('New password must be at least 8 characters long.', 'error');
        return;
    }
    
    try {
        const response = await fetch('/api/auth/change-password/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCookie('csrftoken') },
            body: JSON.stringify({ old_password: oldPass, new_password: newPass })
        });
        
        const data = await response.json();
        if (response.ok) {
            showToast('Password updated successfully!', 'success');
            event.target.reset();
        } else {
            showToast(data.error || 'Failed to update password.', 'error');
        }
    } catch (err) {
        showToast('Server communication error.', 'error');
    }
    });
}


// Single Entry Submissions
async function submitGenericStaffForm(event, endpoint) {
    event.preventDefault();
    const form = event.target;
    await withFormLock(form, 'Submitting...', async () => {
    const formData = new FormData(form);
    
    // Inject department id if available in state
    const deptId = getActiveDepartmentId();
    if (deptId && !formData.has('department')) {
        formData.append('department', deptId);
    }
    if (endpoint === 'students' && !formData.has('class_name')) {
        const classSel = document.getElementById('rollcall-class-select');
        formData.append('class_name', classSel ? classSel.value : 'FY');
    }
    
    // Compress images & clean up empty File objects so Django serializer & Vercel limits are happy
    const prepErr = await prepareFormDataForUpload(formData);
    if (prepErr) { showToast(prepErr, 'error'); return; }
    
    try {
        let headers = {
            'X-CSRFToken': getCookie('csrftoken')
        };
        if (deptId) {
            headers['X-Department-Id'] = String(deptId);
        }
        
        const res = await fetch(`/api/${endpoint}/`, {
            method: 'POST',
            headers: headers,
            body: formData
        });
        
        if (res.ok) {
            invalidatePortalCaches();
            if (endpoint === 'students') {
                showToast('Student added to Roll Call successfully!', 'success');
            } else if (state.currentUser && state.currentUser.role === 'HOD') {
                showToast('Record published successfully to Department!', 'success');
            } else {
                showToast('Record submitted successfully to HOD!', 'success');
            }
            form.reset();
            // Invalidate activity cache & reload views
            if (endpoint === 'students' && typeof loadEditorStudents === 'function') loadEditorStudents();
            if (typeof loadEditorStatusItems === 'function') loadEditorStatusItems();
            if (typeof loadHodPendingItems === 'function') loadHodPendingItems();
            if (state.selectedDepartmentData && typeof renderDepartmentDashboard === 'function') {
                renderDepartmentDashboard(state.selectedDepartmentData);
            }
        } else {
            const err = await res.json();
            console.error(err);
            const errMsg = Object.entries(err).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ');
            showToast('Validation failed: ' + (errMsg || 'Check inputs.'), 'error');
        }
    } catch(e) {
        console.error(e);
        showToast('Network error during submission', 'error');
    }
    });
}

async function submitExpertLecture(event) { await submitGenericStaffForm(event, 'expert-lectures'); }
async function submitIndustrialVisit(event) { await submitGenericStaffForm(event, 'industrial-visits'); }
async function submitCoCurricular(event) { await submitGenericStaffForm(event, 'cocurricular'); }
async function submitExtracurricular(event) { await submitGenericStaffForm(event, 'extracurricular'); }
async function submitStudent(event) { await submitGenericStaffForm(event, 'students'); }
async function submitAlumniTalk(event) { await submitGenericStaffForm(event, 'alumni-talks'); }
async function submitAcademicTopper(event) { await submitGenericStaffForm(event, 'academic-toppers'); }
async function submitMOU(event) { await submitGenericStaffForm(event, 'mous'); }

// CSV Uploads
async function uploadGenericCSV(endpoint, fileInputId) {
    const fileInput = document.getElementById(fileInputId);
    if (!fileInput || !fileInput.files.length) {
        return showToast('Please select a CSV file first', 'error');
    }
    const btnMap = { 'students': 'student-csv-btn', 'expert-lectures': 'el-csv-btn' };
    const triggerBtn = (btnMap[endpoint] && document.getElementById(btnMap[endpoint])) || (fileInput.parentElement && fileInput.parentElement.querySelector('button'));

    await withActionLock(`csv-${endpoint}`, triggerBtn, 'Uploading...', async () => {
        const formData = new FormData();
        formData.append('file', fileInput.files[0]);
        const deptId = getActiveDepartmentId();
        if (deptId) {
            formData.append('department', deptId);
        }
        if (endpoint === 'students') {
            const classSel = document.getElementById('rollcall-class-select');
            if (classSel) formData.append('class_name', classSel.value);
        } else {
            const tabAySelect = document.querySelector('#staff-dashboard-content select[name="academic_year"]');
            formData.append('default_academic_year', tabAySelect ? tabAySelect.value : getDefaultAcademicYear());
        }

        try {
            const res = await fetch(`/api/${endpoint}/upload_csv/`, {
                method: 'POST',
                headers: {
                    'X-CSRFToken': getCookie('csrftoken'),
                    ...(deptId ? { 'X-Department-Id': String(deptId) } : {})
                },
                body: formData
            });
            if (res.ok) {
                const info = await res.json().catch(() => ({}));
                invalidatePortalCaches();
                showToast(`CSV uploaded successfully (${info.count ?? ''} records processed)!`, 'success');
                fileInput.value = '';
                if (endpoint === 'students' && typeof loadEditorStudents === 'function') {
                    loadEditorStudents();
                } else {
                    if (typeof loadEditorStatusItems === 'function') loadEditorStatusItems();
                    if (typeof loadHodPendingItems === 'function') loadHodPendingItems();
                }
            } else {
                const err = await res.json();
                showToast(err.error || 'Failed to upload CSV', 'error');
            }
        } catch(e) {
            showToast('Network error during upload', 'error');
        }
    });
}

async function uploadExpertLectureCSV() { await uploadGenericCSV('expert-lectures', 'el-csv'); }
async function uploadIndustrialVisitCSV() { await uploadGenericCSV('industrial-visits', 'iv-csv'); }
async function uploadCoCurricularCSV() { await uploadGenericCSV('cocurricular', 'co-csv'); }
async function uploadExtracurricularCSV() { await uploadGenericCSV('extracurricular', 'ex-csv'); }
async function uploadStudentCSV() { await uploadGenericCSV('students', 'student-csv'); }
async function uploadAlumniTalkCSV() { await uploadGenericCSV('alumni-talks', 'at-csv'); }
async function uploadAcademicTopperCSV() { await uploadGenericCSV('academic-toppers', 'top-csv'); }
async function uploadMOUCSV() { await uploadGenericCSV('mous', 'mou-csv'); }

// Download Templates
function downloadExpertLectureTemplate() { downloadGenericTemplate('expert-lectures'); }
function downloadIndustrialVisitTemplate() { downloadGenericTemplate('industrial-visits'); }
function downloadCoCurricularTemplate() { downloadGenericTemplate('cocurricular'); }
function downloadExtracurricularTemplate() { downloadGenericTemplate('extracurricular'); }
function downloadStudentTemplate() { downloadGenericTemplate('students'); }
function downloadAlumniTalkTemplate() { downloadGenericTemplate('alumni-talks'); }
function downloadAcademicTopperTemplate() { downloadGenericTemplate('academic-toppers'); }
function downloadMOUTemplate() { downloadGenericTemplate('mous'); }

function downloadGenericTemplate(modelType) {
    let headers = "";
    if (modelType === 'expert-lectures') {
        headers = "expert_name,expert_designation,expert_organization,expert_contact,expert_email,date_of_lecture,topic,year_semester,number_of_students_attended,name_of_coordinator,relevance_po_pso,academic_year";
    } else if (modelType === 'industrial-visits') {
        headers = "name_of_industry,date_of_visit,year_semester,no_of_beneficiary,name_of_coordinator,relevant_to_course,mapping_po_pso,academic_year";
    } else if (modelType === 'cocurricular') {
        headers = "date,type_of_activity,organizing_body,award_prize,participant_name,participant_enrollment_no,relevance_po_pso,academic_year";
    } else if (modelType === 'extracurricular') {
        headers = "date,type_of_activity,organizing_body,award_prize,participant_name,participant_enrollment_no,relevance_po_pso,academic_year";
    } else if (modelType === 'students') {
        headers = "roll_no,enroll_no,name,address,contact_no,parents_no";
    } else if (modelType === 'alumni-talks') {
        headers = "alumni_name,passout_batch,designation_organization,date_of_talk,topic,target_audience,number_of_students_attended,name_of_coordinator,academic_year";
    } else if (modelType === 'academic-toppers') {
        headers = "exam_name,class_year,rank,student_name,percentage,academic_year";
    } else if (modelType === 'mous') {
        headers = "company_name,start_date,end_date,validity_duration,objective_scope,academic_year";
    }
    
    if (headers) {
        const blob = new Blob([headers + "\n"], { type: 'text/csv' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${modelType}_template.csv`;
        a.click();
        window.URL.revokeObjectURL(url);
    }
}



async function loadHodPendingItems() {
    const list = document.getElementById('hod-pending-list');
    if (!list) return;

    list.innerHTML = '<p class="text-slate-500 text-center">Fetching data...</p>';
    const deptId = getActiveDepartmentId();
    if (!deptId) {
        list.innerHTML = '<p class="text-red-500 text-center">Department ID not found.</p>';
        return;
    }

    try {
        let allPending = [...(await fetchDepartmentSubmissions(deptId, 'PENDING_HOD'))];

        // Sort by created_at or id descending (newest first)
        allPending.sort((a, b) => {
            const dateA = a.created_at ? new Date(a.created_at).getTime() : a.id;
            const dateB = b.created_at ? new Date(b.created_at).getTime() : b.id;
            return dateB - dateA;
        });

        if (allPending.length === 0) {
            list.innerHTML = `<div class="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl"><p class="text-slate-500">No pending approvals.</p></div>`;
            return;
        }
        
        state.hodPendingItems = allPending;

        list.innerHTML = allPending.map(item => `
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-xl bg-orange-50/50 dark:bg-orange-900/10">
                <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <span class="text-[10px] font-bold text-orange-600 bg-orange-600/10 px-2 py-0.5 rounded uppercase">${item._label}</span>
                        <h4 class="text-sm font-bold text-slate-800 dark:text-white mt-1">${item._modelType === 'department-updates' ? 'Department Info Update' : (item.name || item.student_name || item.topic || item.name_of_industry || item.type_of_activity || 'Item')}</h4>
                        <p class="text-xs text-slate-500 mt-1">Date: ${item.created_at ? new Date(item.created_at).toLocaleDateString() : (item.date_of_lecture || item.date_of_visit || item.date || 'N/A')}</p>
                    </div>
                    <div class="flex gap-2 flex-wrap">
                        <button onclick="viewHodItemDetails('${item._modelType}', ${item.id})" class="px-3 py-1.5 bg-blue-100 hover:bg-blue-200 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50 rounded text-xs font-bold transition-colors"><i data-lucide="eye" class="w-3.5 h-3.5 inline-block mr-1"></i> View Full Details</button>
                        <button onclick="approveHodItem('${item._modelType}', ${item.id})" class="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-bold transition-colors"><i data-lucide="check" class="w-3.5 h-3.5 inline-block mr-1"></i> Approve</button>
                        <button onclick="rejectHodItem('${item._modelType}', ${item.id})" class="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-xs font-bold transition-colors"><i data-lucide="x" class="w-3.5 h-3.5 inline-block mr-1"></i> Reject</button>
                        <button onclick="deleteSubmissionItem('${item._modelType}', ${item.id}, 'hod-pending')" class="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold transition-colors" title="Permanently delete from database"><i data-lucide="trash-2" class="w-3.5 h-3.5 inline-block mr-1"></i> Delete</button>
                    </div>
                </div>
            </div>
        `).join('');
        if (window.lucide) window.lucide.createIcons();
    } catch (e) {
        list.innerHTML = `<p class="text-red-500 text-center">Error loading pending items.</p>`;
    }
}

async function approveHodItem(modelType, id) {
    if (!confirm('Approve this item for publishing?')) return;
    await withActionLock(`approve-${modelType}-${id}`, null, null, async () => {
    try {
        const res = await fetch(`/api/${modelType}/${id}/approve/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRFToken': getCookie('csrftoken')
            }
        });
        if (res.ok) {
            showToast('Item Approved', 'success');
            invalidatePortalCaches();
            loadHodPendingItems();
        } else {
            showToast('Failed to approve', 'error');
        }
    } catch(e) { showToast('Network Error', 'error'); }
    });
}

async function rejectHodItem(modelType, id) {
    const reason = prompt('Enter reason for rejection:');
    if (reason === null) return; // Cancelled
    await withActionLock(`reject-${modelType}-${id}`, null, null, async () => {
    try {
        const res = await fetch(`/api/${modelType}/${id}/reject/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRFToken': getCookie('csrftoken')
            },
            body: JSON.stringify({ reason: reason || 'No reason provided' })
        });
        if (res.ok) {
            showToast('Item Rejected', 'success');
            invalidatePortalCaches();
            loadHodPendingItems();
        } else {
            showToast('Failed to reject', 'error');
        }
    } catch(e) { showToast('Network Error', 'error'); }
    });
}

async function deleteSubmissionItem(modelType, itemId, sourceContext) {
    if (!confirm('Are you sure you want to permanently delete this record from both the system and database?')) return;
    try {
        let url = `/api/${modelType}/${itemId}/`;
        if (['notices', 'notice', 'downloads', 'download'].includes(modelType)) {
            url = `/api/items/${modelType}/${itemId}/`;
        }

        let res = await fetch(url, {
            method: 'DELETE',
            headers: {
                'X-CSRFToken': getCookie('csrftoken'),
                'X-Department-Id': getActiveDepartmentId()
            }
        });

        if (!res.ok) {
            res = await fetch(`/api/items/${modelType}/${itemId}/`, {
                method: 'DELETE',
                headers: {
                    'X-CSRFToken': getCookie('csrftoken'),
                    'X-Department-Id': getActiveDepartmentId()
                }
            });
        }

        if (res.ok) {
            showToast('Record permanently deleted from database.', 'success');
            invalidatePortalCaches();
            if (sourceContext === 'hod-pending') {
                loadHodPendingItems();
            } else if (sourceContext === 'hod-approved') {
                loadHodApprovedItems();
            } else if (sourceContext === 'editor') {
                loadEditorStatusItems();
            } else if (sourceContext === 'activities') {
                renderDeptDashboardPanel();
            } else if (sourceContext === 'notices') {
                if (state.selectedDepartment && typeof loadDepartmentDashboard === 'function') {
                    loadDepartmentDashboard(state.selectedDepartment.code);
                } else {
                    renderDeptDashboardPanel();
                }
            } else {
                if (typeof loadHodPendingItems === 'function') loadHodPendingItems();
                if (typeof loadHodApprovedItems === 'function') loadHodApprovedItems();
                if (typeof loadEditorStatusItems === 'function') loadEditorStatusItems();
                if (typeof renderStaffDashboardPanel === 'function') renderStaffDashboardPanel();
            }
        } else {
            let errorMsg = 'Failed to delete record.';
            try {
                const errData = await res.json();
                if (errData.error) errorMsg = errData.error;
                else if (errData.detail) errorMsg = errData.detail;
            } catch(e) {}
            showToast(errorMsg, 'error');
        }
    } catch (err) {
        console.error(err);
        showToast('Network error while deleting.', 'error');
    }
}

async function loadHodApprovedItems() {
    const list = document.getElementById('hod-approved-list');
    if (!list) return;

    list.innerHTML = '<p class="text-slate-500 text-center">Fetching data...</p>';
    const deptId = getActiveDepartmentId();
    if (!deptId) return;

    try {
        let allApproved = [...(await fetchDepartmentSubmissions(deptId, 'APPROVED'))];

        // Sort by created_at or id descending (newest first)
        allApproved.sort((a, b) => {
            const dateA = a.created_at ? new Date(a.created_at).getTime() : a.id;
            const dateB = b.created_at ? new Date(b.created_at).getTime() : b.id;
            return dateB - dateA;
        });

        if (allApproved.length === 0) {
            list.innerHTML = `<div class="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl"><p class="text-slate-500">No published items found.</p></div>`;
            return;
        }

        list.innerHTML = allApproved.map(item => `
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-xl bg-green-50 dark:bg-green-900/10 relative overflow-hidden">
                <div class="absolute top-0 right-0 bg-green-500 text-white text-[10px] font-bold px-2 py-1 rounded-bl-lg">PUBLISHED</div>
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                        <span class="text-[10px] font-bold text-green-600 bg-green-600/10 px-2 py-0.5 rounded uppercase">${item._label}</span>
                        <h4 class="text-sm font-bold text-slate-800 dark:text-white mt-1">${item._modelType === 'department-updates' ? 'Department Info Update' : (item.name || item.student_name || item.topic || item.name_of_industry || item.type_of_activity || 'Item')}</h4>
                        <p class="text-xs text-slate-500 mt-1">Date: ${item.created_at ? new Date(item.created_at).toLocaleDateString() : (item.date_of_lecture || item.date_of_visit || item.date || 'N/A')}</p>
                        ${item.name_of_coordinator ? `<p class="text-xs text-slate-500">Coordinator: ${item.name_of_coordinator}</p>` : ''}
                    </div>
                    <div class="flex items-center gap-2 mt-2 sm:mt-0 flex-shrink-0">
                        <button onclick="deleteSubmissionItem('${item._modelType}', ${item.id}, 'hod-approved')" class="px-3 py-1.5 bg-red-100 hover:bg-red-600 text-red-700 hover:text-white dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-700 dark:hover:text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm" title="Permanently delete from database">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Delete Record
                        </button>
                    </div>
                </div>
            </div>
        `).join('');
        if (window.lucide) window.lucide.createIcons();
    } catch (e) {
        list.innerHTML = `<p class="text-red-500 text-center">Error loading approved items.</p>`;
    }
}

async function loadEditorStatusItems() {
    const list = document.getElementById('editor-status-list');
    if (!list) return;

    list.innerHTML = '<p class="text-slate-500 text-center">Fetching data...</p>';
    const deptId = getActiveDepartmentId();
    if (!deptId) return;

    try {
        let allItems = [...(await fetchDepartmentSubmissions(deptId, ''))];

        // Sort by created_at or id descending (newest first)
        allItems.sort((a, b) => {
            const dateA = a.created_at ? new Date(a.created_at).getTime() : a.id;
            const dateB = b.created_at ? new Date(b.created_at).getTime() : b.id;
            return dateB - dateA;
        });

        if (allItems.length === 0) {
            list.innerHTML = `<div class="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl"><p class="text-slate-500">No submissions found.</p></div>`;
            return;
        }

        list.innerHTML = allItems.map(item => {
            let statusBadge = '';
            let bgClass = 'bg-slate-50 dark:bg-slate-900/50';
            
            if (item.status === 'APPROVED') {
                statusBadge = `<span class="bg-green-100 text-green-700 px-2 py-0.5 rounded text-[10px] font-bold uppercase">Approved</span>`;
                bgClass = 'bg-green-50/50 dark:bg-green-900/10 border-green-200 dark:border-green-800/50';
            } else if (item.status === 'REJECTED') {
                statusBadge = `<span class="bg-red-100 text-red-700 px-2 py-0.5 rounded text-[10px] font-bold uppercase" title="${item.rejection_reason || ''}">Rejected</span>`;
                bgClass = 'bg-red-50/50 dark:bg-red-900/10 border-red-200 dark:border-red-800/50';
            } else {
                statusBadge = `<span class="bg-orange-100 text-orange-700 px-2 py-0.5 rounded text-[10px] font-bold uppercase">Pending HOD</span>`;
            }

            return `
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-xl ${bgClass}">
                <div class="flex justify-between items-start mb-2">
                    <div>
                        <span class="text-[10px] font-bold text-orange-500 bg-orange-500/10 px-2 py-0.5 rounded uppercase">${item._label}</span>
                        <h4 class="text-sm font-bold text-slate-800 dark:text-white mt-1">${item._modelType === 'department-updates' ? 'Department Info Update' : (item.name || item.student_name || item.topic || item.name_of_industry || item.type_of_activity || 'Item')}</h4>
                        <p class="text-xs text-slate-500 mt-1">Date: ${item.created_at ? new Date(item.created_at).toLocaleDateString() : (item.date_of_lecture || item.date_of_visit || item.date || 'N/A')}</p>
                    </div>
                    <div class="flex flex-col items-end gap-2">
                        ${statusBadge}
                        ${item.status === 'REJECTED' && item.rejection_reason ? `<p class="text-[10px] text-red-600 max-w-[200px] text-right truncate" title="${item.rejection_reason}">Reason: ${item.rejection_reason}</p>` : ''}
                        <button onclick="deleteSubmissionItem('${item._modelType}', ${item.id}, 'editor')" class="mt-1 px-2.5 py-1 bg-red-50 hover:bg-red-600 text-red-600 hover:text-white dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-600 dark:hover:text-white border border-red-200 dark:border-red-800/50 rounded-lg text-xs font-bold transition-all flex items-center gap-1 shadow-sm" title="Delete submission from database">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Delete
                        </button>
                    </div>
                </div>
            </div>
            `;
        }).join('');
        if (window.lucide) window.lucide.createIcons();
    } catch (e) {
        list.innerHTML = `<p class="text-red-500 text-center">Error loading items.</p>`;
    }
}

// ==========================================
// PUBLIC STUDENTS ROLL CALL
// ==========================================
let publicStudentsData = [];
async function loadPublicStudents() {
    const list = document.getElementById('public-student-list');
    if (!list) return;
    
    list.innerHTML = `<tr><td colspan="3" class="px-6 py-8 text-center text-slate-500">Loading students...</td></tr>`;
    
    const classSelect = document.getElementById('public-class-select');
    const className = classSelect ? classSelect.value : 'FY';
    const deptId = state.selectedDepartment ? state.selectedDepartment.id : (state.selectedDepartmentData ? state.selectedDepartmentData.department.id : null);
    
    if (!deptId) {
        list.innerHTML = `<tr><td colspan="3" class="px-6 py-8 text-center text-slate-500">Department information not available.</td></tr>`;
        return;
    }
    
    try {
        const cacheKey = `${deptId}:${className}`;
        let students = state.cachedStudents[cacheKey];
        if (!students) {
            const res = await fetch(`/api/students/?department=${deptId}&class_name=${className}`);
            if (!res.ok) {
                list.innerHTML = `<tr><td colspan="3" class="px-6 py-8 text-center text-red-500">Failed to load students.</td></tr>`;
                return;
            }
            students = await res.json();
            students.sort((a, b) => {
                const rA = Number(a.roll_no);
                const rB = Number(b.roll_no);
                if (!isNaN(rA) && !isNaN(rB) && rA > 0 && rB > 0) return rA - rB;
                const numA = Number(a.enroll_no);
                const numB = Number(b.enroll_no);
                if (!isNaN(numA) && !isNaN(numB) && a.enroll_no !== '' && b.enroll_no !== '') return numA - numB;
                return (a.name || '').localeCompare(b.name || '');
            });
            state.cachedStudents[cacheKey] = students;
        }
        publicStudentsData = students;
        renderPublicStudentsList(publicStudentsData);
    } catch (err) {
        list.innerHTML = `<tr><td colspan="3" class="px-6 py-8 text-center text-red-500">Error loading students.</td></tr>`;
    }
}

function filterPublicStudents() {
    const query = document.getElementById('public-student-search').value.toLowerCase();
    const filtered = publicStudentsData.filter(s => 
        (s.name && s.name.toLowerCase().includes(query)) || 
        (s.enroll_no && s.enroll_no.toLowerCase().includes(query)) ||
        (s.roll_no && String(s.roll_no).toLowerCase().includes(query))
    );
    renderPublicStudentsList(filtered);
}

function renderPublicStudentsList(students) {
    const list = document.getElementById('public-student-list');
    if (!list) return;
    
    if (students.length === 0) {
        list.innerHTML = `<tr><td colspan="3" class="px-6 py-8 text-center text-slate-500">No students found.</td></tr>`;
        return;
    }
    
    list.innerHTML = students.map(s => `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
            <td class="px-6 py-4 font-mono font-semibold text-slate-800 dark:text-slate-200">${s.enroll_no || 'N/A'}</td>
            <td class="px-6 py-4 text-center font-bold text-blue-600 dark:text-blue-400">${s.roll_no || '-'}</td>
            <td class="px-6 py-4 font-semibold text-slate-900 dark:text-white">${s.name || '-'}</td>
        </tr>
    `).join('');
}

// ==========================================
// EDITOR STUDENTS ROLL CALL
// ==========================================
async function loadEditorStudents() {
    const list = document.getElementById('editor-student-list');
    if (!list) return;
    
    const selectAllCb = document.getElementById('rollcall-select-all');
    if (selectAllCb) selectAllCb.checked = false;
    const countBadge = document.getElementById('rollcall-count-badge');
    if (countBadge) countBadge.innerText = '...';
    updateRollCallSelectionCount();

    list.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-center text-xs text-slate-500">Loading students...</td></tr>`;
    
    const classSelect = document.getElementById('rollcall-class-select');
    const className = classSelect ? classSelect.value : 'FY';
    const deptId = getActiveDepartmentId();
    
    try {
        const cacheKey = `${deptId}:${className}`;
        let data = state.cachedStudents[cacheKey];
        let fetchOk = true;
        if (!data) {
            const res = await fetch(`/api/students/?department=${deptId}&class_name=${className}`);
            fetchOk = res.ok;
            if (fetchOk) {
                data = await res.json();
                data.sort((a, b) => {
                    const rA = Number(a.roll_no);
                    const rB = Number(b.roll_no);
                    if (!isNaN(rA) && !isNaN(rB) && rA > 0 && rB > 0) return rA - rB;
                    const numA = Number(a.enroll_no);
                    const numB = Number(b.enroll_no);
                    if (!isNaN(numA) && !isNaN(numB) && a.enroll_no !== '' && b.enroll_no !== '') return numA - numB;
                    return (a.enroll_no || '').localeCompare(b.enroll_no || '');
                });
                state.cachedStudents[cacheKey] = data;
            }
        }
        if (fetchOk && data) {
            if (countBadge) countBadge.innerText = `${data.length} ${data.length === 1 ? 'student' : 'students'}`;
            const fullDelBtn = document.getElementById('btn-delete-full-class');
            if (fullDelBtn) {
                fullDelBtn.disabled = data.length === 0;
                fullDelBtn.classList.toggle('opacity-50', data.length === 0);
                fullDelBtn.classList.toggle('cursor-not-allowed', data.length === 0);
            }
            if (data.length === 0) {
                list.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-center text-xs text-slate-500">No students found for ${className}.</td></tr>`;
                return;
            }
            
            list.innerHTML = data.map(s => `
                <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td class="px-3 py-3 text-center">
                        <input type="checkbox" value="${s.id}" onchange="updateRollCallSelectionCount()" class="rollcall-row-cb rounded border-slate-300 cursor-pointer">
                    </td>
                    <td class="px-3 py-3 font-mono font-semibold text-xs text-slate-700 dark:text-slate-300">${s.enroll_no || 'N/A'}</td>
                    <td class="px-3 py-3 text-center font-bold text-blue-600 dark:text-blue-400">${s.roll_no || '-'}</td>
                    <td class="px-3 py-3 font-semibold text-slate-900 dark:text-white">${s.name || '-'}</td>
                    <td class="px-3 py-3 text-center">
                        <button onclick="deleteStudent(${s.id})" class="text-red-500 hover:text-red-700 p-1" title="Delete Student"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                    </td>
                </tr>
            `).join('');
            if (window.lucide) window.lucide.createIcons();
        } else {
            if (countBadge) countBadge.innerText = '0';
            list.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-center text-xs text-red-500">Failed to load students.</td></tr>`;
        }
    } catch (err) {
        if (countBadge) countBadge.innerText = '0';
        list.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-center text-xs text-red-500">Error loading students.</td></tr>`;
    }
}

function toggleAllRollCallCheckboxes(masterCb) {
    const checkboxes = document.querySelectorAll('.rollcall-row-cb');
    checkboxes.forEach(cb => { cb.checked = masterCb.checked; });
    updateRollCallSelectionCount();
}

function updateRollCallSelectionCount() {
    const checked = document.querySelectorAll('.rollcall-row-cb:checked');
    const delSelBtn = document.getElementById('btn-delete-selected-students');
    const countSpan = document.getElementById('rollcall-selected-count');
    if (countSpan) countSpan.innerText = checked.length;
    if (delSelBtn) {
        if (checked.length > 0) {
            delSelBtn.classList.remove('hidden');
            delSelBtn.classList.add('inline-flex');
        } else {
            delSelBtn.classList.add('hidden');
            delSelBtn.classList.remove('inline-flex');
        }
    }
}

async function deleteSelectedStudents() {
    const checked = Array.from(document.querySelectorAll('.rollcall-row-cb:checked')).map(cb => Number(cb.value));
    if (checked.length === 0) return;
    if (!confirm(`Are you sure you want to delete ${checked.length} selected student(s)?`)) return;
    const btn = document.getElementById('btn-delete-selected-students');
    await withActionLock('bulk-del-selected-students', btn, 'Deleting...', async () => {
        try {
            const deptId = getActiveDepartmentId();
            const res = await fetch('/api/students/bulk_delete/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCookie('csrftoken'),
                    ...(deptId ? { 'X-Department-Id': String(deptId) } : {})
                },
                body: JSON.stringify({ ids: checked })
            });
            if (res.ok) {
                const info = await res.json();
                invalidatePortalCaches();
                showToast(`Deleted ${info.count} student(s) successfully.`, 'success');
                loadEditorStudents();
            } else {
                showToast('Failed to delete selected students.', 'error');
            }
        } catch (err) {
            showToast('Server error while deleting students.', 'error');
        }
    });
}

async function deleteFullClassList() {
    const classSelect = document.getElementById('rollcall-class-select');
    const className = classSelect ? classSelect.value : 'FY';
    if (!confirm(`Are you sure you want to delete the ENTIRE ${className} student roll call list? This cannot be undone.`)) return;
    const btn = document.getElementById('btn-delete-full-class');
    await withActionLock(`bulk-del-class-${className}`, btn, 'Deleting...', async () => {
        try {
            const deptId = getActiveDepartmentId();
            const res = await fetch('/api/students/bulk_delete/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': getCookie('csrftoken'),
                    ...(deptId ? { 'X-Department-Id': String(deptId) } : {})
                },
                body: JSON.stringify({ class_name: className })
            });
            if (res.ok) {
                const info = await res.json();
                invalidatePortalCaches();
                showToast(`Cleared ${info.count} students from ${className}.`, 'success');
                loadEditorStudents();
            } else {
                showToast(`Failed to clear ${className} list.`, 'error');
            }
        } catch (err) {
            showToast('Server error while clearing class list.', 'error');
        }
    });
}

async function deleteStudent(id) {
    if (!confirm('Are you sure you want to delete this student?')) return;
    try {
        const res = await fetch(`/api/students/${id}/`, {
            method: 'DELETE',
            headers: {
                'X-CSRFToken': getCookie('csrftoken')
            }
        });
        if (res.ok || res.status === 204) {
            invalidatePortalCaches();
            showToast('Student deleted successfully', 'success');
            loadEditorStudents();
        } else {
            showToast('Failed to delete student', 'error');
        }
    } catch (err) {
        showToast('Error deleting student', 'error');
    }
}

// ==========================================
// HOD VIEW DETAILS MODAL
// ==========================================
function viewHodItemDetails(modelType, itemId) {
    const item = state.hodPendingItems.find(i => i._modelType === modelType && i.id === itemId);
    if (!item) return;

    let detailsHtml = '';
    
    // Generate detail fields dynamically based on object keys
    const excludeKeys = ['id', 'department', 'status', 'created_by', 'approved_by', 'created_at', 'updated_at', '_modelType', '_label'];
    
    for (const [key, value] of Object.entries(item)) {
        if (excludeKeys.includes(key)) continue;
        
        let displayValue = value;
        if (value === null || value === '') displayValue = '<span class="text-slate-400 italic">Not provided</span>';
        else if (typeof value === 'boolean') displayValue = value ? 'Yes' : 'No';
        else if (typeof value === 'string' && (value.startsWith('http') || value.startsWith('/media'))) {
            // It's a file or image
            if (value.match(/\.(jpeg|jpg|gif|png|webp)$/i)) {
                displayValue = `<a href="${value}" target="_blank"><img src="${value}" class="max-h-32 rounded-lg border border-slate-200 mt-2"></a>`;
            } else {
                displayValue = `<a href="${value}" target="_blank" class="text-blue-500 hover:underline flex items-center gap-1"><i data-lucide="download" class="w-4 h-4"></i> Download / View File</a>`;
            }
        }
        
        // Format key to look nice (e.g. name_of_industry -> Name Of Industry)
        const displayKey = key.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

        detailsHtml += `
            <div class="border-b border-slate-100 dark:border-slate-800 pb-3">
                <p class="text-[10px] text-slate-400 uppercase tracking-wider font-bold">${displayKey}</p>
                <div class="text-sm text-slate-800 dark:text-slate-200 mt-1">${displayValue}</div>
            </div>
        `;
    }

    const html = `
        <div class="p-6 space-y-6 max-h-[85vh] overflow-y-auto">
            <div class="flex justify-between items-center sticky top-0 bg-white dark:bg-dkte-darkCard pb-4 border-b border-slate-100 dark:border-slate-800 z-10">
                <div>
                    <span class="text-[10px] font-bold text-orange-600 bg-orange-600/10 px-2 py-0.5 rounded uppercase">${item._label}</span>
                    <h4 class="text-lg font-bold text-slate-900 dark:text-white uppercase tracking-wider mt-2">Full Details</h4>
                </div>
                <button onclick="closeModal()" class="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><i data-lucide="x" class="w-5 h-5"></i></button>
            </div>
            
            <div class="space-y-4 pt-2">
                ${detailsHtml}
            </div>
            
            <div class="flex gap-3 justify-end pt-4 border-t border-slate-100 dark:border-slate-800 sticky bottom-0 bg-white dark:bg-dkte-darkCard mt-4">
                <button onclick="closeModal()" class="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">Close</button>
                <button onclick="rejectHodItem('${item._modelType}', ${item.id}); closeModal();" class="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-colors">Reject</button>
                <button onclick="approveHodItem('${item._modelType}', ${item.id}); closeModal();" class="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold transition-colors">Approve Data</button>
            </div>
        </div>
    `;
    
    openModal(html);
}


// Auto-bind modal backdrop and escape key handlers
if (typeof window !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        const wrapper = document.getElementById('global-modal-wrapper');
        if (wrapper) {
            wrapper.addEventListener('click', (e) => {
                if (e.target === wrapper) {
                    if (typeof closeImageModal === 'function') closeImageModal();
                    else if (typeof closeModal === 'function') closeModal();
                }
            });
        }
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const wrapper = document.getElementById('global-modal-wrapper');
                if (wrapper && !wrapper.classList.contains('hidden')) {
                    if (typeof closeImageModal === 'function') closeImageModal();
                    else if (typeof closeModal === 'function') closeModal();
                }
            }
        });
    });
}
