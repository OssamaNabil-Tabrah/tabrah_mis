// Copyright (c) 2026, Tabrah Holding and contributors
// For license information, please see license.txt
//
// MIS > Financial Dashboard
// Data: tabrah_mis.api.financial_dashboard.get_dashboard_data (direct SQL on GL Entry / Account)

window.tabrah_mis = window.tabrah_mis || {};

tabrah_mis.financial_dashboard = tabrah_mis.financial_dashboard || (function () {
'use strict';
/* ---------- constants ---------- */
const API = 'tabrah_mis.api.financial_dashboard.get_dashboard_data';
const ROUTE = 'financial-dashboard';
let ROOT = document;
const ENT_ORDER = ['Tabrah Holding','Run of the Mill','Velo','Neighborhood','Close Enough','Zajel','Double Joy','Urbanak Contracting'];
const ENT_NAME = {'Velo':'Velo Gym','Neighborhood':'Neighbourhood','__all':'All entities'};
const ENT_KIND = {'Tabrah Holding':'Holding','Run of the Mill':'Café','Velo':'Fitness','Neighborhood':'Restaurant','Close Enough':'Bakery','Zajel':'Marketing','__all':'Combined'};
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_L = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const PAGES = {overview:'Overview', trends:'Trends', statements:'Statements', flow:'P&L Flow'};
const TITLES = {overview:['FINANCIAL OVERVIEW','النظرة المالية'], trends:['FINANCIAL TRENDS','الاتجاهات المالية'], statements:['FINANCIAL STATEMENTS','القوائم المالية'], flow:['P&L FLOW','تدفق الأرباح والخسائر']};

const S = {
  raw:null, source:'none', syncedAt:null, status:'idle', error:null,
  page:'overview', entity:null, period:'ytd', custom:null,
  trendsTab:'rev', stmtTab:'pl', flowMode:'summary', bridge:'ebit', bridgeOpen:true, bridgeWide:false,
  mcp:true, downloads:true,
  theme:'light', sideHidden:false, fs:false
};
const PREF_KEY = 'tabrah-mis-fin-dashboard-prefs:' + ((window.frappe && frappe.session && frappe.session.user) || 'guest');
function loadPrefs(){ let p = {}; try { p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch {}
  S.theme = p.theme === 'dark' || p.theme === 'light' ? p.theme : (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  S.sideHidden = !!p.sideHidden; }
function savePrefs(){ try { localStorage.setItem(PREF_KEY, JSON.stringify({theme:S.theme, sideHidden:S.sideHidden})); } catch {} }
function applyPrefs(){ if (ROOT === document) return; ROOT.dataset.mode = S.theme; const a = ROOT.querySelector('.app'); if (a) a.classList.toggle('collapsed', S.sideHidden); }

/* ---------- helpers ---------- */
const $ = (sel, el=ROOT) => el.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sum = a => a.reduce((x,y)=>x+(+y||0),0);
const pad = n => String(n).padStart(2,'0');
const mk = (y,m) => String(y).slice(2)+'-'+pad(m);
const entName = e => ENT_NAME[e] || (S.raw && S.raw.companies && (S.raw.companies.find(c => c.name === e) || {}).label) || e;
const MINUS = '\u2212';
function fmtC(v, opts={}){ // compact QAR
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v), sg = v < 0 ? MINUS : (opts.plus && v > 0 ? '+' : '');
  let s;
  if (a >= 1e6) s = (a/1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  else if (a >= 1e3) s = (a/1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
  else s = Math.round(a).toString();
  return sg + s;
}
const fmtQ = (v,o) => v == null || !isFinite(v) ? '—' : 'QAR ' + fmtC(v,o);
function fmtN(v){ // full accounting
  if (v == null || !isFinite(v)) return '—';
  const r = Math.round(v); const s = Math.abs(r).toLocaleString('en-US');
  return r < 0 ? '(' + s + ')' : s;
}
const fmtP = (v, d=1) => v == null || !isFinite(v) ? '—' : (v < 0 ? MINUS : '') + Math.abs(v*100).toFixed(d) + '%';
const fmtPP = v => v == null || !isFinite(v) ? '—' : (v < 0 ? MINUS : '+') + Math.abs(v*100).toFixed(1) + ' pp';
const fmtX = (v,d=2) => v == null || !isFinite(v) ? 'n/m' : (v < 0 ? MINUS : '') + Math.abs(v).toFixed(d) + '×';
const pct = (a,b) => (b == null || !isFinite(b) || b === 0 || a == null) ? null : (a - b) / Math.abs(b);
const ratio = (a,b) => (b == null || !b || a == null) ? null : a / b;
function dateLong(iso){ if(!iso) return '—'; const [y,m,d] = iso.split('-').map(Number); return pad(d)+' '+MONTHS_L[m-1]+' '+y; }
function dateShort(iso){ if(!iso) return '—'; const [y,m,d] = iso.split('-').map(Number); return pad(d)+' '+MONTHS[m-1]+' '+y; }
const ICON = {
  up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>',
  down:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="M6 13l6 6 6-6"/></svg>',
  overview:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
  trends:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
  statements:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h6"/></svg>',
  flow:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h5c4 0 4 6 8 6h3"/><path d="M4 18h5c4 0 4-6 8-6"/></svg>',
  sync:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg>',
  dl:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>',
  expand:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>',
  shrink:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/></svg>',
  close:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>',
  menu:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="M15 10l2 2-2 2"/></svg>',
  panelClose:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="M17 10l-2 2 2 2"/></svg>',
  sun:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  fsOn:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg>',
  fsOff:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/></svg>',
  bridge:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 20V10"/><path d="M10 20V6"/><path d="M15 20v-8"/><path d="M20 20V4"/></svg>'
};
function chip(delta, goodUp=true, fmt=fmtP){
  if (delta == null || !isFinite(delta)) return '<span class="chip na">n/a</span>';
  const fav = goodUp ? delta >= 0 : delta <= 0;
  const arrow = delta >= 0 ? ICON.up : ICON.down;
  const txt = fmt === fmtP ? (delta >= 0 ? '+' : MINUS) + Math.abs(delta*100).toFixed(1) + '%' : fmt(delta);
  return `<span class="chip ${fav?'fav':'adv'}" title="${fav?'Favourable':'Adverse'} versus comparison">${arrow}${txt}</span>`;
}

/* ---------- data model ---------- */
function entities(){
  if (!S.raw) return [];
  const keys = new Set([...Object.keys(S.raw.pl||{}), ...Object.keys(S.raw.bs||{})]);
  const ord = ENT_ORDER.filter(k => keys.has(k));
  [...keys].forEach(k => { if (!ord.includes(k)) ord.push(k); });
  return ord;
}
let NORM = {raw:null, lines:null};
function normLines(){
  if (NORM.raw === S.raw && NORM.lines) return NORM.lines;
  const out = {};
  for (const ent in (S.raw.pl || {})) out[ent] = S.raw.pl[ent].map(([sec, lab, m]) => {
    const mm = {}, dd = {};
    for (const ym in m){ const x = m[ym]; if (typeof x === 'number') mm[ym] = x; else { dd[ym] = x; mm[ym] = sum(Object.values(x)); } }
    return {sec, lab, mm, dd};
  });
  NORM = {raw:S.raw, lines:out}; return out;
}
function plLines(ent){
  if (!S.raw) return [];
  const L = normLines();
  if (ent === '__all') return Object.values(L).flat();
  return L[ent] || [];
}
function aggBy(ent, valOf, days){
  const P = {rev:{}, oi:{}, cogs:{}, opex:{}, disc:0, da:0, int:0};
  for (const line of plLines(ent)){
    const v = valOf(line); if (!v) continue; const {sec, lab} = line;
    if (sec in P && typeof P[sec] === 'object') P[sec][lab] = (P[sec][lab]||0) + v;
    else if (sec in P) P[sec] += v;
  }
  const t = o => sum(Object.values(o));
  P.gross = t(P.rev); P.net = P.gross - P.disc; P.cogsT = t(P.cogs); P.gp = P.net - P.cogsT;
  P.opexT = t(P.opex); P.ebitda = P.gp - P.opexT; P.ebit = P.ebitda - P.da; P.oiT = t(P.oi);
  P.ni = P.ebit - P.int + P.oiT;
  P.gm = ratio(P.gp, P.net); P.em = ratio(P.ebitda, P.net); P.om = ratio(P.ebit, P.net); P.nm = ratio(P.ni, P.net);
  P.days = days;
  return P;
}
function agg(ent, months){
  if (!months || !months.length) return null;
  const set = new Set(months);
  return aggBy(ent, L => { let v = 0; for (const m in L.mm) if (set.has(m)) v += L.mm[m]; return v; }, months.length * 30.42);
}
/* exact date range, day precision where the ledger has day detail */
function aggRange(ent, from, to){
  if (!from || !to || from > to) return null;
  const segs = monthSegs(from, to);
  return aggBy(ent, L => { let v = 0; for (const s of segs){
      if (s.full || !L.dd[s.ym]) { v += L.mm[s.ym] || 0; continue; }
      const days = L.dd[s.ym]; for (const d in days){ const n = +d; if (n >= s.d1 && n <= s.d2) v += days[d]; } }
    return v; }, daysIncl(from, to));
}
function series(ent, months, fn){ return months.map(m => { const p = agg(ent,[m]); return p ? fn(p) : null; }); }
function monthsWithData(ent){
  const s = new Set(); for (const [, , mm] of plLines(ent)) for (const m in mm) s.add(m); return s;
}
function bsOf(ent){
  if (!S.raw) return null;
  const list = ent === '__all' ? Object.values(S.raw.bs) : [S.raw.bs[ent] || {}];
  const B = {};
  for (const b of list) for (const k in b){ B[k] = B[k] || [0,0]; B[k][0] += b[k][0]; B[k][1] += b[k][1]; }
  const g = k => (B[k] || [0,0]);
  const at = i => {
    const v = k => g(k)[i];
    const r = {cash:v('cash'), ar:v('ar'), rp_rec:v('rp_rec'), inv:v('inv'), oca:v('oca'), ppe:v('ppe'), accdep:v('accdep'), onca:v('onca'),
      ap:-v('ap'), rp_pay:-v('rp_pay'), cc:-v('cc'), ocl:-v('ocl'), loans:-v('loans'), eosb:-v('eosb'),
      cap:-v('cap'), pca:-v('pca'), re:-v('re'), pl:-v('pl')};
    r.ca = r.cash + r.ar + r.rp_rec + r.inv + r.oca; r.nppe = r.ppe + r.accdep; r.nca = r.nppe + r.onca; r.ta = r.ca + r.nca;
    r.cl = r.ap + r.rp_pay + r.cc + r.ocl; r.ncl = r.loans + r.eosb; r.tl = r.cl + r.ncl;
    r.eq = r.cap + r.pca + r.re + r.pl; r.diff = r.ta - r.tl - r.eq;
    return r;
  };
  return [at(0), at(1)];
}

/* ---------- dates ---------- */
const iso = (y,m,d) => `${y}-${pad(m)}-${pad(d)}`;
const parts = s => s.split('-').map(Number);
const dim = (y,m) => new Date(y, m, 0).getDate();
const eom = s => { const [y,m] = parts(s); return iso(y,m,dim(y,m)); };
function daysIncl(a, b){ const [y1,m1,d1] = parts(a), [y2,m2,d2] = parts(b); return Math.round((Date.UTC(y2,m2-1,d2) - Date.UTC(y1,m1-1,d1)) / 864e5) + 1; }
function shiftY(s, n){ const [y,m,d] = parts(s); return iso(y+n, m, Math.min(d, dim(y+n,m))); }
function monthSegs(from, to){
  const out = []; let [y,m] = parts(from); const [ty,tm] = parts(to);
  while (y < ty || (y === ty && m <= tm)){
    const ms = iso(y,m,1), me = iso(y,m,dim(y,m));
    const a = from > ms ? from : ms, b = to < me ? to : me;
    out.push({ym:mk(y,m), y, m, d1:parts(a)[2], d2:parts(b)[2], full: a === ms && b === me});
    m++; if (m > 12){ m = 1; y++; }
  }
  return out;
}
function fmtRange(a, b){
  if (!a || !b) return '—';
  const [y1,m1,d1] = parts(a), [y2,m2,d2] = parts(b);
  if (a === b) return `${pad(d1)} ${MONTHS[m1-1]} ${y1}`;
  if (y1 === y2) return `${pad(d1)} ${MONTHS[m1-1]} – ${pad(d2)} ${MONTHS[m2-1]} ${y2}`;
  return `${pad(d1)} ${MONTHS[m1-1]} ${y1} – ${pad(d2)} ${MONTHS[m2-1]} ${y2}`;
}
function rangeTag(a, b){ const [y1,m1,d1] = parts(a), [y2,m2,d2] = parts(b);
  if (y1 === y2 && m1 === 1 && d1 === 1 && m2 === 12 && d2 === 31) return String(y1);
  if (y1 === y2 && m1 === m2 && d1 === 1 && d2 === dim(y2,m2)) return `${MONTHS[m1-1]} ${y1}`;
  return fmtRange(a, b); }

/* ---------- periods: quick filters + manual range ---------- */
const QUICK = [['mtd','This month'],['lm','Last month'],['qtd','This quarter'],['lq','Last quarter'],['ytd','Year to date'],['ly','Last year']];
function dataStart(){ return `${S.raw.py}-01-01`; }
function quickRange(id){
  const A = S.raw.asof; const [y,m] = parts(A); const q = Math.floor((m-1)/3);
  switch (id){
    case 'mtd': return [iso(y,m,1), A];
    case 'lm': { const pm = m === 1 ? 12 : m-1, py = m === 1 ? y-1 : y; return [iso(py,pm,1), iso(py,pm,dim(py,pm))]; }
    case 'qtd': return [iso(y,q*3+1,1), A];
    case 'lq': { const pq = q === 0 ? 3 : q-1, py = q === 0 ? y-1 : y; return [iso(py,pq*3+1,1), iso(py,pq*3+3,dim(py,pq*3+3))]; }
    case 'ly': return [`${S.raw.py}-01-01`, `${S.raw.py}-12-31`];
    default: return [iso(y,1,1), A];
  }
}
function period(){
  const R = S.raw; let id = S.period; let from, to;
  if (id === 'custom' && S.custom){ [from, to] = [S.custom.from, S.custom.to]; }
  else { if (!QUICK.some(q => q[0] === id)) id = 'ytd'; [from, to] = quickRange(id); }
  const lo = dataStart(), hi = R.asof;
  if (from < lo) from = lo; if (to > hi) to = hi; if (from > hi) from = hi; if (to < lo) to = lo;
  if (from > to) [from, to] = [to, from];
  const pfrom = shiftY(from, -1), pto = shiftY(to, -1);
  const hasCmp = pfrom >= lo;
  const name = id === 'custom' ? 'Custom range' : QUICK.find(q => q[0] === id)[1];
  const year = parts(to)[0];
  return {id, name, from, to, pfrom: hasCmp ? pfrom : null, pto: hasCmp ? pto : null,
    label: fmtRange(from, to), cmp: hasCmp ? fmtRange(pfrom, pto) : null, span: fmtRange(from, to),
    tag: rangeTag(from, to), ptag: hasCmp ? rangeTag(pfrom, pto) : null,
    days: daysIncl(from, to), year, cmpYear: year - 1 >= R.py};
}
const curA = e => { const p = period(); return aggRange(e, p.from, p.to); };
const prevA = e => { const p = period(); return p.pfrom ? aggRange(e, p.pfrom, p.pto) : null; };
/* monthly / quarterly series for the year of the period, cut at the period end; prior year cut at the same day */
function monthSeries(e, fn){
  const p = period(); const Y = p.year; const cy = [], py = [], partial = [];
  for (let m = 1; m <= 12; m++){
    const ms = iso(Y,m,1); if (ms > p.to){ cy.push(null); py.push(p.cmpYear ? fn(aggRange(e, shiftY(ms,-1), shiftY(iso(Y,m,dim(Y,m)),-1))) : null); partial.push(false); continue; }
    const me = iso(Y,m,dim(Y,m)) > p.to ? p.to : iso(Y,m,dim(Y,m));
    cy.push(fn(aggRange(e, ms, me))); py.push(p.cmpYear ? fn(aggRange(e, shiftY(ms,-1), shiftY(me,-1))) : null); partial.push(me !== iso(Y,m,dim(Y,m)));
  }
  return {cy, py, partial, year:Y};
}
function quarterSeries(e, fn){
  const p = period(); const Y = p.year; const cy = [], py = [], partial = [];
  for (let q = 1; q <= 4; q++){
    const qs = iso(Y,q*3-2,1), qe = iso(Y,q*3,dim(Y,q*3));
    if (qs > p.to){ cy.push(null); py.push(null); partial.push(false); continue; }
    const e2 = qe > p.to ? p.to : qe;
    cy.push(fn(aggRange(e, qs, e2))); py.push(p.cmpYear ? fn(aggRange(e, shiftY(qs,-1), shiftY(e2,-1))) : null); partial.push(e2 !== qe);
  }
  return {cy, py, partial, year:Y};
}

/* ---------- charts (SVG) ---------- */
const TIP = () => $('#tip');
function showTip(ev, html){ const t = TIP(); t.innerHTML = html; t.classList.add('on');
  const x = ev.clientX, y = ev.clientY, w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = Math.min(window.innerWidth - w - 8, x + 14) + 'px';
  t.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, y - h - 12)) + 'px'; }
function hideTip(){ TIP().classList.remove('on'); }
function niceMax(v){ if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function ticks(min, max, n=4){
  if (min >= 0){ const M = niceMax(max); const st = M/n; return {min:0, max:M, t:[...Array(n+1)].map((_,i)=>i*st)}; }
  const span = niceMax((max - min)); const st = niceMax(span / n); const lo = Math.floor(min/st)*st, hi = Math.ceil(Math.max(max,0)/st)*st;
  const t=[]; for (let v=lo; v<=hi+1e-9; v+=st) t.push(Math.abs(v)<1e-9?0:v); return {min:lo, max:hi, t};
}
/* registry of hover handlers so innerHTML-rendered charts stay interactive */
const HOVER = {};
let hoverSeq = 0;
function bindHovers(root=ROOT){
  root.querySelectorAll('[data-hover]').forEach(el => {
    const h = HOVER[el.dataset.hover]; if (!h) return;
    el.addEventListener('mousemove', e => h(e, el)); el.addEventListener('mouseleave', () => { hideTip(); if (h.leave) h.leave(el); });
  });
}

/* responsive chart slots: drawn after layout at the real container width */
let CHARTS = {}; let chartSeq = 0;
function slot(fn, minW=280){ const id = 'c' + (++chartSeq); CHARTS[id] = {fn, minW}; return `<div class="chart-slot" data-chart="${id}"></div>`; }
function drawCharts(root){ root.querySelectorAll('[data-chart]').forEach(el => { const c = CHARTS[el.dataset.chart]; if (!c) return;
  const w = Math.round(el.clientWidth) || 760; if (el.dataset.w == w) return; el.dataset.w = w; el.innerHTML = c.fn(Math.max(c.minW, w)); bindHovers(el); }); }

/* line chart: monthly CY vs PY */
function lineChart(opts){
  if (!opts.W) return slot(W => lineChart({...opts, W}));
  const {labels, series, height=300, pctAxis=false, zero=true, tipRows, W} = opts; const tipTitle = opts.tipTitle || (i => labels[i]);
  const H = height, L = 56, Rr = 14, T = 16, B = 30;
  const vals = series.flatMap(s => s.values.filter(v => v != null && isFinite(v)));
  if (!vals.length) return '<p class="sub">No postings for this view.</p>';
  let mn = Math.min(...vals), mx = Math.max(...vals); if (zero) mn = Math.min(0, mn); if (mx === mn) mx = mn + 1;
  const tk = ticks(mn, mx);
  const x = i => L + (labels.length === 1 ? (W-L-Rr)/2 : i * (W - L - Rr) / (labels.length - 1));
  const y = v => T + (H - T - B) * (1 - (v - tk.min) / (tk.max - tk.min));
  let g = '';
  tk.t.forEach(v => { g += `<line x1="${L}" x2="${W-Rr}" y1="${y(v)}" y2="${y(v)}" style="stroke:${v===0?'var(--navy-60)':'var(--grid)'}" stroke-width="${v===0?1.2:1}" ${v===0?'':'stroke-dasharray="3 4"'}/>`;
    g += `<text x="${L-10}" y="${y(v)+4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${pctAxis ? fmtP(v,0) : fmtC(v)}</text>`; });
  labels.forEach((l,i) => { g += `<text x="${x(i)}" y="${H-8}" text-anchor="middle" font-size="11" style="fill:var(--muted)">${esc(l)}</text>`; });
  series.forEach(s => {
    let d = '', started = false, pts = [];
    s.values.forEach((v,i) => { if (v == null || !isFinite(v)) { started = false; return; } d += (started ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' '; started = true; pts.push([x(i), y(v)]); });
    if (s.area && pts.length > 1){ g += `<path d="M${pts[0][0]} ${y(Math.max(tk.min,0))} ${pts.map(p=>'L'+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ')} L${pts[pts.length-1][0]} ${y(Math.max(tk.min,0))}Z" style="fill:var(--area)"/>`; }
    g += `<path d="${d}" fill="none" style="stroke:${s.color}" stroke-width="${s.width||2.4}" ${s.dash?'stroke-dasharray="5 5"':''} stroke-linejoin="round" stroke-linecap="round"/>`;
    if (s.dots) pts.forEach(p => g += `<circle cx="${p[0]}" cy="${p[1]}" r="3.2" style="fill:var(--card);stroke:${s.color}" stroke-width="2"/>`);
  });
  const id = 'h' + (++hoverSeq);
  HOVER[id] = (e, el) => {
    const r = el.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width * W;
    let i = Math.round((px - L) / ((W - L - Rr) / Math.max(1, labels.length - 1))); i = Math.max(0, Math.min(labels.length-1, i));
    const cur = el.querySelector('.cursor'); cur.setAttribute('x1', x(i)); cur.setAttribute('x2', x(i)); cur.style.opacity = 1;
    const rows = tipRows ? tipRows(i) : series.map(s => `<div class="r"><span>${esc(s.name)}</span><b>${s.values[i]==null?'—':(pctAxis?fmtP(s.values[i]):fmtQ(s.values[i]))}</b></div>`).join('');
    showTip(e, `<h4>${esc(tipTitle(i))}</h4>${rows}`);
  };
  HOVER[id].leave = el => { const c = el.querySelector('.cursor'); if (c) c.style.opacity = 0; };
  return `<div class="chart" data-hover="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s=>s.name).join(' versus '))} by month">${g}<line class="cursor" x1="0" x2="0" y1="${T}" y2="${H-B}" style="stroke:var(--navy-60);opacity:0" stroke-dasharray="2 3"/></svg></div>`;
}

/* grouped/stacked bars: categories x stacks, optional PY outline */
function stackChart(opts){
  if (!opts.W) return slot(W => stackChart({...opts, W}));
  const {labels, stacks, py=null, height=280, W} = opts;
  const H = height, L = 56, Rr = 10, T = 14, B = 30;
  const tot = labels.map((_,i) => sum(stacks.map(s => Math.max(0, s.values[i]||0))));
  const neg = labels.map((_,i) => sum(stacks.map(s => Math.min(0, s.values[i]||0))));
  const mx = Math.max(...tot, ...(py||[0])), mn = Math.min(0, ...neg);
  const tk = ticks(mn, mx || 1);
  const y = v => T + (H - T - B) * (1 - (v - tk.min) / (tk.max - tk.min));
  const bw = (W - L - Rr) / labels.length; let g = '';
  tk.t.forEach(v => { g += `<line x1="${L}" x2="${W-Rr}" y1="${y(v)}" y2="${y(v)}" style="stroke:${v===0?'var(--navy-60)':'var(--grid)'}" ${v===0?'':'stroke-dasharray="3 4"'}/><text x="${L-10}" y="${y(v)+4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${fmtC(v)}</text>`; });
  labels.forEach((l,i) => {
    const cx = L + bw*i + bw/2, w = Math.min(64, bw*0.42);
    const xo = py ? cx - w*0.05 : cx - w/2;
    if (py && py[i] != null){ g += `<rect x="${cx - w - w*0.1}" y="${y(Math.max(py[i],0))}" width="${w*0.9}" height="${Math.abs(y(py[i]) - y(0))}" rx="2" style="fill:none;stroke:var(--py)" stroke-width="1.5"><title>${esc(l)} prior year: ${fmtQ(py[i])}</title></rect>`; }
    let up = 0, dn = 0;
    stacks.forEach(s => { const v = s.values[i]||0; if (!v) return;
      const a = v > 0 ? up : dn, b = a + v; if (v > 0) up = b; else dn = b;
      g += `<rect x="${xo}" y="${y(Math.max(a,b))}" width="${w}" height="${Math.max(1,Math.abs(y(a)-y(b)))}" style="fill:${s.color}"><title>${esc(l)} · ${esc(s.name)}: ${fmtQ(v)}</title></rect>`; });
    if (tot[i] || neg[i]) g += `<text x="${xo + w/2}" y="${y(up) - 6}" text-anchor="middle" font-size="11" font-weight="600" style="fill:var(--ink-strong)">${fmtC(up+dn)}</text>`;
    g += `<text x="${cx}" y="${H-8}" text-anchor="middle" font-size="11.5" style="fill:var(--muted)">${esc(l)}</text>`;
  });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Stacked bars by period">${g}</svg></div>`;
}

/* donut */
function donut(items, total, centerLabel){
  const R = 80, r = 54, C = 100; let a0 = -Math.PI/2, g = '';
  const pos = items.filter(i => i.value > 0); const T = sum(pos.map(i=>i.value)) || 1;
  if (pos.length === 1){ g = `<circle cx="${C}" cy="${C}" r="${(R+r)/2}" fill="none" style="stroke:${pos[0].color}" stroke-width="${R-r}"/>`; }
  else pos.forEach(it => { const a1 = a0 + it.value / T * Math.PI * 2; const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad, ang) => [C + rad*Math.cos(ang), C + rad*Math.sin(ang)];
    const [x0,y0] = p(R,a0), [x1,y1] = p(R,a1), [x2,y2] = p(r,a1), [x3,y3] = p(r,a0);
    g += `<path d="M${x0} ${y0}A${R} ${R} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${r} ${r} 0 ${large} 0 ${x3} ${y3}Z" style="fill:${it.color};stroke:var(--card)" stroke-width="2"><title>${esc(it.name)}: ${fmtQ(it.value)}</title></path>`; a0 = a1; });
  return `<svg viewBox="0 0 200 200" style="max-width:240px;margin:0 auto;display:block" role="img" aria-label="Revenue mix">${g}<text x="100" y="94" text-anchor="middle" font-size="12" style="fill:var(--muted)">${esc(centerLabel)}</text><text x="100" y="116" text-anchor="middle" font-size="20" font-weight="700" style="fill:var(--ink-strong)">${fmtQ(total)}</text></svg>`;
}

/* sparkline */
function spark(cy, py, color='var(--cy)'){
  const W = 300, H = 56, vals = [...cy, ...(py||[])].filter(v => v != null && isFinite(v));
  if (!vals.length) return '';
  let mn = Math.min(...vals, 0), mx = Math.max(...vals); if (mx === mn) mx = mn + 1;
  const x = i => 2 + i * (W-4) / 11, y = v => 4 + (H-8) * (1 - (v - mn)/(mx - mn));
  const path = arr => { let d='', s=false; arr.forEach((v,i)=>{ if(v==null||!isFinite(v)){s=false;return;} d+=(s?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)+' '; s=true; }); return d; };
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:56px;display:block" aria-hidden="true">${mn<0?`<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" style="stroke:var(--navy-40)" stroke-dasharray="2 3"/>`:''}${py?`<path d="${path(py)}" fill="none" style="stroke:var(--py)" stroke-width="1.6" stroke-dasharray="4 4"/>`:''}<path d="${path(cy)}" fill="none" style="stroke:${color}" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
}

/* waterfall */
function waterfall(steps, height=360, W=0){
  if (!W) return slot(w => waterfall(steps, height, w), 420);
  // steps: {label, value, kind:'total'|'delta', good?}
  const H = height, L = 60, Rr = 10, T = 34, B = 38;
  let run = 0; const bars = steps.map(s => { if (s.kind === 'total'){ run = s.value; return {...s, a:0, b:s.value}; } const a = run; run += s.value; return {...s, a, b:run}; });
  const all = bars.flatMap(b => [b.a, b.b]); const tk = ticks(Math.min(0,...all), Math.max(0,...all) || 1);
  const y = v => T + (H - T - B) * (1 - (v - tk.min) / (tk.max - tk.min));
  const bw = (W - L - Rr) / bars.length, w = Math.min(110, bw * 0.62); let g = '';
  tk.t.forEach(v => { g += `<line x1="${L}" x2="${W-Rr}" y1="${y(v)}" y2="${y(v)}" style="stroke:${v===0?'var(--navy-60)':'var(--grid)'}" ${v===0?'':'stroke-dasharray="3 4"'}/><text x="${L-10}" y="${y(v)+4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${fmtC(v)}</text>`; });
  bars.forEach((b,i) => {
    const cx = L + bw*i + bw/2, top = y(Math.max(b.a,b.b)), h = Math.max(2, Math.abs(y(b.a)-y(b.b)));
    let col; if (b.kind === 'total') col = i === 0 ? 'var(--navy-40)' : (b.value < 0 ? 'var(--burg)' : 'var(--navy)');
    else col = (b.value >= 0) ? 'var(--navy-60)' : 'var(--burg-60)';
    if (b.kind === 'total' && i !== 0) col = b.value < 0 ? 'var(--burg)' : 'var(--cy)';
    g += `<rect x="${cx-w/2}" y="${top}" width="${w}" height="${h}" rx="3" style="fill:${col}"><title>${esc(b.label)}: ${fmtQ(b.kind==='total'?b.value:b.value,{plus:b.kind!=='total'})}</title></rect>`;
    if (i < bars.length - 1){ const nx = L + bw*(i+1) + bw/2 - w/2; g += `<line x1="${cx+w/2}" x2="${nx}" y1="${y(b.b)}" y2="${y(b.b)}" style="stroke:var(--navy-40)" stroke-dasharray="3 3"/>`; }
    const lblY = (b.kind==='total' ? (b.value>=0 ? top-8 : top+h+15) : (b.b >= b.a ? top-8 : top+h+15));
    const txt = b.kind === 'total' ? fmtQ(b.value) : fmtC(b.value, {plus:true});
    const tc = b.kind==='total' ? 'var(--ink-strong)' : (b.value>=0 ? 'var(--navy-80)' : 'var(--burg)');
    g += `<text x="${cx}" y="${lblY}" text-anchor="middle" font-size="12" font-weight="600" style="fill:${tc}">${txt}</text>`;
    const words = b.label.split(' '); const l1 = words.slice(0, Math.ceil(words.length/2)).join(' '), l2 = words.slice(Math.ceil(words.length/2)).join(' ');
    g += `<text x="${cx}" y="${H-20}" text-anchor="middle" font-size="11.5" font-weight="${b.kind==='total'?600:400}" style="fill:var(--ink)">${esc(words.length>2?l1:b.label)}</text>`;
    if (words.length > 2) g += `<text x="${cx}" y="${H-6}" text-anchor="middle" font-size="11.5" font-weight="${b.kind==='total'?600:400}" style="fill:var(--ink)">${esc(l2)}</text>`;
  });
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bridge chart">${g}</svg></div>`;
}

/* sankey */
function sankey(nodes, links, {height=520, width=0}={}){
  if (!width) return slot(w => sankey(nodes.map(n => ({...n})), links.map(l => ({...l})), {height, width:Math.max(w, 720)}), 720);
  const W = width, H = height, NW = 14, PAD = 22, T = 10;
  const byId = {}; nodes.forEach(n => { n.in = 0; n.out = 0; byId[n.id] = n; });
  links = links.filter(l => l.v > 0 && byId[l.s] && byId[l.t]);
  links.forEach(l => { byId[l.s].out += l.v; byId[l.t].in += l.v; });
  nodes = nodes.filter(n => n.in > 0 || n.out > 0);
  nodes.forEach(n => n.size = Math.max(n.in, n.out));
  const cols = Math.max(...nodes.map(n => n.col)) + 1;
  const colNodes = [...Array(cols)].map((_,c) => nodes.filter(n => n.col === c));
  const avail = H - T*2;
  const scale = Math.min(...colNodes.map(cn => cn.length ? (avail - PAD*(cn.length-1)) / sum(cn.map(n=>n.size)) : Infinity));
  const colX = c => c * (W - NW - 190) / Math.max(1, cols - 1);
  colNodes.forEach((cn,c) => { let yy = T; cn.forEach(n => { n.x = colX(c); n.y = yy; n.h = Math.max(2, n.size * scale); yy += n.h + PAD; n.oy = 0; n.iy = 0; }); });
  let g = '';
  links.forEach(l => { const s = byId[l.s], t = byId[l.t], h = l.v * scale;
    const x0 = s.x + NW, x1 = t.x, y0 = s.y + s.oy, y1 = t.y + t.iy; s.oy += h; t.iy += h; const xm = (x0 + x1) / 2;
    g += `<path d="M${x0} ${y0}C${xm} ${y0} ${xm} ${y1} ${x1} ${y1}L${x1} ${y1+h}C${xm} ${y1+h} ${xm} ${y0+h} ${x0} ${y0+h}Z" style="fill:${l.color||'var(--flow-profit)'}"><title>${esc(s.label)} → ${esc(t.label)}: ${fmtQ(l.v)}</title></path>`; });
  nodes.forEach(n => {
    g += `<rect x="${n.x}" y="${n.y}" width="${NW}" height="${n.h}" rx="3" style="fill:${n.color}"><title>${esc(n.label)}: ${fmtQ(n.value ?? n.size)}</title></rect>`;
    const last = n.col === cols - 1 && cols > 1; const lx = n.x + NW + 10; const cy = n.y + n.h/2;
    const val = n.value ?? n.size; const tight = n.h < 30;
    if (tight){
      g += `<text x="${lx}" y="${cy+4}" font-size="11.5" style="fill:var(--ink)"><tspan font-weight="600">${esc(n.label)}</tspan><tspan dx="6" font-weight="700" style="fill:${n.vcolor||'var(--ink-strong)'}">${fmtQ(val)}</tspan>${n.pct!=null?`<tspan dx="6" style="fill:var(--muted)">${fmtP(n.pct)}</tspan>`:''}</text>`;
    } else {
      g += `<text x="${lx}" y="${cy-8}" font-size="12" font-weight="600" style="fill:var(--ink)">${esc(n.label)}</text>`;
      g += `<text x="${lx}" y="${cy+9}" font-size="14" font-weight="700" style="fill:${n.vcolor||'var(--ink-strong)'}">${fmtQ(val)}${n.pct!=null?`<tspan dx="8" font-size="11.5" font-weight="400" style="fill:var(--muted)">${fmtP(n.pct)} of revenue</tspan>`:''}</text>`;
    }
  });
  return `<div class="scroll-x"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="min-width:720px;width:100%;height:auto;display:block" role="img" aria-label="Profit and loss flow from revenue to net income">${g}</svg></div>`;
}

/* ---------- shell ---------- */
const COLORS = ['var(--s1)','var(--s2)','var(--s3)','var(--s4)','var(--s5)','var(--s6)','var(--s7)','var(--s8)'];
function topN(obj, n, otherLabel){
  const arr = Object.entries(obj).filter(([,v]) => Math.abs(v) >= 0.5).sort((a,b) => b[1]-a[1]);
  if (arr.length <= n) return arr;
  const head = arr.slice(0, n-1); const rest = sum(arr.slice(n-1).map(x=>x[1]));
  return [...head, [otherLabel, rest]];
}
function renderSide(){
  const ents = entities();
  const cur = S.entity;
  $('#nav').innerHTML = '<h2>Finance</h2>' + Object.entries(PAGES).map(([k,v]) => `<a href="/app/${ROUTE}/${k}" data-route="${k}" ${S.page===k?'aria-current="page"':''}>${ICON[k]}<span>${esc(v)}</span></a>`).join('');
  const list = ents.length ? [...ents, ...(ents.length > 1 ? ['__all'] : [])] : [];
  $('#ents').innerHTML = list.length ? list.map(e => `<button type="button" class="ent" data-ent="${esc(e)}" aria-pressed="${e===cur}"><span>${esc(entName(e))}</span><small>${esc(ENT_KIND[e]||'')}</small></button>`).join('') : '<p style="padding:0 12px;margin:0;color:var(--side-muted);font-size:12px">Entities appear after the first sync.</p>';
  const st = S.status;
  const dot = st === 'syncing' ? 'busy' : (S.source === 'live' ? 'live' : (S.error ? 'err' : ''));
  const label = st === 'syncing' ? 'Syncing from ERPNext' : S.source === 'live' ? 'Live from ERPNext' : S.source === 'cache' ? 'Showing last sync' : 'Not synced';
  const when = S.syncedAt ? new Date(S.syncedAt) : null;
  const whenTxt = when ? `${pad(when.getDate())} ${MONTHS[when.getMonth()]} ${when.getFullYear()}, ${pad(when.getHours())}:${pad(when.getMinutes())}` : '';
  $('#sync').innerHTML = `<div class="row"><span class="dot ${dot}"></span><span>${label}</span></div>${whenTxt?`<div class="meta">Synced ${whenTxt}${S.raw?`<br>Ledger as at ${dateShort(S.raw.asof)}`:''}</div>`:''}<button type="button" class="btn side-btn" id="syncBtn" ${st==='syncing'||!S.mcp?'disabled':''}>${ICON.sync}${st==='syncing'?'Syncing':'Sync now'}</button>`;
}
function controlsHTML(){
  const ents = entities(); const list = [...ents, ...(ents.length>1?['__all']:[])];
  return `<div class="field mobile-only"><label for="entSel">Entity</label><div class="select"><select id="entSel">${list.map(e=>`<option value="${esc(e)}" ${e===S.entity?'selected':''}>${esc(entName(e))}</option>`).join('')}</select></div></div>`;
}
function periodBar(){
  const p = period(), R = S.raw;
  const chips = QUICK.map(([id,lab]) => `<button type="button" class="qf" data-q="${id}" aria-pressed="${p.id===id}">${lab}</button>`).join('') + `<button type="button" class="qf" data-q="custom" aria-pressed="${p.id==='custom'}">Custom</button>`;
  return `<section class="period-bar" aria-label="Reporting period">
    <div class="pb-quick" role="group" aria-label="Quick periods">${chips}</div>
    <div class="pb-range">
      <div class="field"><label for="dFrom">From</label><input type="date" id="dFrom" class="date" value="${p.from}" min="${dataStart()}" max="${R.asof}"></div>
      <span class="pb-arrow" aria-hidden="true">→</span>
      <div class="field"><label for="dTo">To</label><input type="date" id="dTo" class="date" value="${p.to}" min="${dataStart()}" max="${R.asof}"></div>
      <div class="pb-cmp"><span>Compared with</span><strong>${p.cmp ? esc(p.cmp) : 'No comparison'}</strong></div>
    </div>
  </section>`;
}
function header(extra=''){
  const p = period(); const [en, ar] = TITLES[S.page];
  const cmp = p.cmp ? `compared with ${p.cmp}` : `no comparison (the ledger extract starts ${dateShort(dataStart())})`;
  return `<div class="top"><div class="title"><h1>${esc(en)}<span class="ar" lang="ar" dir="rtl">${ar}</span></h1><p>${esc(entName(S.entity))} | ${esc(p.name)}: ${esc(p.label)}, ${esc(cmp)} (${p.days} days)</p></div><div class="controls">${extra}${controlsHTML()}</div></div>` + periodBar();
}
function dataChecks(cur, ent){
  const out = []; const R = S.raw; const p = period();
  const lp = R.last_post || {};
  const ents = ent === '__all' ? entities() : [ent];
  ents.forEach(e => { if (lp[e] && lp[e] > R.asof) out.push(`${esc(entName(e))} has ledger postings dated ${dateLong(lp[e])}, after today (${dateLong(R.asof)}). Check the posting date on those entries.`); });
  if (p.to === R.asof) out.push(`The period runs to today (${dateLong(R.asof)}); postings for today may still be in progress.`);
  if (cur && cur.net === 0) out.push(`No revenue is posted for ${esc(entName(ent))} in ${esc(p.label)}.`);
  if (cur){ monthSegs(p.from, p.to).forEach(s => { const a = aggRange(ent, iso(s.y,s.m,s.d1), iso(s.y,s.m,s.d2)); if (a && a.cogsT < 0) { out.push(`Cost of revenue is negative in ${MONTHS_L[s.m-1]} ${s.y} (${fmtQ(a.cogsT)}), usually a stock adjustment reversal. Review before relying on that month's margin.`); } }); }
  if (cur && cur.gm != null && cur.gm > 1) out.push('Gross margin is above 100%. Check cost of revenue postings.');
  if (ent === '__all') out.push('All entities are added together without eliminating intercompany items (for example Tabrah Holding\u2019s sharing-service income charged to subsidiaries). Treat combined totals as indicative, not consolidated.');
  const b = bsOf(ent); if (b && Math.abs(b[1].diff) > 10) out.push(`Balance sheet does not balance by ${fmtQ(b[1].diff)}.`);
  if (!out.length) return '';
  return `<details class="checks"><summary><span class="count">${out.length}</span>Data checks for this view</summary><ul>${out.map(x=>`<li>${x}</li>`).join('')}</ul></details>`;
}
function foot(){
  const R = S.raw;
  return `<div class="foot"><span>Source: ERPNext general ledger (submitted, non-cancelled entries). All amounts in QAR.</span><span>Ledger as at ${dateLong(R.asof)}</span></div>`;
}

/* ---------- overview ---------- */
function kpiCard(label, cur, prev, qCY, qPY, goodUp=true){
  const d = prev == null ? null : pct(cur, prev);
  const mx = Math.max(1, ...qCY.map(v=>Math.abs(v||0)), ...qPY.map(v=>Math.abs(v||0)));
  const q = ['Q1','Q2','Q3','Q4'].map((lab,i) => {
    const c = qCY[i], pv = qPY[i];
    const ch = c == null ? '<i class="none"></i>' : `<i class="cy ${c<0?'neg':''}" style="height:${Math.max(2, Math.abs(c)/mx*42)}px" title="${lab}: ${fmtQ(c)}"></i>`;
    const ph = pv == null ? '' : `<i class="py" style="height:${Math.max(2, Math.abs(pv)/mx*42)}px" title="${lab} prior year: ${fmtQ(pv)}"></i>`;
    return `<div class="q"><div class="bars">${ph}${ch}</div><span>${lab}</span></div>`; }).join('');
  return `<article class="card kpi"><div class="lbl">${esc(label)}</div><div class="val"><span class="cur">QAR</span><b class="num ${cur<0?'neg':''}">${fmtC(cur)}</b></div>
  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${chip(d, goodUp)}<span class="cmp">vs ${prev==null?'n/a':fmtQ(prev)}</span></div><div class="qbars" aria-label="Quarterly ${esc(label)}, current year solid, prior year outline">${q}</div></article>`;
}
function pageOverview(){
  const p = period(), e = S.entity; const cur = curA(e), prev = prevA(e); const R = S.raw;
  const year = p.year, pyear = year - 1;
  const qc = fn => quarterSeries(e, fn).cy, qp = fn => quarterSeries(e, fn).py;
  const MS = monthSeries(e, a => a.net); const mCY = MS.cy, mPY = MS.py;
  const hasPY = mPY.some(v => v);
  const sparkCY = mCY, sparkPY = hasPY ? mPY : null;
  const d = prev ? pct(cur.net, prev.net) : null;
  const hero = `<article class="card kpi hero"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><div class="lbl">Net revenue</div>${chip(d,true)}</div>
    <div class="val"><span class="cur">QAR</span><b class="num">${fmtC(cur.net)}</b></div>
    <div class="cmp">${prev?`${esc(p.cmp)}: ${fmtQ(prev.net)} (${fmtC(cur.net-prev.net,{plus:true})})`:'No prior-year comparison'}</div>
    ${spark(sparkCY.map(v=>v), sparkPY, 'var(--sand)')}
    <div class="split"><div><span>Gross margin</span><strong>${fmtP(cur.gm)}</strong></div><div><span>EBITDA margin</span><strong>${fmtP(cur.em)}</strong></div><div><span>Net margin</span><strong>${fmtP(cur.nm)}</strong></div></div></article>`;
  const kpis = hero
    + kpiCard('Gross profit', cur.gp, prev?.gp, qc(a=>a.gp), qp(a=>a.gp))
    + kpiCard('EBITDA', cur.ebitda, prev?.ebitda, qc(a=>a.ebitda), qp(a=>a.ebitda))
    + kpiCard('Operating income (EBIT)', cur.ebit, prev?.ebit, qc(a=>a.ebit), qp(a=>a.ebit))
    + kpiCard('Net income', cur.ni, prev?.ni, qc(a=>a.ni), qp(a=>a.ni));
  // revenue mix
  const mix = topN(cur.rev, 6, 'Other revenue');
  const mixItems = mix.map(([n,v],i) => ({name:n, value:v, color:COLORS[i % COLORS.length]}));
  const mixHTML = cur.gross > 0 ? `<div class="mix">${donut(mixItems, cur.net, 'Net revenue')}<ul>${mixItems.map(it=>`<li><span class="sw" style="background:${it.color}"></span><span class="n">${esc(it.name)}</span><span class="v num">${fmtQ(it.value)}</span><span class="p">${fmtP(it.value/cur.gross)} of gross revenue${prev&&prev.rev[it.name]!=null?` · ${fmtC(it.value-prev.rev[it.name],{plus:true})} vs prior year`:''}</span></li>`).join('')}${cur.disc?`<li><span class="sw" style="background:var(--burg-20)"></span><span class="n">Less sales discounts</span><span class="v num">${fmtQ(-cur.disc)}</span><span class="p">${fmtP(cur.disc/cur.gross)} of gross revenue</span></li>`:''}</ul></div>` : '<p class="sub">No revenue posted in this period.</p>';
  const labels = MONTHS;
  const trend = lineChart({labels, height:300, series:[
      ...(hasPY ? [{name:String(pyear), values:mPY, color:'var(--py)', dash:true, width:2}] : []),
      {name:String(year), values:mCY, color:'var(--cy)', area:true, dots:true, width:2.6}],
    tipTitle:i => `${MONTHS_L[i]}`,
    tipRows:i => { const c = mCY[i], pv = mPY[i]; const yoy = pct(c, pv);
      return `${MS.partial[i]?`<div class="r"><span>To ${dateShort(p.to)}</span><b></b></div>`:''}<div class="r"><span>${year}</span><b>${c==null?'After period end':fmtQ(c)}</b></div>${hasPY?`<div class="r"><span>${pyear}</span><b>${fmtQ(pv)}</b></div><div class="r"><span>Change</span><b>${yoy==null?'—':(yoy>=0?'+':MINUS)+Math.abs(yoy*100).toFixed(1)+'%'}</b></div>`:''}`; }});
  return header() + dataChecks(cur, e) + `<section class="grid kpis" aria-label="Key figures">${kpis}</section>
  <section class="grid g-2-1"><article class="card"><div class="card-head"><div><h3>Revenue breakdown</h3><p class="sub">${esc(p.label)}, by income account</p></div></div>${mixHTML}</article>
  <article class="card"><div class="card-head"><div><h3>Revenue trend</h3><p class="sub">Net revenue by month, QAR</p></div><div class="legend"><span><span class="sw line" style="background:var(--cy)"></span>${year}</span>${hasPY?`<span><span class="sw dash"></span>${pyear}</span>`:''}</div></div>${trend}</article></section>` + foot();
}

/* ---------- trends ---------- */
function pageTrends(){
  const p = period(), e = S.entity, R = S.raw, year = p.year, pyear = year - 1;
  const cur = curA(e), prev = prevA(e);
  const tabs = `<div class="field"><span style="font-size:12px;font-weight:500;color:var(--ink-strong)">View</span><div class="tabs" role="group" aria-label="Trend view"><button type="button" data-ttab="rev" aria-pressed="${S.trendsTab==='rev'}">Revenue and margins</button><button type="button" data-ttab="cost" aria-pressed="${S.trendsTab==='cost'}">Costs and comparison</button></div></div>`;
  const QS = fn => quarterSeries(e, fn);
  let body = '';
  if (S.trendsTab === 'rev'){
    const qs = [1,2,3,4];
    const order = topN(aggRange(e, iso(year,1,1), p.to).rev, 6, 'Other revenue').map(x=>x[0]);
    const stackVals = name => QS(a => name === 'Other revenue' ? sum(Object.entries(a.rev).filter(([k])=>!order.includes(k)).map(x=>x[1])) : (a.rev[name]||0)).cy.map(v => v || 0);
    const stacks = order.map((n,i) => ({name:n, values:stackVals(n), color:COLORS[i%COLORS.length]}));
    const discS = {name:'Sales discounts', values:QS(a => -a.disc).cy.map(v => v || 0), color:'var(--burg-20)'};
    const qn = QS(a => a.net); const pyTot = qn.py.map(v => v || null);
    const qLabels = qs.map(q => `Q${q} ${year}${qn.partial[q-1]?' to date':''}`);
    const qStack = stackChart({labels:qLabels, stacks:[...stacks, discS], py:pyTot.some(v=>v)?pyTot:null});
    const mQ = k => QS(a => a[k]).cy;
    const marg = lineChart({labels:qs.map(q=>'Q'+q), pctAxis:true, height:260, series:[
      {name:'Gross margin', values:mQ('gm'), color:'var(--s1)', dots:true},
      {name:'EBITDA margin', values:mQ('em'), color:'var(--s3)', dots:true},
      {name:'Operating margin', values:mQ('om'), color:'var(--s4)', dots:true},
      {name:'Net margin', values:mQ('nm'), color:'var(--s2)', dots:true, dash:false}], tipTitle:i=>`Q${i+1} ${year}`});
    const mcard = (lab, k, col) => { const v = cur[k], pv = prev ? prev[k] : null; const dd = pv==null||v==null ? null : v - pv;
      const w = v == null ? 0 : Math.min(100, Math.abs(v)*100);
      return `<article class="card mcard"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3>${lab}</h3>${dd==null?'<span class="chip na">n/a</span>':`<span class="chip ${dd>=0?'fav':'adv'}">${dd>=0?ICON.up:ICON.down}${fmtPP(dd)}</span>`}</div><div class="big num" style="color:${v!=null&&v<0?'var(--neg)':''}">${fmtP(v)}</div><p class="sub">${prev?`${esc(p.cmp)}: ${fmtP(pv)}`:'No prior-year comparison'}</p><div class="meter"><i style="left:${v<0?Math.max(0,50-w/2):50}%;width:${w/2}%;background:${v<0?'var(--burg)':col}"></i><span class="zero" style="left:50%"></span></div></article>`; };
    body = `<section class="grid g-3-1"><div class="grid"><article class="card"><div class="card-head"><div><h3>Quarterly revenue</h3><p class="sub">${year} by income stream to ${dateShort(p.to)}, prior-year net revenue for the same days as outline</p></div><div class="legend">${stacks.map(s=>`<span><span class="sw" style="background:${s.color}"></span>${esc(s.name)}</span>`).join('')}<span><span class="sw" style="background:var(--burg-20)"></span>Discounts</span>${pyTot.some(v=>v)?`<span><span class="sw outline"></span>${pyear} net</span>`:''}</div></div>${qStack}</article>
      <article class="card"><div class="card-head"><div><h3>Margin trends</h3><p class="sub">Quarterly margins as a share of net revenue, ${year}</p></div><div class="legend"><span><span class="sw line" style="background:var(--s1)"></span>Gross</span><span><span class="sw line" style="background:var(--s3)"></span>EBITDA</span><span><span class="sw line" style="background:var(--s4)"></span>Operating</span><span><span class="sw line" style="background:var(--s2)"></span>Net</span></div></div>${marg}</article></div>
      <div class="grid" style="align-content:start">${mcard('Gross margin','gm','var(--navy)')}${mcard('EBITDA margin','em','var(--navy-60)')}${mcard('Operating margin','om','var(--burg-60)')}${mcard('Net margin','nm','var(--navy-80)')}</div></section>`;
  } else {
    const mCY = (fn) => monthSeries(e, fn).cy;
    const mPY = (fn) => monthSeries(e, fn).py;
    const sc = (lab, k, col) => { const v = cur[k], pv = prev ? prev[k] : null;
      return `<article class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span style="font-size:13px;font-weight:500;color:var(--muted)">${lab}</span>${chip(pct(v,pv),true)}</div><div class="kpi"><div class="val"><span class="cur">QAR</span><b class="num ${v<0?'neg':''}" style="font-size:24px">${fmtC(v)}</b></div></div>${spark(mCY(a=>a[k]), mPY(a=>a[k]), col)}<p class="sub">${year} monthly, ${pyear} dashed</p></article>`; };
    // cost comparison
    const lines = {};
    Object.entries(cur.cogs).forEach(([k,v]) => lines['Cost of revenue · '+k] = [v, prev?.cogs[k]||0, k, 'Cost of revenue']);
    Object.entries(cur.opex).forEach(([k,v]) => lines['Opex · '+k] = [v, prev?.opex[k]||0, k, 'Operating expense']);
    if (cur.da) lines['da'] = [cur.da, prev?.da||0, 'Depreciation & amortisation', 'Non-cash'];
    if (cur.int) lines['int'] = [cur.int, prev?.int||0, 'Interest expense', 'Finance cost'];
    if (prev){ Object.entries(prev.cogs).forEach(([k,v]) => { if (!lines['Cost of revenue · '+k]) lines['Cost of revenue · '+k] = [0, v, k, 'Cost of revenue']; });
      Object.entries(prev.opex).forEach(([k,v]) => { if (!lines['Opex · '+k]) lines['Opex · '+k] = [0, v, k, 'Operating expense']; }); }
    const arr = Object.values(lines).filter(x => Math.abs(x[0]) > 0.5 || Math.abs(x[1]) > 0.5).sort((a,b) => Math.max(b[0],b[1]) - Math.max(a[0],a[1])).slice(0, 12);
    const mx = Math.max(1, ...arr.map(x => Math.max(Math.abs(x[0]), Math.abs(x[1]))));
    const totalCost = cur.cogsT + cur.opexT + cur.da + cur.int; const prevCost = prev ? prev.cogsT + prev.opexT + prev.da + prev.int : null;
    const hb = arr.map(([v, pv, name, kind]) => { const ch = prev ? pct(v, pv) : null;
      return `<div class="row"><span class="n">${esc(name)} <small style="color:var(--muted)">${esc(kind)}</small></span><span class="v num">${fmtQ(v)} ${chip(ch,false)}</span><div class="track"><i style="width:${Math.max(0,v)/mx*100}%;background:${kind==='Cost of revenue'?'var(--navy-60)':kind==='Operating expense'?'var(--navy)':'var(--burg-60)'}"></i>${prev?`<em style="left:calc(${Math.max(0,pv)/mx*100}% - 1px)" title="Prior year ${fmtQ(pv)}"></em>`:''}</div></div>`; }).join('');
    body = `<section class="grid g-1-2"><div class="grid" style="align-content:start">${sc('Net revenue','net','var(--cy)')}${sc('Gross profit','gp','var(--cy)')}${sc('Operating income (EBIT)','ebit','var(--cy)')}${sc('Net income','ni','var(--cy)')}</div>
      <article class="card"><div class="card-head"><div><h3>Cost structure</h3><p class="sub">Largest cost lines, ${esc(p.label)}${prev?` with ${esc(p.cmp)} marked`:''}. Increases show as adverse.</p></div><div style="text-align:right"><span class="sub">Total costs</span><div style="font-weight:700;color:var(--ink-strong)">${fmtQ(totalCost)} ${chip(pct(totalCost, prevCost), false)}</div></div></div>
      <div class="legend" style="margin-bottom:14px"><span><span class="sw" style="background:var(--navy-60)"></span>Cost of revenue</span><span><span class="sw" style="background:var(--navy)"></span>Operating expense</span><span><span class="sw" style="background:var(--burg-60)"></span>D&amp;A and finance</span>${prev?'<span><span class="sw" style="width:2px;background:var(--ink-strong)"></span>Prior year</span>':''}</div>
      <div class="hb">${hb || '<p class="sub">No costs posted in this period.</p>'}</div>
      <div class="stats"><div><span>Cost of revenue</span><strong class="num">${fmtQ(cur.cogsT)}</strong></div><div><span>Operating expenses</span><strong class="num">${fmtQ(cur.opexT)}</strong></div><div><span>Opex ratio</span><strong class="num">${fmtP(ratio(cur.opexT, cur.net))}</strong></div></div></article></section>`;
  }
  return header(tabs) + body + foot();
}

/* ---------- statements ---------- */
function plRows(cur, prev){
  const rows = [];
  const keys = (a,b) => { const s = new Set([...Object.keys(a||{}), ...Object.keys(b||{})]); return [...s].sort((x,y) => ((a||{})[y]||0) - ((a||{})[x]||0)); };
  const line = (label, c, pv, goodUp, cls='line') => rows.push({label, c, pv, goodUp, cls});
  rows.push({sec:'Revenue'});
  keys(cur.rev, prev?.rev).forEach(k => line(k, cur.rev[k]||0, prev ? prev.rev[k]||0 : null, true));
  if (cur.disc || prev?.disc) line('Less sales discounts', -cur.disc, prev ? -prev.disc : null, true);
  line('Net revenue', cur.net, prev?.net, true, 'sub');
  rows.push({sec:'Cost of revenue'});
  keys(cur.cogs, prev?.cogs).forEach(k => line(k, -(cur.cogs[k]||0), prev ? -(prev.cogs[k]||0) : null, true));
  line('Total cost of revenue', -cur.cogsT, prev ? -prev.cogsT : null, true, 'sub');
  line('Gross profit', cur.gp, prev?.gp, true, 'tot');
  rows.push({sec:'Operating expenses'});
  keys(cur.opex, prev?.opex).forEach(k => line(k, -(cur.opex[k]||0), prev ? -(prev.opex[k]||0) : null, true));
  line('Total operating expenses', -cur.opexT, prev ? -prev.opexT : null, true, 'sub');
  line('EBITDA', cur.ebitda, prev?.ebitda, true, 'tot');
  line('Depreciation & amortisation', -cur.da, prev ? -prev.da : null, true);
  line('Operating income (EBIT)', cur.ebit, prev?.ebit, true, 'tot');
  rows.push({sec:'Other income and finance costs'});
  keys(cur.oi, prev?.oi).forEach(k => line(k, cur.oi[k]||0, prev ? prev.oi[k]||0 : null, true));
  line('Interest expense', -cur.int, prev ? -prev.int : null, true);
  line('Net income', cur.ni, prev?.ni, true, 'tot');
  return rows;
}
function plTable(cur, prev, p){
  const rows = plRows(cur, prev);
  const body = rows.map(r => {
    if (r.sec) return `<tr class="sec"><td colspan="6">${esc(r.sec.toUpperCase())}</td></tr>`;
    const v = r.pv == null ? null : r.c - r.pv; const vp = r.pv == null ? null : pct(r.c, r.pv);
    const cls = v == null || Math.abs(v) < 0.5 ? '' : (v >= 0 ? 'fav' : 'adv');
    const pctTxt = vp == null ? '—' : (vp>=0?'+':MINUS) + Math.abs(vp*100).toFixed(1) + '%';
    return `<tr class="${r.cls}"><td>${esc(r.label)}</td><td class="num">${fmtN(r.c)}</td><td class="num">${r.pv==null?'—':fmtN(r.pv)}</td><td class="num ${cls}">${v==null?'—':(v>=0?'+':'')+fmtN(v)}</td><td class="num ${cls}">${pctTxt}</td><td class="num">${fmtP(ratio(r.c, cur.net))}</td></tr>`; }).join('');
  return `<div class="tbl-wrap"><table class="fs"><caption class="sr">Profit and loss statement</caption><thead><tr><th scope="col">LINE ITEM</th><th scope="col">${esc(p.label.toUpperCase())}</th><th scope="col">${esc((p.cmp||'PRIOR YEAR').toUpperCase())}</th><th scope="col">VAR QAR</th><th scope="col">VAR %</th><th scope="col">% OF REVENUE</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function bsTable(b){
  const R = S.raw; const d0 = `31 Dec ${R.py}`, d1 = dateShort(R.asof);
  const rows = [
    {sec:'Assets'}, {sub:'Current assets'},
    ['Cash and bank (incl. payment clearing)','cash'], ['Trade receivables','ar'], ['Due from related parties and partners','rp_rec'], ['Inventory','inv'], ['Prepayments, deposits and other','oca'],
    ['Total current assets','ca','sub'], {sub:'Non-current assets'},
    ['Property, plant and equipment (cost, incl. CWIP)','ppe'], ['Accumulated depreciation','accdep'], ['Net property, plant and equipment','nppe','sub'], ['Loans, deposits and other','onca'],
    ['Total non-current assets','nca','sub'], ['Total assets','ta','tot'],
    {sec:'Liabilities'}, {sub:'Current liabilities'},
    ['Trade payables','ap'], ['Due to related parties','rp_pay'], ['Credit cards','cc'], ['Accruals and other','ocl'], ['Total current liabilities','cl','sub'],
    {sub:'Non-current liabilities'}, ['Loans and borrowings','loans'], ['End-of-service benefits','eosb'], ['Total non-current liabilities','ncl','sub'], ['Total liabilities','tl','tot'],
    {sec:'Equity'}, ['Share capital','cap'], ['Partner current accounts','pca'], ['Retained earnings (closed)','re'], ['Profit / (loss) not yet closed to retained earnings','pl'], ['Total equity','eq','tot'],
    ['Total liabilities and equity', null, 'tot']
  ];
  const assetKeys = new Set(['cash','ar','rp_rec','inv','oca','ppe','accdep','nppe','onca','ca','nca','ta']);
  const body = rows.map(r => {
    if (r.sec) return `<tr class="sec"><td colspan="5">${esc(r.sec.toUpperCase())}</td></tr>`;
    if (r.sub) return `<tr class="sub"><td colspan="5">${esc(r.sub)}</td></tr>`;
    const [lab, k, cls='line'] = r; const a = k ? b[0][k] : b[0].tl + b[0].eq, c = k ? b[1][k] : b[1].tl + b[1].eq;
    if (cls === 'line' && Math.abs(a) < 0.5 && Math.abs(c) < 0.5) return '';
    const ch = c - a, cp = pct(c, a);
    const good = assetKeys.has(k) || ['eq','cap','pca','re','pl'].includes(k) ? ch >= 0 : ch <= 0;
    const cl = Math.abs(ch) < 0.5 || k == null ? '' : (good ? 'fav' : 'adv');
    return `<tr class="${cls}"><td>${esc(lab)}</td><td class="num">${fmtN(c)}</td><td class="num">${fmtN(a)}</td><td class="num ${cl}">${(ch>=0?'+':'')+fmtN(ch)}</td><td class="num ${cl}">${cp==null?'—':(cp>=0?'+':MINUS)+Math.abs(cp*100).toFixed(1)+'%'}</td></tr>`; }).join('');
  return `<div class="tbl-wrap"><table class="fs"><caption class="sr">Balance sheet</caption><thead><tr><th scope="col">LINE ITEM</th><th scope="col">${esc(d1.toUpperCase())}</th><th scope="col">${esc(d0.toUpperCase())}</th><th scope="col">CHANGE QAR</th><th scope="col">CHANGE %</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
function ratioData(e){
  const p = period(), R = S.raw; const b = bsOf(e);
  const curP = curA(e); const fyP = agg(e, [...Array(12)].map((_,i)=>mk(R.py,i+1)));
  const ann = P => P && P.days ? 365 / P.days : 1;
  const calc = (B, P, days, annual) => ({
    gm: P?.gm, em: P?.em, om: P?.om, nm: P?.nm,
    roa: P ? ratio(P.ni*annual, B.ta) : null, roe: P && B.eq > 0 ? ratio(P.ni*annual, B.eq) : null,
    cur: ratio(B.ca, B.cl), quick: ratio(B.ca - B.inv, B.cl), cash: ratio(B.cash, B.cl), wc: B.ca - B.cl,
    de: B.eq > 0 ? ratio(B.loans, B.eq) : null, da: ratio(B.loans, B.ta), la: ratio(B.tl, B.ta), ic: P && P.int ? ratio(P.ebit, P.int) : null,
    at: P ? ratio(P.net*annual, B.ta) : null, dso: P && P.net ? B.ar / P.net * days : null, dio: P && P.cogsT > 0 ? B.inv / P.cogsT * days : null, dpo: P && P.cogsT > 0 ? B.ap / P.cogsT * days : null,
    eqv: B.eq
  });
  const isPY = p.to <= `${R.py}-12-31`;
  const now = calc(isPY ? b[0] : b[1], curP, p.days, ann(curP));
  const then = isPY ? null : calc(b[0], fyP, 365, 1);
  return {now, then, nowLabel: isPY ? `31 Dec ${R.py}` : `balances at ${dateShort(R.asof)} with results for ${p.label}`, thenLabel: `31 Dec ${R.py} with full year ${R.py}`};
}
function pageStatements(){
  const p = period(), e = S.entity; const cur = curA(e), prev = prevA(e);
  const tabs = `<div class="field"><span style="font-size:12px;font-weight:500;color:var(--ink-strong)">Statement</span><div class="tabs" role="group" aria-label="Statement"><button type="button" data-stab="pl" aria-pressed="${S.stmtTab==='pl'}">P&amp;L statement</button><button type="button" data-stab="bs" aria-pressed="${S.stmtTab==='bs'}">Balance sheet</button><button type="button" data-stab="ratios" aria-pressed="${S.stmtTab==='ratios'}">Financial ratios</button></div></div>`;
  const dl = S.downloads && S.stmtTab !== 'ratios' ? `<button type="button" class="btn" id="csvBtn">${ICON.dl}Export CSV</button>` : '';
  let body = '';
  if (S.stmtTab === 'pl'){
    const side = (lab, c, pv) => `<article class="card"><div style="font-size:13px;font-weight:500;color:var(--muted)">${lab}</div><div class="kpi"><div class="val"><span class="cur">QAR</span><b class="num ${c<0?'neg':''}" style="font-size:22px">${fmtC(c)}</b></div></div><div class="mini"><div>vs prior year<br>${chip(pv==null?null:pct(c,pv), true)}</div><div>% of revenue<br><strong style="color:var(--ink-strong)">${fmtP(ratio(c,cur.net))}</strong></div></div></article>`;
    body = `<section class="grid" style="grid-template-columns:minmax(0,240px) minmax(0,1fr)" id="plgrid"><div class="side-kpis">${side('Net revenue',cur.net,prev?.net)}${side('Gross profit',cur.gp,prev?.gp)}${side('Operating income',cur.ebit,prev?.ebit)}${side('Net income',cur.ni,prev?.ni)}</div><div>${plTable(cur, prev, p)}<p class="sub" style="margin-top:10px">Costs show in brackets. Variances are coloured by effect on profit: navy is favourable, burgundy adverse. ERPNext holds no approved budget for these accounts, so the comparison is against the prior year.</p></div></section>`;
  } else if (S.stmtTab === 'bs'){
    const b = bsOf(e);
    body = bsTable(b) + `<p class="sub">Balances include every submitted ledger entry up to each date. Profit for ${S.raw.py} and ${S.raw.cy} has not been closed to retained earnings in ERPNext, so it is shown as a separate equity line.${Math.abs(b[1].diff)>10?' The ledger does not balance at the latest date: see data checks.':''}</p>`;
  } else {
    const r = ratioData(e);
    const row = (lab, k, fmt, goodUp, hint) => { const v = r.now[k], pv = r.then ? r.then[k] : null; const d = v==null||pv==null ? null : v - pv;
      const ch = d == null ? '<span class="chip na">n/a</span>' : `<span class="chip ${(goodUp ? d >= 0 : d <= 0) ? 'fav':'adv'}">${d>=0?ICON.up:ICON.down}${fmt===fmtP?fmtPP(d):fmt===fmtD?(d>=0?'+':MINUS)+Math.abs(d).toFixed(0)+' d':fmt===fmtQ?fmtC(d,{plus:true}):(d>=0?'+':MINUS)+Math.abs(d).toFixed(2)}</span>`;
      return `<li><span class="n">${lab}${hint?`<small>${hint}</small>`:''}</span><span class="v num">${v==null?'n/m':fmt(v)}</span>${ch}</li>`; };
    const card = (t, sub, items) => `<article class="card"><h3>${t}</h3><p class="sub">${sub}</p><ul class="rl">${items}</ul></article>`;
    body = `<p class="sub" style="margin:0">Current: ${esc(r.nowLabel)}. ${r.then?`Change measured against ${esc(r.thenLabel)}.`:''} Return and turnover ratios are annualised. n/m means not meaningful, for example a return on negative equity.</p>
    <section class="grid g-2 ratios">${card('Profitability','Share of net revenue', row('Gross margin','gm',fmtP,true)+row('EBITDA margin','em',fmtP,true)+row('Operating margin','om',fmtP,true)+row('Net margin','nm',fmtP,true)+row('Return on assets','roa',fmtP,true,'Annualised net income ÷ total assets')+row('Return on equity','roe',fmtP,true, r.now.eqv<=0?'Equity is negative':'Annualised net income ÷ equity'))}
    ${card('Liquidity','Ability to meet short-term obligations', row('Current ratio','cur',fmtX,true,'Current assets ÷ current liabilities')+row('Quick ratio','quick',fmtX,true,'Excludes inventory')+row('Cash ratio','cash',fmtX,true)+row('Working capital','wc',fmtQ,true))}
    ${card('Leverage','Funding structure', row('Debt to equity','de',fmtX,false,'Loans and borrowings ÷ equity')+row('Debt to assets','da',fmtP,false)+row('Liabilities to assets','la',fmtP,false)+row('Interest coverage','ic',fmtX,true,'EBIT ÷ interest expense'))}
    ${card('Efficiency','Use of assets and working capital', row('Asset turnover','at',fmtX,true,'Annualised net revenue ÷ total assets')+row('Days sales outstanding','dso',fmtD,false,'Trade receivables ÷ net revenue')+row('Days inventory outstanding','dio',fmtD,false,'Inventory ÷ total cost of revenue')+row('Days payables outstanding','dpo',fmtD,true,'Trade payables ÷ total cost of revenue'))}</section>`;
  }
  return header(tabs + dl) + dataChecks(cur, e) + body + foot();
}
const fmtD = v => v == null || !isFinite(v) ? 'n/m' : Math.round(v) + ' days';

/* ---------- P&L flow ---------- */
function flowGraph(P, detailed){
  const N = [], L = []; const net = P.net || 1; const pc = v => v / net;
  const add = (id, label, col, color, value, vcolor) => N.push({id, label, col, color, value, pct: pc(value), vcolor});
  const streams = topN(P.rev, detailed ? 6 : 4, 'Other revenue');
  streams.forEach(([n,v],i) => { add('s'+i, n, 0, COLORS[i % COLORS.length], v); L.push({s:'s'+i, t:'rev', v, color:'var(--flow-rev)'}); });
  add('rev', 'Revenue', 1, 'var(--navy)', P.gross); N[N.length-1].pct = P.gross / net;
  // column 2
  const gpPos = Math.max(0, P.gp);
  if (gpPos > 0){ add('gp','Gross profit',2,'var(--navy-80)',P.gp); L.push({s:'rev', t:'gp', v:gpPos}); }
  const cogsItems = detailed ? topN(P.cogs, 5, 'Other cost of revenue') : [['Cost of revenue', P.cogsT]];
  let revLeft = P.gross - P.disc - gpPos; // revenue available to fund costs
  cogsItems.forEach(([n,v],i) => { if (v <= 0) return; add('c'+i, n, 2, 'var(--burg-40)', v, 'var(--burg)'); const fromRev = Math.min(v, Math.max(0,revLeft)); revLeft -= fromRev; if (fromRev>0) L.push({s:'rev', t:'c'+i, v:fromRev, color:'var(--flow-cost)'}); });
  if (P.disc > 0){ add('disc','Sales discounts',2,'var(--burg-20)',P.disc,'var(--burg)'); L.push({s:'rev', t:'disc', v:P.disc, color:'var(--flow-cost)'}); }
  if (P.gp < 0) N.push({id:'gl', label:'Gross loss', col:1, color:'var(--burg)', value:P.gp, pct:pc(P.gp), vcolor:'var(--burg)'});
  // column 3 from GP
  const opItems = detailed ? topN(P.opex, 6, 'Other operating expenses') : [['Operating expenses', P.opexT]];
  const ebitPos = Math.max(0, P.ebit);
  if (ebitPos > 0){ add('ebit','Operating income',3,'var(--navy-80)',P.ebit); L.push({s:'gp', t:'ebit', v:ebitPos}); }
  let gpLeft = gpPos - ebitPos; let lossNeed = 0;
  const fund = (id, v) => { const f = Math.min(v, Math.max(0,gpLeft)); gpLeft -= f; if (f > 0) L.push({s:'gp', t:id, v:f, color:'var(--flow-cost)'}); if (v - f > 0.5){ lossNeed += v - f; L.push({s:'oloss', t:id, v:v-f, color:'var(--flow-cost)'}); } };
  opItems.forEach(([n,v],i) => { if (v <= 0) return; add('o'+i, n, 3, 'var(--burg-40)', v, 'var(--burg)'); fund('o'+i, v); });
  if (P.da > 0){ add('da','Depreciation & amortisation',3,'var(--burg-20)',P.da,'var(--burg)'); fund('da', P.da); }
  if (lossNeed > 0.5){ N.push({id:'oloss', label:'Operating loss', col:2, color:'var(--burg)', value:-lossNeed, pct:pc(-lossNeed), vcolor:'var(--burg)'}); }
  // column 4 from EBIT
  if (ebitPos > 0){
    const fin = P.int - P.oiT;
    if (P.ni > 0){ add('ni','Net income',4,'var(--navy)',P.ni,'var(--navy)'); L.push({s:'ebit', t:'ni', v:P.ni}); }
    if (fin > 0){ add('fin', P.oiT ? 'Interest, net of other income' : 'Interest expense', 4, 'var(--burg-40)', fin, 'var(--burg)'); const f = Math.min(fin, ebitPos); L.push({s:'ebit', t:'fin', v:f, color:'var(--flow-cost)'}); if (fin - f > 0.5){ N.push({id:'nloss', label:'Net loss', col:3, color:'var(--burg)', value:P.ni, pct:pc(P.ni), vcolor:'var(--burg)'}); L.push({s:'nloss', t:'fin', v:fin-f, color:'var(--flow-cost)'}); } }
    else if (fin < 0){ add('oin','Other income, net',3,'var(--navy-40)',-fin); L.push({s:'oin', t:'ni', v:-fin}); }
  }
  return {N, L};
}
function pageFlow(){
  const p = period(), e = S.entity; const P = curA(e), prev = prevA(e);
  const tabs = `<div class="field"><span style="font-size:12px;font-weight:500;color:var(--ink-strong)">Detail</span><div class="tabs" role="group" aria-label="Detail level"><button type="button" data-fmode="summary" aria-pressed="${S.flowMode==='summary'}">Summary</button><button type="button" data-fmode="detailed" aria-pressed="${S.flowMode==='detailed'}">Detailed</button></div></div>${S.bridgeOpen?'':`<button type="button" class="btn" id="openBridge">${ICON.bridge}Bridge analysis</button>`}`;
  const fk = (lab, v) => `<div class="fk"><span>${lab}</span><strong class="num" style="${v<0?'color:var(--neg)':''}">${fmtQ(v)}</strong><div class="pbar"><i style="width:${Math.max(0,Math.min(100,(v/(P.net||1))*100))}%"></i></div><span>${fmtP(ratio(v,P.net))} of revenue</span></div>`;
  const kp = `<div class="flow-kpis">${fk('Net revenue',P.net)}${fk('Gross profit',P.gp)}${fk('EBITDA',P.ebitda)}${fk('Operating income',P.ebit)}${fk('Net income',P.ni)}</div>`;
  let flow;
  if (P.gross <= 0) flow = '<div class="empty"><h3>No revenue in this period</h3><p class="sub">Pick another period or entity to see how revenue turns into profit.</p></div>';
  else { const {N, L} = flowGraph(P, S.flowMode === 'detailed'); flow = sankey(N, L, {height: S.flowMode === 'detailed' ? 640 : 520}); }
  const lossNote = P.ebit <= 0 && P.gross > 0 ? `<p class="sub">Operating costs exceed gross profit by ${fmtQ(-P.ebit)}, shown as the operating loss that funds them. Net loss for the period is ${fmtQ(P.ni)}.</p>` : '';
  const flowCard = `<article class="card"><div class="card-head"><div><h3>How revenue becomes profit</h3><p class="sub">${esc(entName(e))}, ${esc(p.label)}. Band width is proportional to amount.</p></div><div class="legend"><span><span class="sw" style="background:var(--navy-80)"></span>Revenue and profit</span><span><span class="sw" style="background:var(--burg-40)"></span>Costs</span><span><span class="sw" style="background:var(--burg)"></span>Loss</span></div></div>${flow}${lossNote}</article>`;
  let bridge = '';
  if (S.bridgeOpen){
    let content;
    if (!prev) content = '<div class="empty"><h3>No comparison period</h3><p class="sub">Bridges need a prior-year period. Choose a period from 01 January ${S.raw.cy} onwards to compare with the same days a year earlier.</p></div>';
    else {
      const ebitSteps = [{label:`EBIT ${p.ptag}`, value:prev.ebit, kind:'total'}, {label:'Revenue change', value:P.net - prev.net, kind:'delta'}, {label:'Cost of revenue change', value:-(P.cogsT - prev.cogsT), kind:'delta'}, {label:'Opex change', value:-(P.opexT - prev.opexT), kind:'delta'}, {label:'D&A change', value:-(P.da - prev.da), kind:'delta'}, {label:`EBIT ${p.tag}`, value:P.ebit, kind:'total'}];
      const niSteps = [{label:`Net income ${p.ptag}`, value:prev.ni, kind:'total'}, {label:'EBIT change', value:P.ebit - prev.ebit, kind:'delta'}, {label:'Interest change', value:-(P.int - prev.int), kind:'delta'}, {label:'Other income change', value:P.oiT - prev.oiT, kind:'delta'}, {label:`Net income ${p.tag}`, value:P.ni, kind:'total'}];
      const isE = S.bridge === 'ebit'; const steps = isE ? ebitSteps : niSteps;
      const d1 = P.ebit - prev.ebit, d2 = P.ni - prev.ni;
      content = `<div class="bridge-tabs"><button type="button" data-bridge="ebit" aria-pressed="${isE}"><strong>EBIT bridge</strong><small>Operating income ${fmtC(d1,{plus:true})}</small></button><button type="button" data-bridge="ni" aria-pressed="${!isE}"><strong>Net income bridge</strong><small>Bottom line ${fmtC(d2,{plus:true})}</small></button></div>
      ${waterfall(steps, S.bridgeWide ? 420 : 380)}
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:8px;padding-top:12px;border-top:1px solid var(--line)"><div><span class="sub">${isE?'EBIT':'Net income'} change</span><div style="font-weight:700;color:var(--ink-strong)">${fmtQ(isE?d1:d2,{plus:true})} ${chip(pct(isE?P.ebit:P.ni, isE?prev.ebit:prev.ni), true)}</div></div><div style="text-align:right"><span class="sub">${isE?'Operating':'Net'} margin</span><div style="font-weight:700;color:var(--ink-strong)">${fmtP(isE?P.om:P.nm)} <span class="sub">from ${fmtP(isE?prev.om:prev.nm)}</span></div></div></div>`;
    }
    bridge = `<article class="card" aria-label="Bridge analysis"><div class="card-head"><div><h3>Bridge analysis</h3><p class="sub">What moved profit versus ${esc(p.cmp||'prior year')}. Navy adds to profit, burgundy reduces it.</p></div><div style="display:flex;gap:6px"><button type="button" class="icon-btn" id="wideBridge" aria-label="${S.bridgeWide?'Show beside the flow':'Expand bridge'}">${S.bridgeWide?ICON.shrink:ICON.expand}</button><button type="button" class="icon-btn" id="closeBridge" aria-label="Close bridge analysis">${ICON.close}</button></div></div>${content}</article>`;
  }
  const layout = S.bridgeOpen ? (S.bridgeWide ? 'wide' : 'open') : 'wide';
  const inner = S.bridgeOpen && S.bridgeWide ? bridge + flowCard : flowCard + bridge;
  return header(tabs) + kp + `<section class="flow-layout ${layout}">${inner}</section>` + foot();
}


/* ---------- toolbar, full screen, render (ERPNext desk) ---------- */
function renderUtil(){
  const u = $('#util'); if (!u) return;
  const st = S.status === 'syncing' ? 'busy' : S.source === 'live' ? 'live' : S.error ? 'err' : '';
  const t = S.syncedAt ? new Date(S.syncedAt) : null; const tt = t ? `${pad(t.getHours())}:${pad(t.getMinutes())}` : '';
  u.innerHTML = `<div class="grp"><button type="button" class="tb sq" id="sideBtn" aria-label="${S.sideHidden?'Show navigation':'Hide navigation'}" title="${S.sideHidden?'Show navigation':'Hide navigation'}" aria-expanded="${!S.sideHidden}">${S.sideHidden?ICON.menu:ICON.panelClose}</button>
    <div class="crumb"><span>MIS</span><span aria-hidden="true">/</span><span>Finance</span><span aria-hidden="true">/</span><b>${esc(PAGES[S.page])}</b>${S.raw&&S.entity?`<span class="pill">${esc(entName(S.entity))}</span>`:''}</div></div>
  <div class="grp"><button type="button" class="tb" id="tbSync" ${S.status==='syncing'?'disabled':''} title="Reload figures from the general ledger"><span class="st ${st}"></span>${ICON.sync}<span class="lbl-txt">${S.status==='syncing'?'Refreshing':tt?'Updated '+tt:'Refresh'}</span></button>
  <div class="seg" role="group" aria-label="Colour mode" data-on="${S.theme}"><button type="button" data-theme-set="light" aria-pressed="${S.theme==='light'}">${ICON.sun}<span class="lbl-txt">Light</span></button><button type="button" data-theme-set="dark" aria-pressed="${S.theme==='dark'}">${ICON.moon}<span class="lbl-txt">Dark</span></button></div>
  <button type="button" class="tb primary" id="fsBtn" aria-pressed="${S.fs}" title="${S.fs?'Exit full screen (Esc)':'Full screen'}">${S.fs?ICON.fsOff:ICON.fsOn}<span class="lbl-txt">${S.fs?'Exit full screen':'Full screen'}</span></button></div>`;
}
function renderSideStatus(){
  const st = S.status;
  const dot = st === 'syncing' ? 'busy' : (S.source === 'live' ? 'live' : (S.error ? 'err' : ''));
  const label = st === 'syncing' ? 'Reading the ledger' : S.source === 'live' ? 'Live from the general ledger' : 'Not loaded';
  const when = S.syncedAt ? new Date(S.syncedAt) : null;
  const whenTxt = when ? `${pad(when.getDate())} ${MONTHS[when.getMonth()]} ${when.getFullYear()}, ${pad(when.getHours())}:${pad(when.getMinutes())}` : '';
  $('#sync').innerHTML = `<div class="row"><span class="dot ${dot}"></span><span>${label}</span></div>${whenTxt?`<div class="meta">Updated ${whenTxt}${S.raw?`<br>Ledger as at ${dateShort(S.raw.asof)}`:''}</div>`:''}<button type="button" class="btn side-btn" id="syncBtn" ${st==='syncing'?'disabled':''}>${ICON.sync}${st==='syncing'?'Refreshing':'Refresh now'}</button>`;
}
let toastT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 7000); }
function setSide(hidden){ S.sideHidden = hidden; S.fsHidSide = false; savePrefs(); render(); const f = $('#sideBtn'); if (f) f.focus(); }
function fsElement(){ return document.fullscreenElement || document.webkitFullscreenElement || null; }
async function toggleFS(){
  const d = document, el = ROOT;
  if (fsElement()){ try { await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen()); } catch (e) {} return; }
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  let ok = false;
  if (req){ try { await req.call(el, {navigationUI:'hide'}); ok = !!fsElement(); } catch (e) { ok = false; } }
  if (ok){ if (!S.sideHidden){ S.sideHidden = true; S.fsHidSide = true; } render(); return; }
  if (!S.sideHidden){ S.sideHidden = true; S.fsHidSide = true; render(); }
  toast(__('Your browser blocked full screen. The menu is hidden for a wider view; press F11 (Ctrl+Cmd+F on Mac) for the whole screen.'));
}
function defaultEntity(){
  const ents = entities();
  const def = (frappe.defaults && (frappe.defaults.get_user_default('Company') || frappe.defaults.get_default('company'))) || null;
  if (def && ents.includes(def)) return def;
  return ents[0];
}
function render(){
  if (ROOT === document) return;
  if (S.raw && (!S.entity || !entities().concat('__all').includes(S.entity))) S.entity = defaultEntity();
  applyPrefs(); renderUtil();
  renderSide(); renderSideStatus();
  const v = $('#view');
  for (const k in HOVER) delete HOVER[k];
  CHARTS = {};
  if (!S.raw){ v.innerHTML = emptyState(); bindView(); return; }
  let html = '';
  try {
    html = S.page === 'trends' ? pageTrends() : S.page === 'statements' ? pageStatements() : S.page === 'flow' ? pageFlow() : pageOverview();
  } catch (err) { console.error(err); html = `<div class="notice err"><p>This view could not be drawn from the ledger data (${esc(err.message)}). Try another entity or period, or refresh.</p></div>`; }
  v.innerHTML = (S.error ? errorBanner() : '') + html;
  bindView(); bindHovers(v); drawCharts(v);
}
function emptyState(){
  if (S.status === 'syncing' || S.status === 'idle') return `<div class="top"><div class="title"><h1>FINANCIAL OVERVIEW<span class="ar" lang="ar" dir="rtl">النظرة المالية</span></h1><p>Reading the general ledger</p></div></div>
    <div class="grid kpis">${'<div class="skel" style="height:190px"></div>'.repeat(5)}</div><div class="grid g-2-1"><div class="skel" style="height:340px"></div><div class="skel" style="height:340px"></div></div>`;
  return `${S.error ? errorBanner() : ''}<article class="card empty"><h3>The dashboard could not load</h3><p class="sub" style="max-width:62ch">The financial dashboard reads the general ledger of the companies you can access. Refresh to try again, or ask your administrator for the MIS User role if the problem is access.</p><button type="button" class="btn primary" id="emptySync">${ICON.sync}Try again</button></article>`;
}
function errorBanner(){
  const e = S.error; if (!e) return '';
  const act = e.action ? `<button type="button" class="btn" id="errAct">${esc(e.action)}</button>` : '';
  return `<div class="notice err" role="alert"><p>${esc(e.msg)}</p>${act}</div>`;
}
function bindView(){
  const v = $('#view');
  v.querySelectorAll('[data-ttab]').forEach(b => b.onclick = () => { S.trendsTab = b.dataset.ttab; render(); });
  v.querySelectorAll('[data-stab]').forEach(b => b.onclick = () => { S.stmtTab = b.dataset.stab; render(); });
  v.querySelectorAll('[data-fmode]').forEach(b => b.onclick = () => { S.flowMode = b.dataset.fmode; render(); });
  v.querySelectorAll('[data-bridge]').forEach(b => b.onclick = () => { S.bridge = b.dataset.bridge; render(); });
  const on = (id, fn) => { const el = $('#'+id, v); if (el) el.onclick = fn; };
  on('closeBridge', () => { S.bridgeOpen = false; render(); });
  on('openBridge', () => { S.bridgeOpen = true; render(); });
  on('wideBridge', () => { S.bridgeWide = !S.bridgeWide; render(); });
  on('emptySync', () => sync(true));
  on('errAct', () => { if (S.error && S.error.fn) S.error.fn(); });
  on('csvBtn', exportCSV);
  v.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const q = b.dataset.q;
    if (q === 'custom'){ const p = period(); S.custom = {from:p.from, to:p.to}; S.period = 'custom'; render(); const f = $('#dFrom'); if (f) f.focus(); return; }
    S.period = q; render(); });
  const df = $('#dFrom', v), dt = $('#dTo', v);
  const applyRange = () => { if (!df.value || !dt.value) return; let a = df.value, b = dt.value; if (a > b) [a, b] = [b, a]; S.custom = {from:a, to:b}; S.period = 'custom'; render(); };
  if (df) df.onchange = applyRange; if (dt) dt.onchange = applyRange;
  const es = $('#entSel', v); if (es) es.onchange = () => { S.entity = es.value; render(); };
}

