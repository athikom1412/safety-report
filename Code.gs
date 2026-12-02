/**
 * ============================================================================
 * Safety Report - Google Apps Script Backend (Google Sheets + Google Drive)
 * ============================================================================
 * วิธีติดตั้งแบบย่อ:
 * 1. สร้าง Google Sheet ใหม่ -> เมนู ส่วนขยาย (Extensions) > Apps Script
 * 2. วางโค้ดไฟล์นี้ทั้งหมดลงใน Code.gs แล้วกดบันทึก
 * 3. เลือกฟังก์ชัน "setupDatabase" ด้านบนแล้วกด "เรียกใช้ (Run)" 1 ครั้ง (กดยืนยันสิทธิ์)
 *    ระบบจะสร้างชีต Cases, Settings และโฟลเดอร์เก็บรูป SafetyReport_Photos ใน Google Drive อัตโนมัติ
 * 4. กด "ทำให้ใช้งานได้ (Deploy)" > "การทำให้ใช้งานได้ใหม่ (New deployment)"
 *    - ประเภท: เว็บแอป (Web app)
 *    - ดำเนินการในฐานะ: ฉัน (Me)
 *    - ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน (Anyone)
 * 5. คัดลอก URL เว็บแอปไปใส่ในไฟล์ js/config.js ตรง APPS_SCRIPT_URL
 */

const SHEET_CASES = 'Cases';
const SHEET_SETTINGS = 'Settings';
const DRIVE_FOLDER_NAME = 'SafetyReport_Photos';
const CASE_ID_PREFIX = 'SHE';
const DEFAULT_PASSWORD = 'safety2026';

const CASE_HEADERS = [
  'caseId',
  'createdAt',
  'foundAt',
  'reporterName',
  'department',
  'location',
  'category',
  'severity',
  'detail',
  'suggestion',
  'beforeImageUrl',
  'status',
  'closeDetail',
  'closedBy',
  'closedAt',
  'afterImageUrl',
  'officerNote'
];

/**
 * เรียกใช้ฟังก์ชันนี้ 1 ครั้งเพื่อสร้างตารางและโฟลเดอร์เก็บรูปอัตโนมัติ
 */
function setupDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. สร้างชีต Cases
  let casesSheet = ss.getSheetByName(SHEET_CASES);
  if (!casesSheet) {
    casesSheet = ss.insertSheet(SHEET_CASES);
  }
  if (casesSheet.getLastRow() === 0) {
    casesSheet.appendRow(CASE_HEADERS);
    const headerRange = casesSheet.getRange(1, 1, 1, CASE_HEADERS.length);
    headerRange.setBackground('#0f2b54');
    headerRange.setFontColor('#f2d590');
    headerRange.setFontWeight('bold');
    casesSheet.setFrozenRows(1);
    casesSheet.autoResizeColumns(1, CASE_HEADERS.length);
  }

  // 2. สร้างชีต Settings
  let settingsSheet = ss.getSheetByName(SHEET_SETTINGS);
  if (!settingsSheet) {
    settingsSheet = ss.insertSheet(SHEET_SETTINGS);
  }
  if (settingsSheet.getLastRow() === 0) {
    settingsSheet.appendRow(['key', 'value']);
    settingsSheet.getRange(1, 1, 1, 2).setBackground('#1b4d89').setFontColor('#ffffff').setFontWeight('bold');
    settingsSheet.setFrozenRows(1);
  }

  // ตั้งค่ารหัสผ่านเริ่มต้น (เก็บเป็น SHA-256 Hash)
  if (!getSetting_(settingsSheet, 'ADMIN_PASSWORD_HASH')) {
    setSetting_(settingsSheet, 'ADMIN_PASSWORD_HASH', sha256_(DEFAULT_PASSWORD));
  }

  // 3. สร้างโฟลเดอร์เก็บรูปใน Google Drive
  let folderId = getSetting_(settingsSheet, 'DRIVE_FOLDER_ID');
  if (!folderId) {
    const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);
    folderId = folder.getId();
    setSetting_(settingsSheet, 'DRIVE_FOLDER_ID', folderId);
  }

  Logger.log('✅ ติดตั้งฐานข้อมูล Safety Report สำเร็จ! Drive Folder ID: ' + folderId);
}

/**
 * รองรับ GET เพื่อทดสอบสถานะ Web App
 */
function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'Safety Report API',
    status: 'ready',
    timestamp: new Date().toISOString()
  });
}

