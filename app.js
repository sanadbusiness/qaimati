import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, GoogleAuthProvider, signInWithPopup, signInWithRedirect, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where,
  orderBy, limit, onSnapshot, serverTimestamp, writeBatch, arrayUnion, arrayRemove, deleteField
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* ---------------- helpers ---------------- */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LOC = "ar-u-nu-latn-ca-gregory";
const money = (n) => (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthName = (d) => d.toLocaleDateString(LOC, { month: "long", year: "numeric" });
const shortMonth = (d) => d.toLocaleDateString(LOC, { month: "short" });
const fmtDate = (ms) => new Date(ms).toLocaleDateString(LOC, { weekday: "long", day: "numeric", month: "long" });
const ago = (ms) => {
  if (!ms) return "الحين";
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "الحين";
  if (m < 60) return `قبل ${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `قبل ${h} ساعة`;
  const d = Math.round(h / 24);
  return d === 1 ? "أمس" : `قبل ${d} أيام`;
};
const PRIO = { urgent: { t: "ضروري", o: 0 }, normal: { t: "عادي", o: 1 }, low: { t: "لو تيسر", o: 2 } };
const cleanUser = (u) => u.trim().toLowerCase();
const validUser = (u) => /^[a-z0-9_]{3,20}$/.test(u);

let toastTimer;
function toast(msg, actionText, action) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${actionText ? `<button type="button">${esc(actionText)}</button>` : ""}`;
  if (actionText) t.querySelector("button").onclick = () => { t.hidden = true; action(); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 4500);
}
function showErr(el, msg) { el.textContent = msg; el.hidden = !msg; }
function openModal(id) { $(id).hidden = false; }
function closeModals() { $$(".modal").forEach((m) => (m.hidden = true)); }
$$(".modal").forEach((m) => m.addEventListener("click", (e) => {
  if (e.target === m || e.target.closest("[data-close]")) closeModals();
}));
const errText = (e) => ({
  "auth/invalid-credential": "الإيميل أو كلمة المرور غلط",
  "auth/invalid-email": "الإيميل مكتوب غلط",
  "auth/unauthorized-domain": "هذا الدومين مو مضاف في Firebase (Authorized domains)",
  "auth/account-exists-with-different-credential": "هذا الإيميل مسجّل بطريقة ثانية، جرّب الدخول بـ Google",
  "auth/wrong-password": "كلمة المرور غلط",
  "auth/user-not-found": "ما في حساب بهذا الإيميل",
  "auth/email-already-in-use": "الإيميل مسجّل من قبل، جرّب تسجيل الدخول",
  "auth/weak-password": "كلمة المرور لازم ٦ أحرف على الأقل",
  "auth/too-many-requests": "محاولات كثيرة، انتظر شوي وجرب",
  "auth/network-request-failed": "تأكد من الإنترنت",
  "permission-denied": "ما عندك صلاحية لهذي العملية"
}[e?.code] || "صار خطأ، جرّب مرة ثانية");

/* ---------------- state ---------------- */
const S = {
  user: null, profile: null, houses: [], house: null,
  items: [], trips: [], tab: "list", monthOffset: 0, newPrio: "normal", editId: null,
  unsubHouses: null, unsubItems: null, unsubTrips: null, receiptData: null
};

function show(view) {
  $("#splash").hidden = true;
  ["#authView", "#setupView", "#houseView", "#appView"].forEach((v) => ($(v).hidden = v !== view));
}

/* ================= AUTH ================= */
let authMode = "login";
$$("[data-auth]").forEach((b) => b.addEventListener("click", () => {
  authMode = b.dataset.auth;
  $$("[data-auth]").forEach((x) => x.classList.toggle("active", x === b));
  const reg = authMode === "register";
  $("#authBtn").textContent = reg ? "إنشاء الحساب" : "دخول";
  $("#authPass").autocomplete = reg ? "new-password" : "current-password";
  $("#forgotBtn").hidden = reg;
  showErr($("#authErr"), ""); $("#authOk").hidden = true;
}));

$("#authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#authEmail").value.trim(), pass = $("#authPass").value, btn = $("#authBtn");
  showErr($("#authErr"), ""); $("#authOk").hidden = true;
  btn.disabled = true;
  try {
    if (authMode === "login") await signInWithEmailAndPassword(auth, email, pass);
    else await createUserWithEmailAndPassword(auth, email, pass);
  } catch (err) { showErr($("#authErr"), errText(err)); }
  finally { btn.disabled = false; }
});

