// Biashara Yangu — connects the pages to Firebase (Authentication + Firestore).
// The pages call fetch('/api/...'); this file answers those calls from Firebase, so no server is needed.
(function () {
  'use strict';
  var cfg = window.FIREBASE_CONFIG || {};
  var configured = cfg.apiKey && !/^PASTE/i.test(cfg.apiKey) && window.firebase;

  // ---------- offline support: installable app + cached pages ----------
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  // ---------- show / hide password toggle ----------
  (function () {
    var css = document.createElement('style');
    css.textContent = '.pwwrap{position:relative;display:block}.pwwrap>input{padding-right:46px!important;margin:0}' +
      '.pwtog{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:38px;height:34px;border:0;background:transparent;cursor:pointer;color:#5a5346;display:flex;align-items:center;justify-content:center;border-radius:6px;padding:0}' +
      '.pwtog:hover,.pwtog:focus-visible{color:#0b3d2e;background:rgba(184,134,11,.15);outline:none}.pwtog svg{width:22px;height:22px}';
    var EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    var OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-7 0-11-7-11-7a19.8 19.8 0 0 1 5.06-5.94M9.9 4.24A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a19.9 19.9 0 0 1-3.17 4.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/></svg>';
    function wrap(inp) {
      if (inp.parentNode.className === 'pwwrap') return;
      var w = document.createElement('span'); w.className = 'pwwrap';
      inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pwtog'; b.tabIndex = 0;
      b.setAttribute('aria-label', 'Show password'); b.setAttribute('aria-pressed', 'false'); b.innerHTML = EYE;
      b.addEventListener('click', function () {
        var show = inp.type === 'password'; inp.type = show ? 'text' : 'password';
        b.innerHTML = show ? OFF : EYE; b.setAttribute('aria-pressed', show ? 'true' : 'false'); b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
      w.appendChild(b);
    }
    function run() { document.head.appendChild(css); [].slice.call(document.querySelectorAll('input[type=password]')).forEach(wrap); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  })();
  var MAP = { '/': 'index.html', '/admin': 'admin.html', '/app': 'app.html' };
  Object.defineProperty(window, '__nav', { set: function (v) { location.href = MAP[String(v).split('?')[0]] || 'index.html'; } });
  var DOM = 'farmers.biasharayangu.app';
  var DEF = { prices: { '6m': 300, '12m': 500 }, payTo: { type: 'till', number: '', account: '', name: 'BIASHARA YANGU' } };

  function R(status, obj) { return { status: status, json: obj }; }
  var rawFetch = window.fetch.bind(window);

  function installFetch(route) {
    window.fetch = function (u, o) {
      o = o || {};
      if (typeof u !== 'string' || u.indexOf('/api/') !== 0) return rawFetch(u, o);
      var body = {}; try { body = o.body ? JSON.parse(o.body) : {}; } catch (e) {}
      if (navigator.onLine === false && (o.method || 'GET').toUpperCase() !== 'GET' && u.indexOf('/api/logout') !== 0) {
        return Promise.resolve(new Response(JSON.stringify({ error: 'No internet connection. Connect to data or Wi-Fi and try again.' }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
      }
      return route((o.method || 'GET').toUpperCase(), u.split('?')[0], body, u).then(function (r) {
        if (r.raw !== undefined) return new Response(r.raw, { status: 200, headers: { 'Content-Type': r.type } });
        return new Response(JSON.stringify(r.json), { status: r.status, headers: { 'Content-Type': 'application/json' } });
      }).catch(function (e) { console.error(e); return new Response(JSON.stringify({ error: 'Something went wrong. Check your connection and try again.' }), { status: 500, headers: { 'Content-Type': 'application/json' } }); });
    };
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="/"]'); if (!a) return;
      e.preventDefault(); var h = a.getAttribute('href');
      if (h.indexOf('/api/') === 0) {
        fetch(h).then(function (r) { return r.blob(); }).then(function (b) {
          var l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = /backup/.test(h) ? 'biashara-yangu-backup.json' : 'farmers.csv'; l.click();
        });
      } else window.__nav = h;
    });
  }

  if (!configured) {
    installFetch(function () { return Promise.resolve(R(500, { error: 'Firebase is not set up yet. Fill in firebase-config.js (see SETUP.md).' })); });
    document.addEventListener('DOMContentLoaded', function () {
      var d = document.createElement('div');
      d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99;background:#a1432b;color:#fff;padding:10px 14px;font:700 14px sans-serif;text-align:center';
      d.textContent = 'Setup needed: open firebase-config.js and paste your Firebase settings (see SETUP.md).'; document.body.appendChild(d);
    });
    return;
  }

  firebase.initializeApp(cfg);
  var auth = firebase.auth(), db = firebase.firestore(), Ts = firebase.firestore.Timestamp;
  // keep a copy of everything read, on the phone, so the app opens and works without internet
  try { if (db.enablePersistence) db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (e) {}
  // while offline, read straight from that saved copy instead of waiting for the network
  ['DocumentReference', 'Query'].forEach(function (n) {
    var C = firebase.firestore[n]; if (!C || !C.prototype || !C.prototype.get) return; var g = C.prototype.get;
    C.prototype.get = function (o) { if (navigator.onLine === false && !o) o = { source: 'cache' }; return g.call(this, o); };
  });
  var authReady = new Promise(function (res) { var un = auth.onAuthStateChanged(function (u) { un(); res(u); }); });

  // ---------- helpers ----------
  function normPhone(p) { p = String(p || '').replace(/[\s\-+()]/g, ''); if (/^0[17]\d{8}$/.test(p)) p = '254' + p.slice(1); return /^254[17]\d{8}$/.test(p) ? p : null; }
  function clean(s, n) { return String(s || '').replace(/[<>]/g, '').trim().slice(0, n || 80); }
  function ms(t) { return t && t.toMillis ? t.toMillis() : (typeof t === 'number' ? t : 0); }
  function fmt(t) { return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function addMonths(t, m) { var d = new Date(t); d.setMonth(d.getMonth() + m); return d.getTime(); }
  function email(phone, v) { return phone + (v ? '.' + v : '') + '@' + DOM; }
  function plansFrom(s) { return { '6m': { amount: s.prices['6m'], months: 6, label: '6 months' }, '12m': { amount: s.prices['12m'], months: 12, label: '12 months' } }; }
  async function settings() {
    try { var d = await db.doc('config/settings').get(); if (d.exists) { var x = d.data(); return { prices: Object.assign({}, DEF.prices, x.prices), payTo: Object.assign({}, DEF.payTo, x.payTo) }; } } catch (e) {}
    return JSON.parse(JSON.stringify(DEF));
  }
  async function loginVer(phone) { try { var d = await db.doc('logins/' + phone).get(); return d.exists ? (d.data().v || 0) : 0; } catch (e) { return 0; } }
  async function secondaryCreate(phone, v, pw) {
    var app2; try { app2 = firebase.app('sec'); } catch (e) { app2 = firebase.initializeApp(cfg, 'sec'); }
    var a2 = app2.auth(); var c = await a2.createUserWithEmailAndPassword(email(phone, v), pw); var uid = c.user.uid; await a2.signOut(); return uid;
  }
  function viewUser(id, u) {
    var ex = ms(u.expires), st = u.status || 'active';
    return { id: id, name: u.name, phone: u.phone, ward: u.ward || '', status: st, expires: ex, expiresText: ex ? fmt(ex) : '', active: st !== 'suspended' && ex > Date.now(), created: ms(u.created) };
  }
  async function who() {
    await authReady; var fu = auth.currentUser; if (!fu) return null;
    var a = await db.doc('admins/' + fu.uid).get();
    if (a.exists) return { fu: fu, role: 'admin', data: a.data() };
    var d = await db.doc('users/' + fu.uid).get();
    if (!d.exists) { await auth.signOut(); return null; }
    return { fu: fu, role: 'farmer', data: d.data() };
  }
  async function needAdmin() { var w = await who(); return w && w.role === 'admin' ? w : null; }

  // ---------- routes ----------
  async function route(M, p, b, url) {
    var S, w;
    if (p === '/api/config') { S = await settings(); return R(200, { mock: false, mode: 'manual', plans: plansFrom(S), payTo: S.payTo }); }
    if (p === '/api/me') {
      S = await settings(); w = await who();
      if (!w) return R(200, { role: null, plans: plansFrom(S), mode: 'manual', payTo: S.payTo });
      if (w.role === 'admin') return R(200, { role: 'admin', name: w.data.name, phone: '', ward: '', status: 'active', expires: 0, expiresText: '', active: true, plans: plansFrom(S), mode: 'manual', payTo: S.payTo, badge: 'Admin preview' });
      var v = viewUser(w.fu.uid, w.data), claims = [];
      try {
        var cs = await db.collection('claims').where('uid', '==', w.fu.uid).get();
        claims = cs.docs.map(function (d) { var c = d.data(); return { plan: c.plan, amount: c.amount, code: d.id, status: c.status, note: c.note || '', created: ms(c.created) }; }).sort(function (a, c) { return c.created - a.created; }).slice(0, 3);
      } catch (e) {}
      return R(200, Object.assign({ role: 'farmer' }, v, { plans: plansFrom(S), mode: 'manual', payTo: S.payTo, claims: claims, badge: 'Active until ' + v.expiresText }));
    }
    if (p === '/api/logout') { await auth.signOut(); return R(200, { ok: true }); }

    // --- farmers ---
    if (p === '/api/register') {
      var name = clean(b.name), phone = normPhone(b.phone), pw = String(b.password || '');
      if (name.length < 3) return R(400, { error: 'Enter your full name.' });
      if (!phone) return R(400, { error: 'Enter a valid Safaricom number, e.g. 0712 345 678.' });
      if (pw.length < 6) return R(400, { error: 'Password must be at least 6 characters.' });
      var ver = await loginVer(phone), cred;
      try { cred = await auth.createUserWithEmailAndPassword(email(phone, ver), pw); }
      catch (e) { return e.code === 'auth/email-already-in-use' ? R(409, { error: 'This number already has an account. Please log in.' }) : R(400, { error: 'Could not create the account. ' + (e.code === 'auth/weak-password' ? 'Choose a stronger password.' : 'Try again.') }); }
      try { await db.doc('users/' + cred.user.uid).set({ role: 'farmer', name: name, phone: phone, ward: clean(b.ward, 60), status: 'active', expires: null, created: Ts.now() }); }
      catch (e) { await cred.user.delete().catch(function () {}); return R(500, { error: 'Could not save your account. Please try again.' }); }
      return R(200, { ok: true });
    }
    if (p === '/api/login') {
      var ph = normPhone(b.phone); if (!ph) return R(401, { error: 'Wrong phone number or password.' });
      var vv = await loginVer(ph);
      try { await auth.signInWithEmailAndPassword(email(ph, vv), String(b.password || '')); } catch (e) { return R(401, { error: e.code === 'auth/too-many-requests' ? 'Too many attempts. Wait a few minutes.' : 'Wrong phone number or password.' }); }
      w = await who(); if (!w || w.role !== 'farmer') { await auth.signOut(); return R(401, { error: 'No account found for this number. Please create one.' }); }
      if (w.data.status === 'suspended') { await auth.signOut(); return R(403, { error: 'Your account is suspended. Please contact Biashara Yangu.' }); }
      return R(200, { ok: true });
    }
    if (p === '/api/password') {
      await authReady; var fu = auth.currentUser; if (!fu) return R(401, { error: 'Log in first.' });
      if (String(b.new || '').length < 6) return R(400, { error: 'New password must be at least 6 characters.' });
      try { await fu.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(fu.email, String(b.old || ''))); } catch (e) { return R(400, { error: 'Current password is wrong.' }); }
      await fu.updatePassword(String(b.new)); return R(200, { ok: true });
    }
    if (p === '/api/pay') return R(400, { error: 'Automatic payment is not enabled. Pay to the Till and submit your M-Pesa code.' });
    if (p === '/api/claim') {
      w = await who(); if (!w || w.role !== 'farmer') return R(401, { error: 'Please log in first.' });
      if (w.data.status === 'suspended') return R(403, { error: 'Your account is suspended.' });
      S = await settings(); var plan = plansFrom(S)[b.plan]; var code = String(b.code || '').replace(/\s/g, '').toUpperCase();
      if (!plan) return R(400, { error: 'Choose a plan.' });
      if (!/^[A-Z0-9]{10}$/.test(code)) return R(400, { error: 'Enter the 10-character M-Pesa code from your SMS, e.g. SLK1A2B3C4.' });
      try { await db.doc('claims/' + code).set({ uid: w.fu.uid, name: w.data.name, phone: normPhone(b.phone) || w.data.phone, plan: b.plan, amount: plan.amount, status: 'pending', created: Ts.now() }); }
      catch (e) { return R(409, { error: 'That code has already been submitted.' }); }
      return R(200, { ok: true });
    }
    if (p === '/api/tool') {
      try { var t = await db.doc('content/tool').get(); if (!t.exists) return R(404, { error: 'The tool has not been uploaded yet. The administrator can upload it under Settings.' }); return R(200, { html: t.data().html }); }
      catch (e) { return R(403, { error: 'Your subscription is not active.' }); }
    }

    // --- admin ---
    if (p === '/api/admin/init') {
      var setup = (await db.doc('config/setup').get()).exists; w = await who();
      return R(200, { setupNeeded: !setup, loggedIn: !!(w && w.role === 'admin'), name: w && w.role === 'admin' ? w.data.name : '', mock: false });
    }
    if (p === '/api/admin/setup') {
      if ((await db.doc('config/setup').get()).exists) return R(403, { error: 'Setup is already done.' });
      var an = clean(b.name), al = clean(b.login, 80).toLowerCase(), ap = String(b.password || '');
      if (an.length < 3) return R(400, { error: "Enter the admin's full name." });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(al)) return R(400, { error: 'Enter an email address to log in with.' });
      if (ap.length < 8) return R(400, { error: 'Password must be at least 8 characters.' });
      var ac; try { ac = await auth.createUserWithEmailAndPassword(al, ap); } catch (e) { return R(400, { error: e.code === 'auth/email-already-in-use' ? 'That email is already in use.' : 'Could not create the account.' }); }
      try {
        var bt = db.batch();
        bt.set(db.doc('admins/' + ac.user.uid), { name: an, email: al, created: Ts.now() });
        bt.set(db.doc('config/setup'), { done: true, by: ac.user.uid, at: Ts.now() });
        bt.set(db.doc('config/settings'), DEF);
        await bt.commit();
      } catch (e) { await ac.user.delete().catch(function () {}); return R(403, { error: 'Setup is already done, or Firestore rules are not published yet (see SETUP.md).' }); }
      return R(200, { ok: true });
    }
    if (p === '/api/admin/login') {
      var em = clean(b.login, 80).toLowerCase();
      if (em.indexOf('@') < 0) return R(401, { error: 'Enter the email address you used at setup.' });
      try { await auth.signInWithEmailAndPassword(em, String(b.password || '')); } catch (e) { return R(401, { error: e.code === 'auth/too-many-requests' ? 'Too many attempts. Wait a few minutes.' : 'Wrong login or password.' }); }
      w = await who(); if (!w || w.role !== 'admin') { await auth.signOut(); return R(401, { error: 'This account is not an administrator.' }); }
      return R(200, { ok: true });
    }
    if (p.indexOf('/api/admin/') === 0) {
      w = await needAdmin(); if (!w) return R(401, { error: 'Admin login required.' });
      if (p === '/api/admin/dashboard') {
        S = await settings();
        var all = await Promise.all([db.collection('users').get(), db.collection('claims').orderBy('created', 'desc').limit(200).get(), db.collection('payments').orderBy('time', 'desc').limit(300).get(), db.doc('content/tool').get()]);
        var farmers = all[0].docs.filter(function (d) { return d.data().role === 'farmer'; }).map(function (d) { return viewUser(d.id, d.data()); }).sort(function (x, y) { return y.created - x.created; });
        var claims2 = all[1].docs.map(function (d) { var c = d.data(); return { id: d.id, name: c.name, phone: c.phone, plan: c.plan, amount: c.amount, code: d.id, status: c.status, note: c.note || '', created: ms(c.created) }; });
        claims2.sort(function (x, y) { return (x.status === 'pending' ? 0 : 1) - (y.status === 'pending' ? 0 : 1) || y.created - x.created; });
        var pays = all[2].docs.map(function (d) { var x = d.data(); return { name: x.name, phone: x.phone, plan: x.plan, amount: x.amount, method: x.method, receipt: x.receipt, time: ms(x.time) }; });
        var t0 = new Date(); var mstart = new Date(t0.getFullYear(), t0.getMonth(), 1).getTime();
        var sum = function (a) { return a.reduce(function (s, x) { return s + (x.amount || 0); }, 0); };
        var stats = { farmers: farmers.length, active: farmers.filter(function (f) { return f.active; }).length, suspended: farmers.filter(function (f) { return f.status === 'suspended'; }).length,
          expired: farmers.filter(function (f) { return f.status !== 'suspended' && !f.active; }).length, pendingClaims: claims2.filter(function (c) { return c.status === 'pending'; }).length,
          revenue: sum(pays), revenueMonth: sum(pays.filter(function (x) { return x.time >= mstart; })) };
        return R(200, { stats: stats, farmers: farmers, payments: pays, claims: claims2, prices: S.prices, payTo: S.payTo, mode: 'manual', toolUploaded: all[3].exists, admin: { name: w.data.name, login: w.data.email } });
      }
      if (p === '/api/admin/export') {
        var us = await db.collection('users').get(); var q = function (s) { s = String(s == null ? '' : s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        var rows = [['Name', 'Phone', 'Ward/Village', 'Status', 'Subscription ends', 'Joined']];
        us.docs.forEach(function (d) { var u = d.data(); if (u.role !== 'farmer') return; var v = viewUser(d.id, u); rows.push([u.name, u.phone, u.ward || '', v.status === 'suspended' ? 'Suspended' : v.active ? 'Active' : 'Expired', v.expiresText, fmt(v.created)]); });
        return { raw: rows.map(function (r) { return r.map(q).join(','); }).join('\n'), type: 'text/csv' };
      }
      if (p === '/api/admin/backup') {
        var bk = await Promise.all([db.collection('users').get(), db.collection('claims').get(), db.collection('payments').get(), db.collection('logins').get()]);
        var dump = function (s) { return s.docs.map(function (d) { var o = d.data(), r = { _id: d.id }; for (var k in o) r[k] = o[k] && o[k].toMillis ? o[k].toMillis() : o[k]; return r; }); };
        return { raw: JSON.stringify({ exportedAt: Date.now(), users: dump(bk[0]), claims: dump(bk[1]), payments: dump(bk[2]), logins: dump(bk[3]), settings: await settings() }, null, 1), type: 'application/json' };
      }
      if (p === '/api/admin/prices') {
        var a6 = Math.round(+b['6m']), a12 = Math.round(+b['12m']);
        if (!(a6 >= 1 && a12 >= 1 && a6 <= 100000 && a12 <= 100000)) return R(400, { error: 'Enter valid prices.' });
        await db.doc('config/settings').set({ prices: { '6m': a6, '12m': a12 } }, { merge: true }); return R(200, { ok: true });
      }
      if (p === '/api/admin/paysettings') {
        var type = ['till', 'paybill', 'pochi', 'phone'].indexOf(b.type) >= 0 ? b.type : 'till';
        await db.doc('config/settings').set({ payTo: { type: type, number: String(b.number || '').replace(/[^\d]/g, '').slice(0, 12), account: clean(b.account, 30), name: clean(b.name, 40) || 'BIASHARA YANGU' } }, { merge: true }); return R(200, { ok: true });
      }
      if (p === '/api/admin/tool') {
        var html = String(b.html || ''); if (html.length < 2000 || html.indexOf('<html') < 0) return R(400, { error: 'That does not look like the Feed Balancer file.' });
        if (html.length > 900000) return R(400, { error: 'File is too large.' });
        await db.doc('content/tool').set({ html: html, updated: Ts.now() }); return R(200, { ok: true });
      }
      if (p === '/api/admin/claim') {
        var cref = db.doc('claims/' + b.id), cd = await cref.get(); if (!cd.exists || cd.data().status !== 'pending') return R(404, { error: 'Payment request not found or already handled.' });
        var c = cd.data();
        if (b.action === 'approve') {
          S = await settings(); var uref = db.doc('users/' + c.uid), ud = await uref.get();
          if (!ud.exists) { await cref.update({ status: 'rejected', note: 'Account deleted' }); return R(404, { error: 'That farmer no longer exists.' }); }
          var pl = plansFrom(S)[c.plan]; var exp = addMonths(Math.max(ms(ud.data().expires), Date.now()), pl.months);
          var b2 = db.batch(); b2.update(uref, { expires: Ts.fromMillis(exp) }); b2.update(cref, { status: 'approved' });
          b2.set(db.collection('payments').doc(), { uid: c.uid, name: ud.data().name, phone: c.phone, amount: pl.amount, plan: c.plan, method: 'mpesa-manual', receipt: b.id, time: Ts.now() });
          await b2.commit(); return R(200, { ok: true });
        }
        if (b.action === 'reject') { await cref.update({ status: 'rejected', note: clean(b.note, 80) || 'Payment not found. Check the code and try again.' }); return R(200, { ok: true }); }
        return R(400, { error: 'Unknown action.' });
      }
      if (p === '/api/admin/farmer') {
        var act = b.action;
        if (act === 'add') {
          var n3 = clean(b.name), p3 = normPhone(b.phone), pw3 = String(b.password || '');
          if (n3.length < 3 || !p3 || pw3.length < 6) return R(400, { error: 'Name, valid phone and a password (6+ characters) are required.' });
          var v3 = await loginVer(p3), uid3;
          try { uid3 = await secondaryCreate(p3, v3, pw3); } catch (e) { return R(409, { error: 'That phone number already has an account.' }); }
          var months = Math.min(24, Math.max(0, Math.floor(+b.months || 0)));
          var b3 = db.batch(); b3.set(db.doc('users/' + uid3), { role: 'farmer', name: n3, phone: p3, ward: clean(b.ward, 60), status: 'active', expires: months ? Ts.fromMillis(addMonths(Date.now(), months)) : null, created: Ts.now() });
          if (months) b3.set(db.collection('payments').doc(), { uid: uid3, name: n3, phone: p3, amount: Math.max(0, Math.round(+b.amount || 0)), plan: months + ' mo', method: 'admin', receipt: clean(b.note, 40) || 'Added by admin', time: Ts.now() });
          await b3.commit(); return R(200, { ok: true });
        }
        var ref = db.doc('users/' + b.id), snap = await ref.get(); if (!snap.exists || snap.data().role !== 'farmer') return R(404, { error: 'Farmer not found.' });
        var u = snap.data();
        if (act === 'suspend') await ref.update({ status: 'suspended' });
        else if (act === 'activate') await ref.update({ status: 'active' });
        else if (act === 'revoke') await ref.update({ expires: null });
        else if (act === 'grant') {
          var m = Math.floor(+b.months); if (!(m >= 1 && m <= 24)) return R(400, { error: 'Months must be 1 to 24.' });
          var nx = addMonths(Math.max(ms(u.expires), Date.now()), m); var b4 = db.batch();
          b4.update(ref, { expires: Ts.fromMillis(nx) });
          b4.set(db.collection('payments').doc(), { uid: b.id, name: u.name, phone: u.phone, amount: Math.max(0, Math.round(+b.amount || 0)), plan: m + ' mo', method: 'admin', receipt: clean(b.note, 40) || (+b.amount ? 'Cash' : 'Free access'), time: Ts.now() });
          await b4.commit();
        }
        else if (act === 'edit') {
          var n5 = clean(b.name); if (n5.length < 3) return R(400, { error: 'Enter a valid name.' });
          if (normPhone(b.phone) !== u.phone) return R(400, { error: "The phone number is the farmer's login and can't be changed. Delete the farmer and add them again instead." });
          await ref.update({ name: n5, ward: clean(b.ward, 60) });
        }
        else if (act === 'reset') {
          // Firebase cannot change another person's password from a web page, so the farmer gets a fresh login with the new password and keeps their subscription.
          var pw6 = String(b.password || ''); if (pw6.length < 6) return R(400, { error: 'Password must be at least 6 characters.' });
          var nv = (await loginVer(u.phone)) + 1, uid6;
          try { uid6 = await secondaryCreate(u.phone, nv, pw6); } catch (e) { return R(500, { error: 'Could not reset. Try again.' }); }
          var oc = await db.collection('claims').where('uid', '==', b.id).get(); var b6 = db.batch();
          b6.set(db.doc('users/' + uid6), u); b6.delete(ref); b6.set(db.doc('logins/' + u.phone), { v: nv });
          oc.docs.forEach(function (d) { b6.update(d.ref, { uid: uid6 }); }); await b6.commit();
        }
        else if (act === 'delete') {
          var nv2 = (await loginVer(u.phone)) + 1; var b7 = db.batch(); b7.delete(ref); b7.set(db.doc('logins/' + u.phone), { v: nv2 }); await b7.commit();
        }
        else return R(400, { error: 'Unknown action.' });
        return R(200, { ok: true });
      }
      return R(404, { error: 'Not found.' });
    }
    return R(404, { error: 'Not found.' });
  }
  installFetch(route);
  window.BY_authReady = authReady;
})();