/**
 * จุดรับคำขอหลักทั้งหมด (POST JSON)
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = body.action;

    switch (action) {
      case 'ping':
        return jsonResponse_({ ok: true, message: 'pong' });
      case 'createCase':
        return jsonResponse_(handleCreateCase_(body.data || {}));
      case 'getCase':
        return jsonResponse_(handleGetCase_(body.caseId));
      case 'closeCase':
        return jsonResponse_(handleCloseCase_(body.data || {}));
      case 'verifyPassword':
        assertAdmin_(body.password);
        return jsonResponse_({ ok: true });
      case 'getCases':
        assertAdmin_(body.password);
        return jsonResponse_(handleGetAllCases_());
      case 'updateCase':
        assertAdmin_(body.password);
        return jsonResponse_(handleUpdateCase_(body.caseId, body.updates || {}));
      case 'deleteCase':
        assertAdmin_(body.password);
        return jsonResponse_(handleDeleteCase_(body.caseId));
      case 'changePassword':
        return jsonResponse_(handleChangePassword_(body.oldPassword, body.newPassword));
      default:
        return jsonResponse_({ ok: false, error: 'ไม่รู้จักคำสั่ง: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

// ================= HANDLERS =================

function handleCreateCase_(data) {
  if (!data.reporterName || !data.location || !data.category || !data.severity || !data.detail) {
    throw new Error('กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน');
  }
  if (!data.beforeImageBase64) {
    throw new Error('กรุณาแนบรูปภาพ Before');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const sheet = getCasesSheet_();
    const caseId = generateNextCaseId_(sheet);
    const createdAt = new Date().toISOString();

    let beforeImageUrl = '';
    if (data.beforeImageBase64) {
      beforeImageUrl = saveImageToDrive_(data.beforeImageBase64, caseId + '_before');
    }

    const record = {
      caseId: caseId,
      createdAt: createdAt,
      foundAt: data.foundAt || '',
      reporterName: String(data.reporterName || '').trim(),
      department: data.department || '',
      location: data.location || '',
      category: data.category || '',
      severity: data.severity || 'low',
      detail: data.detail || '',
      suggestion: data.suggestion || '',
      beforeImageUrl: beforeImageUrl,
      status: 'open',
      closeDetail: '',
      closedBy: '',
      closedAt: '',
      afterImageUrl: '',
      officerNote: ''
    };

    const row = CASE_HEADERS.map(function (h) { return record[h]; });
    sheet.appendRow(row);

    return { ok: true, caseId: caseId, data: record };
  } finally {
    lock.releaseLock();
  }
}

function handleGetCase_(caseId) {
  const cleanId = String(caseId || '').trim().toUpperCase();
  if (!cleanId) throw new Error('กรุณากรอกเลขที่เคส');

  const sheet = getCasesSheet_();
  const found = findRowByCaseId_(sheet, cleanId);
  if (!found) throw new Error('ไม่พบเลขที่เคส "' + cleanId + '" ในระบบ');

  return { ok: true, data: found.record };
}

function handleCloseCase_(data) {
  const cleanId = String(data.caseId || '').trim().toUpperCase();
  if (!cleanId) throw new Error('กรุณาระบุเลขที่เคส');
  if (!data.closeDetail || !data.closedBy) {
    throw new Error('กรุณากรอกรายละเอียดการแก้ไขและชื่อผู้ดำเนินการ');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const sheet = getCasesSheet_();
    const found = findRowByCaseId_(sheet, cleanId);
    if (!found) throw new Error('ไม่พบเลขที่เคส "' + cleanId + '"');
    if (found.record.status === 'closed') {
      throw new Error('เคสนี้ถูกปิดไปเรียบร้อยแล้ว');
    }

    let afterImageUrl = '';
    if (data.afterImageBase64) {
      afterImageUrl = saveImageToDrive_(data.afterImageBase64, cleanId + '_after');
    }

    const updated = Object.assign({}, found.record, {
      status: 'closed',
      closeDetail: data.closeDetail,
      closedBy: data.closedBy,
      closedAt: new Date().toISOString(),
      afterImageUrl: afterImageUrl
    });

    const rowValues = CASE_HEADERS.map(function (h) { return updated[h]; });
    sheet.getRange(found.rowIndex, 1, 1, CASE_HEADERS.length).setValues([rowValues]);

    return { ok: true, data: updated };
  } finally {
    lock.releaseLock();
  }
}

function handleGetAllCases_() {
  const sheet = getCasesSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return { ok: true, data: [] };

  const values = sheet.getRange(2, 1, lastRow - 1, CASE_HEADERS.length).getValues();
  const cases = values
    .filter(function (r) { return String(r[0] || '').trim() !== ''; })
    .map(rowToRecord_)
    .reverse(); // ใหม่สุดอยู่บน

  return { ok: true, data: cases };
}

function handleUpdateCase_(caseId, updates) {
  const cleanId = String(caseId || '').trim().toUpperCase();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const sheet = getCasesSheet_();
    const found = findRowByCaseId_(sheet, cleanId);
    if (!found) throw new Error('ไม่พบเคสที่ต้องการแก้ไข');

    const allowed = ['status', 'officerNote', 'severity', 'closeDetail', 'closedBy'];
    const updated = Object.assign({}, found.record);
    allowed.forEach(function (field) {
      if (updates[field] !== undefined) {
        updated[field] = updates[field];
      }
    });

    if (updates.status === 'closed' && !updated.closedAt) {
      updated.closedAt = new Date().toISOString();
    }

    const rowValues = CASE_HEADERS.map(function (h) { return updated[h]; });
    sheet.getRange(found.rowIndex, 1, 1, CASE_HEADERS.length).setValues([rowValues]);

    return { ok: true, data: updated };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteCase_(caseId) {
  const cleanId = String(caseId || '').trim().toUpperCase();
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const sheet = getCasesSheet_();
    const found = findRowByCaseId_(sheet, cleanId);
    if (!found) throw new Error('ไม่พบเคสที่ต้องการลบ');

    sheet.deleteRow(found.rowIndex);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function handleChangePassword_(oldPassword, newPassword) {
  assertAdmin_(oldPassword);
  if (!newPassword || String(newPassword).length < 4) {
    throw new Error('รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร');
  }
  const settingsSheet = getSettingsSheet_();
  setSetting_(settingsSheet, 'ADMIN_PASSWORD_HASH', sha256_(String(newPassword)));
  return { ok: true };
}

// ================= HELPERS =================

function getCasesSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_CASES);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(SHEET_CASES);
  }
  return sheet;
}

function getSettingsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_SETTINGS);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(SHEET_SETTINGS);
  }
  return sheet;
}

function getSetting_(sheet, key) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return '';
  const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][0]) === key) return String(data[i][1] || '');
  }
  return '';
}

function setSetting_(sheet, key, value) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const data = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < data.length; i++) {
      if (String(data[i][0]) === key) {
        sheet.getRange(i + 2, 2).setValue(value);
        return;
      }
    }
  }
  sheet.appendRow([key, value]);
}

function assertAdmin_(password) {
  const settingsSheet = getSettingsSheet_();
  const storedHash = getSetting_(settingsSheet, 'ADMIN_PASSWORD_HASH') || sha256_(DEFAULT_PASSWORD);
  if (sha256_(String(password || '')) !== storedHash) {
    throw new Error('รหัสผ่านเจ้าหน้าที่ความปลอดภัยไม่ถูกต้อง');
  }
}

function generateNextCaseId_(sheet) {
  const cleanCode = String(CASE_ID_PREFIX || 'SHE').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SHE';
  const now = new Date();
  const yy = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yy');
  const mm = Utilities.formatDate(now, Session.getScriptTimeZone(), 'MM');
  const prefix = cleanCode + yy + mm;

  const lastRow = sheet.getLastRow();
  let maxSeq = 0;
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      const id = String(ids[i][0] || '');
      if (id.indexOf(prefix) === 0) {
        const seq = parseInt(id.slice(prefix.length), 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
      }
    }
  }
  const nextNum = String(maxSeq + 1);
  const padded = ('000' + nextNum).slice(-3);
  return prefix + padded;
}

function findRowByCaseId_(sheet, caseId) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return null;
  const values = sheet.getRange(2, 1, lastRow - 1, CASE_HEADERS.length).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0] || '').trim().toUpperCase() === caseId) {
      return {
        rowIndex: i + 2,
        record: rowToRecord_(values[i])
      };
    }
  }
  return null;
}

function rowToRecord_(row) {
  const obj = {};
  CASE_HEADERS.forEach(function (h, idx) {
    let val = row[idx];
    if (val instanceof Date) {
      val = val.toISOString();
    }
    obj[h] = val;
  });
  return obj;
}

function saveImageToDrive_(base64DataUrl, fileBaseName) {
  const match = String(base64DataUrl).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return '';

  const mimeType = match[1];
  const base64Body = match[2];
  const ext = mimeType.indexOf('png') !== -1 ? 'png' : 'jpg';
  const bytes = Utilities.base64Decode(base64Body);
  const blob = Utilities.newBlob(bytes, mimeType, fileBaseName + '.' + ext);

  const settingsSheet = getSettingsSheet_();
  let folderId = getSetting_(settingsSheet, 'DRIVE_FOLDER_ID');
  let folder;
  if (folderId) {
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (e) {
      folder = null;
    }
  }
  if (!folder) {
    const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
    folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(DRIVE_FOLDER_NAME);
    setSetting_(settingsSheet, 'DRIVE_FOLDER_ID', folder.getId());
  }

  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // ใช้ลิงก์ thumbnail ขนาดใหญ่เพื่อให้แสดงผลในแท็ก <img> บนหน้าเว็บได้เสถียร
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200';
}

function sha256_(text) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return raw
    .map(function (b) {
      const v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    })
    .join('');
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