$("#googleBtn").addEventListener("click", async () => {
  showErr($("#authErr"), "");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try { await signInWithPopup(auth, provider); }
  catch (err) {
    if (err?.code === "auth/popup-blocked" || err?.code === "auth/operation-not-supported-in-this-environment") {
      return signInWithRedirect(auth, provider);
    }
    if (err?.code !== "auth/popup-closed-by-user" && err?.code !== "auth/cancelled-popup-request") showErr($("#authErr"), errText(err));
  }
});

$("#forgotBtn").addEventListener("click", async () => {
  const email = $("#authEmail").value.trim();
  showErr($("#authErr"), ""); $("#authOk").hidden = true;
  if (!email) return showErr($("#authErr"), "اكتب إيميلك فوق أول، وبعدين اضغط نسيت كلمة المرور");
  try {
    await sendPasswordResetEmail(auth, email);
    $("#authOk").textContent = "أرسلنا رابط تغيير كلمة المرور لإيميلك (شيك على الـ Spam كمان).";
    $("#authOk").hidden = false;
  } catch (err) { showErr($("#authErr"), errText(err)); }
});

$$("[data-act=logout]").forEach((b) => b.addEventListener("click", () => { closeModals(); signOut(auth); }));

onAuthStateChanged(auth, (user) => startSession(user));

async function startSession(user) {
  [S.unsubHouses, S.unsubItems, S.unsubTrips].forEach((f) => f && f());
  S.unsubHouses = S.unsubItems = S.unsubTrips = null;
  S.user = user; S.house = null; S.items = []; S.trips = []; S.profile = null;
  if (!user) { show("#authView"); return; }
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (snap.exists() && snap.data().username) S.profile = snap.data();
  } catch (e) { console.error(e); }
  if (!S.profile) {
    $("#setupName").value = user.displayName || "";
    $("#setupUser").value = suggestUsername(user);
    show("#setupView");
    return;
  }
  enterApp();
}

function suggestUsername(user) {
  const base = (user.email || "").split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
  return base.length >= 3 ? base : "";
}

function enterApp() {
  $("#meName").textContent = S.profile.name;
  $("#hvName").textContent = S.profile.name;
  $("#hvUser").textContent = S.profile.username;
  $("#hmMyUser").textContent = S.profile.username;
  watchHouses();
}

$("#setupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const u = cleanUser($("#setupUser").value), name = $("#setupName").value.trim(), btn = $("#setupBtn");
  showErr($("#setupErr"), "");
  if (!validUser(u)) return showErr($("#setupErr"), "اسم المستخدم: حروف إنجليزية صغيرة وأرقام و _ فقط (٣–٢٠ حرف)");
  if (!name) return showErr($("#setupErr"), "اكتب اسمك");
  btn.disabled = true;
  try {
    const ref = doc(db, "usernames", u);
    const existing = await getDoc(ref);
    if (existing.exists() && existing.data().uid !== S.user.uid) { btn.disabled = false; return showErr($("#setupErr"), "اسم المستخدم مأخوذ، جرّب اسم ثاني"); }
    await setDoc(ref, { uid: S.user.uid, name });
    const profile = { username: u, name, activeHouse: null, createdAt: serverTimestamp() };
    await setDoc(doc(db, "users", S.user.uid), profile);
    S.profile = profile;
    enterApp();
  } catch (err) {
    showErr($("#setupErr"), err?.code === "permission-denied" ? "اسم المستخدم مأخوذ، جرّب اسم ثاني" : errText(err));
  } finally { btn.disabled = false; }
});

