(function () {
  'use strict';

  var C = window.LANZEC_CONFIG || {};
  var page = document.body.dataset.page;
  var sb = null;
  var CITIES = { juliaca: 'Juliaca', sicuani: 'Sicuani', espinar: 'Espinar', puno: 'Puno' };
  function myCity() { try { var c = localStorage.getItem('lanzecCity'); return CITIES[c] ? c : null; } catch (e) { return null; } }

  /* ---------- utilidades ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var money = function (n) { return 'S/ ' + Number(n).toFixed(2); };
  var fdate = function (d) { return new Date(d).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }); };
  var TYPE = { mototaxi: 'Taxi moto', delivery: 'Delivery' };
  var ST = {
    requested: 'Recibiendo ofertas', accepted: 'Aceptado',
    in_progress: 'En curso', completed: 'Completado', cancelled: 'Cancelado'
  };
  // ---- Google Maps (enlaces gratuitos, sin clave) ----
  var MAPS_OK = /^https:\/\/(www\.google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)/i;
  function cityTxt(s) { return (CITIES[s.city] || 'Juliaca') + ', Perú'; }
  function mapsPickup(s) {
    var d = (s.origin_lat != null && s.origin_lng != null) ? s.origin_lat + ',' + s.origin_lng : (s.origin || '') + ', ' + cityTxt(s);
    return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(d);
  }
  function mapsDest(s) {
    if (s.dest_link && MAPS_OK.test(s.dest_link)) return s.dest_link;
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((s.destination || '') + ', ' + cityTxt(s));
  }
  function mapsBtns(s) {
    return '<div class="actions"><a class="btn secondary small" target="_blank" rel="noopener" href="' + esc(mapsPickup(s)) + '">📍 Ir al recojo</a>' +
      '<a class="btn secondary small" target="_blank" rel="noopener" href="' + esc(mapsDest(s)) + '">🏁 Ver destino</a></div>';
  }
  var PANEL = { admin: 'admin.html', transporter: 'transportista.html', client: 'cliente.html' };
  function panelOf(p) { return p && p.role === 'admin' && p.admin_city ? 'encargado.html' : PANEL[p && p.role]; }
  var PLANS = {
    transporter: [
      { id: 'weekly', label: 'Semanal', days: 7, price: 8 },
      { id: 'monthly', label: 'Mensual', days: 30, price: 24 }
    ]
  };

  /* ---------- hora del servicio (horario de Perú, UTC-5) ---------- */
  function limaIso(dayOffset, hhmm) {
    if (!/^\d{2}:\d{2}$/.test(hhmm || '')) throw new Error('Elige la hora para tu servicio.');
    var l = new Date(Date.now() - 5 * 36e5 + (Number(dayOffset) || 0) * 864e5);
    var iso = l.getUTCFullYear() + '-' + pad(l.getUTCMonth() + 1) + '-' + pad(l.getUTCDate()) + 'T' + hhmm + ':00-05:00';
    var t = new Date(iso).getTime();
    if (isNaN(t)) throw new Error('Hora inválida.');
    if (t < Date.now() + 15 * 6e4) throw new Error('La hora debe ser al menos 15 minutos desde ahora.');
    if (t > Date.now() + 24 * 36e5) throw new Error('Solo puedes programar hasta 24 horas por adelantado.');
    return new Date(t).toISOString();
  }
  function whenText(s) {
    if (!s.needed_at) return 'Ahora';
    var d = new Date(s.needed_at);
    var t = d.toLocaleTimeString('en-US', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit', hour12: true });
    var key = function (x) { return x.toLocaleDateString('en-CA', { timeZone: 'America/Lima' }); };
    var k = key(d), day;
    if (k === key(new Date())) day = 'hoy';
    else if (k === key(new Date(Date.now() + 864e5))) day = 'mañana';
    else day = d.toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit' });
    return day + ' ' + t;
  }

  var noticeTimer;
  function notice(msg, bad) {
    var n = $('#notice');
    if (!n) { alert(msg); return; }
    n.textContent = msg;
    n.className = 'notice' + (bad ? ' bad' : '');
    n.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { n.hidden = true; }, bad ? 12000 : 8000);
  }

  function friendly(e) {
    var m = (e && e.message) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/Email not confirmed/i.test(m)) return 'Debes confirmar tu correo antes de entrar. Revisa tu bandeja de entrada.';
    if (/already registered|already been registered/i.test(m)) return 'Ese correo ya está registrado. Inicia sesión.';
    if (/Database error saving new user/i.test(m)) return 'No se pudo crear la cuenta. Verifica que el DNI no esté ya registrado y que los datos sean válidos.';
    if (/rate limit|too many/i.test(m)) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
    if (/row-level security|permission denied/i.test(m)) return 'No tienes permiso para esta acción. Revisa que tu cuenta esté aprobada y tu suscripción activa.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sin conexión con el servidor. Inténtalo de nuevo.';
    return m;
  }

  function withBusy(form, fn) {
    var b = $('button[type=submit]', form);
    if (b) b.disabled = true;
    return Promise.resolve().then(fn).catch(function (e) { notice(friendly(e), true); })
      .then(function () { if (b) b.disabled = !!form.querySelector('#pendingNote'); });
  }

  async function rpc(name, args) {
    var r = await sb.rpc(name, args);
    if (r.error) throw r.error;
    return r.data;
  }

  /* ---------- sesión / perfil ---------- */
  async function session() { return (await sb.auth.getSession()).data.session; }
  async function myProfile(uid) {
    var r = await sb.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (r.error) throw r.error;
    return r.data;
  }
  async function guard(roles) {
    var s = await session();
    if (!s) { location.replace('login.html'); return null; }
    var p = await myProfile(s.user.id);
    if (!p) { await sb.auth.signOut(); location.replace('login.html'); return null; }
    if (roles && roles.indexOf(p.role) < 0) { location.replace(panelOf(p)); return null; }
    me = p;
    touchSeen();
    return { user: s.user, profile: p };
  }
  /* v14: registra la última vez que la persona abre la app (máx. 1 vez cada 10 min) */
  function touchSeen() {
    try {
      var last = Number(sessionStorage.getItem('lz_seen') || 0);
      if (Date.now() - last < 10 * 6e4) return;
      sessionStorage.setItem('lz_seen', String(Date.now()));
      var q = sb.rpc('touch_last_seen');
      if (q && q.then) q.then(function () { }, function () { });
    } catch (e) { }
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && me) touchSeen(); });
  function statusBlock(p) {
    return {
      pending: 'Tu cuenta está pendiente de aprobación por administración.',
      suspended: 'Tu cuenta está suspendida. Contacta a administración.',
      rejected: 'Tu solicitud fue rechazada. Contacta a administración.'
    }[p.account_status] || null;
  }
  function adaptNav(p) {
    var nav = $('nav');
    if (!nav || !p) return;
    if (p.role !== 'transporter') $$('a[href="suscripcion.html"]', nav).forEach(function (a) { a.remove(); });
    var here = location.pathname.split('/').pop() || 'index.html';
    var lo = $('[data-logout]', nav);
    if (here !== panelOf(p) && !$('a[data-panel]', nav)) {
      var a = document.createElement('a');
      a.className = 'btn ghost small'; a.href = panelOf(p); a.textContent = 'Mi panel'; a.setAttribute('data-panel', '1');
      nav.insertBefore(a, lo);
    }
    if (lo) lo.style.display = '';
  }

  /* ---------- cuenta regresiva de suscripción ---------- */
  var cdTimer;
  async function countdown(uid) {
    var el = $('#countdown');
    var r = await sb.from('subscriptions').select('expires_at').eq('user_id', uid).eq('status', 'active')
      .order('expires_at', { ascending: false }).limit(1);
    var exp = r.data && r.data[0] ? new Date(r.data[0].expires_at) : null;
    clearInterval(cdTimer);
    function tick() {
      if (!el) return !!exp && exp > Date.now();
      if (!exp) { el.textContent = 'Sin suscripción activa'; return false; }
      var ms = exp - Date.now();
      if (ms <= 0) { el.textContent = 'Vencida'; return false; }
      var d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5),
        m = Math.floor(ms % 36e5 / 6e4), s = Math.floor(ms % 6e4 / 1e3);
      el.textContent = d + 'd ' + pad(h) + ':' + pad(m) + ':' + pad(s);
      return true;
    }
    var active = tick();
    if (active) cdTimer = setInterval(function () { if (!tick()) clearInterval(cdTimer); }, 1000);
    return active;
  }

  /* ---------- fotos ---------- */
  function checkPhoto(f) {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error('La foto debe ser JPG, PNG o WEBP.');
    if (f.size > 5 * 1024 * 1024) throw new Error('La foto supera 5 MB.');
  }
  async function uploadPhoto(file, uid) {
    checkPhoto(file);
    var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
    var path = uid + '/' + crypto.randomUUID() + '.' + ext;
    var r = await sb.storage.from('profile-photos').upload(path, file, { contentType: file.type, cacheControl: '3600' });
    if (r.error) throw r.error;
    await rpc('set_my_photo', { p_path: path });
    return path;
  }
  function photoUrl(path) { return sb.storage.from('profile-photos').getPublicUrl(path).data.publicUrl; }

  var zoomReady = false;
  function enablePhotoZoom() {
    if (zoomReady) return;
    zoomReady = true;
    var st = document.createElement('style');
    st.textContent = '.photo-zoom{position:fixed;inset:0;z-index:100;background:#000d;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;cursor:zoom-out}' +
      '.photo-zoom img{max-width:min(92vw,560px);max-height:78vh;border-radius:16px;border:2px solid var(--cyan);object-fit:contain;background:#081626}' +
      '.photo-zoom span{color:#fff;font-weight:700;text-align:center}.photo-zoom small{color:#cfe}';
    document.head.appendChild(st);
    function close() { var o = document.querySelector('.photo-zoom'); if (o) o.remove(); }
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.addEventListener('click', function (e) {
      if (e.target.closest('.photo-zoom')) { close(); return; }
      var im = e.target.closest('img[data-zoom]');
      if (!im) return;
      close();
      var o = document.createElement('div');
      o.className = 'photo-zoom';
      o.innerHTML = '<img alt="" src="' + esc(im.dataset.zoom) + '"><span>' + esc(im.dataset.caption || '') + '</span><small>Toca para cerrar</small>';
      document.body.appendChild(o);
    });
  }

  /* ---------- helpers de servicios ---------- */
  function place(t) {
    var m = /(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(t || '');
    var s = esc(t);
    return m ? s + ' <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=' + m[1] + ',' + m[2] + '">Ver en mapa</a>' : s;
  }
  function waLink(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (d.length === 9) d = '51' + d;
    return 'https://wa.me/' + d;
  }
  var me = null;                                   // perfil de quien está viendo el panel
  function codeOf(s) { return s && s.code_num ? 'LZ-' + s.code_num : ''; }
  function codeTag(s) { var c = codeOf(s); return c ? '<span class="pill" style="font-weight:700">' + c + '</span> ' : ''; }
  function firstName(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
  function waMsg(c, s, who) {
    var code = codeOf(s), tx;
    if (who === 'client') {          // el cliente le escribe al piloto
      tx = 'Hola ' + firstName(c.name) + ' 👋, soy ' + firstName(me && me.full_name) + ', tu cliente' + (code ? ' del servicio ' + code : '') + '.\n' +
        '📍 Recojo: ' + s.origin + (s.origin_reference ? ' (' + s.origin_reference + ')' : '') + '\n' +
        '🏁 Destino: ' + s.destination + (s.dest_reference ? ' (' + s.dest_reference + ')' : '') + '\n' +
        '¿Ya vienes en camino?';
    } else {                         // el piloto le escribe al cliente
      tx = 'Hola ' + firstName(c.name) + ' 👋, soy ' + firstName(me && me.full_name) + ', tu piloto de LANZEC' + (code ? ' (servicio ' + code + ')' : '') + '.\n' +
        'Voy en una moto ' + [(me && me.motorcycle) || '', (me && me.motorcycle_color) || ''].join(' ').trim() +
        ((me && me.plate) ? ', placa ' + me.plate : '') + '.\nEstoy en camino a tu ubicación 🏍️';
    }
    return tx;
  }
  function waBtn(phone, text) {
    return '<a class="btn small" target="_blank" rel="noopener" href="' + waLink(phone) + '?text=' + encodeURIComponent(text) + '">💬 Escribir por WhatsApp</a>';
  }
  function contactHtml(c, s, who) {
    if (!c) return '';
    var live_ = s && ['accepted', 'in_progress'].indexOf(s.status) >= 0;
    var tel = String(c.phone || '').replace(/[^\d+]/g, '');
    var h = '<p><b>' + esc(c.name) + '</b> · <a href="tel:' + esc(tel) + '">' + esc(c.phone) + '</a></p>' +
      (c.plate ? '<p class="muted">Moto: ' + esc(c.motorcycle) + ' · ' + esc(c.color) + ' · Placa ' + esc(c.plate) + '</p>' : '');
    if (live_ && s) h += '<div class="actions">' + waBtn(c.phone, waMsg(c, s, who)) + '</div>';
    else h += '<p><a target="_blank" rel="noopener" href="' + waLink(c.phone) + '">WhatsApp</a></p>';
    if (c.receiver_name && live_) {
      var rt = String(c.receiver_phone || '').replace(/[^\d+]/g, '');
      h += '<p class="muted">📦 Recibe: <b>' + esc(c.receiver_name) + '</b> · <a href="tel:' + esc(rt) + '">' + esc(c.receiver_phone) + '</a> · <a target="_blank" rel="noopener" href="' + waLink(c.receiver_phone) + '">WhatsApp</a></p>';
    }
    return h;
  }
  var contacts = new Map();
  async function loadContacts(list) {
    var need = list.filter(function (s) {
      return ['accepted', 'in_progress', 'completed'].indexOf(s.status) >= 0 && !contacts.has(s.id);
    });
    await Promise.all(need.map(async function (s) {
      var r = null;
      if (s.status !== 'completed') r = await sb.rpc('service_contact_v2', { p_service: s.id });
      if (!r || r.error || !r.data) r = await sb.rpc('service_contact', { p_id: s.id });
      if (!r.error && r.data) contacts.set(s.id, r.data);
    }));
  }
  function deliveryInfo(s) {
    if (s.service_type !== 'delivery' || !s.delivery_item) return '';
    var sz = { small: 'pequeño', medium: 'mediano', large: 'grande' }[s.delivery_size] || '';
    return '<p>📦 <b>' + esc(s.delivery_item) + '</b>' + (sz ? ' · ' + sz : '') +
      (s.collect_amount > 0 ? '<br>💵 Cobrar al entregar: <b>' + money(s.collect_amount) + '</b>' : '') + '</p>';
  }
  var STEPS = ['Ofertas', 'Aceptado', 'En camino', 'En curso', 'Listo'];
  function stepBar(s) {
    var i = s.status === 'requested' || s.status === 'countered' ? 0
      : s.status === 'accepted' ? (s.eta_min != null ? 2 : 1)
      : s.status === 'in_progress' ? 3 : s.status === 'completed' ? 4 : -1;
    if (i < 0) return '';
    return '<div class="steps" aria-label="Estado del servicio">' + STEPS.map(function (t, k) {
      return '<span class="st' + (k < i ? ' done' : k === i ? ' now' : '') + '"><i>' + (k < i ? '✓' : (k + 1)) + '</i>' + t + '</span>';
    }).join('') + '</div>';
  }

  /* ---------- estrellas, distancia y conteos (v7) ---------- */
  function starsTxt(n) { var o = ''; for (var i = 1; i <= 5; i++) o += i <= n ? '★' : '☆'; return '<span class="stars">' + o + '</span>'; }
  function haversineKm(a1, o1, a2, o2) {
    var R = 6371, rad = Math.PI / 180, dA = (a2 - a1) * rad, dO = (o2 - o1) * rad;
    var x = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(a1 * rad) * Math.cos(a2 * rad) * Math.sin(dO / 2) * Math.sin(dO / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  function kmTxt(km) { return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km'; }
  function etaMinutes(km) { return Math.max(1, Math.round(km / 25 * 60)); }
  async function countServices(col, uid, status) {
    try {
      var q = sb.from('services').select('id', { count: 'exact', head: true }).eq(col, uid);
      if (status) q = q.eq('status', status);
      var r = await q;
      return r.error ? 0 : (r.count || 0);
    } catch (e) { return 0; }
  }
  async function loadCounts(col, uid) {
    var a = await Promise.all([countServices(col, uid), countServices(col, uid, 'completed'), countServices(col, uid, 'cancelled')]);
    return { all: a[0], done: a[1], canc: a[2] };
  }
  function histBar(f, c) {
    var b = function (k, label, n) { return '<button type="button" class="hf' + (f === k ? ' on' : '') + '" data-hf="' + k + '">' + label + ' ' + n + '</button>'; };
    return '<div class="histbar">' + b('all', 'Todos', c.all) + b('done', 'Completados', c.done) + b('canc', 'Cancelados', c.canc) + '</div>';
  }
  function histSummary(c) { return 'Total: ' + c.all + ' · Completados: ' + c.done + ' · Cancelados: ' + c.canc; }

  var ACTIONS = {
    'accept-offer': function (b) { return rpc('accept_offer', { p_offer: b.dataset.offer }); },
    'cancel': function (b) { return rpc('update_service_status', { p_id: b.dataset.id, p_status: 'cancelled' }); },
    'accept': function (b) { return rpc('accept_service', { p_id: b.dataset.id }); },
    'offer': function (b) {
      var v = parseFloat(b.closest('.service-card').querySelector('input').value);
      if (!(v >= 0.5 && v <= 500)) throw new Error('Ingresa una oferta entre S/ 0.50 y S/ 500.');
      return rpc('make_offer', { p_service: b.dataset.id, p_price: v });
    },
    'withdraw-offer': function (b) { return rpc('withdraw_offer', { p_service: b.dataset.id }); },
    'start': function (b) { return rpc('update_service_status', { p_id: b.dataset.id, p_status: 'in_progress' }); },
    'finish': function (b) { return rpc('update_service_status', { p_id: b.dataset.id, p_status: 'completed' }); },
    'rate': function (b) { return rpc('rate_service', { p_service: b.dataset.id, p_stars: parseInt(b.dataset.stars, 10) }); }
  };
  var CONFIRM = {
    cancel: '¿Cancelar este servicio?', finish: '¿Marcar el servicio como finalizado?',
    'withdraw-offer': '¿Retirar tu oferta?', 'accept-offer': '¿Aceptar esta oferta? Se rechazarán las demás.',
    accept: '¿Aceptar este servicio al precio propuesto?'
  };

  function bindActions(container, refresh) {
    container.addEventListener('click', async function (e) {
      var b = e.target.closest('button[data-act]');
      if (!b) return;
      var a = b.dataset.act;
      var cmsg = (a === 'cancel' && page === 'transporter')
        ? '¿Cancelar este servicio? La solicitud volverá a los demás pilotos y tú no podrás tomarla otra vez.' : CONFIRM[a];
      if (CONFIRM[a] && !confirm(cmsg)) return;
      b.disabled = true;
      try {
        await ACTIONS[a](b);
        notice('Listo.');
        await refresh(true);
      } catch (err) {
        notice(friendly(err), true);
      } finally { b.disabled = false; }
    });
  }

  /* ---------- tiempo real (Supabase Realtime) ---------- */
  function live(tables, cb) {
    try {
      var t, ch = sb.channel('live-' + Math.random().toString(36).slice(2));
      tables.forEach(function (tb) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table: tb }, function () { clearTimeout(t); t = setTimeout(cb, 400); });
      });
      ch.subscribe();
      return ch;
    } catch (e) { console.warn('realtime', e); return null; }
  }

  function poll(fn, ms) {
    var busy = false, failed = false;
    var run = async function (force) {
      if (busy || (document.hidden && !force)) return;
      busy = true;
      try { await fn(force === true); failed = false; }
      catch (e) { console.error(e); if (!failed) { failed = true; notice(friendly(e), true); } }
      finally { busy = false; }
    };
    run(true);
    setInterval(run, ms);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) run(true); });
    return run;
  }

  /* =====================================================================
     PÁGINAS
     ===================================================================== */

  async function homePage() {
    var s = await session();
    if (s) { var p = await myProfile(s.user.id); adaptNav(p); }
  }

  // Inicio (elegir ciudad): si ya hay sesión iniciada, entra directo a su panel
  async function chooserPage() {
    try {
      var s = await session();
      if (s) {
        var p = await myProfile(s.user.id);
        if (p && panelOf(p)) { location.replace(panelOf(p)); return; }
      }
    } catch (e) { }
    document.documentElement.style.visibility = '';
  }

  async function loginPage() {
    var s = await session();
    if (s) {
      var p0 = await myProfile(s.user.id);
      if (p0) { location.replace(panelOf(p0)); return; }
    }
    var f = $('#loginForm');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      withBusy(f, async function () {
        var r = await sb.auth.signInWithPassword({
          email: $('#email').value.trim().toLowerCase(), password: $('#password').value
        });
        if (r.error) throw r.error;
        var p = await myProfile(r.data.user.id);
        if (!p) throw new Error('No se encontró tu perfil. Contacta a administración.');
        location.href = panelOf(p);
      });
    });
  }

  function recoverPage() {
    var f1 = $('#reqForm'), f2 = $('#codeForm'), ident = '';
    try { ident = sessionStorage.getItem('lzRecover') || ''; } catch (e) { }
    function show2() { $('#step1').style.display = 'none'; $('#step2').style.display = ''; }
    if (ident) { $('#ident').value = ident; }
    var hw = $('#helpWa');
    if (hw && C.WHATSAPP) hw.innerHTML = '¿Cambiaste de celular y no te llega el código? <a target="_blank" rel="noopener" href="' + waLink(C.WHATSAPP) + '?text=' + encodeURIComponent('Hola, necesito recuperar mi cuenta de LANZEC y ya no tengo mi celular registrado.') + '">Escribe a administración</a>.';
    f1.addEventListener('submit', function (e) {
      e.preventDefault();
      withBusy(f1, async function () {
        ident = $('#ident').value.trim();
        await rpc('request_password_recovery', { p_identifier: ident });
        try { sessionStorage.setItem('lzRecover', ident); } catch (e2) { }
        show2();
      });
    });
    var again = $('#again');
    if (again) again.addEventListener('click', function (e) {
      e.preventDefault(); $('#step2').style.display = 'none'; $('#step1').style.display = '';
    });
    f2.addEventListener('submit', function (e) {
      e.preventDefault();
      withBusy(f2, async function () {
        var code = $('#code').value.trim(), a = $('#pw1').value, b = $('#pw2').value;
        if (!/^\d{6}$/.test(code)) throw new Error('El código tiene 6 números.');
        if (a !== b) throw new Error('Las contraseñas no coinciden.');
        if (a.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        var ok = await rpc('complete_password_recovery', { p_identifier: ident || $('#ident').value.trim(), p_code: code, p_new_password: a });
        if (!ok) throw new Error('Código incorrecto o vencido. Revisa que lo escribiste bien o pide uno nuevo.');
        try { sessionStorage.removeItem('lzRecover'); } catch (e3) { }
        notice('¡Listo! Tu contraseña se cambió. Ahora inicia sesión.');
        setTimeout(function () { location.href = 'login.html'; }, 1800);
      });
    });
    if (ident) show2();
  }

  function regPage(role) {
    var f = $('#registerForm');
    var city = myCity();
    if (!city) { location.replace('index.html'); return; }
    var chip = document.createElement('p');
    chip.className = 'muted';
    chip.innerHTML = '📍 Ciudad: <b>' + CITIES[city] + '</b> · <a href="index.html">cambiar</a>';
    f.parentNode.insertBefore(chip, f);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      withBusy(f, async function () {
        var d = new FormData(f);
        var v = function (n) { return String(d.get(n) || '').trim(); };
        var pw = String(d.get('password') || '');
        if (pw.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        if (pw !== d.get('confirm_password')) throw new Error('Las contraseñas no coinciden.');
        if (!/^\d{8}$/.test(v('dni'))) throw new Error('El DNI debe tener exactamente 8 dígitos.');
        var age = parseInt(v('age'), 10);
        var minAge = role === 'transporter' ? 18 : 15;
        if (!(age >= minAge && age <= 100)) throw new Error(role === 'transporter' ? 'Los pilotos deben ser mayores de 18 años.' : 'Debes tener al menos 15 años para registrarte.');
        if (!/^[0-9+\s-]{6,20}$/.test(v('phone'))) throw new Error('Ingresa un celular válido.');
        var meta = { role: role, full_name: v('full_name'), age: age, dni: v('dni'), phone: v('phone'), city: city };
        var file = null;
        if (role === 'transporter') {
          meta.motorcycle = v('motorcycle');
          meta.plate = v('plate').toUpperCase();
          meta.motorcycle_color = v('motorcycle_color');
          meta.service_types = d.getAll('service_types');
          if (!meta.service_types.length) throw new Error('Selecciona Taxi moto, Delivery o ambos.');
          file = f.profile_photo && f.profile_photo.files[0] ? f.profile_photo.files[0] : null;
          if (!file) throw new Error('Sube la foto de tu moto.');
          checkPhoto(file);
        }
        var r = await sb.auth.signUp({ email: v('email').toLowerCase(), password: pw, options: { data: meta } });
        if (r.error) throw r.error;
        if (r.data.user && r.data.user.identities && !r.data.user.identities.length)
          throw new Error('Ese correo ya está registrado. Inicia sesión.');
        if (r.data.session) {
          if (file) { try { await uploadPhoto(file, r.data.user.id); } catch (err) { console.error(err); } }
          notice(role === 'transporter' ? 'Cuenta creada. Ahora elige tu suscripción.' : 'Cuenta creada. Ya puedes solicitar servicios.');
          setTimeout(function () {
            location.href = role === 'transporter' ? 'suscripcion.html?role=transporter' : 'cliente.html';
          }, 900);
        } else {
          notice('Cuenta creada. Confirma tu correo y luego inicia sesión.');
          setTimeout(function () { location.href = 'login.html'; }, 3500);
        }
      });
    });
  }

  async function subscriptionPage() {
    var form = $('#subscriptionForm');
    var s = await session();
    if (!s) {
      notice('Inicia sesión para solicitar tu suscripción.', true);
      form.style.display = 'none';
      return;
    }
    var p = await myProfile(s.user.id);
    if (!p) { notice('No se encontró tu perfil.', true); return; }
    if (p.role === 'admin') { location.replace('admin.html'); return; }
    if (p.role === 'client') { location.replace('cliente.html'); return; }
    adaptNav(p);
    var PL = PLANS[p.role];
    $('#plans').innerHTML = PL.map(function (x, i) {
      return '<label class="plan"><input type="radio" name="plan" value="' + x.id + '"' + (i ? '' : ' checked') +
        '><span><b>' + x.label + '</b><small>' + x.days + ' días</small></span><strong>S/ ' + x.price + '</strong></label>';
    }).join('');
    if ($('#yapePhone') && C.YAPE_PHONE) $('#yapePhone').textContent = C.YAPE_PHONE;
    if ($('#yapeHolder') && C.YAPE_HOLDER) $('#yapeHolder').textContent = C.YAPE_HOLDER;

    var hist = document.createElement('section');
    hist.className = 'card';
    $('main').appendChild(hist);
    async function loadHist() {
      var r = await sb.from('subscriptions').select('*').eq('user_id', p.id).order('created_at', { ascending: false }).limit(10);
      if (r.error) throw r.error;
      var L = { pending: 'En revisión', active: 'Activa', rejected: 'Rechazada' };
      hist.innerHTML = '<h2>Mis solicitudes</h2>' + (r.data.length ? r.data.map(function (x) {
        return '<div class="service-card"><div class="row"><b>' + (x.plan === 'weekly' ? 'Semanal' : 'Mensual') + ' · ' + money(x.amount) +
          '</b><span class="pill">' + L[x.status] + '</span></div><small class="muted">Solicitada ' + fdate(x.created_at) +
          (x.status === 'active' ? ' · vence ' + fdate(x.expires_at) : '') + '</small></div>';
      }).join('') : '<div class="empty">Aún no tienes solicitudes.</div>');
    }
    loadHist().catch(function (e) { notice(friendly(e), true); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      withBusy(form, async function () {
        var plan = new FormData(form).get('plan');
        var pl = PL.filter(function (x) { return x.id === plan; })[0];
        var id = await rpc('request_subscription', { p_plan: plan });
        var msg = 'Hola, quiero activar mi suscripción ' + pl.label + ' (S/ ' + pl.price + ') en LANZEC MOTO EXPRESS.\n' +
          'Nombre: ' + p.full_name + '\nDNI: ' + p.dni + '\nCelular: ' + p.phone + '\nCorreo: ' + p.email + '\nTipo de cuenta: ' + 'Piloto' +
          '\nSolicitud: ' + String(id).slice(0, 8) + '\nAdjunto mi captura de pago de Yape' +
          (p.role === 'transporter' ? ' y la foto del frente de mi DNI.' : '.');
        var ac = null;
        try { var ar = await sb.rpc('activation_contact'); if (!ar.error && ar.data && ar.data.phone) ac = ar.data; } catch (e) { /* sin administrador marcado: se usa el número general */ }
        msg += '\nCiudad: ' + (CITIES[p.city] || p.city || '');
        var url = (ac ? waLink(ac.phone) : 'https://wa.me/' + (C.WHATSAPP || '')) + '?text=' + encodeURIComponent(msg);
        var box = $('#waBox');
        if (!box) { box = document.createElement('div'); box.id = 'waBox'; box.className = 'card'; form.parentNode.appendChild(box); }
        box.innerHTML = '<p>✅ Solicitud registrada. Abre WhatsApp y adjunta manualmente tu captura de pago' +
          (p.role === 'transporter' ? ' y la foto de tu DNI' : '') + '.</p><a class="btn" target="_blank" rel="noopener" href="' + esc(url) + '">Abrir WhatsApp</a>';
        window.open(url, '_blank', 'noopener');
        await loadHist();
      });
    });
  }

  async function clientPage() {
    var g = await guard(['client']);
    if (!g) return;
    adaptNav(g.profile);
    if (window.LanzecPush) window.LanzecPush.init(sb, notice);
    $('#welcome').textContent = 'Hola, ' + g.profile.full_name.split(' ')[0];
    var blocked = statusBlock(g.profile);
    var f = $('#requestForm');
    if (blocked) { notice(blocked, true); f.style.display = 'none'; return; }

    var gps = null;
    $('#origin').addEventListener('input', function () { gps = null; });
    $('#locate').addEventListener('click', function () {
      var b = $('#locate');
      if (!navigator.geolocation) return notice('Tu navegador no permite obtener la ubicación.', true);
      b.disabled = true;
      navigator.geolocation.getCurrentPosition(function (pos) {
        $('#origin').value = 'Ubicación GPS: ' + pos.coords.latitude.toFixed(6) + ', ' + pos.coords.longitude.toFixed(6);
        gps = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        b.disabled = false;
        notice('Ubicación agregada. Puedes añadir una referencia para ayudar al piloto.');
      }, function () {
        b.disabled = false;
        notice('No se pudo obtener tu ubicación. Escribe la dirección manualmente.', true);
      }, { enableHighAccuracy: true, timeout: 10000 });
    });

    function syncWhen() {
      var w = (f.querySelector('input[name=when]:checked') || {}).value;
      var o = $('#whenOther'), tm = f.elements['when_time'];
      if (o) o.style.display = w === 'other' ? '' : 'none';
      if (tm) tm.required = w === 'other';
    }
    $$('input[name=when]', f).forEach(function (r) { r.addEventListener('change', syncWhen); });
    syncWhen();

    enablePhotoZoom();
    var box = $('#myServices'), lastSig = '';
    function offersHtml(list) {
      if (!list.length) return '<div class="details"><small class="muted">Aún no hay ofertas. Los pilotos pueden aceptar tu precio u ofertar otro. Se actualiza solo.</small></div>';
      return '<div class="details"><b>Ofertas recibidas (' + list.length + ')</b>' + list.map(function (o, i) {
        return '<div class="row" style="margin-top:10px;flex-wrap:wrap"><div style="display:flex;gap:10px;align-items:center">' +
          (o.photo_path ? '<img alt="Foto de ' + esc(o.transporter_name) + '" title="Toca para ver la foto" data-zoom="' + esc(photoUrl(o.photo_path)) + '" data-caption="' + esc(o.transporter_name) + '" src="' + esc(photoUrl(o.photo_path)) + '" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:2px solid var(--cyan);cursor:zoom-in">' : '') +
          '<div><b>' + esc(o.transporter_name) + '</b>' + (i === 0 && list.length > 1 ? ' <span class="badge">Mejor precio</span>' : '') +
          '<br><small class="muted">' + esc(o.motorcycle || '') + ' · ' + esc(o.color || '') + '</small>' +
          '<br><small>' + (o.total_ratings ? '<span style="color:#ffd24a">★</span> <b>' + Number(o.avg_stars).toFixed(1) + '</b> (' + o.total_ratings + ')' : '<span class="muted">⭐ Nuevo</span>') + '</small></div></div>' +
          '<div style="display:flex;gap:10px;align-items:center"><strong style="font-size:1.3rem;color:var(--cyan)">' + money(o.price) +
          '</strong><button class="btn small" data-act="accept-offer" data-offer="' + o.offer_id + '" data-id="' + o.service_id + '">Aceptar</button></div></div>';
      }).join('') + '</div>';
    }
    var ratedMap = {}, histF = 'all', histC = { all: 0, done: 0, canc: 0 };
    function card(s, offers) {
      var c = contacts.get(s.id), actions = '';
      if (['requested', 'accepted'].indexOf(s.status) >= 0)
        actions = '<button class="btn danger small" data-act="cancel" data-id="' + s.id + '">Cancelar</button>';
      var etaHtml = s.status === 'accepted' && s.eta_min != null
        ? '<p class="eta">El piloto llega en <b>≈ ' + s.eta_min + ' min</b></p>' : '';
      var rateHtml = '';
      if (s.status === 'completed' && s.transporter_id) {
        var st0 = ratedMap[s.id];
        rateHtml = st0 ? '<p class="rate">Tu calificación: ' + starsTxt(st0) + '</p>'
          : '<p class="rate">Califica el servicio: ' + [1, 2, 3, 4, 5].map(function (n) {
            return '<button type="button" class="rate-btn" data-act="rate" data-id="' + s.id + '" data-stars="' + n + '" aria-label="' + n + ' estrellas">☆</button>';
          }).join('') + '</p>';
      }
      return '<div class="service-card"><div class="row"><span>' + codeTag(s) + '<span class="pill">' + TYPE[s.service_type] + '</span></span><span class="pill">' + ST[s.status] + '</span></div>' +
        stepBar(s) +
        '<p><b>' + place(s.origin) + '</b>' + (s.origin_reference ? ' <span class="muted">(' + esc(s.origin_reference) + ')</span>' : '') +
        '<br>→ ' + esc(s.destination) + (s.dest_reference ? ' <span class="muted">(' + esc(s.dest_reference) + ')</span>' : '') + '</p>' + deliveryInfo(s) +
        (s.status === 'requested' && s.returns_count > 0 ? '<p class="note">⚠️ El piloto canceló. Tu solicitud sigue activa y estamos buscando otro piloto.</p>' : '') +
        '<p>⏰ Para: <b>' + whenText(s) + '</b></p>' + etaHtml + rateHtml +
        '<p>' + (s.status === 'requested' ? 'Tu precio propuesto' : 'Precio acordado') + ': <b>' + money(s.final_price || s.proposed_price) + '</b> · Pago: ' + esc(s.payment_method) + '</p>' +
        (s.note ? '<p class="muted">' + esc(s.note) + '</p>' : '') +
        (s.status === 'requested' ? offersHtml(offers) : '') +
        (c ? '<div class="details">' + contactHtml(c, s, 'client') + '</div>' : '') +
        '<small class="muted">' + fdate(s.created_at) + '</small>' +
        (actions ? '<div class="actions">' + actions + '</div>' : '') + '</div>';
    }
    var refresh = poll(async function (force) {
      var r = await sb.from('services').select('*').eq('client_id', g.user.id).order('created_at', { ascending: false }).limit(50);
      if (r.error) throw r.error;
      var of = await sb.rpc('client_offers_v2');
      if (of.error) of = await sb.rpc('client_offers');
      if (of.error) throw of.error;
      var byS = {};
      (of.data || []).forEach(function (o) { (byS[o.service_id] = byS[o.service_id] || []).push(o); });
      await loadContacts(r.data);
      var pending = r.data.some(function (s) { return s.status === 'requested' || s.status === 'countered'; });
      var sbtn = $('button[type=submit]', f), pn = $('#pendingNote');
      if (sbtn) sbtn.disabled = pending;
      if (pending && !pn && sbtn) {
        sbtn.insertAdjacentHTML('beforebegin', '<p id="pendingNote" class="note">Ya tienes una solicitud en espera. Podrás pedir otro servicio cuando un piloto la acepte o la canceles.</p>');
      } else if (!pending && pn) pn.remove();
      try {
        var rr = await sb.from('ratings').select('service_id,stars').eq('client_id', g.user.id);
        if (!rr.error) { ratedMap = {}; (rr.data || []).forEach(function (x) { ratedMap[x.service_id] = x.stars; }); }
      } catch (e) { }
      var sig = JSON.stringify(r.data.map(function (s) { return [s.id, s.status, s.final_price, s.eta_min, s.returns_count]; })) +
        JSON.stringify((of.data || []).map(function (o) { return [o.offer_id, o.price, o.avg_stars]; })) + contacts.size +
        JSON.stringify(ratedMap) + histF;
      if (sig === lastSig && !force) return;
      lastSig = sig;
      histC = await loadCounts('client_id', g.user.id);
      var isAct = function (s) { return ['requested', 'countered', 'accepted', 'in_progress'].indexOf(s.status) >= 0; };
      var act = r.data.filter(isAct), hist = r.data.filter(function (s) { return !isAct(s); });
      var ab = $('#activeBox'), ac = $('#activeServices');
      if (ab && ac) { ab.style.display = act.length ? '' : 'none'; ac.innerHTML = act.map(function (s) { return card(s, byS[s.id] || []); }).join(''); }
      var shown = histF === 'done' ? hist.filter(function (s) { return s.status === 'completed'; })
        : histF === 'canc' ? hist.filter(function (s) { return s.status === 'cancelled'; }) : hist;
      box.innerHTML = histBar(histF, histC) +
        (shown.length ? shown.map(function (s) { return card(s, byS[s.id] || []); }).join('') : '<div class="empty">' + (hist.length ? 'No hay servicios en esta lista.' : 'Aún no tienes servicios anteriores.') + '</div>');
      var hs = $('#histSummary'); if (hs) hs.textContent = histSummary(histC);
    }, 8000);
    bindActions(box, function () { lastSig = ''; return refresh(true); });
    if ($('#activeServices')) bindActions($('#activeServices'), function () { lastSig = ''; return refresh(true); });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-hf]');
      if (b) { histF = b.dataset.hf; lastSig = ''; refresh(true); }
    });
    live(['services'], function () { refresh(); });

    function syncType() {
      var del = f.elements.service_type && f.elements.service_type.value === 'delivery';
      var bx = $('#deliveryBox'); if (bx) bx.style.display = del ? '' : 'none';
      var lo = $('#lblOrigin'), ld = $('#lblDest'), co = $('#collectAmt');
      if (lo) lo.textContent = del ? 'Dónde recoger el paquete' : 'Origen';
      if (ld) ld.textContent = del ? 'Dónde entregar' : 'Destino';
      if (co) co.style.display = f.elements.collect && f.elements.collect.value === 'yes' ? '' : 'none';
    }
    f.addEventListener('change', function (e) { if (e.target.name === 'service_type' || e.target.name === 'collect') syncType(); });
    syncType();
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      withBusy(f, async function () {
        if ($('#pendingNote')) throw new Error('Ya tienes una solicitud en espera. Acéptala o cancélala antes de pedir otra.');
        var d = new FormData(f);
        if (!String(d.get('proposed_price') || '').trim()) throw new Error('Escribe tu precio.');
        var price = parseFloat(d.get('proposed_price'));
        if (!(price >= 0.5 && price <= 500)) throw new Error('El precio debe estar entre S/ 0.50 y S/ 500.');
        if (!String(d.get('origin_reference') || '').trim()) throw new Error('Escribe una referencia del origen.');
        var needed = null, w = d.get('when');
        if (w === 'in30') needed = new Date(Date.now() + 30 * 6e4).toISOString();
        else if (w === 'other') needed = limaIso(d.get('when_day'), d.get('when_time'));
        var isDel = d.get('service_type') === 'delivery', del = null;
        if (isDel) {
          var item = String(d.get('delivery_item') || '').trim();
          var rn = String(d.get('receiver_name') || '').trim(), rp = String(d.get('receiver_phone') || '').replace(/[^\d+]/g, '');
          if (!item) throw new Error('Escribe qué se envía.');
          if (!rn) throw new Error('Escribe el nombre de quien recibe.');
          if (rp.replace(/\D/g, '').length < 9) throw new Error('Escribe el celular de quien recibe (9 dígitos).');
          var ca = d.get('collect') === 'yes' ? parseFloat(d.get('collect_amount')) : 0;
          if (d.get('collect') === 'yes' && !(ca > 0 && ca <= 5000)) throw new Error('Escribe el monto a cobrar al entregar (hasta S/ 5000).');
          del = { delivery_item: item, delivery_size: d.get('delivery_size') || 'small', collect_amount: ca || 0, rn: rn, rp: rp };
        }
        var row = {
          client_id: g.user.id, service_type: d.get('service_type'),
          origin: String(d.get('origin')).trim(), origin_reference: String(d.get('origin_reference') || '').trim() || null,
          destination: String(d.get('destination')).trim(), payment_method: d.get('payment_method'),
          dest_reference: String(d.get('dest_reference') || '').trim() || null,
          dest_link: String(d.get('dest_link') || '').trim() || null,
          note: String(d.get('note') || '').trim() || null, proposed_price: price, needed_at: needed
        };
        if (row.dest_link && !MAPS_OK.test(row.dest_link)) throw new Error('El enlace del destino debe ser de Google Maps (por ejemplo maps.app.goo.gl/…).');
        var rowGps = Object.assign({}, row);
        if (gps) { rowGps.origin_lat = gps.lat; rowGps.origin_lng = gps.lng; }
        if (del) { rowGps.delivery_item = del.delivery_item; rowGps.delivery_size = del.delivery_size; rowGps.collect_amount = del.collect_amount; }
        var r = await sb.from('services').insert(rowGps).select('id').maybeSingle();
        if (r.error && /dest_reference|dest_link|origin_lat|origin_lng|column/i.test(r.error.message) && !del) {
          var row2 = Object.assign({}, row); delete row2.dest_reference; delete row2.dest_link;
          r = await sb.from('services').insert(row2).select('id').maybeSingle();
        }
        if (r.error) {
          if (/row-level security/i.test(r.error.message))
            throw new Error('No se pudo enviar: ya tienes otra solicitud en espera (acéptala o cancélala primero).');
          throw r.error;
        }
        if (del && r.data && r.data.id) {
          var rr = await sb.from('service_receivers').insert({ service_id: r.data.id, receiver_name: del.rn, receiver_phone: del.rp });
          if (rr.error) notice('Solicitud enviada, pero no se guardó quién recibe. Avísalo al piloto por WhatsApp.', true);
          else notice('Solicitud enviada. Espera la respuesta de un piloto.');
        } else notice('Solicitud enviada. Espera la respuesta de un piloto.');
        gps = null;
        f.reset();
        syncWhen(); syncType();
        lastSig = '';
        await refresh(true);
      });
    });
  }

  async function transporterPage() {
    var g = await guard(['transporter']);
    if (!g) return;
    var uid = g.user.id;
    adaptNav(g.profile);
    if (window.LanzecPush) window.LanzecPush.init(sb, notice);
    $('#welcome').textContent = g.profile.full_name;
    var blocked = statusBlock(g.profile);
    var hasSub = await countdown(uid);
    var box = $('#requests');

    var tp = await sb.from('transporter_profiles').select('*').eq('user_id', uid).maybeSingle();
    var t = tp.data;
    if (t && me) { me.motorcycle = t.motorcycle; me.plate = t.plate; me.motorcycle_color = t.motorcycle_color; }
    if (t && $('#motoLine')) $('#motoLine').textContent = [t.motorcycle, t.plate, t.motorcycle_color].filter(Boolean).join(' · ');
    enablePhotoZoom();
    var avatar = null;
    function setAvatar(path) {
      var url = photoUrl(path);
      if (!avatar) {
        ($('#avatarSlot') || $('#welcome').parentNode).insertAdjacentHTML($('#avatarSlot') ? 'beforeend' : 'afterbegin', '<img class="avatar" id="myAvatar" alt="Tu foto" title="Toca para ver tu foto" style="width:64px;height:64px;object-fit:cover;cursor:zoom-in">');
        avatar = $('#myAvatar');
      }
      avatar.src = url;
      avatar.dataset.zoom = url;
      avatar.dataset.caption = 'Tu foto de perfil';
    }
    if (t && t.photo_path) setAvatar(t.photo_path);
    if (t) {
      var pc = document.createElement('details');
      pc.className = 'card fotobar';
      pc.innerHTML = '<summary>' + (t.photo_path ? 'Cambiar foto de perfil' : 'Foto de perfil') + '</summary><div class="inner">' +
        '<p class="muted">' + (t.photo_path ? 'Elige una foto nueva: verás cómo queda antes de guardarla. ' : 'Sube tu foto para que los clientes te reconozcan. ') + 'JPG, PNG o WEBP, máx. 5 MB.</p>' +
        '<form><div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">' +
        '<img id="photoPrev" alt="Vista previa" hidden style="width:96px;height:96px;border-radius:50%;object-fit:cover;border:2px solid var(--cyan)">' +
        '<input type="file" accept="image/jpeg,image/png,image/webp" required style="flex:1 1 220px"></div>' +
        '<button class="btn" type="submit">Guardar foto</button></form></div>';
      var rl = $('main > a.btn.ghost[href="reclamos.html"]');
      $('main').insertBefore(pc, rl);
      var pf = $('form', pc), pin = $('input', pf), prev = $('#photoPrev', pc), prevUrl = null;
      function clearPrev() {
        if (prevUrl) { URL.revokeObjectURL(prevUrl); prevUrl = null; }
        prev.hidden = true;
        prev.removeAttribute('src');
      }
      pin.addEventListener('change', function () {
        clearPrev();
        var f = pin.files[0];
        if (!f) return;
        try { checkPhoto(f); } catch (err) { pin.value = ''; notice(friendly(err), true); return; }
        prevUrl = URL.createObjectURL(f);
        prev.src = prevUrl;
        prev.hidden = false;
      });
      pf.addEventListener('submit', function (e) {
        e.preventDefault();
        withBusy(pf, async function () {
          var path = await uploadPhoto(pin.files[0], uid);
          setAvatar(path);
          pin.value = '';
          clearPrev();
          $('summary', pc).textContent = 'Cambiar foto de perfil';
          notice('Foto actualizada correctamente.');
        });
      });
    }

    if (blocked) { var ac0 = $('#availCard'); if (ac0) ac0.style.display = 'none'; var lc0 = $('#locCard'); if (lc0) lc0.style.display = 'none'; notice(blocked, true); box.innerHTML = '<div class="empty">' + esc(blocked) + '</div>'; return; }
    if (!hasSub) notice('Tu suscripción no está activa. Renueva para recibir nuevas solicitudes.', true);

    /* ---------- ubicación del piloto (solo con el panel abierto) ---------- */
    var loc = null, locT = 0, locState = 'off', etaSent = {}, ratedMap = {}, histF = 'all', histC = { all: 0, done: 0, canc: 0 }, ratingT = 0;
    function renderLoc() {
      var el = $('#locCard'); if (!el) return;
      if (locState === 'on') el.innerHTML = '<span><b>Mi ubicación</b> <span class="av-on">activa</span></span>';
      else if (locState === 'blocked') el.innerHTML = '<span><b>Mi ubicación</b> <small class="muted">bloqueada. Actívala en los permisos del sitio (candado junto a la dirección) y recarga la página.</small></span>';
      else el.innerHTML = '<span><b>Mi ubicación</b></span><button class="btn small" id="btnLoc" type="button">Activar mi ubicación</button>';
      var b = $('#btnLoc'); if (b) b.addEventListener('click', function () { b.disabled = true; readLoc(function () { if (b) b.disabled = false; }); });
    }
    function readLoc(cb) {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(function (p) {
        loc = { lat: p.coords.latitude, lng: p.coords.longitude }; locT = Date.now(); locState = 'on'; renderLoc();
        if (cb) cb(true);
      }, function (e) {
        if (e && e.code === 1) { locState = 'blocked'; loc = null; renderLoc(); }
        else if (locState === 'off') notice('No se pudo obtener tu ubicación. Intenta de nuevo.', true);
        if (cb) cb(false);
      }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
    }
    async function initLoc() {
      var el = $('#locCard');
      if (!navigator.geolocation) { if (el) el.style.display = 'none'; return; }
      try {
        var pm = navigator.permissions && await navigator.permissions.query({ name: 'geolocation' });
        if (pm) {
          if (pm.state === 'granted') { locState = 'on'; renderLoc(); readLoc(function () { lastSig = ''; refresh(); }); return; }
          if (pm.state === 'denied') { locState = 'blocked'; renderLoc(); return; }
        }
      } catch (e) { }
      locState = 'off'; renderLoc();
    }
    async function loadRating() {
      ratingT = Date.now();
      var rl = $('#ratingLine'); if (!rl) return;
      try {
        var r = await sb.rpc('pilot_ratings', { p_ids: [uid] });
        if (r.error) throw r.error;
        var x = (r.data || [])[0];
        rl.innerHTML = x ? starsTxt(Math.round(Number(x.avg_stars))) + ' ' + Number(x.avg_stars).toFixed(1) + ' (' + x.total + ' calificaciones)' : 'Sin calificaciones aún';
      } catch (e) { rl.textContent = ''; }
    }
    loadRating();

    /* ---------- disponibilidad del piloto ---------- */
    var amAvail = true, schedT = null, availTimer = null;
    var hm = function (d) { return new Date(d).toLocaleTimeString('en-US', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit', hour12: true }); };
    function renderAvail() {
      var st = $('#availStatus'), info = $('#schedInfo'), b1 = $('#btnAvail'), b2 = $('#btnUnavail');
      if (!st) return;
      st.innerHTML = amAvail
        ? '<b style="color:#35d58a">Disponible</b>'
        : '<b style="color:#ff6577">No disponible</b>';
      var s = schedT && schedT.sched_start && schedT.sched_end && new Date(schedT.sched_end) > Date.now() ? schedT : null;
      info.textContent = s ? 'Horario: ' + hm(s.sched_start) + ' a ' + hm(s.sched_end) : '';
      var cb = $('#btnClearSched'); if (cb) cb.style.display = s ? '' : 'none';
      b1.style.opacity = amAvail ? '1' : '.55'; b2.style.opacity = amAvail ? '.55' : '1';
      b1.style.outline = amAvail ? '2px solid #fff' : 'none'; b2.style.outline = amAvail ? 'none' : '2px solid #fff';
    }
    function scheduleBoundary() {
      clearTimeout(availTimer);
      if (!schedT) return;
      var now = Date.now();
      var next = [schedT.sched_start, schedT.sched_end].map(function (x) { return x ? new Date(x).getTime() : 0; })
        .filter(function (t) { return t > now; }).sort(function (a, b) { return a - b; })[0];
      if (next && next - now < 2e9) availTimer = setTimeout(function () { lastSig = ''; refresh(true); }, next - now + 1500);
    }
    async function loadAvail() {
      try {
        var r = await sb.rpc('my_available');
        if (r.error) throw r.error;
        amAvail = !!r.data;
        var tr = await sb.from('transporter_profiles').select('available,sched_start,sched_end').eq('user_id', uid).maybeSingle();
        if (!tr.error) schedT = tr.data;
        renderAvail();
        scheduleBoundary();
      } catch (e) { console.warn('disponibilidad', e); }
    }
    async function setAvail(v) {
      try {
        await rpc('set_my_available', { p_available: v });
        notice(v ? 'Ahora estás disponible.' : 'Ahora estás no disponible.');
        lastSig = ''; await refresh(true);
      } catch (e) { notice(friendly(e), true); }
    }
    if ($('#availCard')) {
      $('#btnAvail').addEventListener('click', function () { setAvail(true); });
      $('#btnUnavail').addEventListener('click', function () { setAvail(false); });
      var sf = $('#schedForm');
      sf.addEventListener('submit', function (e) {
        e.preventDefault();
        withBusy(sf, async function () {
          var d = new FormData(sf), f1 = d.get('from'), t1 = d.get('to');
          var l = new Date(Date.now() - 5 * 36e5);
          var ymd = l.getUTCFullYear() + '-' + pad(l.getUTCMonth() + 1) + '-' + pad(l.getUTCDate());
          var a = new Date(ymd + 'T' + f1 + ':00-05:00'), b = new Date(ymd + 'T' + t1 + ':00-05:00');
          if (isNaN(a) || isNaN(b)) throw new Error('Elige la hora de inicio y la de fin.');
          if (b <= a) throw new Error('La hora final debe ser mayor que la inicial.');
          if (b <= Date.now()) throw new Error('La hora final ya pasó. Elige una posterior a la hora actual.');
          await rpc('set_my_schedule', { p_from: a.toISOString(), p_to: b.toISOString() });
          notice('Horario de hoy guardado.');
          lastSig = ''; await refresh(true);
        });
      });
      $('#btnClearSched').addEventListener('click', async function () {
        try { await rpc('clear_my_schedule'); notice('Horario quitado.'); lastSig = ''; await refresh(true); }
        catch (e) { notice(friendly(e), true); }
      });
    }

    function availCard(s, mo) {
      var has = mo && mo.status === 'pending';
      return '<div class="service-card"><div class="row"><span>' + codeTag(s) + '<span class="pill">' + TYPE[s.service_type] + '</span></span><b>' + money(s.proposed_price) + '</b></div>' +
        '<p><b>' + place(s.origin) + '</b>' + (s.origin_reference ? ' <span class="muted">(' + esc(s.origin_reference) + ')</span>' : '') +
        '<br>→ ' + esc(s.destination) + (s.dest_reference ? ' <span class="muted">(' + esc(s.dest_reference) + ')</span>' : '') + '</p>' + deliveryInfo(s) +
        '<p>⏰ Para: <b>' + whenText(s) + '</b></p>' +
        '<p class="muted">' + (loc && s.origin_lat != null ? 'A <b>' + kmTxt(haversineKm(loc.lat, loc.lng, s.origin_lat, s.origin_lng)) + '</b> de ti' : 'Distancia no disponible') + '</p>' +
        '<p class="muted">Cliente: ' + esc(s.client_name || '—') + ' · Pago: ' + esc(s.payment_method) + '</p>' +
        (s.note ? '<p class="muted">' + esc(s.note) + '</p>' : '') +
        mapsBtns(s) +
        (has ? '<p>Tu oferta: <b>' + money(mo.price) + '</b> · esperando que el cliente elija.</p>' : '') +
        '<div class="actions"><button class="btn small" data-act="accept" data-id="' + s.id + '">Aceptar ' + money(s.proposed_price) + '</button></div>' +
        '<div class="actions"><input type="number" min="0.5" max="500" step="0.5" placeholder="Tu oferta S/" style="max-width:170px" aria-label="Tu oferta">' +
        '<button class="btn secondary small" data-act="offer" data-id="' + s.id + '">' + (has ? 'Actualizar oferta' : 'Enviar oferta') + '</button>' +
        (has ? '<button class="btn ghost small" data-act="withdraw-offer" data-id="' + s.id + '">Retirar oferta</button>' : '') + '</div>' +
        '<small class="muted">' + fdate(s.created_at) + '</small></div>';
    }
    function mineCard(s) {
      var c = contacts.get(s.id), acts = '';
      if (s.status === 'accepted')
        acts = '<button class="btn small" data-act="start" data-id="' + s.id + '">Iniciar servicio</button>' +
          '<button class="btn danger small" data-act="cancel" data-id="' + s.id + '">Cancelar</button>';
      if (s.status === 'in_progress')
        acts = '<button class="btn small" data-act="finish" data-id="' + s.id + '">Finalizar servicio</button>';
      return '<div class="service-card"><div class="row"><span>' + codeTag(s) + '<span class="pill">' + TYPE[s.service_type] + '</span></span><span class="pill">' + ST[s.status] + '</span></div>' +
        '<p><b>' + place(s.origin) + '</b>' + (s.origin_reference ? ' <span class="muted">(' + esc(s.origin_reference) + ')</span>' : '') +
        '<br>→ ' + esc(s.destination) + (s.dest_reference ? ' <span class="muted">(' + esc(s.dest_reference) + ')</span>' : '') + '</p>' + deliveryInfo(s) +
        (s.status === 'accepted' || s.status === 'in_progress' ? mapsBtns(s) : '') +
        '<p>⏰ Para: <b>' + whenText(s) + '</b></p>' +
        (s.status === 'completed' ? '<p class="rate">' + (ratedMap[s.id] ? 'Calificación: ' + starsTxt(ratedMap[s.id]) : '<span class="muted">Sin calificar</span>') + '</p>' : '') +
        '<p>Precio: <b>' + money(s.final_price || s.proposed_price) + '</b> · Pago: ' + esc(s.payment_method) + '</p>' +
        (s.note ? '<p class="muted">' + esc(s.note) + '</p>' : '') +
        (c ? '<div class="details"><small class="muted">Cliente</small>' + contactHtml(c, s, 'pilot') + '</div>' : '') +
        (acts ? '<div class="actions">' + acts + '</div>' : '') + '</div>';
    }

    var incomeT = 0;
    async function loadIncome() {
      incomeT = Date.now();
      var box2 = $('#incomeCard'); if (!box2) return;
      try {
        var L = new Date(Date.now() - 5 * 3600e3);                       // reloj de Lima
        var d0 = Date.UTC(L.getUTCFullYear(), L.getUTCMonth(), L.getUTCDate()) + 5 * 3600e3;
        var dow = (L.getUTCDay() + 6) % 7;                               // lunes = 0
        var wk0 = d0 - dow * 864e5;
        var mo0 = Date.UTC(L.getUTCFullYear(), L.getUTCMonth(), 1) + 5 * 3600e3;
        var r = await sb.from('services').select('final_price,proposed_price,updated_at')
          .eq('transporter_id', uid).eq('status', 'completed').gte('updated_at', new Date(Math.min(mo0, wk0)).toISOString()).limit(2000);
        if (r.error) throw r.error;
        var t = { d: [0, 0], w: [0, 0], m: [0, 0] };
        (r.data || []).forEach(function (x) {
          var ts = new Date(x.updated_at).getTime(), v = Number(x.final_price || x.proposed_price || 0);
          if (ts >= d0) { t.d[0] += v; t.d[1]++; }
          if (ts >= wk0) { t.w[0] += v; t.w[1]++; }
          if (ts >= mo0) { t.m[0] += v; t.m[1]++; }
        });
        var cell = function (lbl, a) { return '<div class="stat" style="padding:8px 6px;text-align:center"><b style="font-size:1.1rem">' + money(a[0]) + '</b><span style="font-size:.75rem">' + lbl + '<br>' + a[1] + ' serv.</span></div>'; };
        box2.innerHTML = '<div class="arow"><b>💰 Mis ingresos</b> <small class="muted">servicios completados</small></div>' +
          '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px">' + cell('Hoy', t.d) + cell('Semana', t.w) + cell('Mes', t.m) + '</div>';
      } catch (e) { box2.style.display = 'none'; }
    }

    var lastSig = '';
    var refresh = poll(async function (force) {
      if (force || Date.now() - incomeT > 45000) loadIncome();
      await loadAvail();
      var r = await sb.from('services').select('*').order('created_at', { ascending: false }).limit(100);
      if (r.error) throw r.error;
      var ro = await sb.from('offers').select('*').eq('transporter_id', uid);
      if (ro.error) throw ro.error;
      var ae = document.activeElement;
      if (!force && ae && ae.tagName === 'INPUT' && box.contains(ae)) return;
      var offerBy = {};
      ro.data.forEach(function (o) { offerBy[o.service_id] = o; });
      var mine = r.data.filter(function (s) { return s.transporter_id === uid; });
      var avail = r.data.filter(function (s) { return s.status === 'requested'; });
      await loadContacts(mine);
      if (loc) mine.forEach(function (s) {
        if ((s.status === 'accepted' || s.status === 'in_progress') && s.eta_min == null && s.origin_lat != null && !etaSent[s.id]) {
          etaSent[s.id] = 1;
          var km = haversineKm(loc.lat, loc.lng, s.origin_lat, s.origin_lng);
          sb.rpc('set_service_eta', { p_service: s.id, p_km: Math.round(km * 100) / 100, p_min: etaMinutes(km) }).then(function () { }, function () { });
        }
      });
      if (locState === 'on' && Date.now() - locT > 60000) readLoc(function (ok) { if (ok) refresh(); });
      if (Date.now() - ratingT > 60000) { ratingT = Date.now(); loadRating(); }
      try {
        var rr = await sb.from('ratings').select('service_id,stars').eq('transporter_id', uid);
        if (!rr.error) { ratedMap = {}; (rr.data || []).forEach(function (x) { ratedMap[x.service_id] = x.stars; }); }
      } catch (e) { }
      var sig = JSON.stringify(r.data.map(function (s) { return [s.id, s.status, s.transporter_id, s.eta_min]; })) +
        JSON.stringify(ro.data.map(function (o) { return [o.service_id, o.price, o.status]; })) + contacts.size + (amAvail ? 'A' : 'N') +
        JSON.stringify(ratedMap) + histF + (loc ? Math.round(loc.lat * 200) + ',' + Math.round(loc.lng * 200) : '-');
      if (sig === lastSig && !force) return;
      lastSig = sig;
      histC = await loadCounts('transporter_id', uid);
      var mineShown = histF === 'done' ? mine.filter(function (s) { return s.status === 'completed'; })
        : histF === 'canc' ? mine.filter(function (s) { return s.status === 'cancelled'; }) : mine;
      box.innerHTML =
        '<h3>Disponibles (' + avail.length + ')</h3>' +
        (avail.length ? avail.map(function (s) { return availCard(s, offerBy[s.id]); }).join('') : '<div class="empty">' +
          (!hasSub ? 'Activa tu suscripción para ver solicitudes. <a href="suscripcion.html?role=transporter">Suscripciones</a>' :
            !amAvail ? 'Estás no disponible. Pulsa «Disponible» para ver y recibir solicitudes.' :
            'No hay solicitudes compatibles por ahora. Se actualiza al instante.') + '</div>') +
        '<h3 class="section-title">Mis servicios</h3>' + histBar(histF, histC) +
        (mineShown.length ? mineShown.map(mineCard).join('') : '<div class="empty">' + (mine.length ? 'No hay servicios en esta lista.' : 'Aún no has tomado servicios.') + '</div>') +
        '<p class="muted" style="text-align:center;font-size:.85rem;margin:8px 0">' + histSummary(histC) + '</p>';
    }, 8000);
    bindActions(box, function () { lastSig = ''; return refresh(true); });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-hf]');
      if (b) { histF = b.dataset.hf; lastSig = ''; refresh(true); }
    });
    live(['services', 'offers'], function () { refresh(); });
    initLoc();
  }

  async function complaintsPage() {
    var g = await guard(null);
    if (!g) return;
    adaptNav(g.profile);
    var f = $('#complaintForm');
    var inp = f.elements['service_id'];
    var sv = await sb.from('services').select('id,code_num,service_type,origin,destination,created_at')
      .or('client_id.eq.' + g.user.id + ',transporter_id.eq.' + g.user.id).order('created_at', { ascending: false }).limit(30);
    var sel = document.createElement('select');
    sel.name = 'service_id';
    sel.innerHTML = '<option value="">Ninguno</option>' + ((sv.data || []).map(function (s) {
      return '<option value="' + s.id + '">' + (s.code_num ? 'LZ-' + s.code_num + ' · ' : '') + TYPE[s.service_type] + ' · ' + esc(s.origin.slice(0, 30)) + ' → ' + esc(s.destination.slice(0, 30)) + ' · ' + fdate(s.created_at) + '</option>';
    }).join(''));
    if (inp) {
      var lab = inp.closest('label');
      inp.replaceWith(sel);
      if (lab && lab.firstChild) lab.firstChild.textContent = 'Servicio relacionado (opcional)';
    }
    var list = document.createElement('section');
    list.className = 'card';
    list.style.cssText = 'max-width:760px;margin-inline:auto';
    $('main').appendChild(list);
    async function loadList() {
      var r = await sb.from('complaints').select('*').eq('user_id', g.user.id).order('created_at', { ascending: false }).limit(20);
      if (r.error) throw r.error;
      var L = { open: 'Abierto', in_review: 'En revisión', resolved: 'Resuelto' };
      list.innerHTML = '<h2>Mis reclamos</h2>' + (r.data.length ? r.data.map(function (c) {
        return '<div class="service-card"><div class="row"><b>' + esc(c.reason) + '</b><span class="pill">' + L[c.status] + '</span></div><p>' +
          esc(c.description) + '</p>' + (c.admin_reply ? '<p class="details">💬 <b>Respuesta de LANZEC:</b> ' + esc(c.admin_reply) + '</p>' : '') + '<small class="muted">' + fdate(c.created_at) + '</small></div>';
      }).join('') : '<div class="empty">No has enviado reclamos.</div>');
    }
    loadList().catch(function (e) { notice(friendly(e), true); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      withBusy(f, async function () {
        var d = new FormData(f);
        var r = await sb.from('complaints').insert({
          user_id: g.user.id, reason: d.get('reason'),
          service_id: d.get('service_id') || null, description: String(d.get('description')).trim()
        });
        if (r.error) throw r.error;
        notice('Reclamo enviado. Administración lo revisará.');
        f.reset();
        await loadList();
      });
    });
  }

  async function adminPage() {
    var g = await guard(['admin']);
    if (!g) return;
    adaptNav(g.profile);
    if (window.LanzecPush) window.LanzecPush.init(sb, notice);
    $('#welcome').textContent = 'Panel de administración';
    enablePhotoZoom();
    var myCityAdm = g.profile.admin_city || null;           // null = administrador general
    var isSuper = !myCityAdm;
    var isMgr = document.body.getAttribute('data-mode') === 'manager';
    if (myCityAdm && !isMgr) { location.replace('encargado.html'); return; }
    if (!myCityAdm && isMgr) { location.replace('admin.html'); return; }
    if (myCityAdm) {
      $('#welcome').innerHTML = isMgr
        ? 'Hola, ' + esc(firstName(g.profile.full_name)) + ' <span class="cityrole">ENCARGADO/A · ' + esc((CITIES[myCityAdm] || myCityAdm).toUpperCase()) + '</span>'
        : 'Panel de administración <span class="cityrole">ADMINISTRADOR DE ' + esc((CITIES[myCityAdm] || myCityAdm).toUpperCase()) + '</span>';
      var cf0 = $('#cityFilter');
      if (cf0) { cf0.value = myCityAdm; cf0.style.display = 'none'; }
    } else {
      if ($('#navAdmins')) $('#navAdmins').style.display = '';
      if ($('#navInact')) $('#navInact').style.display = '';
    }


    /* ---------- v14: Inactivos (solo administrador general) ---------- */
    var inact = { role: 'transporter', rows: [] };
    function agoTxt(d) {
      if (!d) return null;
      var n = Math.floor((Date.now() - new Date(d).getTime()) / 864e5);
      return n <= 0 ? 'hoy' : n === 1 ? 'hace 1 día' : 'hace ' + n + ' días';
    }
    function appLink() { return location.href.split('#')[0].split('?')[0].replace(/[^\/]*$/, '') || 'https://lanzec-motoexpress-peru.github.io/lanzec/'; }
    function inviteMsg(u) {
      var c = CITIES[u.city] || u.city || 'tu ciudad', nm = firstName(u.name);
      if (u.role === 'client') return 'Hola ' + nm + ' 👋, te saludamos de LANZEC MOTO EXPRESS. ¿Necesitas un taxi moto o enviar un paquete? Pide tu servicio, pon tu propio precio y los pilotos te hacen ofertas 🏍️\n' + appLink();
      if (!u.has_sub) return 'Hola ' + nm + ' 👋, te escribimos de LANZEC MOTO EXPRESS. Hay clientes pidiendo servicios en ' + c + '. Renueva tu suscripción por Yape al 963334595 y vuelve a recibir solicitudes 🏍️\n' + appLink();
      return 'Hola ' + nm + ' 👋, te escribimos de LANZEC MOTO EXPRESS. Vimos que hace unos días no entras a la app y hay clientes pidiendo servicios en ' + c + '. Entra, marca «Disponible» y empieza a recibir solicitudes 🏍️\n' + appLink();
    }
    function renderInactive() {
      var box = $('#adminInactive'); if (!box) return;
      var CFi = ($('#inactCity') || {}).value || '';
      var all = inact.rows.filter(function (u) { return !CFi || u.city === CFi; });
      var P = all.filter(function (u) { return u.role === 'transporter'; }), C = all.filter(function (u) { return u.role === 'client'; });
      var bp = $('#inactTabP'), bc = $('#inactTabC');
      if (bp) { bp.textContent = '🏍️ Pilotos (' + P.length + ')'; bp.className = 'btn small' + (inact.role === 'transporter' ? '' : ' secondary'); }
      if (bc) { bc.textContent = '🙋 Clientes (' + C.length + ')'; bc.className = 'btn small' + (inact.role === 'client' ? '' : ' secondary'); }
      if ($('#cnt-inact')) $('#cnt-inact').textContent = '(' + all.length + ')';
      var days = ($('#inactDays') || {}).value || '7';
      if ($('#inactNote')) $('#inactNote').textContent = inact.role === 'transporter'
        ? 'Pilotos aprobados sin entrar a la app ni ofertar ni trabajar en ' + days + ' días o más. «Nunca desde la novedad» = no han abierto la app desde que existe este registro.'
        : 'Clientes que no piden un servicio hace ' + days + ' días o más.';
      var list = inact.role === 'transporter' ? P : C;
      box.innerHTML = list.length ? list.map(function (u) {
        var seen = agoTxt(u.last_seen), act = agoTxt(u.last_activity), inv = agoTxt(u.invited_at);
        var lines = [];
        if (u.role === 'transporter') {
          lines.push('Última vez en la app: ' + (seen || 'nunca desde la novedad'));
          lines.push('Última oferta o servicio: ' + (agoTxt(u.last_service) || 'sin servicios'));
          lines.push('Completados: ' + (u.services || 0));
          lines.push(u.has_sub ? 'Suscripción vigente' + (u.sub_expires ? ' hasta ' + new Date(u.sub_expires).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' }) : '') : 'Sin suscripción activa');
          lines.push(u.available ? '🟢 Marcado disponible' : 'No disponible');
        } else {
          lines.push('Último pedido: ' + (agoTxt(u.last_service) || 'nunca pidió'));
          lines.push('Servicios pedidos: ' + (u.services || 0));
          lines.push('Última vez en la app: ' + (seen || 'nunca desde la novedad'));
        }
        var ph = String(u.phone || '').replace(/\D/g, '');
        return '<div class="admin-row"><div class="row"><b>' + esc(u.name) + '</b><span class="pill">' + esc(CITIES[u.city] || u.city || '') + '</span></div>' +
          '<small>' + lines.map(esc).join(' · ') + (inv ? ' · <b>Invitado ' + inv + '</b>' : '') + '</small>' +
          '<div class="actions">' +
          (ph ? '<button class="btn small" data-a="invite" data-id="' + u.user_id + '">💬 ' + (inv ? 'Invitar de nuevo' : 'Invitar a volver') + '</button>' +
            '<a class="btn ghost small" href="tel:' + esc(ph) + '">📞 Llamar</a>' : '<small>Sin celular registrado</small>') +
          '</div></div>';
      }).join('') : '<div class="empty">Nadie inactivo en esta lista 🎉</div>';
    }
    async function loadInactive() {
      var box = $('#adminInactive'); if (!box) return;
      var days = parseInt(($('#inactDays') || {}).value, 10) || 7;
      box.innerHTML = '<div class="empty">Cargando…</div>';
      var r = await sb.rpc('admin_inactive_users', { p_days: days });
      if (r.error) { box.innerHTML = '<div class="empty">' + esc(friendly(r.error)) + '</div>'; return; }
      inact.rows = r.data || [];
      renderInactive();
    }
    if (isSuper && $('#inactDays')) {
      $('#inactDays').addEventListener('change', function () { loadInactive().catch(function (e) { notice(friendly(e), true); }); });
      $('#inactCity').addEventListener('change', renderInactive);
      $('#inactTabP').addEventListener('click', function () { inact.role = 'transporter'; renderInactive(); });
      $('#inactTabC').addEventListener('click', function () { inact.role = 'client'; renderInactive(); });
    }

    var view = {};
    async function load() {
      var res = await Promise.all([
        sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(1000),
        sb.from('transporter_profiles').select('*'),
        sb.from('subscriptions').select('*').order('created_at', { ascending: false }).limit(500),
        sb.from('services').select('*').order('created_at', { ascending: false }).limit(1000),
        sb.from('complaints').select('*').order('created_at', { ascending: false }).limit(200),
        sb.from('audit_log').select('*').order('created_at', { ascending: false }).limit(100),
        sb.from('offers').select('service_id,status,transporter_id,price,created_at').limit(3000)
      ]);
      res.forEach(function (r) { if (r.error) throw r.error; });
      var prAll = res[0].data;
      var pr = res[0].data, tp = res[1].data, su = res[2].data, sv = res[3].data, co = res[4].data, au = res[5].data, offs = res[6].data;
      var CF = ($('#cityFilter') || {}).value || '';
      if (CF) {
        var cityMap = {};
        pr.forEach(function (p) { cityMap[p.id] = p.city; });
        pr = pr.filter(function (p) { return p.city === CF || p.role === 'admin'; });
        tp = tp.filter(function (t) { return cityMap[t.user_id] === CF; });
        su = su.filter(function (x) { return cityMap[x.user_id] === CF; });
        sv = sv.filter(function (x) { return x.city === CF; });
        co = co.filter(function (x) { return cityMap[x.user_id] === CF; });
        var svIds = {}; sv.forEach(function (x) { svIds[x.id] = 1; });
        offs = offs.filter(function (o) { return svIds[o.service_id]; });
      }
      var U0 = {}; pr.forEach(function (p) { U0[p.id] = 1; });
      var RT = [];
      try { var rtr = await sb.from('ratings').select('service_id,transporter_id,stars').limit(5000); if (!rtr.error) RT = rtr.data || []; } catch (e) { }
      var ratingOf = {}, svRating = {};
      RT.forEach(function (x) {
        var o = ratingOf[x.transporter_id] || (ratingOf[x.transporter_id] = { sum: 0, n: 0 });
        o.sum += x.stars; o.n++; svRating[x.service_id] = x.stars;
      });
      var DC = [];
      try { var dcr = await sb.from('service_declines').select('transporter_id').limit(5000); if (!dcr.error) DC = dcr.data || []; } catch (e) { }
      var cDone = {}, cCanc = {}, cEarn = {};
      DC.forEach(function (x) { if (U0[x.transporter_id]) cCanc[x.transporter_id] = (cCanc[x.transporter_id] || 0) + 1; });
      sv.forEach(function (x) {
        if (!x.transporter_id) return;
        if (x.status === 'completed') { cDone[x.transporter_id] = (cDone[x.transporter_id] || 0) + 1; cEarn[x.transporter_id] = (cEarn[x.transporter_id] || 0) + Number(x.final_price || x.proposed_price || 0); }
        if (x.status === 'cancelled') cCanc[x.transporter_id] = (cCanc[x.transporter_id] || 0) + 1;
      });
      var ratingTxt = function (id) {
        var o = ratingOf[id];
        return '<small>' + (o ? starsTxt(Math.round(o.sum / o.n)) + ' ' + (o.sum / o.n).toFixed(1) + ' (' + o.n + ' calificaciones)' : 'Sin calificaciones aún') +
          ' · Completados ' + (cDone[id] || 0) + ' · Cancelados ' + (cCanc[id] || 0) + '</small><small>💰 Ganado: <b>' + money(cEarn[id] || 0) + '</b></small>';
      };
      var offCount = {};
      offs.forEach(function (o) { if (o.status === 'pending') offCount[o.service_id] = (offCount[o.service_id] || 0) + 1; });
      var U = new Map(pr.map(function (p) { return [p.id, p]; }));
      var T = new Map(tp.map(function (t) { return [t.user_id, t]; }));
      var nm = function (id) { var u = U.get(id); return u ? esc(u.full_name) : '—'; };
      var norm = function (x) { return String(x == null ? '' : x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
      var waLink = function (phone, label) {
        var w = String(phone || '').replace(/\D/g, '');
        if (w.length === 9) w = '51' + w;
        return w ? '<a class="btn ghost small" target="_blank" rel="noopener" href="https://wa.me/' + w + '">' + (label || 'WhatsApp') + '</a>' : '';
      };
      var SL = { pending: 'Pendiente', active: 'Activo', suspended: 'Suspendido', rejected: 'Rechazado' };
      var now = new Date();
      var clients = pr.filter(function (p) { return p.role === 'client'; });
      var trs = pr.filter(function (p) { return p.role === 'transporter'; });

      // suscripción vigente / pendiente por usuario
      var actSub = {}, pendSub = {};
      su.forEach(function (s) {
        if (s.status === 'active' && new Date(s.expires_at) > now) {
          if (!actSub[s.user_id] || new Date(s.expires_at) > new Date(actSub[s.user_id].expires_at)) actSub[s.user_id] = s;
        }
        if (s.status === 'pending') pendSub[s.user_id] = s;
      });
      var planName = function (id) { return id === 'weekly' ? 'Semanal' : 'Mensual'; };
      var monthIncome = su.filter(function (s) {
        return s.status === 'active' && s.reviewed_at && new Date(s.reviewed_at).getMonth() === now.getMonth() && new Date(s.reviewed_at).getFullYear() === now.getFullYear();
      }).reduce(function (a, s) { return a + Number(s.amount || 0); }, 0);

      var availNow = null, AV = null;
      try {
        var ar = await sb.rpc('admin_pilots_status');
        if (!ar.error && Array.isArray(ar.data)) {
          AV = new Map(ar.data.map(function (x) { return [x.user_id, x]; }));
          availNow = { available: ar.data.filter(function (x) { return x.available; }).length };
        }
      } catch (e) { }
      if (!availNow) { try { var ar2 = await sb.rpc('admin_available_pilots'); if (!ar2.error && ar2.data) availNow = ar2.data; } catch (e) { } }
      /* --- v12: resumen del día y solicitudes sin respuesta --- */
      var limaDay = function (d) { return new Date(new Date(d).getTime() - 5 * 3600e3).toISOString().slice(0, 10); };
      var todayStr = limaDay(Date.now());
      var sT = sv.filter(function (x) { return limaDay(x.created_at) === todayStr; });
      var doneT = sT.filter(function (x) { return x.status === 'completed'; }).length;
      var cancT = sT.filter(function (x) { return x.status === 'cancelled'; }).length;
      var pendPay0 = su.filter(function (x) { return x.status === 'pending'; }).length;
      var newCo = co.filter(function (x) { return x.status === 'open'; }).length;
      var perCity = Object.keys(CITIES).map(function (k) { var n = sT.filter(function (x) { return x.city === k; }).length; return n ? CITIES[k] + ' ' + n : ''; }).filter(Boolean).join(' · ');
      var dT = $('#todayBox');
      if (dT) dT.innerHTML = '<div class="daybox"><b>Hoy, ' + new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: 'numeric', month: 'long' }) + '</b>' +
        '<a href="#sec-servicios" data-go="sec-servicios">🏍️ ' + sT.length + ' servicios · ✅ ' + doneT + ' completados · ❌ ' + cancT + ' cancelados</a>' +
        '<a href="#sec-disponibles" data-go="sec-disponibles">🟢 ' + (availNow ? availNow.available : '—') + ' pilotos disponibles ahora</a>' +
        '<a href="#sec-pagos" data-go="sec-pagos">💳 ' + pendPay0 + ' pagos por confirmar</a>' +
        '<a href="#sec-reclamos" data-go="sec-reclamos">📣 ' + newCo + ' reclamos nuevos</a>' +
        (perCity ? '<a href="#sec-servicios" data-go="sec-servicios">📍 ' + perCity + '</a>' : '') + '</div>';
      var pendBy = {}, nmOf = {};
      offs.forEach(function (o) { if (o.status === 'pending') (pendBy[o.service_id] = pendBy[o.service_id] || []).push(o); });
      prAll.forEach(function (p) { nmOf[p.id] = p.full_name; });
      /* v14: sin atender = sin ofertas 5 min, o con ofertas que el cliente no acepta 10 min */
      var stuck = [];
      sv.forEach(function (x) {
        if (x.status !== 'requested') return;
        if (Date.now() - new Date(x.needed_at || x.created_at).getTime() > 864e5) return;
        var base = Math.max(new Date(x.unattended_base || x.created_at).getTime(), x.needed_at ? new Date(x.needed_at).getTime() - 15 * 6e4 : 0);
        var po = pendBy[x.id] || [];
        if (!po.length) {
          var age = (Date.now() - base) / 6e4;
          if (age >= 5) stuck.push({ s: x, kind: 1, min: Math.floor(age), offers: [] });
        } else {
          var first = Math.min.apply(null, po.map(function (o) { return new Date(o.created_at).getTime(); }));
          var ag = (Date.now() - Math.max(first, base)) / 6e4;
          if (ag >= 10) stuck.push({ s: x, kind: 2, min: Math.floor(ag), offers: po });
        }
      });
      stuck.sort(function (a, b) { return b.min - a.min; });
      var sB = $('#stuckBox');
      if (sB) sB.innerHTML = stuck.length ? '<div class="daybox warn"><b>⚠️ ' + stuck.length + ' solicitud' + (stuck.length > 1 ? 'es' : '') + ' sin atender</b>' +
        stuck.slice(0, 8).map(function (it) {
          var x = it.s, offBy = {};
          it.offers.forEach(function (o) { offBy[o.transporter_id] = o; });
          var cand = trs.filter(function (p) {
            var t0 = T.get(p.id);
            return p.account_status === 'active' && p.city === x.city && t0 && (t0.service_types || []).indexOf(x.service_type) >= 0 &&
              (AV ? !!(AV.get(p.id) || {}).available : true);
          }).sort(function (a, b) { return (offBy[b.id] ? 1 : 0) - (offBy[a.id] ? 1 : 0); });
          var opts = cand.map(function (p) {
            var o = offBy[p.id];
            return '<option value="' + p.id + '">' + esc(p.full_name) + (o ? ' · ofertó ' + money(o.price) : '') + (!AV && !actSub[p.id] ? ' (sin suscripción)' : '') + '</option>';
          }).join('');
          var what = it.kind === 1 ? '🕒 sin ofertas hace ' + it.min + ' min'
            : '💬 ' + it.offers.length + (it.offers.length > 1 ? ' ofertas' : ' oferta') + ' sin aceptar hace ' + it.min + ' min (' +
              it.offers.map(function (o) { return esc(firstName(nmOf[o.transporter_id] || 'Piloto')) + ' ' + money(o.price); }).join(', ') + ')';
          return '<div style="margin:8px 0"><b>' + codeOf(x) + '</b> · ' + esc(x.origin) + ' → ' + esc(x.destination) + ' · ' + money(x.proposed_price) +
            '<br><small>' + what + ' · ' + esc(CITIES[x.city] || x.city || '') + '</small>' +
            (opts ? '<div class="actions"><select data-assign="' + x.id + '"><option value="">Asignar piloto disponible…</option>' + opts + '</select>' +
              '<button class="btn small" data-a="assign" data-id="' + x.id + '">Asignar</button></div>'
              : '<div class="actions"><small>No hay pilotos disponibles en ' + esc(CITIES[x.city] || x.city || 'esta ciudad') + ' ahora.</small></div>') + '</div>';
        }).join('') + '</div>' : '';

      /* --- v12: administradores por ciudad (solo administrador general) --- */
      if (isSuper && $('#adminCityList')) {
        var CS = {};
        try { var csr = await sb.from('city_settings').select('*'); if (!csr.error) (csr.data || []).forEach(function (r) { CS[r.city] = r.activation_admin; }); } catch (e) { }
        var admins = prAll.filter(function (p) { return p.role === 'admin'; });
        var gen = admins.filter(function (p) { return !p.admin_city; });
        $('#adminCityList').innerHTML = '<div class="admin-row"><b>Administrador general</b><small>' + gen.map(function (p) { return esc(p.full_name); }).join(', ') + ' · ve todas las ciudades</small></div>' +
          Object.keys(CITIES).map(function (k) {
            var L = admins.filter(function (p) { return p.admin_city === k; });
            return '<div class="admin-row"><div class="row"><b>' + CITIES[k] + '</b><span class="pill">' + L.length + ' de 2</span></div>' +
              (L.length ? L.map(function (p) {
                var star = CS[k] === p.id;
                return '<div style="margin:8px 0"><b>' + esc(p.full_name) + '</b><small>' + esc(p.email || '') + ' · ' + esc(p.phone || '') + '</small>' +
                  '<div class="actions">' + (star ? '<span class="pill">⭐ Recibe las activaciones</span>' : '<button class="btn secondary small" data-a="actadmin" data-city="' + k + '" data-id="' + p.id + '">⭐ Que reciba las activaciones</button>') +
                  '<button class="btn danger small" data-a="rmadmin" data-id="' + p.id + '" data-n="' + esc(p.full_name) + '">Quitar</button></div></div>';
              }).join('') : '<small class="muted">Sin administradores. Las activaciones usan el 963334595.</small>') + '</div>';
          }).join('');
      }
      var stats = [
        [clients.length, 'Clientes'],
        [trs.filter(function (p) { return p.account_status === 'active'; }).length, 'Pilotos'],
        [availNow ? availNow.available : '—', 'Disponibles'],
        [su.filter(function (s) { return s.status === 'pending'; }).length, 'Suscripciones'],
        [money(monthIncome), 'Ingreso del mes'],
        [co.filter(function (c) { return c.status !== 'resolved'; }).length, 'Reclamos'],
        [sv.filter(function (s) { return s.status === 'requested'; }).length, 'Nuevas solicitudes'],
        [sv.filter(function (s) { return s.status === 'accepted' || s.status === 'in_progress'; }).length, 'En curso'],
        [sv.length, 'Servicios total']
      ];
      $('#stats').innerHTML = stats.filter(Boolean).map(function (s) { return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('');

      /* --- requiere atención + contadores en el menú --- */
      var pendTr = trs.filter(function (p) { return p.account_status === 'pending'; }).length;
      var pendPay = su.filter(function (s) { return s.status === 'pending'; }).length;
      var openCo = co.filter(function (c) { return c.status !== 'resolved'; }).length;
      var badge = function (href, base, n) {
        var bd = document.querySelector('[data-bd="' + href.slice(1) + '"]');
        if (bd) { bd.textContent = n ? n : ''; return; }
        var a = document.querySelector('.admin-jump a[href="' + href + '"]');
        if (a) a.textContent = base + (n ? ' (' + n + ')' : '');
      };
      badge('#sec-transportistas', 'Pilotos', pendTr); badge('#sec-pagos', 'Pagos', pendPay);
      badge('#sec-reclamos', 'Reclamos', openCo);
      if (AV) badge('#sec-disponibles', 'Disponibles', availNow.available);

      var hmL = function (d) { return new Date(d).toLocaleTimeString('en-US', { timeZone: 'America/Lima', hour: 'numeric', minute: '2-digit', hour12: true }); };
      function schedTxt(a) {
        return a && a.sched_start && a.sched_end && new Date(a.sched_end) > Date.now() ? '<small>Horario: ' + hmL(a.sched_start) + ' a ' + hmL(a.sched_end) + '</small>' : '';
      }
      function sinceTxt(a) {
        if (!a || !a.since) return '';
        var m = Math.max(0, Math.round((Date.now() - new Date(a.since).getTime()) / 6e4));
        var t = m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : Math.floor(m / 1440) + ' d ' + Math.floor(m % 1440 / 60) + ' h';
        return '<small>Disponible desde hace ' + t + '</small>';
      }
      function avTag(p) {
        if (!AV || p.role !== 'transporter' || p.account_status !== 'active') return '';
        var a = AV.get(p.id); if (!a) return '';
        return '<small>' + (a.available ? '<span class="av-on">Disponible</span>' : '<span class="av-off">No disponible</span>') + '</small>' + schedTxt(a);
      }
      function userRow(p) {
        var t = T.get(p.id), btns = '', sbtns = '';
        var b = function (label, v, cls) { return '<button class="btn ' + (cls || '') + ' small" data-a="status" data-id="' + p.id + '" data-v="' + v + '">' + label + '</button>'; };
        if (p.account_status !== 'active') btns += b(p.account_status === 'pending' ? 'Aprobar' : 'Activar', 'active');
        if (p.account_status === 'pending') btns += b('Rechazar', 'rejected', 'danger');
        if (p.account_status === 'active') btns += b('Suspender', 'suspended', 'danger');
        btns += '<button class="btn ghost small" data-a="edit" data-id="' + p.id + '" data-name="' + esc(p.full_name) + '" data-phone="' + esc(p.phone) + '">Editar</button>';
        btns += waLink(p.phone);
        if (isSuper) btns += '<button class="btn danger small" data-a="delete" data-id="' + p.id + '" data-n="' + esc(p.full_name) + '">Eliminar cuenta</button>';
        var act = actSub[p.id], pend = pendSub[p.id];
        var subTxt = act ? '<span class="ok">Suscripción vigente hasta ' + fdate(act.expires_at) + ' (' + planName(act.plan) + ')</span>'
          : pend ? '<span class="warn">Pago en revisión: ' + planName(pend.plan) + ' · ' + money(pend.amount) + '</span>' : '<span class="muted">Sin suscripción</span>';
        (isSuper ? (PLANS[p.role] || []) : []).forEach(function (pl) {
          sbtns += '<button class="btn secondary small" data-a="grant" data-id="' + p.id + '" data-v="' + pl.id + '" data-n="' + esc(p.full_name) +
            '" data-l="' + pl.label + '" data-p="' + pl.price + '">Activar ' + pl.label + ' ' + money(pl.price) + '</button>';
        });
        if (act && isSuper) {
          sbtns += '<button class="btn ghost small" data-a="adjust" data-id="' + p.id + '">± Días</button>' +
            '<button class="btn danger small" data-a="revoke" data-id="' + p.id + '" data-n="' + esc(p.full_name) + '">Quitar</button>';
        }
        var ph = t && t.photo_path ? '<img class="avatar" alt="Foto de ' + esc(p.full_name) + '" title="Toca para ver la foto" data-zoom="' + esc(photoUrl(t.photo_path)) + '" data-caption="' + esc(p.full_name) + '" src="' + esc(photoUrl(t.photo_path)) + '" style="cursor:zoom-in">' : '';
        return '<div class="admin-row"><div class="urow">' + ph +
          '<div class="nm"><b>' + esc(p.full_name) + '</b></div><span class="pill">' + (SL[p.account_status] || esc(p.account_status)) + '</span></div>' +
          avTag(p) + (p.role === 'transporter' ? ratingTxt(p.id) : '') +
          '<small>📍 ' + esc(CITIES[p.city] || 'Juliaca') + '</small>' +
          '<small>Cel ' + esc(p.phone) + ' · DNI ' + esc(p.dni) + ' · ' + esc(p.age) + ' años</small>' +
          '<small>' + esc(p.email) + '</small>' +
          (t ? '<small>' + esc(t.motorcycle) + ' · ' + esc(t.motorcycle_color) + ' · Placa ' + esc(t.plate) + '</small><small>' + esc((t.service_types || []).join(', ')) + '</small>' : '') +
          '<small>Registrado ' + fdate(p.created_at) + '</small>' +
          (p.role === 'transporter' ? '<small>' + subTxt + '</small>' : '') +
          '<div class="actions">' + btns + '</div>' +
          (sbtns ? '<div class="actions">' + sbtns + '</div>' : '') + '</div>';
      }
      var empty = '<div class="empty">Sin registros.</div>';
      var rank = function (p) { return p.account_status === 'pending' || pendSub[p.id] ? 0 : 1; };
      clients = clients.slice().sort(function (a, b) { return rank(a) - rank(b); });
      var avR = function (p) { var a = AV && AV.get(p.id); return a && a.available ? 0 : 1; };
      trs = trs.slice().sort(function (a, b) { return rank(a) - rank(b) || avR(a) - avR(b); });
      function renderUsers() {
        var q = norm((($('#adminSearch') || {}).value || '').trim());
        var ok = function (p) {
          if (!q) return true;
          var t = T.get(p.id);
          return norm([p.full_name, p.email, p.phone, p.dni, t && t.plate, t && t.motorcycle].join(' ')).indexOf(q) >= 0;
        };
        var show = function (list, sel, cnt) {
          var l = list.filter(ok);
          $(sel).innerHTML = l.length ? l.map(userRow).join('') : empty;
          var c = $(cnt); if (c) c.textContent = '(' + (q ? l.length + ' de ' : '') + list.length + ')';
        };
        show(clients, '#adminClients', '#cnt-clients');
        show(trs, '#adminTransporters', '#cnt-trs');
        var avEl = $('#adminAvail');
        if (avEl) {
          var avl = AV ? trs.filter(function (p) { var a = AV.get(p.id); return a && a.available; }) : [];
          avl.sort(function (x, y) { return new Date(AV.get(x.id).since || 0) - new Date(AV.get(y.id).since || 0); });
          var avs = avl.filter(ok);
          avEl.innerHTML = !AV ? '<div class="empty">Falta ejecutar 06_admin_disponibles.sql en Supabase.</div>' :
            avs.length ? avs.map(function (p) {
              var t = T.get(p.id), a = AV.get(p.id);
              var ph = t && t.photo_path ? '<img class="avatar" alt="Foto de ' + esc(p.full_name) + '" data-zoom="' + esc(photoUrl(t.photo_path)) + '" data-caption="' + esc(p.full_name) + '" src="' + esc(photoUrl(t.photo_path)) + '" style="cursor:zoom-in">' : '';
              return '<div class="admin-row"><div class="urow">' + ph + '<div class="nm"><b>' + esc(p.full_name) + '</b></div></div>' +
                '<small><span class="av-on">Disponible</span></small>' + sinceTxt(a) + schedTxt(a) + ratingTxt(p.id) +
                '<small>Cel ' + esc(p.phone) + '</small>' +
                (t ? '<small>' + esc(t.motorcycle) + ' · ' + esc(t.motorcycle_color) + ' · Placa ' + esc(t.plate) + '</small>' : '') +
                '<div class="actions">' + waLink(p.phone) +
                '<button class="btn danger small" data-a="unavail" data-id="' + p.id + '" data-n="' + esc(p.full_name) + '">Poner no disponible</button></div></div>';
            }).join('') : '<div class="empty">No hay pilotos disponibles ahora.</div>';
          var cd = $('#cnt-disp'); if (cd) cd.textContent = AV ? '(' + avl.length + ')' : '';
        }
      }
      view.renderUsers = renderUsers;
      renderUsers();

      var SS = { pending: 'En revisión', active: 'Activa', rejected: 'Rechazada' };
      var ordered = su.slice().sort(function (a, b) { return (b.status === 'pending') - (a.status === 'pending'); });
      function renderSubs() {
      var q3 = norm((($('#adminSearch') || {}).value || '').trim());
      var ordered2 = q3 ? ordered.filter(function (s) { return norm(nm(s.user_id)).indexOf(q3) >= 0; }) : ordered;
      $('#adminSubscriptions').innerHTML = ordered2.length ? ordered2.map(function (s) {
        var u = U.get(s.user_id);
        return '<div class="admin-row"><div class="row"><div><b>' + nm(s.user_id) + '</b> <small>(' + (u && u.role === 'client' ? 'cliente' : 'piloto') + ')</small>' +
          '<small>Plan solicitado: <b>' + planName(s.plan) + '</b> · ' + money(s.amount) + ' · ' + s.days + ' días</small>' +
          '<small>Solicitada ' + fdate(s.created_at) + (s.status === 'active' ? ' · vence ' + fdate(s.expires_at) : '') + '</small></div>' +
          '<span class="pill">' + (SS[s.status] || esc(s.status)) + '</span></div>' +
          (s.status === 'pending' ? '<div class="actions"><button class="btn small" data-a="sub" data-id="' + s.id + '" data-v="1">Aprobar ' + planName(s.plan) + ' ' + money(s.amount) + '</button>' +
            '<button class="btn danger small" data-a="sub" data-id="' + s.id + '" data-v="0">Rechazar</button>' + waLink(u && u.phone) + '</div>' : '') + '</div>';
      }).join('') : empty;
      }
      view.renderSubs = renderSubs;
      renderSubs();

      var activeTr = trs.filter(function (p) { return p.account_status === 'active'; });
      function renderServices() {
        var fl = ($('#svFilter') || {}).value || '';
        var q2 = norm((($('#adminSearch') || {}).value || '').trim());
        var list = fl ? sv.filter(function (s) { return s.status === fl; }) : sv;
        if (q2) list = list.filter(function (s) { return norm([s.origin, s.destination, nm(s.client_id), nm(s.transporter_id), s.id, codeOf(s), s.code_num].join(' ')).indexOf(q2) >= 0; });
        $('#adminServices').innerHTML = list.length ? list.map(function (s) {
          var acts = '';
          var sb2 = function (label, v, cls) { return '<button class="btn ' + (cls || '') + ' small" data-a="svc" data-id="' + s.id + '" data-v="' + v + '">' + label + '</button>'; };
          if (s.status === 'accepted') acts += sb2('En curso', 'in_progress', 'secondary');
          if (s.status === 'accepted' || s.status === 'in_progress') acts += sb2('Completar', 'completed');
          if (s.status === 'requested' || s.status === 'accepted' || s.status === 'in_progress') acts += sb2('Cancelar', 'cancelled', 'danger');
          var assign = '';
          if (s.status === 'requested' || s.status === 'accepted') {
            var opts = activeTr.filter(function (p) { var t = T.get(p.id); return t && (t.service_types || []).indexOf(s.service_type) >= 0 && p.id !== s.transporter_id && p.city === s.city && (AV ? !!(AV.get(p.id) || {}).available : true); })
              .map(function (p) { return '<option value="' + p.id + '">' + esc(p.full_name) + (actSub[p.id] ? '' : ' (sin suscripción)') + '</option>'; }).join('');
            assign = '<div class="actions"><select data-assign="' + s.id + '"><option value="">' + (s.status === 'accepted' ? 'Reasignar a (disponibles)…' : 'Asignar piloto disponible…') + '</option>' + opts +
              '</select><button class="btn small" data-a="assign" data-id="' + s.id + '">' + (s.status === 'accepted' ? 'Reasignar' : 'Asignar') + '</button></div>';
          }
          return '<div class="admin-row"><div class="row"><div><b>' + (codeOf(s) ? codeOf(s) + ' · ' : '') + TYPE[s.service_type] + '</b> · ' + esc(s.origin) + ' → ' + esc(s.destination) +
            '<small>Cliente: ' + nm(s.client_id) + ' · Piloto: ' + nm(s.transporter_id) + ' · ' + money(s.final_price || s.proposed_price) +
            ' · ' + esc(s.payment_method) + (s.status === 'completed' ? ' · ' + (svRating[s.id] ? starsTxt(svRating[s.id]) : 'Sin calificar') : '') + ' · ⏰ ' + whenText(s) + (s.status === 'requested' ? ' · Ofertas: ' + (offCount[s.id] || 0) : '') + ' · ' + fdate(s.created_at) +
            '</small><small>ID: ' + s.id + '</small></div><span class="pill">' + ST[s.status] + '</span></div>' +
            (acts ? '<div class="actions">' + acts + '</div>' : '') + assign + '</div>';
        }).join('') : empty;
      }
      view.renderServices = renderServices;
      renderServices();

      var CL = { open: 'Abierto', in_review: 'En revisión', resolved: 'Resuelto' };
      $('#adminComplaints').innerHTML = co.length ? co.map(function (c) {
        var cu = U.get(c.user_id);
        return '<div class="admin-row"><div class="row"><div><b>' + esc(c.reason) + '</b> · ' + nm(c.user_id) +
          '<small>' + fdate(c.created_at) + (c.service_id ? ' · Servicio ' + (codeOf(sv.filter(function (x) { return x.id === c.service_id; })[0]) || c.service_id) : '') + '</small></div><span class="pill">' + (CL[c.status] || esc(c.status)) + '</span></div><p>' +
          esc(c.description) + '</p>' + (c.admin_reply ? '<p class="muted">💬 Tu respuesta: ' + esc(c.admin_reply) + '</p>' : '') + '<div class="actions">' +
          '<button class="btn secondary small" data-a="reply" data-id="' + c.id + '" data-r="' + esc(c.admin_reply || '') + '">Responder</button>' +
          (c.status === 'open' ? '<button class="btn ghost small" data-a="comp" data-id="' + c.id + '" data-v="in_review">En revisión</button>' : '') +
          (c.status !== 'resolved' ? '<button class="btn small" data-a="comp" data-id="' + c.id + '" data-v="resolved">Marcar resuelto</button>' : '') +
          waLink(cu && cu.phone) + '</div></div>';
      }).join('') : empty;

      var AL = { account_status: 'Cambio de estado de cuenta', subscription_approved: 'Pago aprobado',
        subscription_rejected: 'Pago rechazado', complaint_status: 'Estado de reclamo',
        subscription_granted: 'Suscripción activada por admin', subscription_adjusted: 'Días de suscripción ajustados',
        subscription_revoked: 'Suscripción retirada', service_status: 'Estado de servicio cambiado',
        service_assigned: 'Servicio asignado', profile_edited: 'Datos de usuario editados', account_deleted: 'Cuenta eliminada', pilot_unavailable: 'Piloto puesto como no disponible' };
      var auEl = $('#adminAudit');
      if (auEl) auEl.innerHTML = au.length ? au.map(function (a) {
        var d = a.detail || {}, tgt = a.action === 'account_deleted' ? esc((d.name || '—') + (d.email ? ' (' + d.email + ')' : '')) : a.target_type === 'user' ? nm(a.target_id) : (d.user_id ? nm(d.user_id) : String(a.target_id || '').slice(0, 8));
        var det = d.days != null ? (d.days > 0 ? '+' : '') + d.days + ' días' :
          d.transporter_id ? 'a ' + nm(d.transporter_id) :
          d.to ? (d.from ? esc(d.from) + ' → ' + esc(d.to) : esc(d.to)) : (d.plan ? esc(d.plan) + (d.amount != null ? ' · ' + money(d.amount) : '') : '');
        return '<div class="admin-row"><div class="row"><div><b>' + (AL[a.action] || esc(a.action)) + '</b><small>' + fdate(a.created_at) +
          ' · Admin: ' + nm(a.admin_id) + ' · Objetivo: ' + tgt + (det ? ' · ' + det : '') + '</small></div></div></div>';
      }).join('') : empty;

      /* --- v13: recuperaciones, suspendidos, reportes e inicio del encargado --- */
      var hmT = function (d) { return new Date(d).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }); };
      var ago = function (d) {
        var m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 6e4));
        return m < 60 ? 'hace ' + m + ' min' : m < 1440 ? 'hace ' + Math.floor(m / 60) + ' h' : 'hace ' + Math.floor(m / 1440) + ' d';
      };
      var Lm = new Date(Date.now() - 5 * 3600e3), dowM = (Lm.getUTCDay() + 6) % 7;
      var weekStart = Date.UTC(Lm.getUTCFullYear(), Lm.getUTCMonth(), Lm.getUTCDate() - dowM, 5);   // lunes 00:00 hora de Lima
      var WL = { pilots_approved: 'Pilotos aprobados', pilots_rejected: 'Pilotos rechazados', clients_approved: 'Clientes aprobados',
        payments_confirmed: 'Pagos confirmados', payments_amount: 'Monto confirmado', payments_rejected: 'Pagos rechazados',
        suspended: 'Cuentas suspendidas', reactivated: 'Reactivadas', services_assigned: 'Servicios asignados',
        services_cancelled: 'Servicios cancelados', complaints_attended: 'Reclamos atendidos', complaints_resolved: 'Resueltos',
        recoveries_sent: 'Recuperaciones enviadas' };
      var statsHtml = function (st, keys) {
        st = st || {};
        return '<div class="mgr-act">' + (keys || Object.keys(WL)).map(function (k) {
          return '<div><b>' + (k === 'payments_amount' ? money(Number(st[k] || 0)) : (st[k] || 0)) + '</b>' + WL[k] + '</div>';
        }).join('') + '</div>';
      };
      var RC = [], WR = [];
      try { var rcr = await sb.from('password_recovery').select('*').order('created_at', { ascending: false }).limit(100); if (!rcr.error) RC = rcr.data || []; } catch (e) { }
      try { var wrr = await sb.from('weekly_reports').select('*').order('created_at', { ascending: false }).limit(60); if (!wrr.error) WR = wrr.data || []; } catch (e) { }
      var rcTodo = RC.filter(function (r) { return r.status === 'pending' || r.status === 'sent'; });
      var recRow = function (r) {
        var u = U.get(r.user_id) || {}, open = r.status === 'pending' || r.status === 'sent';
        var st = r.status === 'used' ? '✅ Usado' : r.status === 'blocked' ? '⛔ Bloqueado' :
          r.status === 'sent' ? (new Date(r.expires_at) > now ? '📤 Enviado · vence ' + hmT(r.expires_at) : '⌛ Venció') : '🕓 Por enviar';
        return '<div class="admin-row"><div class="row"><div><b>' + esc(u.full_name || '—') + '</b> · ' + esc(CITIES[r.city] || r.city) +
          '<small>DNI ' + esc(u.dni || '—') + ' · Celular registrado: ' + esc(u.phone || '—') + '</small><small>Pedido ' + fdate(r.created_at) + '</small></div>' +
          '<span class="pill">' + st + '</span></div>' +
          (open ? '<p>Código: <b style="font-size:1.3rem;letter-spacing:3px">' + esc(r.code) + '</b></p><div class="actions">' +
            '<button class="btn small" data-a="recsend" data-id="' + r.id + '" data-phone="' + esc(u.phone || '') + '" data-n="' + esc(u.full_name || '') + '" data-code="' + esc(r.code) + '">' +
            (r.status === 'sent' ? 'Reenviar por WhatsApp' : 'Enviar por WhatsApp') + '</button></div>' : '') + '</div>';
      };
      var recEl = $('#adminRecoveries');
      if (recEl) recEl.innerHTML = RC.length ? RC.filter(function (r) { return r.status === 'pending' || r.status === 'sent'; }).map(recRow).join('') +
        (RC.some(function (r) { return r.status === 'used' || r.status === 'blocked'; }) ? '<h3>Anteriores</h3>' +
          RC.filter(function (r) { return r.status === 'used' || r.status === 'blocked'; }).slice(0, 15).map(recRow).join('') : '') : empty;
      if (recEl && RC.length && !rcTodo.length) recEl.innerHTML = '<div class="empty">No hay recuperaciones por atender.</div>' + recEl.innerHTML;
      badge('#sec-recuperaciones', '🔑 Recuperaciones', rcTodo.length);

      var suspEl = $('#adminSuspended');
      var susp = pr.filter(function (p) { return p.account_status === 'suspended' && p.role !== 'admin'; });
      if (suspEl) suspEl.innerHTML = susp.length ? susp.map(function (p) {
        return '<div class="admin-row"><div class="row"><div><b>' + esc(p.full_name) + '</b> · ' + (p.role === 'transporter' ? 'Piloto' : 'Cliente') +
          '<small>Motivo: ' + esc(p.suspend_reason || '—') + (p.suspended_at ? ' · ' + fdate(p.suspended_at) : '') + '</small><small>' + esc(p.phone || '') + '</small></div></div>' +
          '<div class="actions"><button class="btn small" data-a="status" data-id="' + p.id + '" data-v="active">Reactivar</button>' + waLink(p.phone) + '</div></div>';
      }).join('') : '<div class="empty">No hay cuentas suspendidas.</div>';
      badge('#sec-suspendidos', 'Suspendidos', 0);

      /* reportes: el general los ve todos; el encargado, los suyos */
      var myLast = WR.filter(function (r) { return r.admin_id === g.user.id; })[0];
      var repCard = function (r) {
        return '<div class="admin-row"><div><b>' + esc(r.admin_name || '—') + '</b> · ' + esc(CITIES[r.city] || r.city) +
          '<small>' + esc(r.admin_email || '') + ' · ' + esc(r.admin_phone || '') + '</small>' +
          '<small>Enviado ' + fdate(r.created_at) + ' · periodo ' + new Date(r.period_start).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit' }) +
          ' al ' + new Date(r.period_end).toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit' }) + '</small></div>' +
          statsHtml(r.stats) + (r.note ? '<p class="muted">📝 ' + esc(r.note) + '</p>' : '') + '</div>';
      };
      var repEl = $('#adminReports');
      if (repEl && isSuper) {
        var mgrs = prAll.filter(function (p) { return p.role === 'admin' && p.admin_city; });
        repEl.innerHTML = '<div class="admin-row"><b>Esta semana</b>' + (mgrs.length ? mgrs.map(function (p) {
          var last = WR.filter(function (r) { return r.admin_id === p.id; })[0];
          var okW = last && new Date(last.created_at).getTime() >= weekStart;
          return '<small>' + (okW ? '✅' : '⚠️') + ' ' + esc(p.full_name) + ' · ' + esc(CITIES[p.admin_city] || p.admin_city) + ' · ' + (okW ? 'envió ' + fdate(last.created_at) : 'sin enviar esta semana') + '</small>';
        }).join('') : '<small>Aún no hay administradores encargados.</small>') + '</div>' +
          (WR.length ? WR.map(repCard).join('') : '<div class="empty">Todavía no llegaron reportes.</div>');
      }

      /* ---- inicio del encargado ---- */
      if (isMgr) {
        var pendPilots = trs.filter(function (p) { return p.account_status === 'pending'; });
        var pendPays = su.filter(function (x) { return x.status === 'pending'; });
        var openCl = co.filter(function (c) { return c.status !== 'resolved'; });
        var cards = [];
        pendPilots.forEach(function (p) {
          var t = T.get(p.id) || {};
          var ph = t.photo_path ? '<img class="avatar" alt="Foto de ' + esc(p.full_name) + '" data-zoom="' + esc(photoUrl(t.photo_path)) + '" data-caption="' + esc(p.full_name) + '" src="' + esc(photoUrl(t.photo_path)) + '" style="width:44px;height:44px;border-radius:50%;object-fit:cover;float:right;margin-left:8px">' : '';
          cards.push('<div class="mgr-pend">' + ph + '<div class="tt">👤 Piloto nuevo · ' + ago(p.created_at) + '</div><b>' + esc(p.full_name) + '</b> · ' +
            esc([t.motorcycle, t.motorcycle_color, t.plate].filter(Boolean).join(' · ')) + '<br><small class="muted">DNI ' + esc(p.dni || '—') + ' · ' + esc(p.phone || '') +
            '</small><div class="actions"><button class="btn small" data-a="status" data-id="' + p.id + '" data-v="active">Aprobar ✓</button>' +
            '<button class="btn danger small" data-a="status" data-id="' + p.id + '" data-v="rejected">Rechazar ✕</button>' + waLink(p.phone) + '</div></div>');
        });
        pendPays.forEach(function (x) {
          var u = U.get(x.user_id) || {};
          cards.push('<div class="mgr-pend pay"><div class="tt">💳 Pago por confirmar · ' + ago(x.created_at) + '</div><b>' + esc(u.full_name || '—') + '</b> · ' + planName(x.plan) + ' · ' + money(x.amount) +
            '<div class="actions"><button class="btn small" data-a="sub" data-id="' + x.id + '" data-v="1">Confirmar ✓</button>' +
            '<button class="btn danger small" data-a="sub" data-id="' + x.id + '" data-v="0">Rechazar ✕</button>' + waLink(u.phone) + '</div></div>');
        });
        openCl.forEach(function (c) {
          var sx = sv.filter(function (z) { return z.id === c.service_id; })[0];
          cards.push('<div class="mgr-pend clm"><div class="tt">📣 Reclamo · ' + ago(c.created_at) + (sx && codeOf(sx) ? ' · ' + codeOf(sx) : '') + '</div><b>' + esc(c.reason) + '</b> · ' + nm(c.user_id) +
            '<br><small class="muted">' + esc(String(c.description || '').slice(0, 140)) + '</small><div class="actions">' +
            '<button class="btn secondary small" data-a="reply" data-id="' + c.id + '" data-r="' + esc(c.admin_reply || '') + '">Responder</button>' +
            (c.status === 'open' ? '<button class="btn ghost small" data-a="comp" data-id="' + c.id + '" data-v="in_review">En revisión</button>' : '') + '</div></div>');
        });
        rcTodo.forEach(function (r) {
          var u = U.get(r.user_id) || {};
          cards.push('<div class="mgr-pend rec"><div class="tt">🔑 Recuperación de cuenta · ' + ago(r.created_at) + '</div><b>' + esc(u.full_name || '—') + '</b> · código <b>' + esc(r.code) + '</b>' +
            '<br><small class="muted">Comprueba DNI ' + esc(u.dni || '—') + ' y celular ' + esc(u.phone || '—') + '</small><div class="actions">' +
            '<button class="btn small" data-a="recsend" data-id="' + r.id + '" data-phone="' + esc(u.phone || '') + '" data-n="' + esc(u.full_name || '') + '" data-code="' + esc(r.code) + '">' +
            (r.status === 'sent' ? 'Reenviar por WhatsApp' : 'Enviar por WhatsApp') + '</button></div></div>');
        });
        var mp = $('#mgrPending'); if (mp) mp.innerHTML = cards.length ? cards.join('') : '<div class="empty">Todo al día 🎉</div>';

        var WA = null;
        try { var war = await sb.rpc('my_week_activity'); if (!war.error) WA = war.data; } catch (e) { }
        var ma = $('#mgrActivity');
        if (ma) ma.innerHTML = statsHtml(WA, ['payments_confirmed', 'payments_amount', 'pilots_approved', 'complaints_attended', 'services_assigned', 'recoveries_sent']) +
          '<div class="actions"><a class="btn small" href="#sec-reporte" data-go="sec-reporte">📄 Generar y enviar mi reporte semanal</a></div>';
        var rm = $('#mgrRemind');
        if (rm) rm.innerHTML = !myLast || new Date(myLast.created_at).getTime() < weekStart
          ? '<div class="remind">📄 Aún no enviaste tu reporte de esta semana. <a href="#sec-reporte" data-go="sec-reporte">Enviarlo ahora</a></div>' : '';
        var mr = $('#managerReport');
        if (mr) {
          var keepNote = ($('#reportNote') || {}).value || '';
          mr.innerHTML = '<p class="muted">Últimos 7 días, con tus acciones registradas. Se envía al administrador general con tu nombre, ciudad, fecha y hora.</p>' +
            statsHtml(WA) + '<label>Nota (opcional)<textarea id="reportNote" rows="3" maxlength="500" placeholder="Algo que quieras comentar"></textarea></label>' +
            '<button class="btn" type="button" data-a="sendreport">📄 Generar y enviar reporte</button>' +
            '<h3>Mis reportes enviados</h3>' + (WR.filter(function (r) { return r.admin_id === g.user.id; }).length
              ? WR.filter(function (r) { return r.admin_id === g.user.id; }).slice(0, 8).map(function (r) { return '<div class="admin-row"><small>Enviado ' + fdate(r.created_at) + '</small>' + (r.note ? '<small>📝 ' + esc(r.note) + '</small>' : '') + '</div>'; }).join('')
              : '<div class="empty">Aún no enviaste reportes.</div>');
          if ($('#reportNote')) $('#reportNote').value = keepNote;
        }
        badge('#sec-transportistas', 'Pilotos', pendPilots.length);
        badge('#sec-pagos', 'Pagos', pendPays.length);
        badge('#sec-reclamos', 'Reclamos', openCl.length);
        var renderMgrSearch = function () {
          var box = $('#mgrSearchBox'); if (!box) return;
          var q = norm((($('#adminSearch') || {}).value || '').trim());
          if (!q) { box.innerHTML = ''; return; }
          var ppl = pr.filter(function (p) { return p.role !== 'admin' && norm([p.full_name, p.email, p.phone, p.dni, (T.get(p.id) || {}).plate].join(' ')).indexOf(q) >= 0; }).slice(0, 8);
          var svs = sv.filter(function (x) { return norm([codeOf(x), x.code_num, x.origin, x.destination, nm(x.client_id), nm(x.transporter_id)].join(' ')).indexOf(q) >= 0; }).slice(0, 6);
          box.innerHTML = '<div class="daybox"><b>Resultados</b>' + (ppl.length || svs.length ? ppl.map(function (p) {
            return '<div style="margin:6px 0"><b>' + esc(p.full_name) + '</b> · ' + (p.role === 'transporter' ? 'Piloto' : 'Cliente') + ' · ' + (SL[p.account_status] || '') +
              '<small>' + esc(p.phone || '') + ' · DNI ' + esc(p.dni || '—') + '</small>' + waLink(p.phone) + '</div>';
          }).join('') + svs.map(function (x) {
            return '<div style="margin:6px 0"><b>' + (codeOf(x) || 'Servicio') + '</b> · ' + ST[x.status] + '<small>' + esc(x.origin) + ' → ' + esc(x.destination) + ' · ' + money(x.final_price || x.proposed_price) + '</small></div>';
          }).join('') : '<small>Sin resultados.</small>') + '</div>';
        };
        view.renderMgrSearch = renderMgrSearch; renderMgrSearch();
      }

      var up = $('#adminUpdated');
      if (up) up.textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    }

    var tb0 = $('#todayBox');
    if (tb0) tb0.addEventListener('click', function (e) { var a = e.target.closest('a[data-go]'); if (a) { e.preventDefault(); showTab(a.dataset.go); } });
    var sInp = $('#adminSearch'), fSel = $('#svFilter'), rBtn = $('#adminRefresh');
    if (sInp) sInp.addEventListener('input', function () { if (view.renderMgrSearch) view.renderMgrSearch(); if (view.renderUsers) view.renderUsers(); if (view.renderServices) view.renderServices(); if (view.renderSubs) view.renderSubs(); });
    if (fSel) fSel.addEventListener('change', function () { if (view.renderServices) view.renderServices(); });
    if (rBtn) rBtn.addEventListener('click', async function () {
      rBtn.disabled = true;
      try { await load(); notice('Datos actualizados.'); } catch (err) { notice(friendly(err), true); }
      rBtn.disabled = false;
    });

    $('main').addEventListener('click', async function (e) {
      var b = e.target.closest('button[data-a]');
      if (!b) return;
      var a = b.dataset.a, id = b.dataset.id, v = b.dataset.v, extra;
      if (a === 'status' && v === 'suspended') {
        var rsn = prompt('Motivo de la suspensión (solo lo ve administración):', '');
        if (rsn === null) return;
        if (!rsn.trim()) { notice('Escribe un motivo.', true); return; }
        extra = rsn.trim();
      } else if (a === 'status' && v === 'rejected' && !confirm('¿Confirmas esta acción sobre la cuenta?')) return;
      if (a === 'recsend') {
        var rw = String(b.dataset.phone || '').replace(/\D/g, ''); if (rw.length === 9) rw = '51' + rw;
        if (!rw) { notice('Esta persona no tiene celular registrado.', true); return; }
        window.open('https://wa.me/' + rw + '?text=' + encodeURIComponent('Hola ' + firstName(b.dataset.n) + ', tu código para recuperar tu cuenta de LANZEC es ' + b.dataset.code + '. Vale 10 minutos. No lo compartas con nadie.'), '_blank', 'noopener');
      }
      if (a === 'invite') {
        var iu = inact.rows.filter(function (u) { return u.user_id === id; })[0];
        var iw = iu ? String(iu.phone || '').replace(/\D/g, '') : '';
        if (iw.length === 9) iw = '51' + iw;
        if (!iw) { notice('Esta persona no tiene celular registrado.', true); return; }
        window.open('https://wa.me/' + iw + '?text=' + encodeURIComponent(inviteMsg(iu)), '_blank');
      }
      if (a === 'sendreport') {
        if (!confirm('¿Enviar tu reporte semanal ahora? Le llegará al administrador general.')) return;
        extra = String(($('#reportNote') || {}).value || '').trim();
      }
      if (a === 'sub' && v === '0' && !confirm('¿Rechazar este pago?')) return;
      if (a === 'grant' && !confirm('¿Activar el plan ' + b.dataset.l + ' (' + money(Number(b.dataset.p)) + ') a ' + b.dataset.n + '? Se registra como pago recibido y se suma a la suscripción vigente.')) return;
      if (a === 'revoke' && !confirm('¿Quitar la suscripción vigente a ' + b.dataset.n + '?')) return;
      if (a === 'svc' && v === 'cancelled' && !confirm('¿Cancelar este servicio?')) return;
      if (a === 'unavail' && !confirm('¿Poner a ' + b.dataset.n + ' como NO DISPONIBLE? Dejará de recibir solicitudes y se le avisará. Podrá volver a pulsar Disponible cuando quiera.')) return;
      if (a === 'adjust') {
        var dd = prompt('¿Cuántos días sumar o restar a la suscripción? (ej. 7 o -3)');
        if (dd === null) return;
        extra = parseInt(dd, 10);
        if (!extra) { notice('Escribe un número de días válido.', true); return; }
      }
      if (a === 'edit') {
        var nn = prompt('Nombre completo:', b.dataset.name);
        if (nn === null) return;
        var ph = prompt('Celular:', b.dataset.phone);
        if (ph === null) return;
        extra = { n: nn, p: ph };
      }
      if (a === 'reply') {
        var rtx = prompt('Respuesta para el usuario (la verá en su pantalla de reclamos):', b.dataset.r || '');
        if (rtx === null) return;
        if (!rtx.trim()) { notice('Escribe una respuesta.', true); return; }
        extra = rtx.trim();
      }
      if (a === 'mkadmin') {
        var em = String(($('#newAdminEmail') || {}).value || '').trim(), cy = ($('#newAdminCity') || {}).value;
        if (!em) { notice('Escribe el correo de su cuenta.', true); return; }
        if (!confirm('¿Hacer administrador de ' + (CITIES[cy] || cy) + ' a ' + em + '?')) return;
        extra = { e: em, c: cy };
      }
      if (a === 'rmadmin' && !confirm('¿Quitar como administrador a ' + b.dataset.n + '? Volverá a ser cliente.')) return;
      if (a === 'assign') {
        var sel = b.parentNode.querySelector('select[data-assign]') || document.querySelector('select[data-assign="' + id + '"]');
        if (!sel || !sel.value) { notice('Primero elige un piloto.', true); return; }
        if (!confirm('¿Asignar este servicio a ' + sel.options[sel.selectedIndex].text.split(' · ')[0].replace(' (sin suscripción)', '') + '?')) return;
        extra = sel.value;
      }
      if (a === 'delete') {
        var typed = prompt('Vas a ELIMINAR la cuenta de ' + b.dataset.n + ' y todos sus datos (servicios, ofertas, suscripciones y reclamos). Esto NO se puede deshacer.\n\nEscribe ELIMINAR para confirmar:');
        if (typed === null) return;
        if (typed.trim().toUpperCase() !== 'ELIMINAR') { notice('No se eliminó la cuenta: no escribiste ELIMINAR.', true); return; }
      }
      b.disabled = true;
      try {
        if (a === 'status') { if (v === 'suspended') await rpc('admin_suspend_user', { p_user: id, p_reason: extra }); else await rpc('admin_set_account_status', { p_user: id, p_status: v }); }
        else if (a === 'sub') await rpc('admin_review_subscription', { p_id: id, p_approve: v === '1' });
        else if (a === 'comp') await rpc('admin_set_complaint_status', { p_id: id, p_status: v });
        else if (a === 'grant') await rpc('admin_activate_subscription', { p_user: id, p_plan: v });
        else if (a === 'adjust') await rpc('admin_adjust_subscription', { p_user: id, p_days: extra });
        else if (a === 'revoke') await rpc('admin_revoke_subscription', { p_user: id });
        else if (a === 'unavail') await rpc('admin_set_pilot_unavailable', { p_user: id });
        else if (a === 'svc') await rpc('admin_set_service_status', { p_id: id, p_status: v });
        else if (a === 'assign') await rpc('admin_assign_service', { p_id: id, p_transporter: extra });
        else if (a === 'edit') await rpc('admin_update_profile', { p_user: id, p_full_name: extra.n, p_phone: extra.p });
        else if (a === 'delete') await rpc('admin_delete_user', { p_user: id });
        else if (a === 'reply') await rpc('admin_reply_complaint', { p_id: id, p_reply: extra });
        else if (a === 'recsend') await rpc('admin_mark_recovery_sent', { p_id: id });
        else if (a === 'invite') { await rpc('admin_mark_invited', { p_user: id }); await loadInactive(); }
        else if (a === 'sendreport') await rpc('submit_weekly_report', { p_note: extra });
        else if (a === 'mkadmin') { await rpc('admin_make_city_admin', { p_email: extra.e, p_city: extra.c }); if ($('#newAdminEmail')) $('#newAdminEmail').value = ''; }
        else if (a === 'rmadmin') await rpc('admin_remove_city_admin', { p_user: id });
        else if (a === 'actadmin') await rpc('admin_set_activation_admin', { p_city: b.dataset.city, p_admin: id });
        notice('Cambio guardado.');
        await load();
      } catch (err) { notice(friendly(err), true); b.disabled = false; }
    });

    /* pestañas: se muestra una sección a la vez */
    var tabLinks = $$('.admin-jump a, .mgr-tiles a');
    function showTab(id) {
      if (isMgr) {
        if (id !== 'home' && !$('#tab-' + id)) id = 'home';
        var hm = $('#mgrHome'); if (hm) hm.style.display = id === 'home' ? '' : 'none';
        var sb0 = $('#mgrSearchBox'); if (sb0 && id !== 'home' && !(($('#adminSearch') || {}).value)) sb0.innerHTML = '';
        $$('.tabsec').forEach(function (el) {
          el.classList.toggle('on', el.id === 'tab-' + id);
          if (el.id === 'tab-' + id && !$('.backhome', el)) {
            var bh = document.createElement('div'); bh.className = 'backhome';
            bh.innerHTML = '<a class="btn ghost small" href="#home" data-go="home">← Inicio</a>'; el.insertBefore(bh, el.firstChild);
          }
        });
      } else {
        if (!$('#tab-' + id)) id = 'sec-transportistas';
        $$('.tabsec').forEach(function (el) { el.classList.toggle('on', el.id === 'tab-' + id); });
      }
      tabLinks.forEach(function (a) { a.classList.toggle('on', a.getAttribute('href') === '#' + id); });
      try { if (!isMgr) sessionStorage.setItem('adminTab', id); } catch (e) { }
      if (id === 'sec-inactivos' && isSuper) loadInactive().catch(function (e) { notice(friendly(e), true); });
      if (isMgr) window.scrollTo(0, 0);
    }
    tabLinks.forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); showTab(a.getAttribute('href').slice(1)); });
    });
    document.addEventListener('click', function (e) {
      var a = e.target.closest('a[data-go]');
      if (a) { e.preventDefault(); showTab(a.dataset.go); }
    });
    var bh0 = $('#brandHome');
    if (bh0 && isMgr) bh0.addEventListener('click', function (e) { e.preventDefault(); showTab('home'); });
    var firstTab = isMgr ? 'home' : 'sec-transportistas';
    try { if (!isMgr) firstTab = sessionStorage.getItem('adminTab') || firstTab; } catch (e) { }
    showTab(firstTab);

    try { var cf0 = localStorage.getItem('lanzecAdminCity'); if (cf0 && $('#cityFilter')) $('#cityFilter').value = cf0; } catch (e) { }
    if ($('#cityFilter')) $('#cityFilter').addEventListener('change', function () {
      try { localStorage.setItem('lanzecAdminCity', this.value); } catch (e) { }
      load().catch(function (err) { notice(err.message, true); });
    });

    await load();

    // actualización automática: al instante por Realtime y cada 60 s como respaldo
    var autoBusy = false;
    async function autoLoad() {
      if (autoBusy || document.hidden) return;
      var ae = document.activeElement;
      if (ae && /^(SELECT|TEXTAREA)$/.test(ae.tagName)) return;
      autoBusy = true;
      try { await load(); } catch (e) { console.warn(e); }
      autoBusy = false;
    }
    live(['profiles', 'transporter_profiles', 'subscriptions', 'services', 'offers', 'complaints'], autoLoad);
    setInterval(autoLoad, 60000);
  }


  /* =====================================================================
     REPORTES (solo administrador)
     ===================================================================== */
  async function reportsPage() {
    var g = await guard(['admin']);
    if (!g) return;
    adaptNav(g.profile);
    async function load() {
      var days = parseInt($('#repDays').value, 10) || 30, CF = $('#repCity').value;
      var since = new Date(Date.now() - days * 864e5).toISOString();
      var q = sb.from('services').select('id,city,status,transporter_id,final_price,proposed_price,created_at,updated_at').gte('created_at', since).order('created_at', { ascending: false }).limit(5000);
      if (CF) q = q.eq('city', CF);
      var r = await q; if (r.error) throw r.error;
      var sv = r.data || [];
      var ids = {}; sv.forEach(function (x) { if (x.transporter_id) ids[x.transporter_id] = 1; });
      var names = {}, ratings = {};
      var idList = Object.keys(ids);
      if (idList.length) {
        var pr = await sb.from('profiles').select('id,full_name,city').in('id', idList);
        (pr.data || []).forEach(function (p) { names[p.id] = p; });
        var rt = await sb.rpc('pilot_ratings', { p_ids: idList });
        (rt.data || []).forEach(function (x) { ratings[x.user_id] = x; });
      }
      var price = function (x) { return Number(x.final_price || x.proposed_price || 0); };
      var done = sv.filter(function (x) { return x.status === 'completed'; });
      var canc = sv.filter(function (x) { return x.status === 'cancelled'; });
      var income = done.reduce(function (a, x) { return a + price(x); }, 0);
      var tiles = [[sv.length, 'Servicios pedidos'], [done.length, 'Completados'], [canc.length, 'Cancelados'], [money(income), 'Ingreso acordado'], [idList.length, 'Pilotos con servicios'],
        [sv.length ? Math.round(done.length * 100 / sv.length) + '%' : '—', 'Completados / pedidos']];
      $('#repStats').innerHTML = tiles.map(function (t) { return '<div class="stat"><b>' + t[0] + '</b><span>' + t[1] + '</span></div>'; }).join('');

      // por día (hora de Lima)
      var dayKey = function (iso) { return new Date(new Date(iso).getTime() - 5 * 3600e3).toISOString().slice(0, 10); };
      var byDay = {}; sv.forEach(function (x) { var k = dayKey(x.created_at); byDay[k] = (byDay[k] || 0) + 1; });
      var keys = []; for (var i = 0; i < Math.min(days, 31); i++) keys.push(dayKey(new Date(Date.now() - i * 864e5).toISOString()));
      var mx = Math.max(1, Math.max.apply(null, keys.map(function (k) { return byDay[k] || 0; })));
      $('#repDay').innerHTML = keys.map(function (k) {
        var n = byDay[k] || 0, d = k.slice(8, 10) + '/' + k.slice(5, 7);
        return '<div class="bar"><span>' + d + '</span><i style="width:' + Math.max(1, n * 100 / mx) + '%;opacity:' + (n ? 1 : .15) + '"></i><b>' + n + '</b></div>';
      }).join('') + (days > 31 ? '<small class="muted">Se muestran los últimos 31 días.</small>' : '');

      // por ciudad
      var cities = ['juliaca', 'sicuani', 'espinar', 'puno'];
      $('#repCities').innerHTML = '<table class="rep"><tr><th>Ciudad</th><th class="n">Pedidos</th><th class="n">Completados</th><th class="n">Ingreso</th></tr>' +
        cities.map(function (c) {
          var a = sv.filter(function (x) { return x.city === c; }), d = a.filter(function (x) { return x.status === 'completed'; });
          return '<tr><td>' + CITIES[c] + '</td><td class="n">' + a.length + '</td><td class="n">' + d.length + '</td><td class="n">' + money(d.reduce(function (t, x) { return t + price(x); }, 0)) + '</td></tr>';
        }).join('') + '</table>';

      // pilotos
      var agg = {};
      sv.forEach(function (x) {
        if (!x.transporter_id) return;
        var o = agg[x.transporter_id] || (agg[x.transporter_id] = { n: 0, d: 0, inc: 0 });
        o.n++; if (x.status === 'completed') { o.d++; o.inc += price(x); }
      });
      var top = Object.keys(agg).sort(function (a, b) { return agg[b].d - agg[a].d || agg[b].n - agg[a].n; }).slice(0, 15);
      $('#repPilots').innerHTML = top.length ? '<table class="rep"><tr><th>Piloto</th><th class="n">Completados</th><th class="n">Ingreso</th><th class="n">Estrellas</th></tr>' +
        top.map(function (id) {
          var p = names[id] || {}, rt = ratings[id];
          return '<tr><td>' + esc(p.full_name || '—') + '<br><small class="muted">' + esc(CITIES[p.city] || '') + '</small></td><td class="n">' + agg[id].d + '</td><td class="n">' + money(agg[id].inc) +
            '</td><td class="n">' + (rt ? Number(rt.avg_stars).toFixed(1) + ' (' + rt.total + ')' : '—') + '</td></tr>';
        }).join('') + '</table>' : '<div class="empty">Aún no hay servicios tomados en este período.</div>';
    }
    var run = function () { load().catch(function (e) { notice(friendly(e), true); }); };
    $('#repCity').addEventListener('change', run); $('#repDays').addEventListener('change', run);
    run();
  }

  /* ---------- arranque ---------- */
  function start() {
    if (!window.supabase || !C.SUPABASE_URL || !C.SUPABASE_KEY || /PEGA_AQUI/.test(C.SUPABASE_KEY)) {
      notice('Configuración incompleta: falta la clave pública en js/config.js.', true);
      return;
    }
    sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY);
    document.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-logout]');
      if (!b) return;
      e.preventDefault();
      try { if (window.LanzecPush) await window.LanzecPush.leave(sb); } catch (err) { }
      await sb.auth.signOut();
      location.href = 'index.html';
    });
    var routes = {
      home: homePage, chooser: chooserPage, login: loginPage, recover: recoverPage,
      'register-client': function () { return regPage('client'); },
      'register-transporter': function () { return regPage('transporter'); },
      subscription: subscriptionPage, client: clientPage, transporter: transporterPage,
      admin: adminPage, reports: reportsPage, complaints: complaintsPage
    };
    Promise.resolve((routes[page] || function () { })()).catch(function (e) { console.error(e); notice(friendly(e), true); });
  }
  start();
})();
