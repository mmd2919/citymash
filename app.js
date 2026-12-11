/* CITYMASH - منطق صفحه اصلی */
(function () {
  'use strict';

  var state = {
    photos: [],
    counts: new Map(),
    myVote: null,
    settings: { voting_enabled: true, messages_enabled: true },
    sig: '',
    els: new Map()
  };
  var busy = false;

  var grid = $('#grid');
  var resultsList = $('#results-list');

  if (!window.sb) {
    showSetupProblem($('#setup'));
    $('#status-pill').textContent = 'اتصال برقرار نیست';
    $('#status-pill').className = 'pill off';
    return;
  }

  /* ---------- بارگذاری داده‌ها ---------- */
  async function fetchAll() {
    var r = await Promise.all([
      sb.from('photos').select('id,title,storage_path,created_at').order('created_at', { ascending: false }),
      sb.rpc('photo_results'),
      sb.from('settings').select('voting_enabled,messages_enabled').eq('id', 1).maybeSingle(),
      sb.rpc('my_vote')
    ]);
    if (r[0].error) throw r[0].error;
    if (r[1].error) throw r[1].error;
    if (r[2].error) throw r[2].error;
    if (r[3].error) throw r[3].error;

    state.photos = r[0].data || [];
    state.counts = new Map();
    (r[1].data || []).forEach(function (x) { state.counts.set(x.photo_id, Number(x.vote_count) || 0); });
    if (r[2].data) state.settings = r[2].data;
    state.myVote = r[3].data || null;
  }

  async function fetchMessages() {
    var r = await sb.from('messages')
      .select('id,about,body,created_at')
      .eq('status', 'approved')
      .order('created_at', { ascending: false })
      .limit(60);
    if (r.error) throw r.error;
    renderMessages(r.data || []);
  }

  /* ---------- نمایش ---------- */
  function renderGallery() {
    var sig = state.photos.map(function (p) { return p.id + '|' + p.title; }).join(',');
    if (sig === state.sig) return;
    state.sig = sig;
    state.els = new Map();
    grid.textContent = '';

    if (!state.photos.length) {
      grid.classList.remove('grid');
      grid.appendChild(h('div', { class: 'empty', text: 'هنوز عکسی اضافه نشده است. به‌زودی دوباره سر بزن!' }));
      return;
    }
    grid.classList.add('grid');

    state.photos.forEach(function (p) {
      var count = h('span', { class: 'count', text: '۰' });
      var img = h('img', { src: photoUrl(p.storage_path), alt: p.title, loading: 'lazy', decoding: 'async' });
      var imgbox = h('div', { class: 'imgbox', onclick: function () { openLightbox(p); } }, img, count);
      var btn = h('button', { class: 'btn', type: 'button', text: 'رأی می‌دهم', onclick: function () { vote(p.id); } });
      var card = h('article', { class: 'card' },
        imgbox,
        h('div', { class: 'body' }, h('div', { class: 'title', text: p.title }), btn)
      );
      grid.appendChild(card);
      state.els.set(p.id, { card: card, count: count, btn: btn });
    });
  }

  function renderResults(total) {
    resultsList.textContent = '';
    if (!state.photos.length) {
      resultsList.appendChild(h('div', { class: 'empty', text: 'هنوز نتیجه‌ای وجود ندارد.' }));
      return;
    }
    var sorted = state.photos.slice().sort(function (a, b) {
      return (state.counts.get(b.id) || 0) - (state.counts.get(a.id) || 0);
    });
    sorted.forEach(function (p, i) {
      var c = state.counts.get(p.id) || 0;
      var pct = total ? Math.round((c / total) * 100) : 0;
      var fill = h('i');
      fill.style.width = pct + '%';
      var first = i === 0 && c > 0;
      resultsList.appendChild(h('div', { class: 'row' + (first ? ' first' : '') },
        h('div', { class: 'rank', text: first ? '🏆' : fmt(i + 1) }),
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

  function updateUI() {
    var total = 0;
    state.counts.forEach(function (v) { total += v; });
    $('#total-votes').textContent = fmt(total);

    var open = !!state.settings.voting_enabled;
    var pill = $('#status-pill');
    pill.textContent = open ? 'رأی‌گیری فعال است' : 'رأی‌گیری بسته است';
    pill.className = 'pill ' + (open ? 'on' : 'off');

    renderGallery();
    state.photos.forEach(function (p) {
      var e = state.els.get(p.id);
      if (!e) return;
      var mine = state.myVote === p.id;
      e.count.textContent = fmt(state.counts.get(p.id) || 0);
      e.card.classList.toggle('mine', mine);
      e.btn.disabled = !open || mine;
      e.btn.textContent = mine ? 'رأی شما ✓' : (!open ? 'رأی‌گیری بسته' : (state.myVote ? 'تغییر رأی به این' : 'رأی می‌دهم'));
    });
    renderResults(total);

    var msgOn = !!state.settings.messages_enabled;
    $('#msg-form').classList.toggle('hidden', !msgOn);
    $('#msg-off').classList.toggle('hidden', msgOn);
  }

  function renderMessages(list) {
    var box = $('#msg-list');
    box.textContent = '';
    if (!list.length) {
      box.appendChild(h('div', { class: 'empty', text: 'هنوز پیام تأییدشده‌ای نیست. اولین نفر باش!' }));
      box.style.display = 'block';
      return;
    }
    box.style.display = '';
    list.forEach(function (m) {
      box.appendChild(h('div', { class: 'msg' },
        m.about ? h('div', { class: 'about', text: 'برای ' + m.about }) : null,
        h('div', { class: 'text', text: m.body }),
        h('div', { class: 'date', text: fmtDate(m.created_at) })
      ));
    });
  }

  /* ---------- رأی دادن ---------- */
  async function vote(photoId) {
    if (busy) return;
    busy = true;
    var changed = !!state.myVote;
    try {
      await ensureSession();
      var r = await sb.rpc('cast_vote', { p_photo_id: photoId });
      if (r.error) throw r.error;
      state.myVote = photoId;
      toast(changed ? 'رأی شما تغییر کرد ✓' : 'رأی شما با موفقیت ثبت شد ✓');
      await fetchAll();
      updateUI();
    } catch (e) {
      toast(errText(e), 'err');
      try { await fetchAll(); updateUI(); } catch (_) { /* ignore */ }
    } finally {
      busy = false;
    }
  }

  /* ---------- Lightbox ---------- */
  var lb = $('#lightbox');
  function openLightbox(p) {
    $('img', lb).src = photoUrl(p.storage_path);
    $('img', lb).alt = p.title;
    $('p', lb).textContent = p.title;
    lb.classList.add('open');
  }
  function closeLightbox() { lb.classList.remove('open'); }
  $('#lb-close').addEventListener('click', closeLightbox);
  lb.addEventListener('click', function (e) { if (e.target === lb) closeLightbox(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeLightbox(); });

  /* ---------- پیام‌ها ---------- */
  $('#msg-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var btn = $('#msg-send');
    btn.disabled = true;
    try {
      await ensureSession();
      var r = await sb.rpc('submit_message', {
        p_about: $('#msg-about').value,
        p_body: $('#msg-body').value
      });
      if (r.error) throw r.error;
      $('#msg-about').value = '';
      $('#msg-body').value = '';
      toast('پیام شما ثبت شد و بعد از تأیید مدیر منتشر می‌شود ✓');
    } catch (e) {
      toast(errText(e), 'err');
    } finally {
      btn.disabled = false;
    }
  });

  /* ---------- به‌روزرسانی ---------- */
  async function refresh(showToast) {
    try {
      await ensureSession();
      await fetchAll();
      updateUI();
      await fetchMessages();
      if (showToast) toast('به‌روز شد ✓');
    } catch (e) {
      if (showToast || !state.photos.length) toast(errText(e), 'err');
    }
  }
  $('#refresh').addEventListener('click', function () { refresh(true); });

  // به‌روزرسانی خودکار هر ۱۵ ثانیه (فقط وقتی صفحه دیده می‌شود)
  setInterval(function () {
    if (document.visibilityState === 'visible' && !busy) refresh(false);
  }, 15000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') refresh(false);
  });

  refresh(false);
})();