/* ================= HOUSES ================= */
function watchHouses() {
  const q = query(collection(db, "houses"), where("members", "array-contains", S.user.uid));
  S.unsubHouses = onSnapshot(q, (snap) => {
    S.houses = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!S.houses.length) { S.house = null; renderHouseView(); show("#houseView"); return; }
    const wanted = S.house?.id || S.profile.activeHouse;
    const next = S.houses.find((h) => h.id === wanted) || S.houses[0];
    const changed = next.id !== S.house?.id;
    S.house = next;
    renderHouseInfo();
    if (changed) selectHouse(next.id);
    show("#appView");
  }, (e) => { console.error(e); toast(errText(e)); });
}

function houseRow(h) {
  const n = (h.members || []).length;
  return `<button type="button" class="house-item ${S.house?.id === h.id ? "current" : ""}" data-house="${esc(h.id)}">
    <span><b>${esc(h.name)}</b><br><small>${n} ${n === 1 ? "فرد" : "أفراد"}</small></span><span>${S.house?.id === h.id ? "✓" : "‹"}</span></button>`;
}
function renderHouseView() {
  $("#hvList").innerHTML = S.houses.map(houseRow).join("");
}

async function createHouse(name) {
  const ref = await addDoc(collection(db, "houses"), {
    name: name.trim(), ownerUid: S.user.uid, members: [S.user.uid],
    memberNames: { [S.user.uid]: S.profile.name }, memberUsers: { [S.user.uid]: S.profile.username },
    createdAt: serverTimestamp()
  });
  await updateDoc(doc(db, "users", S.user.uid), { activeHouse: ref.id }).catch(() => {});
  S.profile.activeHouse = ref.id;
  S.house = { id: ref.id };
  return ref.id;
}
$("#newHouseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await createHouse($("#newHouseName").value); $("#newHouseName").value = ""; }
  catch (err) { toast(errText(err)); }
});
$("#hmNewHouse").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { const id = await createHouse($("#hmNewName").value); $("#hmNewName").value = ""; selectHouse(id); closeModals(); toast("تم إنشاء البيت"); }
  catch (err) { toast(errText(err)); }
});

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-house]");
  if (!b) return;
  selectHouse(b.dataset.house);
  closeModals();
});

function selectHouse(id) {
  const h = S.houses.find((x) => x.id === id);
  if (!h) return;
  S.house = h;
  S.profile.activeHouse = id;
  updateDoc(doc(db, "users", S.user.uid), { activeHouse: id }).catch(() => {});
  renderHouseInfo();
  S.unsubItems && S.unsubItems();
  S.unsubTrips && S.unsubTrips();
  S.items = []; S.trips = [];
  S.unsubItems = onSnapshot(collection(db, "houses", id, "items"), (snap) => {
    S.items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderList(); renderShop(); renderSuggestions();
  }, (e) => console.error(e));
  S.unsubTrips = onSnapshot(query(collection(db, "houses", id, "trips"), orderBy("date", "desc"), limit(500)), (snap) => {
    S.trips = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDone(); renderMoney(); renderSuggestions();
  }, (e) => console.error(e));
  show("#appView");
}

function renderHouseInfo() {
  const h = S.house; if (!h || !h.name) return;
  $("#houseName").textContent = h.name;
  $("#hmName").value = h.name;
  $("#hmMembers").innerHTML = (h.members || []).map((uid) => `
    <div class="member"><span><b>${esc(h.memberNames?.[uid] || "؟")}</b> <small dir="ltr">@${esc(h.memberUsers?.[uid] || "")}</small></span>
    <small>${uid === h.ownerUid ? "المنشئ" : ""}${uid === S.user.uid ? " (أنت)" : ""}</small></div>`).join("");
  $("#hmHouses").innerHTML = S.houses.map(houseRow).join("");
}
const memberName = (uid) => S.house?.memberNames?.[uid] || "أحد";

