/* CITYMASH - پنل مدیریت */
(function () {
  'use strict';

  if (!window.sb) {
    showSetupProblem($('#setup'));
    return;
  }

  var loginBox = $('#login');
  var panel = $('#panel');
  var logoutBtn = $('#logout');
  var photos = [];
  var counts = new Map();

  /* ---------- ورود / خروج ---------- */
  async function isAdmin() {
    var r = await sb.rpc('is_admin');
    if (r.error) throw r.error;
    return r.data === true;
  }

  function showLogin() {
    panel.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    loginBox.classList.remove('hidden');
  }

  async function showPanel() {
    loginBox.classList.add('hidden');
    panel.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');
    await loadAll();
  }

  async function init() {
    try {
      var r = await sb.auth.getSession();
      var s = r.data && r.data.session;
      if (s && !s.user.is_anonymous && (await isAdmin())) {
        await showPanel();
        return;
      }
    } catch (e) { /* به صفحه ورود می‌رویم */ }
    showLogin();
  }

  $('#login-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var btn = $('#login-btn');
    btn.disabled = true;
    try {
      var r = await sb.auth.signInWithPassword({
        email: $('#email').value.trim(),
        password: $('#password').value
      });
      if (r.error) throw r.error;
      if (!(await isAdmin())) {
        await sb.auth.signOut();
        toast('این حساب دسترسی مدیر ندارد. فایل make_admin.sql را اجرا کنید.', 'err');
        return;
      }
      $('#password').value = '';
      await showPanel();
    } catch (e) {
      toast(errText(e), 'err');
    } finally {
      btn.disabled = false;
    }
  });

  logoutBtn.addEventListener('click', async function () {
    await sb.auth.signOut();
    showLogin();
  });

  /* ---------- تب‌ها ---------- */
  $$('#tabs .tab').forEach(function (t) {
    t.addEventListener('click', function () {
      $$('#tabs .tab').forEach(function (x) { x.classList.toggle('active', x === t); });
      $$('[data-pane]').forEach(function (p) { p.classList.toggle('hidden', p.getAttribute('data-pane') !== t.getAttribute('data-tab')); });
    });
  });

  /* ---------- بارگذاری ---------- */
  async function loadAll() {
    try {
      await Promise.all([loadPhotos(), loadMessages(), loadSettings()]);
    } catch (e) {
      toast(errText(e), 'err');
    }
  }

  async function loadPhotos() {
    var r = await Promise.all([
      sb.from('photos').select('id,title,storage_path,created_at').order('created_at', { ascending: false }),
      sb.rpc('photo_results')
    ]);
    if (r[0].error) throw r[0].error;
    if (r[1].error) throw r[1].error;
    photos = r[0].data || [];
    counts = new Map();
    (r[1].data || []).forEach(function (x) { counts.set(x.photo_id, Number(x.vote_count) || 0); });
    renderPhotos();
    renderResults();
  }

  function totalVotes() {
    var t = 0;
    counts.forEach(function (v) { t += v; });
    return t;
  }

  function renderPhotos() {
    var list = $('#photo-list');
    list.textContent = '';
    $('#k-photos').textContent = fmt(photos.length);
    $('#k-votes').textContent = fmt(totalVotes());
    var top = photos.slice().sort(function (a, b) { return (counts.get(b.id) || 0) - (counts.get(a.id) || 0); })[0];
    $('#k-top').textContent = top && (counts.get(top.id) || 0) > 0 ? top.title : '—';
    $('#k-top').style.fontSize = '15px';

    if (!photos.length) {
      list.appendChild(h('div', { class: 'empty', text: 'هنوز عکسی آپلود نکرده‌اید.' }));
      return;
    }
    photos.forEach(function (p) {
      list.appendChild(h('div', { class: 'item' },
        h('img', { src: photoUrl(p.storage_path), alt: '', loading: 'lazy' }),
        h('div', { class: 'meta' },
          h('div', { class: 't', text: p.title }),
          h('div', { class: 's', text: fmt(counts.get(p.id) || 0) + ' رأی' })
        ),
        h('div', { class: 'acts' },
          h('button', { class: 'btn small', type: 'button', text: 'ویرایش نام', onclick: function () { renamePhoto(p); } }),
          h('button', { class: 'btn small danger', type: 'button', text: 'حذف', onclick: function () { deletePhoto(p); } })
        )
      ));
    });
  }

  function renderResults() {
    var box = $('#admin-results');
    box.textContent = '';
    var total = totalVotes();
    box.appendChild(h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('b', { text: fmt(total) }), h('span', { text: 'مجموع رأی' })),
      h('div', { class: 'kpi' }, h('b', { text: fmt(photos.length) }), h('span', { text: 'تعداد عکس' })),
      h('div', { class: 'kpi' }, h('b', { text: photos.length ? fmt(Math.round(total / photos.length * 10) / 10) : '۰' }), h('span', { text: 'میانگین رأی' }))
    ));
    if (!photos.length) {
      box.appendChild(h('div', { class: 'empty', text: 'نتیجه‌ای وجود ندارد.' }));
      return;
    }
    photos.slice().sort(function (a, b) { return (counts.get(b.id) || 0) - (counts.get(a.id) || 0); }).forEach(function (p, i) {
      var c = counts.get(p.id) || 0;
      var pct = total ? Math.round(c / total * 100) : 0;
      var fill = h('i');
      fill.style.width = pct + '%';
      box.appendChild(h('div', { class: 'row' + (i === 0 && c > 0 ? ' first' : '') },
        h('div', { class: 'rank', text: fmt(i + 1) }),
        h('img', { class: 'thumb', src: photoUrl(p.storage_path), alt: '', loading: 'lazy' }),
        h('div', { class: 'info' },
          h('div', { class: 'top' },
            h('span', { class: 'name', text: p.title }),
            h('span', { class: 'num', text: fmt(c) + ' رأی · ' + fmt(pct) + '٪' })
          ),
          h('div', { class: 'bar' }, fill)
        )
      ));
    });
  }

  /* ---------- آپلود ---------- */
  var fileInput = $('#file');
  var preview = $('#preview');
  var prepared = null;

  async function prepareImage(file) {
    var bmp;
    try {
      bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      throw new Error('این نوع عکس پشتیبانی نمی‌شود. از JPG یا PNG استفاده کنید.');
    }
    var max = 1600;
    var scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    var w = Math.round(bmp.width * scale);
    var hh = Math.round(bmp.height * scale);
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = hh;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, hh);
    ctx.drawImage(bmp, 0, 0, w, hh);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (b) resolve(b); else reject(new Error('تبدیل تصویر ناموفق بود.'));
      }, 'image/jpeg', 0.86);
    });
  }

  fileInput.addEventListener('change', async function () {
    prepared = null;
    preview.classList.add('hidden');
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    try {
      prepared = await prepareImage(f);
      preview.src = URL.createObjectURL(prepared);
      preview.classList.remove('hidden');
      if (!$('#title').value) {
        $('#title').value = f.name.replace(/\.[^.]+$/, '').slice(0, 60);
      }
    } catch (e) {
      toast(e.message, 'err');
      fileInput.value = '';
    }
  });

  $('#upload-btn').addEventListener('click', async function () {
    var btn = this;
    var title = $('#title').value.trim();
    if (!prepared) { toast('ابتدا یک عکس انتخاب کنید.', 'err'); return; }
    if (!title) { toast('برای عکس یک نام یا عنوان بنویسید.', 'err'); return; }

    btn.disabled = true;
    var bar = $('#progress');
    var fill = $('i', bar);
    bar.classList.remove('hidden');
    fill.style.width = '25%';
    var path = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)) + '.jpg';
    try {
      var up = await sb.storage.from('photos').upload(path, prepared, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: false
      });
      if (up.error) throw up.error;
      fill.style.width = '70%';
      var ins = await sb.from('photos').insert({ title: title, storage_path: path });
      if (ins.error) {
        await sb.storage.from('photos').remove([path]);
        throw ins.error;
      }
      fill.style.width = '100%';
      toast('عکس با موفقیت آپلود شد ✓');
      prepared = null;
      fileInput.value = '';
      $('#title').value = '';
      preview.classList.add('hidden');
      await loadPhotos();
    } catch (e) {
      toast(errText(e), 'err');
    } finally {
      btn.disabled = false;
      setTimeout(function () { bar.classList.add('hidden'); fill.style.width = '0'; }, 600);
    }
  });

  async function renamePhoto(p) {
    var t = window.prompt('نام جدید عکس:', p.title);
    if (t == null) return;
    t = t.trim();
    if (!t || t.length > 60) { toast('نام باید بین ۱ تا ۶۰ حرف باشد.', 'err'); return; }
    var r = await sb.from('photos').update({ title: t }).eq('id', p.id);
    if (r.error) { toast(errText(r.error), 'err'); return; }
    toast('نام عکس تغییر کرد ✓');
    await loadPhotos();
  }

  async function deletePhoto(p) {
    if (!window.confirm('عکس «' + p.title + '» و همه رأی‌های آن حذف شود؟')) return;
    var r = await sb.from('photos').delete().eq('id', p.id);
    if (r.error) { toast(errText(r.error), 'err'); return; }
    var s = await sb.storage.from('photos').remove([p.storage_path]);
    if (s.error) toast('رکورد حذف شد ولی فایل عکس پاک نشد.', 'err');
    else toast('عکس حذف شد ✓');
    await loadPhotos();
  }

  $('#reset-btn').addEventListener('click', async function () {
    if (!window.confirm('همه رأی‌ها پاک شود؟ این کار قابل بازگشت نیست.')) return;
    var r = await sb.rpc('reset_votes');
    if (r.error) { toast(errText(r.error), 'err'); return; }
    toast('همه رأی‌ها پاک شد ✓');
    await loadPhotos();
  });

  /* ---------- پیام‌ها ---------- */
  async function loadMessages() {
    var r = await sb.from('messages')
      .select('id,about,body,status,created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (r.error) throw r.error;
    var pending = (r.data || []).filter(function (m) { return m.status === 'pending'; });
    var approved = (r.data || []).filter(function (m) { return m.status === 'approved'; });
    $('#pending-badge').textContent = pending.length ? '(' + fmt(pending.length) + ')' : '';
    fillMessages($('#pending-list'), pending, true);
    fillMessages($('#approved-list'), approved, false);
  }

  function fillMessages(box, list, isPending) {
    box.textContent = '';
    if (!list.length) {
      box.appendChild(h('div', { class: 'empty', text: isPending ? 'پیام جدیدی در انتظار نیست.' : 'هنوز پیامی منتشر نشده است.' }));
      return;
    }
    list.forEach(function (m) {
      var acts = h('div', { class: 'acts' });
      if (isPending) {
        acts.appendChild(h('button', { class: 'btn small primary', type: 'button', text: 'تأیید و انتشار', onclick: function () { approveMsg(m.id); } }));
      }
      acts.appendChild(h('button', { class: 'btn small danger', type: 'button', text: 'حذف', onclick: function () { deleteMsg(m.id); } }));
      box.appendChild(h('div', { class: 'msgitem' },
        m.about ? h('div', { style: 'color:var(--green);font-size:13px;font-weight:700', text: 'برای ' + m.about }) : null,
        h('div', { style: 'white-space:pre-wrap;word-break:break-word', text: m.body }),
        h('div', { class: 'hint', text: fmtDate(m.created_at) }),
        acts
      ));
    });
  }

  async function approveMsg(id) {
    var r = await sb.from('messages').update({ status: 'approved' }).eq('id', id);
    if (r.error) { toast(errText(r.error), 'err'); return; }
    toast('پیام منتشر شد ✓');
    await loadMessages();
  }

  async function deleteMsg(id) {
    if (!window.confirm('این پیام حذف شود؟')) return;
    var r = await sb.from('messages').delete().eq('id', id);
    if (r.error) { toast(errText(r.error), 'err'); return; }
    toast('پیام حذف شد ✓');
    await loadMessages();
  }

  /* ---------- تنظیمات ---------- */
  async function loadSettings() {
    var r = await sb.from('settings').select('voting_enabled,messages_enabled').eq('id', 1).maybeSingle();
    if (r.error) throw r.error;
    if (r.data) {
      $('#sw-voting').checked = !!r.data.voting_enabled;
      $('#sw-messages').checked = !!r.data.messages_enabled;
    }
  }

  function bindSwitch(sel, column, onText, offText) {
    $(sel).addEventListener('change', async function () {
      var el = this;
      var patch = {};
      patch[column] = el.checked;
      var r = await sb.from('settings').update(patch).eq('id', 1);
      if (r.error) {
        el.checked = !el.checked;
        toast(errText(r.error), 'err');
        return;
      }
      toast(el.checked ? onText : offText);
    });
  }
  bindSwitch('#sw-voting', 'voting_enabled', 'رأی‌گیری فعال شد ✓', 'رأی‌گیری غیرفعال شد');
  bindSwitch('#sw-messages', 'messages_enabled', 'ارسال پیام فعال شد ✓', 'ارسال پیام غیرفعال شد');

  init();
})();
