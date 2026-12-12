# 🛒 قائمة المشتريات

قائمة مشتريات مشتركة للبيت: كل واحد يسجّل دخول بحساب Google أو بالإيميل، يختار اسم مستخدم، ينشئ بيت ويضيف أفراده، يكتبون الأصناف بالأولوية، وفي السوق تضغط على الصنف فينتقل لـ "في العربية"، وبعدين تنهي التسوق بالسعر وصورة الفاتورة، والموقع يحسب مصاريف كل شهر.

HTML + CSS + JavaScript عادي، والبيانات في Firebase (Auth + Firestore) على **الخطة المجانية Spark** — بدون Firebase Storage (صورة الفاتورة تنضغط في المتصفح وتنحفظ داخل Firestore).

## الملفات

| الملف | وش فيه |
|---|---|
| `index.html` | كل الشاشات |
| `style.css` | التصميم (عربي RTL + وضع ليلي تلقائي) |
| `app.js` | منطق التطبيق كامل |
| `firebase-config.js` | **إعدادات مشروعك في Firebase — لازم تعبّيه** |
| `firestore.rules` | قواعد الحماية (انسخها في Firebase) |
| `manifest.json`, `sw.js`, `icon*.png` | عشان ينضاف للشاشة الرئيسية في الجوال زي التطبيق |

## الإعداد (مرة وحدة)

### 1) Firebase ✅ (تم)
- المشروع: **qaimati** (`qaimati-dc449`) على حساب sanad business — خطة Spark المجانية.
- Authentication: مفعّل **Google** و **Email/Password**.
- Firestore: `europe-west3 (Frankfurt)`، والقواعد من `firestore.rules` منشورة.
- `firebase-config.js` معبّى بإعدادات المشروع.

### 2) GitHub Pages
1. ارفع محتوى المجلد لريبو جديد على GitHub (الملفات في الجذر، `index.html` مباشرة).
2. في الريبو: **Settings ← Pages ← Source: Deploy from a branch ← main / (root) ← Save**.
3. بعد دقيقة يصير الرابط: `https://USERNAME.github.io/REPO/`
4. ارجع Firebase ← **Authentication ← Settings ← Authorized domains ← Add domain** وأضف `USERNAME.github.io`.

### 3) الاستخدام
1. كل شخص يفتح الرابط ← **الدخول بحساب Google** (أو حساب جديد بالإيميل) ← أول مرة يختار اسمه واسم مستخدم (إنجليزي صغير).
2. واحد ينشئ البيت، ويلقى **رمز البيت** (٦ حروف) في زر اسم البيت فوق. الباقين يختارون **الانضمام لبيت** ويكتبون الرمز، وصاحب البيت يقبل أو يرفض الطلب.
3. من الجوال: Safari ← مشاركة ← **إضافة إلى الشاشة الرئيسية** (أو Chrome ← ⋮ ← تثبيت التطبيق).

كل بيت منفصل تماماً — أخت زوجتك وزوجها يسوون بيتهم الخاص وما يشوفون قائمتكم.

## كيف تنحفظ البيانات

```
usernames/{username}         → { uid, name }
users/{uid}                  → { username, name, activeHouse }
houseCodes/{CODE}            → { hid, name, ownerUid }
houses/{houseId}             → { name, code, ownerUid, members[], memberNames{}, memberUsers{} }
  requests/{uid}             → { uid, name, username, status: pending|rejected }
  items/{itemId}             → { name, qty, note, priority, status: pending|cart, addedBy, price? }
  trips/{tripId}             → { date, month: "2026-12", store, total, items[], by, hasReceipt }
  receipts/{tripId}          → { data: "data:image/jpeg;base64,..." }   (أقل من ~650KB)
```

- اسم المستخدم محجوز في `usernames/` (القواعد تمنع اثنين ياخذون نفس الاسم)، ويُستخدم بس لإضافة الأفراد للبيوت.
- عند "إنهاء التسوق" الأصناف اللي في العربية تنتقل داخل مستند المشوار وتنحذف من القائمة، فالقائمة تظل خفيفة.
- المصاريف الشهرية = مجموع "إجمالي الفاتورة" لكل مشاوير الشهر.

## حدود الخطة المجانية (أكثر من كافية لعدة بيوت)
50 ألف قراءة و20 ألف كتابة يومياً، و1GB تخزين في Firestore. الفاتورة الواحدة تقريباً 200–600KB، يعني آلاف الفواتير قبل ما توصل للحد.

## نسيت كلمة المرور؟
اللي مسجّل بالإيميل يضغط **نسيت كلمة المرور؟** في شاشة الدخول ويوصله رابط على إيميله. اللي داخل بـ Google ما يحتاج كلمة مرور.