$("#houseBtn").addEventListener("click", () => { showErr($("#hmErr"), ""); renderHouseInfo(); openModal("#houseModal"); });
$("#hmRename").addEventListener("click", async () => {
  const name = $("#hmName").value.trim(); if (!name) return;
  try { await updateDoc(doc(db, "houses", S.house.id), { name }); toast("تم الحفظ"); } catch (e) { toast(errText(e)); }
});
$("#addMemberForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const u = cleanUser($("#memberUser").value);
  showErr($("#hmErr"), "");
  if (!validUser(u)) return showErr($("#hmErr"), "اكتب اسم المستخدم بالإنجليزي زي ما سجّل فيه");
  try {
    const snap = await getDoc(doc(db, "usernames", u));
    if (!snap.exists()) return showErr($("#hmErr"), "ما لقيت أحد بهذا الاسم. تأكد إنه سوّى حساب أول.");
    const { uid, name } = snap.data();
    if (S.house.members.includes(uid)) return showErr($("#hmErr"), "موجود في البيت من قبل");
    await updateDoc(doc(db, "houses", S.house.id), {
      members: arrayUnion(uid), [`memberNames.${uid}`]: name || u, [`memberUsers.${uid}`]: u
    });
    $("#memberUser").value = "";
    toast(`تمت إضافة ${name || u} للبيت 🎉`);
  } catch (err) { showErr($("#hmErr"), errText(err)); }
});
$("#leaveHouse").addEventListener("click", async (e) => {
  const b = e.currentTarget;
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "متأكد؟ اضغط مرة ثانية"; setTimeout(() => { delete b.dataset.sure; b.textContent = "مغادرة هذا البيت"; }, 3000); return; }
  const uid = S.user.uid, hid = S.house.id;
  try {
    await updateDoc(doc(db, "houses", hid), { members: arrayRemove(uid), [`memberNames.${uid}`]: deleteField(), [`memberUsers.${uid}`]: deleteField() });
    S.house = null; closeModals(); toast("غادرت البيت");
  } catch (err) { toast(errText(err)); }
});

/* ================= TABS ================= */
function setTab(t) {
  S.tab = t;
  $$(".tab").forEach((s) => (s.hidden = s.id !== `tab-${t}`));
  $$(".bottom button").forEach((b) => b.classList.toggle("active", b.dataset.tab === t));
  window.scrollTo({ top: 0 });
}
$$(".bottom button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
$("#goShop").addEventListener("click", () => setTab("shop"));

/* ================= LIST ================= */
const pending = () => S.items.filter((i) => i.status === "pending")
  .sort((a, b) => (PRIO[a.priority]?.o ?? 1) - (PRIO[b.priority]?.o ?? 1) || (a.createdMs || 0) - (b.createdMs || 0));
const inCart = () => S.items.filter((i) => i.status === "cart").sort((a, b) => (b.boughtMs || 0) - (a.boughtMs || 0));

$$("#prioPick .chip").forEach((c) => c.addEventListener("click", () => {
  S.newPrio = c.dataset.p;
  $$("#prioPick .chip").forEach((x) => x.classList.toggle("on", x === c));
}));

$("#addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("#itemName").value.trim(); if (!name) return;
  const dup = pending().find((i) => i.name.trim() === name);
  const data = {
    name, qty: $("#itemQty").value.trim(), note: $("#itemNote").value.trim(), priority: S.newPrio,
    status: "pending", addedBy: S.user.uid, createdMs: Date.now(), createdAt: serverTimestamp()
  };
  $("#itemName").value = ""; $("#itemQty").value = ""; $("#itemNote").value = "";
  $("#itemName").focus();
  try {
    await addDoc(collection(db, "houses", S.house.id, "items"), data);
    if (dup) toast(`تنبيه: "${name}" موجود بالقائمة من قبل`);
  } catch (err) { toast(errText(err)); }
});

function itemHTML(i) {
  return `<div class="item ${esc(i.priority)}" data-edit="${esc(i.id)}" role="button" tabindex="0">
    <div class="item-main">
      <div class="item-name">${esc(i.name)}${i.qty ? `<span class="item-qty">× ${esc(i.qty)}</span>` : ""}</div>
      ${i.note ? `<div class="item-note">${esc(i.note)}</div>` : ""}
      <div class="item-meta">أضافه ${esc(memberName(i.addedBy))} · ${ago(i.createdMs)}</div>
    </div><span aria-hidden="true">✎</span></div>`;
}

