/**
 * ============================================================================
 * Safety Report - Data & API Layer (Google Apps Script + Local Demo Fallback)
 * ============================================================================
 */

window.SafetyAPI = (function () {
  const STORAGE_CASES_KEY = 'safety_report_demo_cases_v6';
  const STORAGE_PASS_KEY = 'safety_report_demo_password_v1';
  const STORAGE_RECENT_IDS_KEY = 'safety_report_recent_ids_v6';

  function getConfig() {
    return window.SAFETY_CONFIG || {};
  }

  function isLiveMode() {
    const url = (getConfig().APPS_SCRIPT_URL || '').trim();
    return url.length > 0 && /^https?:\/\//i.test(url);
  }

  // ================= LIVE MODE (GOOGLE APPS SCRIPT) =================

  async function callAppsScript(action, payload = {}) {
    const url = getConfig().APPS_SCRIPT_URL.trim();
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      // ใช้ text/plain เพื่อเลี่ยง CORS Preflight (OPTIONS) ของ Google Apps Script
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...payload })
    });

    if (!res.ok) {
      throw new Error(`เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ (HTTP ${res.status})`);
    }

    const data = await res.json();
    if (!data.ok) {
      throw new Error(data.error || 'เกิดข้อผิดพลาดในการดำเนินการ');
    }
    return data;
  }

  // ================= DEMO MODE (LOCALSTORAGE) =================

  function createSampleCases() {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const pyy = String(prevDate.getFullYear()).slice(-2);
    const pmm = String(prevDate.getMonth() + 1).padStart(2, '0');

    const pad = (n) => String(n).padStart(2, '0');
    const fmtDT = (d) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    const d1 = new Date(now.getTime() - 1000 * 60 * 60 * 5);
    const d2 = new Date(now.getTime() - 1000 * 60 * 60 * 28);
    const d3 = new Date(now.getTime() - 1000 * 60 * 60 * 72);
    const d4 = new Date(now.getFullYear(), now.getMonth() - 1, 12, 14, 15);
    const d5 = new Date(now.getFullYear(), now.getMonth() - 1, 22, 9, 40);

    // SVG data URLs สำหรับภาพตัวอย่าง Before / After ในโหมดทดสอบ
    const makeSampleImg = (bg, accent, label, sub) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
        <rect width="600" height="400" fill="${bg}"/>
        <rect x="28" y="28" width="544" height="344" rx="18" fill="none" stroke="${accent}" stroke-width="4" stroke-dasharray="10 8"/>
        <text x="300" y="185" font-family="sans-serif" font-size="30" font-weight="bold" fill="${accent}" text-anchor="middle">${label}</text>
        <text x="300" y="228" font-family="sans-serif" font-size="18" fill="#475569" text-anchor="middle">${sub}</text>
      </svg>`;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    };

    const prefix = (getConfig().CASE_ID_PREFIX || 'SHE').toUpperCase();

    return [
      {
        caseId: `${prefix}${yy}${mm}001`,
        createdAt: d1.toISOString(),
        foundAt: fmtDT(d1),
        reporterName: 'สมชาย ใจดี',
        department: 'บัญชี',
        location: 'ออฟฟิศบัญชี ชั้น2',
        category: 'ระบบไฟฟ้า / เครื่องจักร / อุปกรณ์ชำรุด',
        severity: 'high',
        detail: 'ปลั๊กพ่วงบริเวณโต๊ะทำงานออฟฟิศบัญชีมีรอยไหม้และสายไฟเริ่มเปลือย เสี่ยงต่อการเกิดไฟฟ้าลัดวงจร',
        suggestion: 'ควรเปลี่ยนปลั๊กพ่วงที่ได้มาตรฐาน มอก. และตรวจเช็คจุดจ่ายไฟรอบห้อง',
        beforeImageUrl: makeSampleImg('#fff7ed', '#ea580c', 'ตัวอย่างภาพ BEFORE', 'ปลั๊กไฟชำรุด (ข้อมูลจำลอง)'),
        status: 'open',
        closeDetail: '',
        closedBy: '',
        closedAt: '',
        afterImageUrl: '',
        officerNote: 'แจ้งทีมช่างอาคารเข้าตรวจสอบด่วนภายในวันนี้'
      },
      {
        caseId: `${prefix}${yy}${mm}002`,
        createdAt: d2.toISOString(),
        foundAt: fmtDT(d2),
        reporterName: 'สุภาพร วงศ์ทอง',
        department: 'อาหารและเครื่องดื่ม',
        location: 'ห้องครัว และพื้นที่โดยรอบ',
        category: 'พื้นที่ลื่น / สะดุด / สิ่งกีดขวางทางเดิน',
        severity: 'medium',
        detail: 'มีน้ำรั่วซึมจากท่อน้ำทิ้งบริเวณทางเดินหน้าห้องครัว ทำให้พื้นลื่นเสี่ยงต่อการหกล้ม',
        suggestion: 'วางป้ายเตือนพื้นลื่นและซ่อมท่อน้ำทิ้ง',
        beforeImageUrl: makeSampleImg('#fefce8', '#ca8a04', 'ตัวอย่างภาพ BEFORE', 'พื้นมีน้ำขัง (ข้อมูลจำลอง)'),
        status: 'in_progress',
        closeDetail: '',
        closedBy: '',
        closedAt: '',
        afterImageUrl: '',
        officerNote: 'วางป้ายเตือนแล้ว รอทีมช่างเปลี่ยนท่อน้ำทิ้งพรุ่งนี้เช้า'
      },
      {
        caseId: `${prefix}${yy}${mm}003`,
        createdAt: d3.toISOString(),
        foundAt: fmtDT(d3),
        reporterName: 'วิชัย รักปลอดภัย',
        department: 'จัดซื้อ-สโตร์',
        location: 'สโตร์',
        category: 'อัคคีภัย / ระบบป้องกันและระงับอัคคีภัย',
        severity: 'high',
        detail: 'มีลังสินค้าวางกีดขวางหน้าตู้สายฉีดน้ำดับเพลิงและถังดับเพลิงภายในสโตร์',
        suggestion: 'ตีเส้นห้ามวางสิ่งของหน้าอุปกรณ์ดับเพลิงให้ชัดเจน',
        beforeImageUrl: makeSampleImg('#fef2f2', '#dc2626', 'ตัวอย่างภาพ BEFORE', 'สิ่งของกีดขวางถังดับเพลิง'),
        status: 'closed',
        closeDetail: 'เคลื่อนย้ายลังสินค้าออกทั้งหมด ตรวจสอบความพร้อมถังดับเพลิง และทาสีเส้นเหลือง-ดำห้ามวางของกีดขวางเรียบร้อยแล้ว',
        closedBy: 'หัวหน้าสโตร์',
        closedAt: new Date(d3.getTime() + 1000 * 60 * 60 * 6).toISOString(),
        afterImageUrl: makeSampleImg('#f0fdf4', '#16a34a', 'ตัวอย่างภาพ AFTER', 'เคลียร์พื้นที่และตีเส้นเรียบร้อย'),
        officerNote: 'ตรวจรับการแก้ไขแล้ว พื้นที่ปลอดภัย'
      },
      {
        caseId: `${prefix}${pyy}${pmm}001`,
        createdAt: d4.toISOString(),
        foundAt: fmtDT(d4),
        reporterName: 'นภา สุขสันต์',
        department: 'Housekeeping',
        location: 'อาคารตึก 2',
        category: 'ความสะอาดและความเป็นระเบียบ (5ส.)',
        severity: 'low',
        detail: 'ป้ายบอกทางหนีไฟบริเวณบันไดด้านหลังอาคารตึก 2 ซีดจาง มองเห็นไม่ชัดในที่แสงน้อย',
        suggestion: 'เปลี่ยนเป็นป้ายเรืองแสงใหม่',
        beforeImageUrl: '',
        status: 'closed',
        closeDetail: 'ติดตั้งป้ายทางหนีไฟแบบเรืองแสงชุดใหม่ครบทุกชั้นแล้ว',
        closedBy: 'ฝ่ายอาคารสถานที่',
        closedAt: new Date(d4.getTime() + 1000 * 60 * 60 * 48).toISOString(),
        afterImageUrl: makeSampleImg('#f0fdf4', '#16a34a', 'ตัวอย่างภาพ AFTER', 'เปลี่ยนป้ายทางหนีไฟใหม่'),
        officerNote: ''
      },
      {
        caseId: `${prefix}${pyy}${pmm}002`,
        createdAt: d5.toISOString(),
        foundAt: fmtDT(d5),
        reporterName: 'ธนากร มั่นคง',
        department: 'วิศวกรรมและช่าง',
        location: 'ห้องช่าง และพื้นที่โดยรอบ',
        category: 'การทำงานบนที่สูง / ชั้นวางสินค้า',
        severity: 'high',
        detail: 'บันไดอลูมิเนียมแบบพับ ยางกันลื่นที่ขาบันไดหลุดหาย 1 ข้าง เสี่ยงลื่นไถลขณะปีนใช้งาน',
        suggestion: 'ติดป้ายห้ามใช้งานและเปลี่ยนยางกันลื่นหรือจัดซื้อบันไดใหม่',
        beforeImageUrl: makeSampleImg('#fff7ed', '#ea580c', 'ตัวอย่างภาพ BEFORE', 'ขาบันไดชำรุด'),
        status: 'closed',
        closeDetail: 'เปลี่ยนชุดยางรองขาบันไดใหม่ครบ 4 ขา และทดสอบความมั่นคงเรียบร้อย',
        closedBy: 'ทีมซ่อมบำรุง',
        closedAt: new Date(d5.getTime() + 1000 * 60 * 60 * 18).toISOString(),
        afterImageUrl: makeSampleImg('#f0fdf4', '#16a34a', 'ตัวอย่างภาพ AFTER', 'ซ่อมแซมและทดสอบผ่าน'),
        officerNote: ''
      }
    ];
  }

  function loadDemoCases() {
    try {
      const raw = localStorage.getItem(STORAGE_CASES_KEY);
      if (!raw) {
        const samples = createSampleCases();
        localStorage.setItem(STORAGE_CASES_KEY, JSON.stringify(samples));
        return samples;
      }
      return JSON.parse(raw);
    } catch (e) {
      return createSampleCases();
    }
  }

  function saveDemoCases(cases) {
    localStorage.setItem(STORAGE_CASES_KEY, JSON.stringify(cases));
  }

  function getDemoPassword() {
    return localStorage.getItem(STORAGE_PASS_KEY) || getConfig().DEFAULT_ADMIN_PASSWORD || 'safety2026';
  }

  function generateCaseId(cases) {
    const cleanCode = (getConfig().CASE_ID_PREFIX || 'SHE').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SHE';
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const prefix = `${cleanCode}${yy}${mm}`;

    let maxSeq = 0;
    for (const c of cases) {
      if (c.caseId && c.caseId.startsWith(prefix)) {
        const num = parseInt(c.caseId.slice(prefix.length), 10);
        if (!isNaN(num) && num > maxSeq) maxSeq = num;
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }

  // บันทึกเลขเคสล่าสุดที่ผู้ใช้เปิด/ค้นหาในเครื่องนี้ไว้เป็นปุ่มลัดหน้าติดตามสถานะ
  function rememberCaseId(caseId) {
    try {
      const list = getRecentCaseIds().filter((id) => id !== caseId);
      list.unshift(caseId);
      localStorage.setItem(STORAGE_RECENT_IDS_KEY, JSON.stringify(list.slice(0, 5)));
    } catch (_) {}
  }

  function getRecentCaseIds() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE_RECENT_IDS_KEY) || '[]');
      if (list.length > 0) return list;
      if (!isLiveMode()) {
        return loadDemoCases().slice(0, 3).map((c) => c.caseId);
      }
      return [];
    } catch (_) {
      return [];
    }
  }

  // ================= PUBLIC API METHODS =================

  return {
    isLiveMode,
    rememberCaseId,
    getRecentCaseIds,

    resetDemoData() {
      const samples = createSampleCases();
      saveDemoCases(samples);
      return samples;
    },

    async createCase(casePayload) {
      if (isLiveMode()) {
        const res = await callAppsScript('createCase', { data: casePayload });
        rememberCaseId(res.caseId);
        return res;
      }

      // Demo Mode
      const cases = loadDemoCases();
      const caseId = generateCaseId(cases);
      const newCase = {
        caseId,
        createdAt: new Date().toISOString(),
        foundAt: casePayload.foundAt,
        reporterName: (casePayload.reporterName || '').trim(),
        department: casePayload.department,
        location: casePayload.location,
        category: casePayload.category,
        severity: casePayload.severity,
        detail: casePayload.detail,
        suggestion: casePayload.suggestion || '',
        beforeImageUrl: casePayload.beforeImageBase64 || '',
        status: 'open',
        closeDetail: '',
        closedBy: '',
        closedAt: '',
        afterImageUrl: '',
        officerNote: ''
      };
      cases.unshift(newCase);
      saveDemoCases(cases);
      rememberCaseId(caseId);
      return { ok: true, caseId, data: newCase };
    },

    async getCaseById(caseId) {
      const cleanId = (caseId || '').trim().toUpperCase();
      if (!cleanId) throw new Error('กรุณากรอกเลขที่เคส');

      if (isLiveMode()) {
        const res = await callAppsScript('getCase', { caseId: cleanId });
        return res.data;
      }

      const cases = loadDemoCases();
      const found = cases.find((c) => c.caseId.toUpperCase() === cleanId);
      if (!found) throw new Error(`ไม่พบเลขที่เคส "${cleanId}" ในระบบ`);
      return found;
    },

    async closeCase(closePayload) {
      const cleanId = (closePayload.caseId || '').trim().toUpperCase();
      if (isLiveMode()) {
        return await callAppsScript('closeCase', { data: { ...closePayload, caseId: cleanId } });
      }

      const cases = loadDemoCases();
      const idx = cases.findIndex((c) => c.caseId.toUpperCase() === cleanId);
      if (idx === -1) throw new Error(`ไม่พบเลขที่เคส "${cleanId}"`);
      if (cases[idx].status === 'closed') throw new Error('เคสนี้ถูกปิดไปเรียบร้อยแล้ว');

      cases[idx] = {
        ...cases[idx],
        status: 'closed',
        closeDetail: closePayload.closeDetail,
        closedBy: closePayload.closedBy,
        closedAt: new Date().toISOString(),
        afterImageUrl: closePayload.afterImageBase64 || ''
      };
      saveDemoCases(cases);
      return { ok: true, data: cases[idx] };
    },

    async verifyPassword(password) {
      if (isLiveMode()) {
        await callAppsScript('verifyPassword', { password });
        return true;
      }

      if (password !== getDemoPassword()) {
        throw new Error('รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่');
      }
      return true;
    },

    async getAllCases(password) {
      if (isLiveMode()) {
        const res = await callAppsScript('getCases', { password });
        return res.data || [];
      }

      if (password !== getDemoPassword()) {
        throw new Error('ไม่มีสิทธิ์เข้าถึงข้อมูล');
      }
      return loadDemoCases();
    },

    async updateCase(password, caseId, updates) {
      if (isLiveMode()) {
        const res = await callAppsScript('updateCase', { password, caseId, updates });
        return res.data;
      }

      if (password !== getDemoPassword()) throw new Error('รหัสผ่านไม่ถูกต้อง');
      const cases = loadDemoCases();
      const idx = cases.findIndex((c) => c.caseId === caseId);
      if (idx === -1) throw new Error('ไม่พบเคสที่ต้องการแก้ไข');

      const updated = { ...cases[idx], ...updates };
      if (updates.status === 'closed' && !updated.closedAt) {
        updated.closedAt = new Date().toISOString();
      }
      cases[idx] = updated;
      saveDemoCases(cases);
      return updated;
    },

    async deleteCase(password, caseId) {
      if (isLiveMode()) {
        await callAppsScript('deleteCase', { password, caseId });
        return true;
      }

      if (password !== getDemoPassword()) throw new Error('รหัสผ่านไม่ถูกต้อง');
      const cases = loadDemoCases();
      const next = cases.filter((c) => c.caseId !== caseId);
      saveDemoCases(next);
      return true;
    },

    async changePassword(oldPassword, newPassword) {
      if (!newPassword || newPassword.length < 4) {
        throw new Error('รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร');
      }

      if (isLiveMode()) {
        await callAppsScript('changePassword', { oldPassword, newPassword });
        return true;
      }

      if (oldPassword !== getDemoPassword()) {
        throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
      }
      localStorage.setItem(STORAGE_PASS_KEY, newPassword);
      return true;
    }
  };
})();
