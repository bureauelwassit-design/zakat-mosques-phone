// ============================================================
// mobile_upload.js — رفع صور من الهاتف إلى الحاسوب (Capacitor)
// ============================================================
// - إعدادات محفوظة (IP + PIN) مع fallback في الذاكرة
// - ضغط تلقائي للصور (أقصى 1600px، JPEG 85%) لمنع تجاوز حد الخادم
// - timeout 30 ثانية + 3 محاولات عند فشل الشبكة
// - إشعارات Toast غير مزعجة (بدل alert)
// - إرسال متعدد للملفات
// - اكتشاف تلقائي اختياري للحاسوب على الشبكة
// ============================================================
(function () {
  const LS_HOST = 'zakat_host_ip';
  const LS_PIN  = 'zakat_pin';
  const SERVER_PORT = 8787;
  const REQUEST_TIMEOUT_MS = 30000;
  const MAX_UPLOAD_BYTES = 24 * 1024 * 1024;   // 24 MB (أقل من حد الخادم 25 MB)
  const MAX_IMAGE_DIMENSION = 1600;
  const JPEG_QUALITY = 0.85;
  const MAX_RETRIES = 3;

  // ذاكرة احتياطية لو localStorage غير متاح
  const memStore = { host: '', pin: '' };

  // ---------- إعدادات ----------
  function safeGet(key, fallback) {
    try { const v = localStorage.getItem(key); return v !== null ? v : fallback; }
    catch (e) { return fallback; }
  }
  function safeSet(key, val) {
    try { localStorage.setItem(key, val); return true; }
    catch (e) { return false; }
  }

  function getHost() { return safeGet(LS_HOST, '') || memStore.host; }
  function getPin()  { return safeGet(LS_PIN,  '') || memStore.pin;  }
  function setHost(v){ const s = String(v || '').trim(); memStore.host = s; safeSet(LS_HOST, s); }
  function setPin(v) { const s = String(v || '').trim(); memStore.pin  = s; safeSet(LS_PIN,  s); }

  // ---------- إشعارات ----------
  function toast(msg, kind) {
    try {
      const colors = {
        success: '#0f5132',
        error: '#b91c1c',
        info: '#0369a1',
        warn: '#b45309'
      };
      const el = document.createElement('div');
      el.textContent = msg;
      el.style.cssText = `
        position:fixed; bottom:24px; left:50%; transform:translateX(-50%);
        background:${colors[kind] || colors.info}; color:#fff;
        padding:12px 20px; border-radius:24px; font-size:14px; font-weight:700;
        z-index:999999; box-shadow:0 4px 16px rgba(0,0,0,0.3);
        opacity:0; transition:opacity 0.3s; max-width:90vw; text-align:center;
      `;
      document.body.appendChild(el);
      requestAnimationFrame(() => { el.style.opacity = '1'; });
      setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 400);
      }, 2800);
    } catch (e) {
      // في حال فشل DOM، لا نفعل شيئاً (لا نزعج المستخدم)
    }
  }

  // ---------- fetch مع timeout ----------
  function fetchWithTimeout(url, options, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms || REQUEST_TIMEOUT_MS);
    return fetch(url, { ...options, signal: controller.signal })
      .finally(() => clearTimeout(timer));
  }

  // ---------- إعادة المحاولة ----------
  async function withRetry(fn, retries) {
    const max = retries || MAX_RETRIES;
    let lastErr = null;
    for (let i = 0; i < max; i++) {
      try { return await fn(); }
      catch (e) {
        lastErr = e;
        if (i < max - 1) await new Promise(r => setTimeout(r, 800 * (i + 1)));
      }
    }
    throw lastErr;
  }

  // ---------- فحص الاتصال ----------
  async function ping(host) {
    if (!host) return false;
    try {
      const r = await fetchWithTimeout(`http://${host}:${SERVER_PORT}/api/ping`, { cache: 'no-store' }, 5000);
      const j = await r.json();
      return Boolean(j && j.ok);
    } catch (e) { return false; }
  }

  // ---------- تحويل الملف إلى base64 مع ضغط (إن كان صورة) ----------
  async function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const s = String(reader.result || '');
        const idx = s.indexOf(',');
        resolve({ dataBase64: s.slice(idx + 1), mimeType: file.type || 'image/jpeg' });
      };
      reader.onerror = () => reject(new Error('فشل قراءة الملف'));
      reader.readAsDataURL(file);
    });
  }

  async function compressImageIfNeeded(file) {
    // فقط للصور
    if (!file || !file.type || !file.type.startsWith('image/')) return file;
    // إذا كانت صغيرة أصلاً، لا نضغط
    if (file.size <= 2 * 1024 * 1024) return file;

    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(new Error('فشل قراءة الصورة'));
        r.readAsDataURL(file);
      });

      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('فشل تحميل الصورة'));
        i.src = dataUrl;
      });

      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      const maxDim = Math.max(w, h);
      if (maxDim > MAX_IMAGE_DIMENSION) {
        const ratio = MAX_IMAGE_DIMENSION / maxDim;
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const blob = await new Promise((resolve) => {
        canvas.toBlob(b => resolve(b), 'image/jpeg', JPEG_QUALITY);
      });
      if (!blob) return file;

      // إن كان الضغط زاد الحجم، نُعيد الأصل
      if (blob.size >= file.size) return file;

      return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
        type: 'image/jpeg',
        lastModified: Date.now()
      });
    } catch (e) {
      // فشل الضغط → نرفع الأصل
      return file;
    }
  }

  // ---------- رفع ملف واحد ----------
  async function uploadOne(file, kind, extra) {
    const host = getHost();
    const pin  = getPin();
    if (!host || !pin) {
      toast('يرجى إدخال IP الحاسوب و PIN العميد أولاً.', 'warn');
      return { ok: false, error: 'MISSING_SETTINGS' };
    }

    // ضغط الصور الكبيرة
    const finalFile = await compressImageIfNeeded(file);

    if (finalFile.size > MAX_UPLOAD_BYTES) {
      toast('الملف كبير جداً (' + Math.round(finalFile.size / 1024 / 1024) + 'MB).', 'error');
      return { ok: false, error: 'TOO_LARGE' };
    }

    // فحص الاتصال مرة واحدة
    const up = await ping(host);
    if (!up) {
      toast('تعذر الوصول إلى الحاسوب. تأكد من الشبكة وفتح البرنامج.', 'error');
      return { ok: false, error: 'NO_CONNECTION' };
    }

    const b = await fileToBase64(finalFile);
    const body = {
      dataBase64: b.dataBase64,
      mimeType: b.mimeType,
      kind: kind || 'photo',
      nationalId: (extra && extra.nationalId) || '',
      note: (extra && extra.note) || '',
      senderName: (extra && extra.senderName) || ''
    };

    try {
      const result = await withRetry(async () => {
        const r = await fetchWithTimeout(
          `http://${host}:${SERVER_PORT}/api/inbox/upload`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Dean-Pin': pin },
            body: JSON.stringify(body)
          },
          REQUEST_TIMEOUT_MS
        );
        const j = await r.json();
        if (!j || !j.ok) {
          const errMsg = (j && j.error) || 'فشل الرفع';
          throw new Error(errMsg);
        }
        return j;
      }, MAX_RETRIES);

      return { ok: true, item: result.item };
    } catch (e) {
      toast('فشل الإرسال: ' + (e.message || 'خطأ في الشبكة'), 'error');
      return { ok: false, error: e.message || 'UPLOAD_FAILED' };
    }
  }

  // ---------- رفع عدة ملفات ----------
  async function uploadMany(files, kind, extra) {
    if (!files || files.length === 0) return { ok: false, sent: 0, failed: 0 };
    let sent = 0, failed = 0;
    for (const f of files) {
      const r = await uploadOne(f, kind, extra);
      if (r.ok) sent++; else failed++;
    }
    if (sent > 0) toast(`✅ تم إرسال ${sent} ملف` + (failed ? ` (${failed} فشل)` : ''), failed ? 'warn' : 'success');
    return { ok: sent > 0, sent, failed };
  }

  // ---------- اكتشاف الحاسوب على الشبكة (اختياري) ----------
  async function scanNetwork(basePrefix) {
    // basePrefix مثل: "192.168.1"
    const prefix = basePrefix || '192.168.1';
    const found = [];
    const tasks = [];
    for (let i = 1; i <= 254; i++) {
      const host = `${prefix}.${i}`;
      tasks.push(
        ping(host).then(ok => { if (ok) found.push(host); }).catch(() => {})
      );
    }
    await Promise.all(tasks);
    return found;
  }

  // ---------- واجهة الهاتف ----------
  window.mobileInboxUI = {
    saveSettings(host, pin) {
      setHost(host);
      setPin(pin);
      toast('✅ تم حفظ الإعدادات.', 'success');
    },

    getSettings() {
      return { host: getHost(), pin: getPin() ? '***' : '', hasPin: Boolean(getPin()) };
    },

    async testConnection() {
      const host = getHost();
      if (!host) { toast('أدخل IP الحاسوب أولاً.', 'warn'); return false; }
      const ok = await ping(host);
      toast(ok ? '✅ الاتصال ناجح بالحاسوب.' : '❌ لم يتم الاتصال. تحقق من IP والشبكة.', ok ? 'success' : 'error');
      return ok;
    },

    async sendFile(fileInputEl, kind, extra) {
      const f = fileInputEl && fileInputEl.files && fileInputEl.files[0];
      if (!f) { toast('اختر ملفاً أولاً.', 'warn'); return { ok: false }; }
      return await uploadOne(f, kind, extra);
    },

    async sendFiles(fileInputEl, kind, extra) {
      const list = fileInputEl && fileInputEl.files;
      if (!list || list.length === 0) { toast('اختر ملفات أولاً.', 'warn'); return { ok: false }; }
      return await uploadMany(Array.from(list), kind, extra);
    },

    async scanNetwork(basePrefix) {
      toast('⏳ جاري البحث عن الحاسوب على الشبكة...', 'info');
      const found = await scanNetwork(basePrefix);
      if (found.length === 0) {
        toast('لم يتم العثور على حاسوب. تحقق من الشبكة.', 'error');
      } else {
        toast(`✅ عُثر على ${found.length} جهاز: ${found.join(', ')}`, 'success');
      }
      return found;
    },

    toast
  };
})();