function renderList() {
  const list = pending();
  const urgent = list.filter((i) => i.priority === "urgent").length;
  $("#listSummary").textContent = list.length
    ? `${list.length} صنف${urgent ? ` · ${urgent} ضروري` : ""}${inCart().length ? ` · ${inCart().length} في العربية` : ""}`
    : "القائمة فاضية";
  if (!list.length) {
    $("#listWrap").innerHTML = `<div class="empty"><b>🧺</b>ما في شي مطلوب حالياً.<br>أضف أول صنف من فوق.</div>`;
    return;
  }
  $("#listWrap").innerHTML = ["urgent", "normal", "low"].map((p) => {
    const g = list.filter((i) => (i.priority || "normal") === p);
    if (!g.length) return "";
    return `<div class="group-title"><span class="dot ${p}"></span>${PRIO[p].t} <small>(${g.length})</small></div>${g.map(itemHTML).join("")}`;
  }).join("");
}

/* edit */
let editPrio = "normal";
$$("#ePrio .chip").forEach((c) => c.addEventListener("click", () => {
  editPrio = c.dataset.p; $$("#ePrio .chip").forEach((x) => x.classList.toggle("on", x === c));
}));
function openEdit(id) {
  const i = S.items.find((x) => x.id === id); if (!i) return;
  S.editId = id; editPrio = i.priority || "normal";
  $("#eName").value = i.name; $("#eQty").value = i.qty || ""; $("#eNote").value = i.note || "";
  $$("#ePrio .chip").forEach((x) => x.classList.toggle("on", x.dataset.p === editPrio));
  openModal("#editModal");
}
$("#listWrap").addEventListener("click", (e) => { const r = e.target.closest("[data-edit]"); if (r) openEdit(r.dataset.edit); });
$("#listWrap").addEventListener("keydown", (e) => { const r = e.target.closest("[data-edit]"); if (r && e.key === "Enter") openEdit(r.dataset.edit); });
$("#editForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await updateDoc(doc(db, "houses", S.house.id, "items", S.editId), {
      name: $("#eName").value.trim(), qty: $("#eQty").value.trim(), note: $("#eNote").value.trim(), priority: editPrio
    });
    closeModals();
  } catch (err) { toast(errText(err)); }
});
$("#eDelete").addEventListener("click", async () => {
  const item = S.items.find((x) => x.id === S.editId); if (!item) return;
  const { id, ...data } = item;
  closeModals();
  try {
    await deleteDoc(doc(db, "houses", S.house.id, "items", id));
    toast(`انحذف "${item.name}"`, "تراجع", () => setDoc(doc(db, "houses", S.house.id, "items", id), data));
  } catch (err) { toast(errText(err)); }
});

/* suggestions from history */
function renderSuggestions() {
  const names = new Set();
  S.trips.forEach((t) => (t.items || []).forEach((i) => names.add(i.name)));
  S.items.forEach((i) => names.add(i.name));
  $("#suggestions").innerHTML = [...names].slice(0, 300).map((n) => `<option value="${esc(n)}">`).join("");
}

