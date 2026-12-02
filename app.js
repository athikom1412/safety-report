/**
 * ============================================================================
 * Safety Report - Main Application Logic
 * ============================================================================
 */

(function () {
  'use strict';

  const CFG = window.SAFETY_CONFIG;
  const API = window.SafetyAPI;

  // ================= STATE =================
  const state = {
    activeTab: 'new-case',
    adminPassword: null,
    cases: [],
    filteredCases: [],
    beforeImageBase64: '',
    afterImageBase64: '',
    selectedDetailCaseId: null,
    pendingDeleteCaseId: null,
    lastSuccessCaseId: null,
    locationHighlightIndex: -1,
    charts: {
      severity: null,
      monthly: null,
      category: null,
      location: null
    }
  };

  // ================= DOM HELPERS =================
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateTimeTH(isoOrLocal) {
    if (!isoOrLocal) return '-';
    const d = new Date(isoOrLocal);
    if (isNaN(d.getTime())) return String(isoOrLocal);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function getCurrentLocalDateTimeInput() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  function getSeverityObj(id) {
    const normalized = id === 'critical' ? 'high' : id;
    return CFG.SEVERITIES.find((s) => s.id === normalized) || CFG.SEVERITIES[0];
  }

  function getStatusObj(id) {
    return CFG.STATUSES[id] || CFG.STATUSES.open;
  }

  function renderSeverityPill(sevId) {
    const s = getSeverityObj(sevId);
    return `<span class="pill" style="background:${s.bgLight};color:${s.textColor};border:1px solid ${s.border};">
      <span class="pill-dot" style="background:${s.color};"></span>${escapeHtml(s.label)}
    </span>`;
  }

  function renderStatusPill(statusId) {
    const st = getStatusObj(statusId);
    return `<span class="pill" style="background:${st.bg};color:${st.color};border:1px solid ${st.border};">
      ${escapeHtml(st.label)}
    </span>`;
  }

  function showToast(message, type = 'default') {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = '0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  function openModal(id) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  // ================= IMAGE COMPRESSION =================
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const maxBytes = (CFG.MAX_IMAGE_SIZE_MB || 10) * 1024 * 1024;
      if (!file.type.startsWith('image/')) {
        return reject(new Error('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP) เท่านั้น'));
      }
      if (file.size > maxBytes) {
        return reject(new Error(`ไฟล์รูปภาพต้องมีขนาดไม่เกิน ${CFG.MAX_IMAGE_SIZE_MB || 10}MB`));
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
        img.onload = () => {
          const maxDim = CFG.IMAGE_MAX_DIMENSION || 1280;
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
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL('image/jpeg', CFG.IMAGE_QUALITY || 0.82);
          const approxKB = Math.round((dataUrl.length * 3) / 4 / 1024);
          resolve({ dataUrl, approxKB, width, height });
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function setupUploadZone({ zoneId, inputId, placeholderId, previewId, previewImgId, previewInfoId, removeBtnId, onChange }) {
    const zone = $(zoneId);
    const input = $(inputId);
    const placeholder = $(placeholderId);
    const preview = $(previewId);
    const previewImg = $(previewImgId);
    const previewInfo = $(previewInfoId);
    const removeBtn = $(removeBtnId);

    async function handleFile(file) {
      if (!file) return;
      try {
        const result = await compressImageFile(file);
        previewImg.src = result.dataUrl;
        previewInfo.textContent = `${file.name} (~${result.approxKB} KB)`;
        placeholder.classList.add('hidden');
        preview.classList.remove('hidden');
        onChange(result.dataUrl);
      } catch (err) {
        showToast(err.message, 'error');
      }
    }

    zone.addEventListener('click', (e) => {
      if (e.target === removeBtn || removeBtn.contains(e.target)) return;
      input.click();
    });

    zone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        input.click();
      }
    });

    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('dragover');
    });

    zone.addEventListener('dragleave', () => {
      zone.classList.remove('dragover');
    });

    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('dragover');
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (file) handleFile(file);
    });

    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      input.value = '';
      previewImg.src = '';
      previewInfo.textContent = '';
      preview.classList.add('hidden');
      placeholder.classList.remove('hidden');
      onChange('');
    });

    return {
      reset() {
        input.value = '';
        previewImg.src = '';
        previewInfo.textContent = '';
        preview.classList.add('hidden');
        placeholder.classList.remove('hidden');
        onChange('');
      }
    };
  }

  // ================= INITIALIZATION =================
  let beforeUploader, afterUploader;

  function initHeaderAndMode() {
    $('app-title').textContent = CFG.APP_TITLE || 'Safety Report (Eastpana Bowin)';
    document.title = CFG.APP_TITLE || 'Safety Report (Eastpana Bowin)';

    const badge = $('connection-badge');
    const text = $('connection-badge-text');
    if (API.isLiveMode()) {
      badge.classList.remove('mode-demo');
      badge.classList.add('mode-live');
      text.textContent = 'Google Sheets (Live)';
    } else {
      badge.classList.add('mode-demo');
      badge.classList.remove('mode-live');
      text.textContent = 'โหมดทดสอบ (Local)';
    }
  }

  function populateDropdowns() {
    // Departments
    const deptSelect = $('reporter-department');
    CFG.DEPARTMENTS.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = d;
      deptSelect.appendChild(opt);
    });

    // Categories (Form + Dashboard filter)
    const catSelect = $('category-select');
    const filterCat = $('filter-category');
    CFG.CATEGORIES.forEach((c) => {
      const opt1 = document.createElement('option');
      opt1.value = c;
      opt1.textContent = c;
      catSelect.appendChild(opt1);

      const opt2 = document.createElement('option');
      opt2.value = c;
      opt2.textContent = c;
      filterCat.appendChild(opt2);
    });

    // Locations (Dashboard filter)
    const filterLocation = $('filter-location');
    CFG.LOCATIONS.forEach((loc) => {
      const opt = document.createElement('option');
      opt.value = loc;
      opt.textContent = loc;
      filterLocation.appendChild(opt);
    });

    // Default found datetime
    $('found-datetime').value = getCurrentLocalDateTimeInput();
  }

  function initSeverityCards() {
    const grid = $('severity-grid');
    grid.innerHTML = '';

    CFG.SEVERITIES.forEach((sev) => {
      const card = document.createElement('div');
      card.className = 'severity-card';
      card.dataset.severity = sev.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', 'false');
      card.tabIndex = 0;

      card.innerHTML = `
        <button type="button" class="severity-help-btn" title="ดูคำอธิบายระดับ ${escapeHtml(sev.label)}" aria-label="คำอธิบายระดับ ${escapeHtml(sev.label)}">?</button>
        <div class="severity-dot" style="background: radial-gradient(circle at 35% 30%, #ffffff88, ${sev.color} 55%, ${sev.textColor} 100%);"></div>
        <div class="severity-label">${escapeHtml(sev.label)}</div>
      `;

      const helpBtn = card.querySelector('.severity-help-btn');
      helpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showSeverityHelpModal(sev);
      });

      const selectCard = () => {
        $('severity-value').value = sev.id;
        grid.querySelectorAll('.severity-card').forEach((el) => {
          const isMe = el.dataset.severity === sev.id;
          el.classList.toggle('selected', isMe);
          el.setAttribute('aria-checked', String(isMe));
          if (isMe) {
            el.style.borderColor = sev.color;
            el.style.backgroundColor = sev.bgLight;
          } else {
            el.style.borderColor = '';
            el.style.backgroundColor = '';
          }
        });
      };

      card.addEventListener('click', selectCard);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectCard();
        }
      });

      grid.appendChild(card);
    });
  }

  function showSeverityHelpModal(sev) {
    $('sev-info-title').innerHTML = `เกณฑ์ความรุนแรง: ${renderSeverityPill(sev.id)}`;
    $('sev-info-body').innerHTML = `
      <p style="margin:0;">${escapeHtml(sev.description)}</p>
      <div class="sev-info-sla" style="background:${sev.bgLight};color:${sev.textColor};border:1px solid ${sev.border};">
        ⏱️ เป้าหมายการแก้ไข: ${escapeHtml(sev.sla)}
      </div>
    `;
    openModal('severity-info-modal');
  }

  // ================= LOCATION AUTOCOMPLETE =================
  function initLocationAutocomplete() {
    const input = $('location-input');
    const valInput = $('location-value');
    const dropdown = $('location-dropdown');
    const clearBtn = $('location-clear-btn');
    const caret = $('location-caret');

    let currentMatches = [];

    function syncAddonIcons() {
      const hasVal = Boolean(input.value);
      clearBtn.classList.toggle('hidden', !hasVal);
      if (caret) caret.classList.toggle('hidden', hasVal);
    }

    function renderDropdown(query) {
      const q = (query || '').trim().toLowerCase();
      currentMatches = CFG.LOCATIONS.filter((loc) => loc.toLowerCase().includes(q));
      state.locationHighlightIndex = -1;

      if (currentMatches.length === 0) {
        dropdown.innerHTML = `<div class="autocomplete-empty">ไม่พบสถานที่ที่ค้นหา — สามารถเพิ่มรายชื่อสถานที่ได้ในไฟล์ js/config.js</div>`;
      } else {
        dropdown.innerHTML = currentMatches
          .map(
            (loc, i) => `
          <div class="autocomplete-item" data-index="${i}" role="option">
            <span class="branch-name-text">📍 ${escapeHtml(loc)}</span>
          </div>`
          )
          .join('');

        dropdown.querySelectorAll('.autocomplete-item').forEach((item) => {
          item.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const idx = Number(item.dataset.index);
            selectLocation(currentMatches[idx]);
          });
        });
      }
      dropdown.classList.remove('hidden');
    }

    function selectLocation(loc) {
      input.value = loc;
      valInput.value = loc;
      syncAddonIcons();
      dropdown.classList.add('hidden');
    }

    function clearLocation() {
      input.value = '';
      valInput.value = '';
      syncAddonIcons();
    }

    input.addEventListener('focus', () => renderDropdown(valInput.value ? '' : input.value));

    input.addEventListener('input', () => {
      valInput.value = '';
      syncAddonIcons();
      renderDropdown(input.value);
    });

    input.addEventListener('keydown', (e) => {
      if (dropdown.classList.contains('hidden')) return;
      const items = dropdown.querySelectorAll('.autocomplete-item');
      if (!items.length) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.locationHighlightIndex = (state.locationHighlightIndex + 1) % items.length;
        updateHighlight(items);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.locationHighlightIndex = (state.locationHighlightIndex - 1 + items.length) % items.length;
        updateHighlight(items);
      } else if (e.key === 'Enter' && state.locationHighlightIndex >= 0) {
        e.preventDefault();
        selectLocation(currentMatches[state.locationHighlightIndex]);
      } else if (e.key === 'Escape') {
        dropdown.classList.add('hidden');
      }
    });

    function updateHighlight(items) {
      items.forEach((el, i) => el.classList.toggle('highlighted', i === state.locationHighlightIndex));
      if (items[state.locationHighlightIndex]) {
        items[state.locationHighlightIndex].scrollIntoView({ block: 'nearest' });
      }
    }

    input.addEventListener('blur', () => {
      setTimeout(() => {
        dropdown.classList.add('hidden');
        if (!valInput.value && input.value.trim()) {
          const exact = CFG.LOCATIONS.find(
            (loc) => loc.toLowerCase() === input.value.trim().toLowerCase()
          );
          if (exact) selectLocation(exact);
        }
      }, 160);
    });

    clearBtn.addEventListener('click', () => {
      clearLocation();
      input.focus();
    });
  }

  // ================= NAVIGATION =================
  function switchTab(tabName) {
    if (tabName === 'dashboard' && !state.adminPassword) {
      openAuthModal();
      return;
    }

    state.activeTab = tabName;

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${tabName}`);
    });

    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    if (tabName === 'track-case') {
      renderRecentTrackChips();
    } else if (tabName === 'dashboard') {
      loadDashboardData();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function initNavigation() {
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  // ================= NEW CASE FORM =================
  function initNewCaseForm() {
    const reporterInput = $('reporter-name');

    beforeUploader = setupUploadZone({
      zoneId: 'before-upload-zone',
      inputId: 'before-image-input',
      placeholderId: 'before-upload-placeholder',
      previewId: 'before-upload-preview',
      previewImgId: 'before-preview-img',
      previewInfoId: 'before-preview-info',
      removeBtnId: 'before-remove-btn',
      onChange: (dataUrl) => {
        state.beforeImageBase64 = dataUrl;
      }
    });

    $('new-case-form').addEventListener('submit', async (e) => {
      e.preventDefault();

      const reporterName = reporterInput.value.trim();
      const department = $('reporter-department').value;
      const location = $('location-value').value;
      const category = $('category-select').value;
      const foundAt = $('found-datetime').value;
      const severity = $('severity-value').value;
      const detail = $('case-detail').value.trim();
      const suggestion = $('case-suggestion').value.trim();

      if (!reporterName) {
        reporterInput.focus();
        return showToast('กรุณากรอกชื่อผู้แจ้ง', 'error');
      }
      if (!department) return showToast('กรุณาเลือกแผนก', 'error');
      if (!location) {
        $('location-input').focus();
        return showToast('กรุณาเลือกสถานที่พบจากรายการ', 'error');
      }
      if (!category) return showToast('กรุณาเลือกประเภทความผิดปกติ', 'error');
      if (!severity) return showToast('กรุณาเลือกระดับความรุนแรง', 'error');
      if (!detail) {
        $('case-detail').focus();
        return showToast('กรุณากรอกรายละเอียดที่พบ', 'error');
      }
      if (!state.beforeImageBase64) {
        $('before-upload-zone').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return showToast('กรุณาแนบรูปภาพ Before (ก่อนแก้ไข)', 'error');
      }

      const btn = $('submit-new-case-btn');
      setButtonLoading(btn, true);

      try {
        const res = await API.createCase({
          reporterName,
          department,
          location,
          category,
          foundAt,
          severity,
          detail,
          suggestion,
          beforeImageBase64: state.beforeImageBase64
        });

        // รีเซ็ตฟอร์ม
        $('new-case-form').reset();
        $('location-value').value = '';
        $('location-clear-btn').classList.add('hidden');
        $('location-caret').classList.remove('hidden');
        $('severity-value').value = '';
        $('found-datetime').value = getCurrentLocalDateTimeInput();
        beforeUploader.reset();
        document.querySelectorAll('.severity-card').forEach((el) => {
          el.classList.remove('selected');
          el.style.borderColor = '';
          el.style.backgroundColor = '';
          el.setAttribute('aria-checked', 'false');
        });

        showSuccessModal({
          icon: '🎉',
          title: 'ส่งรายงานความปลอดภัยสำเร็จ',
          subtitle: 'ระบบบันทึกข้อมูลและแจ้งเจ้าหน้าที่เรียบร้อยแล้ว กรุณาเก็บเลขที่เคสไว้สำหรับติดตามหรือปิดเคส',
          caseId: res.caseId
        });
      } catch (err) {
        showToast(err.message || 'ส่งข้อมูลไม่สำเร็จ', 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });
  }

  function setButtonLoading(btn, loading) {
    btn.disabled = loading;
    const spinner = btn.querySelector('.btn-spinner');
    const text = btn.querySelector('.btn-text');
    if (spinner) spinner.classList.toggle('hidden', !loading);
    if (text) text.style.opacity = loading ? '0.75' : '1';
  }

  // ================= CLOSE CASE FORM =================
  function initCloseCaseForm() {
    afterUploader = setupUploadZone({
      zoneId: 'after-upload-zone',
      inputId: 'after-image-input',
      placeholderId: 'after-upload-placeholder',
      previewId: 'after-upload-preview',
      previewImgId: 'after-preview-img',
      previewInfoId: 'after-preview-info',
      removeBtnId: 'after-remove-btn',
      onChange: (dataUrl) => {
        state.afterImageBase64 = dataUrl;
      }
    });

    const searchInput = $('close-search-input');
    const searchBtn = $('close-search-btn');

    async function doSearch() {
      const caseId = searchInput.value.trim().toUpperCase();
      const feedback = $('close-search-feedback');
      const preview = $('close-case-preview');
      const form = $('close-case-form');

      feedback.classList.add('hidden');
      preview.classList.add('hidden');
      form.classList.add('hidden');

      if (!caseId) {
        feedback.textContent = 'กรุณากรอกเลขที่เคสก่อนกดค้นหา';
        feedback.className = 'inline-feedback error';
        return;
      }

      searchBtn.disabled = true;
      searchBtn.textContent = 'กำลังค้นหา...';

      try {
        const c = await API.getCaseById(caseId);
        renderCloseCasePreview(c);
        preview.classList.remove('hidden');

        if (c.status === 'closed') {
          feedback.textContent = '✅ เคสนี้ดำเนินการปิดเคสเรียบร้อยแล้ว';
          feedback.className = 'inline-feedback success';
        } else {
          $('close-case-id').value = c.caseId;
          form.classList.remove('hidden');
        }
      } catch (err) {
        feedback.textContent = err.message || 'ไม่พบเลขที่เคสนี้';
        feedback.className = 'inline-feedback error';
      } finally {
        searchBtn.disabled = false;
        searchBtn.textContent = '🔍 ค้นหา';
      }
    }

    searchBtn.addEventListener('click', doSearch);
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        doSearch();
      }
    });

    $('close-case-form').addEventListener('submit', async (e) => {
      e.preventDefault();

      const caseId = $('close-case-id').value;
      const closeDetail = $('close-detail').value.trim();
      const closedBy = $('closed-by').value.trim();

      if (!closeDetail) {
        $('close-detail').focus();
        return showToast('กรุณาอธิบายวิธีแก้ไขปัญหา', 'error');
      }
      if (!closedBy) {
        $('closed-by').focus();
        return showToast('กรุณากรอกชื่อผู้ดำเนินการปิดเคส', 'error');
      }
      if (!state.afterImageBase64) {
        return showToast('กรุณาแนบรูปภาพ After (หลังแก้ไข)', 'error');
      }

      const btn = $('submit-close-case-btn');
      setButtonLoading(btn, true);

      try {
        await API.closeCase({
          caseId,
          closeDetail,
          closedBy,
          afterImageBase64: state.afterImageBase64
        });

        // รีเซ็ตฟอร์มปิดเคส
        $('close-case-form').reset();
        afterUploader.reset();
        $('close-case-form').classList.add('hidden');
        $('close-case-preview').classList.add('hidden');
        $('close-search-input').value = '';

        showSuccessModal({
          icon: '✅',
          title: 'ปิดเคสเรียบร้อยแล้ว',
          subtitle: `อัปเดตสถานะเคส ${caseId} และบันทึกรูปภาพหลังแก้ไขเรียบร้อยแล้ว`,
          caseId
        });
      } catch (err) {
        showToast(err.message || 'ไม่สามารถปิดเคสได้', 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });
  }

  function renderCloseCasePreview(c) {
    const reporterDisplay = escapeHtml(c.reporterName || '-');
    let html = `
      <div class="preview-header">
        <div class="preview-case-id">${escapeHtml(c.caseId)}</div>
        <div class="preview-badges">
          ${renderSeverityPill(c.severity)}
          ${renderStatusPill(c.status)}
        </div>
      </div>
      <div class="preview-meta-grid">
        <div class="meta-item"><span class="meta-k">สถานที่พบ</span><span class="meta-v">${escapeHtml(c.location || '-')}</span></div>
        <div class="meta-item"><span class="meta-k">วัน-เวลาที่พบ</span><span class="meta-v">${escapeHtml(formatDateTimeTH(c.foundAt))}</span></div>
        <div class="meta-item"><span class="meta-k">ประเภทความผิดปกติ</span><span class="meta-v">${escapeHtml(c.category)}</span></div>
        <div class="meta-item"><span class="meta-k">ผู้แจ้ง</span><span class="meta-v">${reporterDisplay} (${escapeHtml(c.department || '-')})</span></div>
      </div>
      <div class="preview-detail-text"><strong>รายละเอียดที่พบ:</strong>\n${escapeHtml(c.detail)}</div>
    `;

    if (c.status === 'closed') {
      html += `
        <div class="preview-detail-text" style="background:#f0fdf4;border-color:#bbf7d0;">
          <strong>การแก้ไขที่ดำเนินการ:</strong>\n${escapeHtml(c.closeDetail || '-')}
          \n<small style="color:#15803d;">ผู้ปิดเคส: ${escapeHtml(c.closedBy || '-')} · เวลา: ${escapeHtml(formatDateTimeTH(c.closedAt))}</small>
        </div>
        ${renderPhotoComparisonHtml(c)}
      `;
    } else if (c.beforeImageUrl) {
      html += `
        <div class="photo-card">
          <div class="photo-card-label">📷 รูปภาพ Before (ก่อนแก้ไข)</div>
          <div class="photo-card-body">
            <img src="${escapeHtml(c.beforeImageUrl)}" alt="Before" class="zoomable-img" data-caption="${escapeHtml(c.caseId)} — รูปก่อนแก้ไข (Before)" />
          </div>
        </div>
      `;
    }

    $('close-case-preview').innerHTML = html;
    bindZoomableImages($('close-case-preview'));
  }

  // ================= TRACK STATUS (PUBLIC) =================
  function initTrackCaseView() {
    const input = $('track-search-input');
    const btn = $('track-search-btn');

    async function doTrack(overrideId) {
      const caseId = (overrideId || input.value).trim().toUpperCase();
      if (overrideId) input.value = caseId;

      const feedback = $('track-feedback');
      const result = $('track-result');
      feedback.classList.add('hidden');
      result.classList.add('hidden');

      if (!caseId) {
        feedback.textContent = 'กรุณากรอกเลขที่เคสที่ต้องการตรวจสอบ';
        feedback.className = 'inline-feedback error';
        return;
      }

      btn.disabled = true;
      btn.textContent = 'กำลังค้นหา...';

      try {
        const c = await API.getCaseById(caseId);
        API.rememberCaseId(c.caseId);
        renderRecentTrackChips();
        renderTrackResult(c);
        result.classList.remove('hidden');
      } catch (err) {
        feedback.textContent = err.message || 'ไม่พบเลขที่เคสนี้';
        feedback.className = 'inline-feedback error';
      } finally {
        btn.disabled = false;
        btn.textContent = '🔍 ตรวจสอบ';
      }
    }

    btn.addEventListener('click', () => doTrack());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        doTrack();
      }
    });

    // เก็บไว้เรียกจาก Success Modal
    window._trackCaseById = doTrack;
    renderRecentTrackChips();
  }

  function renderRecentTrackChips() {
    const wrap = $('track-quick-chips');
    const ids = API.getRecentCaseIds();
    if (!ids.length) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    wrap.innerHTML = `<span>เคสล่าสุด / ตัวอย่าง:</span>` +
      ids.map((id) => `<button type="button" class="quick-chip" data-id="${escapeHtml(id)}">${escapeHtml(id)}</button>`).join('');

    wrap.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', () => window._trackCaseById(chip.dataset.id));
    });
  }

  function renderTrackResult(c) {
    const step1 = c.status === 'open' ? 'current' : 'done';
    const step2 = c.status === 'in_progress' ? 'current' : c.status === 'closed' ? 'done' : '';
    const step3 = c.status === 'closed' ? 'done' : '';

    const reporterDisplay = escapeHtml(c.reporterName || '-');

    const html = `
      <div class="case-preview-box">
        <div class="preview-header">
          <div class="preview-case-id">${escapeHtml(c.caseId)}</div>
          <div class="preview-badges">
            ${renderSeverityPill(c.severity)}
            ${renderStatusPill(c.status)}
          </div>
        </div>

        <div class="status-timeline">
          <div class="timeline-step ${step1}">
            <div class="timeline-dot">${step1 === 'done' ? '✓' : '1'}</div>
            <div class="timeline-label">รับเรื่องแล้ว</div>
          </div>
          <div class="timeline-step ${step2}">
            <div class="timeline-dot">${step2 === 'done' ? '✓' : '2'}</div>
            <div class="timeline-label">กำลังดำเนินการ</div>
          </div>
          <div class="timeline-step ${step3}">
            <div class="timeline-dot">${step3 === 'done' ? '✓' : '3'}</div>
            <div class="timeline-label">ปิดเคสแล้ว</div>
          </div>
        </div>

        <div class="preview-meta-grid">
          <div class="meta-item"><span class="meta-k">สถานที่พบ</span><span class="meta-v">${escapeHtml(c.location || '-')}</span></div>
          <div class="meta-item"><span class="meta-k">วัน-เวลาที่พบ</span><span class="meta-v">${escapeHtml(formatDateTimeTH(c.foundAt))}</span></div>
          <div class="meta-item"><span class="meta-k">ประเภทความผิดปกติ</span><span class="meta-v">${escapeHtml(c.category)}</span></div>
          <div class="meta-item"><span class="meta-k">ผู้แจ้ง</span><span class="meta-v">${reporterDisplay}</span></div>
        </div>

        <div class="preview-detail-text"><strong>รายละเอียดที่พบ:</strong>\n${escapeHtml(c.detail)}</div>
        ${c.suggestion ? `<div class="preview-detail-text"><strong>ข้อเสนอแนะ:</strong>\n${escapeHtml(c.suggestion)}</div>` : ''}
        ${c.officerNote ? `<div class="preview-detail-text" style="background:#eff6ff;border-color:#bfdbfe;"><strong>บันทึกจากเจ้าหน้าที่ความปลอดภัย:</strong>\n${escapeHtml(c.officerNote)}</div>` : ''}
        ${
          c.status === 'closed'
            ? `<div class="preview-detail-text" style="background:#f0fdf4;border-color:#bbf7d0;">
                <strong>ผลการแก้ไข (ปิดเคสแล้ว):</strong>\n${escapeHtml(c.closeDetail || '-')}
                \n<small style="color:#15803d;">ผู้ดำเนินการ: ${escapeHtml(c.closedBy || '-')} · ปิดเมื่อ: ${escapeHtml(formatDateTimeTH(c.closedAt))}</small>
              </div>`
            : ''
        }

        ${renderPhotoComparisonHtml(c)}
      </div>
    `;

    $('track-result').innerHTML = html;
    bindZoomableImages($('track-result'));
  }

  function renderPhotoComparisonHtml(c) {
    if (!c.beforeImageUrl && !c.afterImageUrl) return '';
    return `
      <div class="photo-compare-grid">
        <div class="photo-card">
          <div class="photo-card-label">📷 รูปภาพ Before (ก่อนแก้ไข)</div>
          <div class="photo-card-body">
            ${
              c.beforeImageUrl
                ? `<img src="${escapeHtml(c.beforeImageUrl)}" alt="Before" class="zoomable-img" data-caption="${escapeHtml(c.caseId)} — ก่อนแก้ไข (Before)" />`
                : `<span class="photo-empty">ไม่มีรูปภาพ Before</span>`
            }
          </div>
        </div>
        <div class="photo-card">
          <div class="photo-card-label">✅ รูปภาพ After (หลังแก้ไข)</div>
          <div class="photo-card-body">
            ${
              c.afterImageUrl
                ? `<img src="${escapeHtml(c.afterImageUrl)}" alt="After" class="zoomable-img" data-caption="${escapeHtml(c.caseId)} — หลังแก้ไข (After)" />`
                : `<span class="photo-empty">${c.status === 'closed' ? 'ไม่มีรูปภาพ After' : 'รอการปิดเคส'}</span>`
            }
          </div>
        </div>
      </div>
    `;
  }

  function bindZoomableImages(container) {
    container.querySelectorAll('.zoomable-img').forEach((img) => {
      img.addEventListener('click', () => {
        $('lightbox-img').src = img.src;
        $('lightbox-caption').textContent = img.dataset.caption || '';
        openModal('lightbox-modal');
      });
    });
  }

  // ================= AUTH MODAL =================
  function openAuthModal() {
    $('auth-password-input').value = '';
    $('auth-error-msg').classList.add('hidden');
    const hint = $('auth-demo-hint');
    if (!API.isLiveMode()) {
      hint.textContent = `โหมดทดสอบ — รหัสเริ่มต้น: ${CFG.DEFAULT_ADMIN_PASSWORD || 'safety2026'}`;
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
    openModal('auth-modal');
    setTimeout(() => $('auth-password-input').focus(), 60);
  }

  function initAuthModal() {
    $('auth-cancel-btn').addEventListener('click', () => closeModal('auth-modal'));

    $('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pwd = $('auth-password-input').value;
      const errEl = $('auth-error-msg');
      const submitBtn = $('auth-submit-btn');

      errEl.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = 'กำลังตรวจสอบ...';

      try {
        await API.verifyPassword(pwd);
        state.adminPassword = pwd;
        $('nav-lock-icon').textContent = '🔓';
        closeModal('auth-modal');
        switchTab('dashboard');
      } catch (err) {
        errEl.textContent = err.message || 'รหัสผ่านไม่ถูกต้อง';
        errEl.classList.remove('hidden');
        $('auth-password-input').select();
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = '🔓 เข้าดูข้อมูล';
      }
    });
  }

  // ================= DASHBOARD =================
  async function loadDashboardData() {
    if (!state.adminPassword) return;
    const refreshBtn = $('dash-refresh-btn');
    refreshBtn.disabled = true;
    refreshBtn.textContent = '🔄 กำลังโหลด...';

    try {
      state.cases = await API.getAllCases(state.adminPassword);
      $('dashboard-last-updated').textContent = `อัปเดตล่าสุด: ${formatDateTimeTH(new Date().toISOString())} · ทั้งหมด ${state.cases.length} เคส`;
      updateDashboardKPIs(state.cases);
      renderDashboardCharts(state.cases);
      applyDashboardFilters();
    } catch (err) {
      showToast(err.message || 'โหลดข้อมูล Dashboard ไม่สำเร็จ', 'error');
    } finally {
      refreshBtn.disabled = false;
      refreshBtn.textContent = '🔄 รีเฟรช';
    }
  }

  function updateDashboardKPIs(cases) {
    const total = cases.length;
    const openOnly = cases.filter((c) => c.status === 'open').length;
    const inProgress = cases.filter((c) => c.status === 'in_progress').length;
    const closed = cases.filter((c) => c.status === 'closed').length;
    const urgent = cases.filter((c) => c.severity === 'high' || c.severity === 'critical').length;
    const urgentOpen = cases.filter(
      (c) => (c.severity === 'high' || c.severity === 'critical') && c.status !== 'closed'
    ).length;
    const rate = total > 0 ? Math.round((closed / total) * 100) : 0;

    $('kpi-total').textContent = total;
    $('kpi-open').textContent = openOnly + inProgress;
    $('kpi-open-breakdown').textContent = `รอดำเนินการ ${openOnly} · กำลังทำ ${inProgress}`;
    $('kpi-closed').textContent = closed;
    $('kpi-urgent').textContent = urgent;
    $('kpi-urgent-open').textContent = `ยังเปิดอยู่ ${urgentOpen} เคส`;
    $('kpi-rate').textContent = `${rate}%`;
    $('kpi-rate-bar').style.width = `${rate}%`;
  }

  function renderDashboardCharts(cases) {
    if (typeof window.Chart === 'undefined') return;

    Object.keys(state.charts).forEach((k) => {
      if (state.charts[k]) {
        state.charts[k].destroy();
        state.charts[k] = null;
      }
    });

    const fontFamily = "'Noto Sans Thai', sans-serif";

    // 1. Severity Doughnut
    const sevCounts = CFG.SEVERITIES.map((s) => cases.filter((c) => c.severity === s.id).length);
    state.charts.severity = new Chart($('chart-severity'), {
      type: 'doughnut',
      data: {
        labels: CFG.SEVERITIES.map((s) => s.label),
        datasets: [
          {
            data: sevCounts,
            backgroundColor: CFG.SEVERITIES.map((s) => s.color),
            borderWidth: 2,
            borderColor: '#ffffff'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: { position: 'bottom', labels: { font: { family: fontFamily, size: 13 }, padding: 14 } }
        }
      }
    });

    // 2. Monthly Trend (Last 6 months)
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('th-TH', { month: 'short', year: '2-digit' });
      months.push({ key, label, opened: 0, closed: 0 });
    }

    cases.forEach((c) => {
      const refDate = c.foundAt || c.createdAt;
      if (refDate) {
        const d = new Date(refDate);
        if (!isNaN(d.getTime())) {
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const m = months.find((x) => x.key === key);
          if (m) {
            m.opened += 1;
            if (c.status === 'closed') m.closed += 1;
          }
        }
      }
    });

    state.charts.monthly = new Chart($('chart-monthly'), {
      type: 'bar',
      data: {
        labels: months.map((m) => m.label),
        datasets: [
          {
            label: 'เปิดเคสทั้งหมด',
            data: months.map((m) => m.opened),
            backgroundColor: '#163a6e',
            borderRadius: 6
          },
          {
            label: 'ปิดเคสแล้ว',
            data: months.map((m) => m.closed),
            backgroundColor: '#d4a441',
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 } }
        },
        plugins: {
          legend: { position: 'bottom', labels: { font: { family: fontFamily } } }
        }
      }
    });

    // 3. Top Categories (Horizontal Bar)
    const catMap = {};
    cases.forEach((c) => {
      const k = c.category || 'อื่นๆ';
      catMap[k] = (catMap[k] || 0) + 1;
    });
    const sortedCats = Object.entries(catMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    state.charts.category = new Chart($('chart-category'), {
      type: 'bar',
      data: {
        labels: sortedCats.map(([k]) => (k.length > 26 ? k.slice(0, 26) + '…' : k)),
        datasets: [
          {
            label: 'จำนวนเคส',
            data: sortedCats.map(([, v]) => v),
            backgroundColor: '#163a6e',
            borderRadius: 6
          }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 } },
          y: { ticks: { font: { family: fontFamily, size: 12 } } }
        },
        plugins: { legend: { display: false } }
      }
    });

    // 4. Cases by Location (Top 10 Horizontal Bar)
    const locMap = {};
    cases.forEach((c) => {
      const k = c.location || 'ไม่ระบุ';
      locMap[k] = (locMap[k] || 0) + 1;
    });
    const sortedLocs = Object.entries(locMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);

    state.charts.location = new Chart($('chart-location'), {
      type: 'bar',
      data: {
        labels: sortedLocs.map(([k]) => (k.length > 26 ? k.slice(0, 26) + '…' : k)),
        datasets: [
          {
            label: 'จำนวนเคส',
            data: sortedLocs.map(([, v]) => v),
            backgroundColor: '#d4a441',
            borderRadius: 6
          }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 } },
          y: { ticks: { font: { family: fontFamily, size: 12 } } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }

  function applyDashboardFilters() {
    const q = $('filter-search').value.trim().toLowerCase();
    const status = $('filter-status').value;
    const severity = $('filter-severity').value;
    const location = $('filter-location').value;
    const category = $('filter-category').value;
    const dateFrom = $('filter-date-from').value;
    const dateTo = $('filter-date-to').value;

    state.filteredCases = state.cases.filter((c) => {
      if (status && c.status !== status) return false;
      if (severity && c.severity !== severity) return false;
      if (location && c.location !== location) return false;
      if (category && c.category !== category) return false;

      if (q) {
        const hay = [
          c.caseId,
          c.location,
          c.category,
          c.detail,
          c.reporterName
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (dateFrom || dateTo) {
        const ref = new Date(c.foundAt || c.createdAt);
        if (!isNaN(ref.getTime())) {
          const ymd = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-${String(ref.getDate()).padStart(2, '0')}`;
          if (dateFrom && ymd < dateFrom) return false;
          if (dateTo && ymd > dateTo) return false;
        }
      }

      return true;
    });

    renderCasesTable(state.filteredCases);
  }

  function renderCasesTable(cases) {
    const tbody = $('cases-table-body');
    const empty = $('table-empty-state');
    $('filtered-count').textContent = cases.length;

    if (!cases.length) {
      tbody.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }

    empty.classList.add('hidden');
    tbody.innerHTML = cases
      .map((c) => {
        const reporter = escapeHtml(c.reporterName || '-');
        const photoIcons = `${c.beforeImageUrl ? '📷' : ''}${c.afterImageUrl ? '✅' : ''}` || '—';

        return `
          <tr>
            <td class="td-case-id">${escapeHtml(c.caseId)}</td>
            <td style="white-space:nowrap;">${escapeHtml(formatDateTimeTH(c.foundAt))}</td>
            <td><strong>${escapeHtml(c.location || '-')}</strong></td>
            <td class="td-category">${escapeHtml(c.category)}</td>
            <td>${renderSeverityPill(c.severity)}</td>
            <td>${renderStatusPill(c.status)}</td>
            <td>${reporter}</td>
            <td style="text-align:center;" title="📷 Before / ✅ After">${photoIcons}</td>
            <td class="td-actions">
              <button type="button" class="table-action-btn btn-view-case" data-id="${escapeHtml(c.caseId)}">ดู / จัดการ</button>
              <button type="button" class="table-action-btn del btn-del-case" data-id="${escapeHtml(c.caseId)}">ลบ</button>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.btn-view-case').forEach((btn) => {
      btn.addEventListener('click', () => openCaseDetailModal(btn.dataset.id));
    });
    tbody.querySelectorAll('.btn-del-case').forEach((btn) => {
      btn.addEventListener('click', () => promptDeleteCase(btn.dataset.id));
    });
  }

  // ================= OFFICER CASE DETAIL MODAL =================
  function openCaseDetailModal(caseId) {
    const c = state.cases.find((x) => x.caseId === caseId);
    if (!c) return;
    state.selectedDetailCaseId = caseId;

    $('detail-modal-title').textContent = `รายละเอียดเคส ${c.caseId}`;
    $('detail-modal-subtitle').textContent = `บันทึกเมื่อ ${formatDateTimeTH(c.createdAt)}`;

    const reporter = escapeHtml(c.reporterName || '-');

    $('detail-modal-body').innerHTML = `
      <div class="preview-header" style="margin-bottom:14px;">
        <div class="preview-badges">
          ${renderSeverityPill(c.severity)}
          ${renderStatusPill(c.status)}
        </div>
        <small style="color:#64748b;">สถานที่พบ: <strong>${escapeHtml(c.location || '-')}</strong></small>
      </div>

      <div class="preview-meta-grid">
        <div class="meta-item"><span class="meta-k">ผู้แจ้ง</span><span class="meta-v">${reporter}</span></div>
        <div class="meta-item"><span class="meta-k">แผนก</span><span class="meta-v">${escapeHtml(c.department || '-')}</span></div>
        <div class="meta-item"><span class="meta-k">ประเภทความผิดปกติ</span><span class="meta-v">${escapeHtml(c.category)}</span></div>
        <div class="meta-item"><span class="meta-k">วัน-เวลาที่พบ</span><span class="meta-v">${escapeHtml(formatDateTimeTH(c.foundAt))}</span></div>
      </div>

      <div class="preview-detail-text"><strong>รายละเอียดที่พบ:</strong>\n${escapeHtml(c.detail)}</div>
      ${c.suggestion ? `<div class="preview-detail-text"><strong>ข้อเสนอแนะจากผู้แจ้ง:</strong>\n${escapeHtml(c.suggestion)}</div>` : ''}
      ${
        c.closeDetail || c.closedBy
          ? `<div class="preview-detail-text" style="background:#f0fdf4;border-color:#bbf7d0;">
              <strong>รายละเอียดการปิดเคส:</strong>\n${escapeHtml(c.closeDetail || '-')}
              \n<small style="color:#15803d;">ผู้ปิดเคส: ${escapeHtml(c.closedBy || '-')} · ปิดเมื่อ: ${escapeHtml(formatDateTimeTH(c.closedAt))}</small>
            </div>`
          : ''
      }

      ${renderPhotoComparisonHtml(c)}

      <div class="officer-control-box">
        <h4>🛡️ ส่วนจัดการของเจ้าหน้าที่ความปลอดภัย</h4>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="officer-status-select">เปลี่ยนสถานะเคส</label>
            <select id="officer-status-select" class="form-control">
              <option value="open" ${c.status === 'open' ? 'selected' : ''}>รอดำเนินการ</option>
              <option value="in_progress" ${c.status === 'in_progress' ? 'selected' : ''}>กำลังดำเนินการ</option>
              <option value="closed" ${c.status === 'closed' ? 'selected' : ''}>ปิดเคสแล้ว</option>
            </select>
          </div>
          <div class="form-group">
            <label for="officer-severity-select">ปรับระดับความรุนแรง</label>
            <select id="officer-severity-select" class="form-control">
              ${CFG.SEVERITIES.map(
                (s) => `<option value="${s.id}" ${c.severity === s.id ? 'selected' : ''}>${escapeHtml(s.label)}</option>`
              ).join('')}
            </select>
          </div>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label for="officer-note-input">หมายเหตุ / แนวทางติดตามของ จป. (แสดงในหน้าติดตามสถานะ)</label>
          <textarea id="officer-note-input" class="form-control" rows="3" placeholder="บันทึกการตรวจสอบหรือผู้รับผิดชอบ...">${escapeHtml(c.officerNote || '')}</textarea>
        </div>
      </div>
    `;

    bindZoomableImages($('detail-modal-body'));
    openModal('case-detail-modal');
  }

  function promptDeleteCase(caseId) {
    state.pendingDeleteCaseId = caseId;
    $('confirm-delete-text').textContent = `คุณแน่ใจหรือไม่ว่าต้องการลบเคส "${caseId}"? การดำเนินการนี้ไม่สามารถย้อนกลับได้`;
    openModal('confirm-delete-modal');
  }

  // ================= EXPORT CSV (EXCEL READY) =================
  function exportCasesToCsv() {
    const rows = state.filteredCases;
    if (!rows.length) {
      return showToast('ไม่มีข้อมูลสำหรับส่งออกตามเงื่อนไขที่กรองไว้', 'error');
    }

    const headers = [
      'เลขที่เคส',
      'วันที่บันทึก',
      'วัน-เวลาที่พบ',
      'สถานที่พบ',
      'ประเภทความผิดปกติ',
      'ระดับความรุนแรง',
      'สถานะ',
      'ผู้แจ้ง',
      'แผนก',
      'รายละเอียดที่พบ',
      'ข้อเสนอแนะ',
      'รายละเอียดการแก้ไข',
      'ผู้ปิดเคส',
      'วันที่ปิดเคส',
      'หมายเหตุเจ้าหน้าที่',
      'ลิงก์รูป Before',
      'ลิงก์รูป After'
    ];

    const csvEscape = (v) => {
      const s = String(v ?? '').replace(/\r?\n/g, ' ');
      return `"${s.replace(/"/g, '""')}"`;
    };

    const lines = [headers.map(csvEscape).join(',')];
    rows.forEach((c) => {
      const sev = getSeverityObj(c.severity).label;
      const st = getStatusObj(c.status).label;
      const reporter = c.reporterName || '-';
      const beforeLink = c.beforeImageUrl && c.beforeImageUrl.startsWith('http') ? c.beforeImageUrl : c.beforeImageUrl ? '(มีรูปแนบ)' : '';
      const afterLink = c.afterImageUrl && c.afterImageUrl.startsWith('http') ? c.afterImageUrl : c.afterImageUrl ? '(มีรูปแนบ)' : '';

      lines.push(
        [
          c.caseId,
          formatDateTimeTH(c.createdAt),
          formatDateTimeTH(c.foundAt),
          c.location,
          c.category,
          sev,
          st,
          reporter,
          c.department,
          c.detail,
          c.suggestion,
          c.closeDetail,
          c.closedBy,
          formatDateTimeTH(c.closedAt),
          c.officerNote,
          beforeLink,
          afterLink
        ]
          .map(csvEscape)
          .join(',')
      );
    });

    // ใส่ UTF-8 BOM (\uFEFF) เพื่อให้เปิดใน Excel ภาษาไทยไม่เพี้ยน
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `SafetyReport_${today}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`ส่งออกไฟล์ CSV เรียบร้อย (${rows.length} รายการ)`, 'success');
  }

  // ================= DASHBOARD CONTROLS & MODALS =================
  function initDashboardControls() {
    $('dash-refresh-btn').addEventListener('click', loadDashboardData);
    $('dash-export-btn').addEventListener('click', exportCasesToCsv);

    $('dash-lock-btn').addEventListener('click', () => {
      state.adminPassword = null;
      state.cases = [];
      state.filteredCases = [];
      $('nav-lock-icon').textContent = '🔒';
      showToast('ออกจากระบบ Dashboard แล้ว');
      switchTab('new-case');
    });

    $('dash-settings-btn').addEventListener('click', () => {
      $('change-password-form').reset();
      if (API.isLiveMode()) {
        $('settings-connection-info').innerHTML = `เชื่อมต่อกับ Google Apps Script แล้ว:<br><code>${escapeHtml(CFG.APPS_SCRIPT_URL)}</code>`;
        $('demo-tools-box').classList.add('hidden');
      } else {
        $('settings-connection-info').textContent = 'ยังไม่ได้เชื่อมต่อ Google Apps Script (กำลังทำงานในโหมดทดสอบ LocalStorage)';
        $('demo-tools-box').classList.remove('hidden');
      }
      openModal('settings-modal');
    });

    // Filters
    [
      'filter-search',
      'filter-status',
      'filter-severity',
      'filter-location',
      'filter-category',
      'filter-date-from',
      'filter-date-to'
    ].forEach((id) => {
      const el = $(id);
      el.addEventListener(el.tagName === 'INPUT' && el.type === 'text' ? 'input' : 'change', applyDashboardFilters);
    });

    $('filter-reset-btn').addEventListener('click', () => {
      $('filter-search').value = '';
      $('filter-status').value = '';
      $('filter-severity').value = '';
      $('filter-location').value = '';
      $('filter-category').value = '';
      $('filter-date-from').value = '';
      $('filter-date-to').value = '';
      applyDashboardFilters();
    });

    // Save officer edits
    $('detail-save-btn').addEventListener('click', async () => {
      const caseId = state.selectedDetailCaseId;
      if (!caseId || !state.adminPassword) return;

      const btn = $('detail-save-btn');
      btn.disabled = true;
      btn.textContent = 'กำลังบันทึก...';

      try {
        await API.updateCase(state.adminPassword, caseId, {
          status: $('officer-status-select').value,
          severity: $('officer-severity-select').value,
          officerNote: $('officer-note-input').value.trim()
        });
        closeModal('case-detail-modal');
        showToast(`บันทึกการเปลี่ยนแปลงเคส ${caseId} เรียบร้อย`, 'success');
        await loadDashboardData();
      } catch (err) {
        showToast(err.message || 'บันทึกไม่สำเร็จ', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '💾 บันทึกการแก้ไข';
      }
    });

    $('detail-delete-btn').addEventListener('click', () => {
      if (state.selectedDetailCaseId) promptDeleteCase(state.selectedDetailCaseId);
    });

    $('detail-print-btn').addEventListener('click', () => window.print());

    // Confirm delete
    $('confirm-delete-yes-btn').addEventListener('click', async () => {
      const caseId = state.pendingDeleteCaseId;
      if (!caseId || !state.adminPassword) return;

      const btn = $('confirm-delete-yes-btn');
      btn.disabled = true;
      btn.textContent = 'กำลังลบ...';

      try {
        await API.deleteCase(state.adminPassword, caseId);
        closeModal('confirm-delete-modal');
        closeModal('case-detail-modal');
        showToast(`ลบเคส ${caseId} เรียบร้อยแล้ว`, 'success');
        await loadDashboardData();
      } catch (err) {
        showToast(err.message || 'ลบเคสไม่สำเร็จ', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'ยืนยันลบเคส';
        state.pendingDeleteCaseId = null;
      }
    });

    // Change Password
    $('change-password-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const oldPwd = $('old-password').value;
      const newPwd = $('new-password').value;
      const confirmPwd = $('confirm-password').value;

      if (newPwd !== confirmPwd) {
        return showToast('รหัสผ่านใหม่และการยืนยันไม่ตรงกัน', 'error');
      }

      try {
        await API.changePassword(oldPwd, newPwd);
        state.adminPassword = newPwd;
        $('change-password-form').reset();
        showToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว', 'success');
      } catch (err) {
        showToast(err.message || 'เปลี่ยนรหัสผ่านไม่สำเร็จ', 'error');
      }
    });

    // Reset Demo Data
    $('reset-demo-data-btn').addEventListener('click', async () => {
      API.resetDemoData();
      closeModal('settings-modal');
      showToast('รีเซ็ตข้อมูลตัวอย่างเรียบร้อยแล้ว', 'success');
      await loadDashboardData();
    });
  }

  // ================= SUCCESS MODAL & GLOBAL MODAL CLOSE =================
  function showSuccessModal({ icon, title, subtitle, caseId }) {
    state.lastSuccessCaseId = caseId || null;
    $('success-modal-icon').textContent = icon || '✅';
    $('success-modal-title').textContent = title;
    $('success-modal-subtitle').textContent = subtitle;

    if (caseId) {
      $('success-case-id').textContent = caseId;
      $('success-case-id-box').classList.remove('hidden');
      $('success-track-btn').classList.remove('hidden');
    } else {
      $('success-case-id-box').classList.add('hidden');
      $('success-track-btn').classList.add('hidden');
    }
    openModal('success-modal');
  }

  function initGlobalModals() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.add('hidden');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay:not(.hidden)').forEach((m) => m.classList.add('hidden'));
      }
    });

    $('success-close-btn').addEventListener('click', () => closeModal('success-modal'));

    $('copy-case-id-btn').addEventListener('click', async () => {
      if (!state.lastSuccessCaseId) return;
      try {
        await navigator.clipboard.writeText(state.lastSuccessCaseId);
        showToast(`คัดลอกเลขที่เคส ${state.lastSuccessCaseId} แล้ว`, 'success');
      } catch (_) {
        showToast(`เลขที่เคส: ${state.lastSuccessCaseId}`, 'success');
      }
    });

    $('success-track-btn').addEventListener('click', () => {
      const id = state.lastSuccessCaseId;
      closeModal('success-modal');
      if (id) {
        switchTab('track-case');
        window._trackCaseById(id);
      }
    });
  }

  // ================= BOOTSTRAP =================
  document.addEventListener('DOMContentLoaded', () => {
    initHeaderAndMode();
    populateDropdowns();
    initSeverityCards();
    initLocationAutocomplete();
    initNavigation();
    initNewCaseForm();
    initCloseCaseForm();
    initTrackCaseView();
    initAuthModal();
    initDashboardControls();
    initGlobalModals();
  });
})();