/* ---------- CSV export ---------- */
function exportCSV(){
  const p = period(), e = S.entity; let rows, name;
  const q = s => '"' + String(s).replace(/"/g,'""') + '"';
  if (S.stmtTab === 'bs'){
    const b = bsOf(e); const keys = [['Cash and bank','cash'],['Trade receivables','ar'],['Due from related parties','rp_rec'],['Inventory','inv'],['Other current assets','oca'],['Total current assets','ca'],['PPE cost','ppe'],['Accumulated depreciation','accdep'],['Other non-current assets','onca'],['Total assets','ta'],['Trade payables','ap'],['Due to related parties','rp_pay'],['Credit cards','cc'],['Accruals and other','ocl'],['Total current liabilities','cl'],['Loans and borrowings','loans'],['End-of-service benefits','eosb'],['Total liabilities','tl'],['Share capital','cap'],['Partner current accounts','pca'],['Retained earnings','re'],['Unclosed profit/(loss)','pl'],['Total equity','eq']];
    rows = [['Line item', S.raw.asof, `${S.raw.py}-12-31`], ...keys.map(([l,k]) => [l, Math.round(b[1][k]), Math.round(b[0][k])])];
    name = `balance-sheet-${entName(e)}-${S.raw.asof}.csv`;
  } else {
    const cur = curA(e), prev = prevA(e);
    rows = [['Line item', p.label, p.cmp || ''], ...plRows(cur, prev).filter(r => !r.sec).map(r => [r.label, Math.round(r.c), r.pv==null?'':Math.round(r.pv)])];
    name = `pl-${entName(e)}-${p.from}-to-${p.to}.csv`;
  }
  const csv = '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  const a = document.createElement('a'); a.href = url; a.download = name.replace(/[^A-Za-z0-9._-]+/g,'-');
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- data from the tabrah_mis API ---------- */
function errorFor(err){
  const r = err || {}; const type = r.exc_type || (r.exc && String(r.exc).match(/frappe\.exceptions\.(\w+)/) || [])[1];
  if (type === 'PermissionError') return {msg:'You do not have access to the financial dashboard. Ask your administrator for the MIS User role (or an Accounts role) and access to the companies you need.'};
  if (r.status === 0 || r.statusText === 'timeout') return {msg:'The server did not respond. Check your connection and try again.', action:'Try again', fn:() => sync(true)};
  return {msg:'The ledger figures could not be loaded. Try again; if it keeps failing, check the Error Log in ERPNext.', action:'Try again', fn:() => sync(true)};
}
let syncing = false;
function sync(force=false){
  if (syncing) return; syncing = true;
  S.status = 'syncing'; S.error = null; render();
  frappe.call({method: API, args: {refresh: force ? 1 : 0}, freeze: false,
    callback: r => {
      const data = r && r.message;
      if (!data || !data.pl || !data.bs || !data.asof){ S.status = 'error'; S.error = {msg:'The server returned incomplete ledger data.', action:'Try again', fn:() => sync(true)}; }
      else { S.raw = data; S.source = 'live'; S.syncedAt = Date.now(); S.status = 'ok'; }
      syncing = false; render();
    },
    error: r => { S.status = 'error'; S.error = errorFor(r); syncing = false; render(); }
  });
}

/* ---------- mount inside the Frappe page ---------- */
function shell(){
  return `<div class="app">
  <aside class="side" aria-label="Dashboard navigation">
    <img class="logo" src="/assets/tabrah_mis/images/tabrah-logo-reversed.svg" alt="Tabrah Holding">
    <nav class="nav" id="nav" aria-label="Finance views"></nav>
    <div class="ent-block"><h2>Entity</h2><div class="ents" id="ents"></div></div>
    <div class="sync" id="sync" aria-live="polite"></div>
  </aside>
  <main class="main"><div class="toolbar" id="util"></div><div class="wrap" id="view"></div></main>
</div>
<div class="tip" id="tip" role="tooltip"></div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>`;
}
function loadFonts(){
  if (document.getElementById('tfd-fonts')) return;
  const l = document.createElement('link'); l.id = 'tfd-fonts'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700;800&family=Tajawal:wght@500;700&display=swap';
  document.head.appendChild(l);
}
function routePage(){
  const r = frappe.get_route() || [];
  return r[0] === ROUTE && PAGES[r[1]] ? r[1] : 'overview';
}
function mount(page, wrapper){
  loadFonts();
  ROOT = document.createElement('div'); ROOT.className = 'tfd';
  ROOT.innerHTML = shell();
  page.main.get(0).appendChild(ROOT);
  loadPrefs();
  S.page = routePage();
  ROOT.addEventListener('click', e => {
    const link = e.target.closest('a[data-route]');
    if (link){ e.preventDefault(); e.stopPropagation(); const k = link.dataset.route; if (k !== S.page){ S.page = k; render(); window.scrollTo(0,0); } frappe.set_route(ROUTE, k); return; }
    const ent = e.target.closest('[data-ent]'); if (ent){ S.entity = ent.dataset.ent; render(); }
    if (e.target.closest('#syncBtn') || e.target.closest('#tbSync')) sync(true);
    if (e.target.closest('#sideBtn')) setSide(!S.sideHidden);
    const th = e.target.closest('[data-theme-set]'); if (th){ S.theme = th.dataset.themeSet; savePrefs(); render(); }
    if (e.target.closest('#fsBtn')) toggleFS();
  });
  const onFS = () => { S.fs = fsElement() === ROOT; if (!S.fs && S.fsHidSide){ S.sideHidden = false; S.fsHidSide = false; } render(); };
  document.addEventListener('fullscreenchange', onFS); document.addEventListener('webkitfullscreenchange', onFS);
  let lastW = 0, rt;
  if (window.ResizeObserver) new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width); if (w === lastW) return; lastW = w; clearTimeout(rt); rt = setTimeout(() => drawCharts($('#view')), 90); }).observe($('#view'));
  if (frappe.router && frappe.router.on) frappe.router.on('change', () => { const r = frappe.get_route() || []; if (r[0] !== ROUTE) return; const k = routePage(); if (k !== S.page){ S.page = k; render(); } });
  render();
  sync(false);
}
function show(){ const k = routePage(); if (k !== S.page){ S.page = k; render(); } }

return { mount: mount, show: show };
})();

frappe.pages['financial-dashboard'].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __('Financial Dashboard'),
		single_column: true,
	});
	tabrah_mis.financial_dashboard.mount(page, wrapper);
};

frappe.pages['financial-dashboard'].on_page_show = function () {
	tabrah_mis.financial_dashboard.show();
};