/* ================= SHOP MODE ================= */
function renderShop() {
  const list = pending(), cart = inCart();
  const sum = cart.reduce((s, i) => s + (Number(i.price) || 0), 0);
  $("#shopSummary").textContent = `باقي ${list.length} · في العربية ${cart.length}${sum ? ` · ${money(sum)} ر.س` : ""}`;
  $("#shopWrap").innerHTML = list.length
    ? list.map((i) => `<button type="button" class="item shop-item ${esc(i.priority)}" data-take="${esc(i.id)}">
        <span class="check"></span>
        <span class="item-main"><span class="item-name">${esc(i.name)}${i.qty ? `<span class="item-qty">× ${esc(i.qty)}</span>` : ""}</span>
        ${i.note ? `<span class="item-note" style="display:block">${esc(i.note)}</span>` : ""}
        <span class="item-meta" style="display:block">${PRIO[i.priority]?.t || ""}</span></span></button>`).join("")
    : `<div class="empty"><b>🎉</b>خلصت القائمة! اضغط "إنهاء التسوق" وسجّل الفاتورة.</div>`;
  $("#cartTitle").hidden = !cart.length;
  // keep a focused price field untouched
  const focused = document.activeElement?.dataset?.price;
  $("#cartWrap").innerHTML = cart.map((i) => `<div class="item cart-item ${esc(i.priority)}">
      <span class="check">✓</span>
      <div class="item-main"><div class="item-name">${esc(i.name)}${i.qty ? `<span class="item-qty">× ${esc(i.qty)}</span>` : ""}</div>
      <button type="button" class="undo" data-undo="${esc(i.id)}">↩ رجّعه للقائمة</button></div>
      <input class="price-in" data-price="${esc(i.id)}" type="number" inputmode="decimal" step="0.01" min="0" placeholder="السعر" value="${i.price ?? ""}">
    </div>`).join("");
  if (focused) { const f = $(`[data-price="${CSS.escape(focused)}"]`); f && f.focus(); }
}

$("#shopWrap").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-take]"); if (!b) return;
  b.style.opacity = ".4";
  try {
    await updateDoc(doc(db, "houses", S.house.id, "items", b.dataset.take), { status: "cart", boughtBy: S.user.uid, boughtMs: Date.now() });
    navigator.vibrate?.(30);
  } catch (err) { b.style.opacity = ""; toast(errText(err)); }
});
$("#cartWrap").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-undo]"); if (!b) return;
  try { await updateDoc(doc(db, "houses", S.house.id, "items", b.dataset.undo), { status: "pending", boughtBy: deleteField(), boughtMs: deleteField(), price: deleteField() }); }
  catch (err) { toast(errText(err)); }
});
$("#cartWrap").addEventListener("change", async (e) => {
  const inp = e.target.closest("[data-price]"); if (!inp) return;
  const v = inp.value === "" ? deleteField() : Math.max(0, Number(inp.value) || 0);
  try { await updateDoc(doc(db, "houses", S.house.id, "items", inp.dataset.price), { price: v }); }
  catch (err) { toast(errText(err)); }
});

/* finish shopping */
$("#finishShop").addEventListener("click", () => {
  const cart = inCart();
  const sum = cart.reduce((s, i) => s + (Number(i.price) || 0), 0);
  $("#fItems").innerHTML = cart.length
    ? cart.map((i) => `<span class="pill">${esc(i.name)}${i.price ? ` <b>${money(i.price)}</b>` : ""}</span>`).join("")
    : `<p class="hint">ما في أصناف في العربية. تقدر تسجّل المبلغ بس (مصروف بدون أصناف).</p>`;
  $("#fTotal").value = sum ? sum.toFixed(2) : "";
  $("#fSumHint").textContent = sum ? `مجموع الأسعار اللي كتبتها: ${money(sum)} ر.س — عدّله لو الفاتورة غير.` : "";
  $("#fStore").value = ""; $("#fReceipt").value = ""; $("#fPreview").hidden = true; S.receiptData = null;
  showErr($("#fErr"), "");
  openModal("#finishModal");
});

async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let max = 1400, q = 0.72, out = "";
    for (let tries = 0; tries < 8; tries++) {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      out = c.toDataURL("image/jpeg", q);
      if (out.length < 650_000) return out; // يبقى تحت حد Firestore (1MB للمستند)
      max = Math.round(max * 0.8); q = Math.max(0.45, q - 0.07);
    }
    return out.length < 900_000 ? out : null;
  } finally { URL.revokeObjectURL(url); }
}
$("#fReceipt").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  showErr($("#fErr"), "");
  try {
    S.receiptData = await compressImage(f);
    if (!S.receiptData) return showErr($("#fErr"), "الصورة كبيرة جداً، جرّب صورة ثانية");
    $("#fPreview").src = S.receiptData; $("#fPreview").hidden = false;
  } catch { showErr($("#fErr"), "ما قدرت أقرأ الصورة"); }
});

