/* CITYMASH - توابع مشترک بین صفحه اصلی و پنل مدیریت */
(function () {
  'use strict';

  var cfg = window.CITYMASH_CONFIG || {};
  var url = String(cfg.SUPABASE_URL || '');
  var key = String(cfg.SUPABASE_ANON_KEY || '');

  window.isConfigured = /^https:\/\/.+\.supabase\.co\/?$/i.test(url) && key.length > 20 && key.indexOf('PASTE') === -1;

  // جلوگیری از اشتباه گرفتن کلید خصوصی
  window.looksLikeSecretKey = function () {
    if (key.indexOf('sb_secret_') === 0) return true;
    try {
      var payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return payload && payload.role === 'service_role';
    } catch (e) { return false; }
  };

  if (window.isConfigured && !window.looksLikeSecretKey() && window.supabase) {
    window.sb = window.supabase.createClient(url.replace(/\/$/, ''), key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }

  window.$ = function (sel, root) { return (root || document).querySelector(sel); };
  window.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  // ساخت المنت بدون innerHTML (ایمن در برابر XSS)
  window.h = function (tag, attrs) {
    var e = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var kids = [].concat(arguments[i]);
      for (var j = 0; j < kids.length; j++) {
        var kid = kids[j];
        if (kid == null || kid === false) continue;
        e.appendChild(kid.nodeType ? kid : document.createTextNode(String(kid)));
      }
    }
    return e;
  };

  window.fmt = function (n) { return new Intl.NumberFormat('fa-IR').format(n || 0); };

  window.fmtDate = function (iso) {
    try {
      return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
    } catch (e) { return ''; }
  };

  window.toast = function (msg, type) {
    var box = document.getElementById('toasts');
    if (!box) {
      box = h('div', { id: 'toasts' });
      document.body.appendChild(box);
    }
    var t = h('div', { class: 'toast' + (type === 'err' ? ' err' : ''), text: msg });
    box.appendChild(t);
    setTimeout(function () { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 3200);
    setTimeout(function () { t.remove(); }, 3600);
  };

  window.photoUrl = function (path) {
    return window.sb.storage.from('photos').getPublicUrl(path).data.publicUrl;
  };

  window.errText = function (e) {
    var m = String((e && (e.message || e.error_description)) || e || '');
    var map = {
      AUTH_REQUIRED: 'ابتدا باید اتصال برقرار شود؛ صفحه را دوباره باز کنید.',
      VOTING_DISABLED: 'رأی‌گیری فعلاً بسته است.',
      PHOTO_NOT_FOUND: 'این عکس دیگر وجود ندارد. صفحه را تازه کنید.',
      MESSAGES_DISABLED: 'ارسال پیام فعلاً غیرفعال است.',
      INVALID_LENGTH: 'طول پیام مجاز نیست (۳ تا ۲۸۰ حرف؛ نام تا ۴۰ حرف).',
      PERSONAL_INFO: 'لطفاً لینک، آیدی، ایمیل یا شماره تلفن ننویسید.',
      TOO_FAST: 'کمی صبر کنید و دوباره امتحان کنید.',
      TOO_MANY_PENDING: 'چند پیام شما هنوز در انتظار تأیید است؛ کمی بعد دوباره بفرستید.',
      INBOX_FULL: 'صندوق پیام‌ها فعلاً پر است. بعداً امتحان کنید.',
      FORBIDDEN: 'شما دسترسی مدیر ندارید.'
    };
    for (var k in map) { if (m.indexOf(k) !== -1) return map[k]; }
    if (/anonymous sign-ins are disabled/i.test(m)) return 'ورود ناشناس در Supabase فعال نیست (راهنمای README مرحله ۲).';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'ارتباط با سرور برقرار نشد. اینترنت (یا فیلترشکن) را بررسی کنید.';
    if (/row-level security|permission denied/i.test(m)) return 'دسترسی مجاز نیست. مطمئن شوید با حساب مدیر وارد شده‌اید و SQL کامل اجرا شده است.';
    if (/invalid login credentials/i.test(m)) return 'ایمیل یا رمز عبور اشتباه است.';
    if (/rate limit|too many/i.test(m)) return 'تعداد درخواست‌ها زیاد است؛ چند دقیقه بعد دوباره امتحان کنید.';
    return 'خطا: ' + m;
  };

  // اطمینان از وجود نشست (کاربر ناشناس برای رأی‌دهندگان)
  window.ensureSession = async function () {
    var r = await window.sb.auth.getSession();
    if (r.data && r.data.session) return r.data.session;
    var s = await window.sb.auth.signInAnonymously();
    if (s.error) throw s.error;
    return s.data.session;
  };

  // نمایش پیام راه‌اندازی ناقص
  window.showSetupProblem = function (container) {
    var msg;
    if (!window.supabase) msg = 'کتابخانه Supabase بارگذاری نشد. اینترنت (یا فیلترشکن) را بررسی کنید.';
    else if (window.looksLikeSecretKey()) msg = 'خطر امنیتی: در config.js کلید خصوصی (service_role / secret) گذاشته شده است. فقط کلید anon / publishable را بگذارید.';
    else msg = 'سایت هنوز به Supabase وصل نشده است. فایل config.js را طبق راهنمای README تنظیم کنید.';
    container.appendChild(h('div', { class: 'banner', text: msg }));
  };
})();