$("#finishForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const total = Number($("#fTotal").value);
  if (!(total >= 0)) return showErr($("#fErr"), "اكتب إجمالي الفاتورة");
  const cart = inCart();
  const now = new Date();
  const btn = $("#fSave"); btn.disabled = true; btn.textContent = "جاري الحفظ…";
  try {
    const hid = S.house.id;
    const tripRef = doc(collection(db, "houses", hid, "trips"));
    const batch = writeBatch(db);
    batch.set(tripRef, {
      date: now.getTime(), month: monthKey(now), store: $("#fStore").value.trim(), total,
      items: cart.map((i) => ({ name: i.name, qty: i.qty || "", price: Number(i.price) || null, priority: i.priority || "normal" })),
      by: S.user.uid, hasReceipt: !!S.receiptData, createdAt: serverTimestamp()
    });
    if (S.receiptData) batch.set(doc(db, "houses", hid, "receipts", tripRef.id), { data: S.receiptData, date: now.getTime() });
    cart.forEach((i) => batch.delete(doc(db, "houses", hid, "items", i.id)));
    await batch.commit();
    closeModals(); setTab("done");
    toast(`انحفظ المشوار: ${money(total)} ر.س ✅`);
  } catch (err) { showErr($("#fErr"), errText(err)); }
  finally { btn.disabled = false; btn.textContent = "حفظ المشوار"; }
});

/* ================= DONE (history) ================= */
function tripHTML(t) {
  return `<div class="trip">
    <div class="trip-head">
      <div><b>${fmtDate(t.date)}</b>${t.store ? ` · ${esc(t.store)}` : ""}<div class="item-meta">اشتراه ${esc(memberName(t.by))} · ${(t.items || []).length} صنف</div></div>
      <div class="trip-total">${money(t.total)} <small>ر.س</small></div>
    </div>
    ${(t.items || []).length ? `<div class="trip-items">${t.items.map((i, n) => `<button type="button" class="pill" style="border:0" data-readd="${esc(t.id)}:${n}" title="رجّعه للقائمة">${esc(i.name)}${i.price ? ` <b>${money(i.price)}</b>` : ""}</button>`).join("")}</div>` : ""}
    <div class="trip-foot">
      ${t.hasReceipt ? `<button type="button" class="btn" data-receipt="${esc(t.id)}">🧾 الفاتورة</button>` : ""}
      <button type="button" class="btn ghost danger" data-deltrip="${esc(t.id)}">حذف</button>
    </div></div>`;
}
function renderDone() {
  if (!S.trips.length) { $("#doneWrap").innerHTML = `<div class="empty"><b>🧾</b>لسا ما في مشاوير مسجّلة.<br>بعد ما تخلص من السوق اضغط "إنهاء التسوق".</div>`; return; }
  let last = "";
  $("#doneWrap").innerHTML = S.trips.map((t) => {
    const m = monthName(new Date(t.date));
    const head = m !== last ? `<h3 class="sec-title">${esc(m)}</h3>` : "";
    last = m;
    return head + tripHTML(t);
  }).join("") + `<p class="tip">تلميح: اضغط على أي صنف عشان ترجّعه للقائمة.</p>`;
}

async function showReceipt(id) {
  try {
    const snap = await getDoc(doc(db, "houses", S.house.id, "receipts", id));
    if (!snap.exists()) return toast("ما لقيت الفاتورة");
    $("#receiptImg").src = snap.data().data;
    openModal("#receiptModal");
  } catch (err) { toast(errText(err)); }
}
async function readd(key) {
  const [tid, n] = key.split(":");
  const it = S.trips.find((t) => t.id === tid)?.items?.[Number(n)]; if (!it) return;
  if (pending().some((i) => i.name === it.name)) return toast(`"${it.name}" موجود بالقائمة`);
  try {
    await addDoc(collection(db, "houses", S.house.id, "items"), {
      name: it.name, qty: it.qty || "", note: "", priority: it.priority || "normal",
      status: "pending", addedBy: S.user.uid, createdMs: Date.now(), createdAt: serverTimestamp()
    });
    toast(`رجع "${it.name}" للقائمة`);
  } catch (err) { toast(errText(err)); }
}
async function delTrip(btn) {
  if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = "متأكد؟"; setTimeout(() => { delete btn.dataset.sure; btn.textContent = "حذف"; }, 3000); return; }
  const id = btn.dataset.deltrip, hid = S.house.id;
  try {
    const b = writeBatch(db);
    b.delete(doc(db, "houses", hid, "trips", id));
    b.delete(doc(db, "houses", hid, "receipts", id));
    await b.commit();
    toast("انحذف المشوار");
  } catch (err) { toast(errText(err)); }
}
["#doneWrap", "#mTrips"].forEach((sel) => $(sel).addEventListener("click", (e) => {
  const r = e.target.closest("[data-receipt]"); if (r) return showReceipt(r.dataset.receipt);
  const a = e.target.closest("[data-readd]"); if (a) return readd(a.dataset.readd);
  const d = e.target.closest("[data-deltrip]"); if (d) return delTrip(d);
}));

/* ================= MONEY ================= */
const monthAt = (off) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + off); return d; };
$("#mPrev").addEventListener("click", () => { S.monthOffset--; renderMoney(); });
$("#mNext").addEventListener("click", () => { if (S.monthOffset < 0) { S.monthOffset++; renderMoney(); } });
$("#mBars").addEventListener("click", (e) => { const b = e.target.closest("[data-off]"); if (b) { S.monthOffset = Number(b.dataset.off); renderMoney(); } });

function renderMoney() {
  const d = monthAt(S.monthOffset), key = monthKey(d);
  const trips = S.trips.filter((t) => t.month === key);
  const total = trips.reduce((s, t) => s + (Number(t.total) || 0), 0);
  $("#mLabel").textContent = monthName(d);
  $("#mTotal").textContent = money(total);
  $("#mNext").style.visibility = S.monthOffset < 0 ? "visible" : "hidden";
  const prevKey = monthKey(monthAt(S.monthOffset - 1));
  const prevTotal = S.trips.filter((t) => t.month === prevKey).reduce((s, t) => s + (Number(t.total) || 0), 0);
  let sub = `${trips.length} مشوار`;
  if (prevTotal) { const diff = total - prevTotal; sub += ` · ${diff >= 0 ? "▲" : "▼"} ${money(Math.abs(diff))} عن الشهر اللي قبله`; }
  $("#mSub").textContent = sub;

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const off = S.monthOffset - i, md = monthAt(off), k = monthKey(md);
    months.push({ off, label: shortMonth(md), sum: S.trips.filter((t) => t.month === k).reduce((s, t) => s + (Number(t.total) || 0), 0) });
  }
  const max = Math.max(1, ...months.map((m) => m.sum));
  $("#mBars").innerHTML = months.map((m) => `<button type="button" class="bar ${m.off === S.monthOffset ? "cur" : ""}" data-off="${m.off}" aria-label="${esc(m.label)}">
    <b>${m.sum ? money(Math.round(m.sum)) : ""}</b><i style="height:${(m.sum / max) * 100}%"></i><span>${esc(m.label)}</span></button>`).join("");

  const per = {};
  trips.forEach((t) => (per[t.by] = (per[t.by] || 0) + (Number(t.total) || 0)));
  const ppl = Object.entries(per).sort((a, b) => b[1] - a[1]);
  $("#mPeople").innerHTML = ppl.length
    ? ppl.map(([uid, s]) => `<div class="person"><div class="person-row"><span>${esc(memberName(uid))}</span><span>${money(s)} ر.س</span></div>
        <div class="track"><i style="width:${total ? (s / total) * 100 : 0}%"></i></div></div>`).join("")
    : `<p class="hint">ما في مصاريف هالشهر.</p>`;
  $("#mTrips").innerHTML = trips.length ? trips.map(tripHTML).join("") : "";
}

// refresh relative times every minute
setInterval(() => { if (S.tab === "list" && S.house) renderList(); }, 60_000);

// PWA
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
