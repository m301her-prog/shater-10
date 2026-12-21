# شاطر — دليل النشر والبناء

المستودع ده فيه الواجهة (Vite + React) والباك اند (Cloudflare Pages Worker) وسكيما نيون لكل مستخدم، مع GitHub Actions يبني ويوقّع APK و AAB من الأسرار.

## 1) اللي اتضاف

| الملف | إيه ده |
| --- | --- |
| `src/` | الواجهة (React + Vite): بوابة الدخول، الرئيسية، لوحة التحكم، المبيعات، المشتريات، المخزن، المصانع، العملاء، الخزنة، الدفعات، المصاريف، الكاش فلو، عرض الفاتورة |
| `src/lib/api.js` | عميل الـAPI: بيبعت توكن جوجل في الهيدر `x-shater-credential`، وبيوجّه الطلبات لمضيف الموقع لو التطبيق شغال أصلي (Capacitor) |
| `public/_worker.js` | الباك اند كامل: `/api/v2/*` على نيون (schema لكل مستخدم) + كاش على Cloudflare KV + مسح مساحة «التجربة العامة» كل ٢٤ ساعة |
| `neon/user-schema.sql` | سكيما المستخدم: ١٠ جداول + ٨ ترجرز + view `invoice_balances` |
| `.github/workflows/main.yml` | بناء وتوقيع APK و AAB من الأسرار (بدل المفتاح العشوائي اللي كان بيتولد كل مرة) |

## 2) إعداد Cloudflare Pages

- المشروع: `shater-app` (Direct Upload، مفيش Git build).
- Bindings المطلوبة:
  - `DB_URL` (Secret): connection string نيون للـrole `shater_app` (pooler).
  - `SHATER_KV` (KV Namespace): اسمه `shater-cache`.
  - `DEFAULT_SCHEMA` = `u_main` (مساحة «التجربة العامة»).
  - `GOOGLE_CLIENT_IDS` = معرّفات OAuth الثلاثة مفصولة بفاصلة.
- طريقة النشر: `npm run build` بيطلّع `dist/` (فيه index.html + assets + `_worker.js` من `public/`). ارفع محتوى `dist/` على Pages، والـworkflow بيعمل نفس الخطوة قبل ما يبني الأندرويد.

## 3) جوجل

- مشروع Google Cloud: `m-l-app` على m301her@gmail.com، اسم التطبيق «M L»، الحالة: In production.
- معرّفات OAuth:
  - Web: `373408708961-9im17vbiea0m257r34ern8623uibl1k4.apps.googleusercontent.com`
  - Android (المفتاح النهائي): `373408708961-nmupm063kihsvkq85i8leiofl95t7n5s`
- بصمة مفتاح التوقيع النهائي (لازم أي بناء جديد يطلع بنفس البصمة):
  - SHA-1: `1A:E8:45:3C:DF:B6:AC:B0:9E:C6:7F:A6:13:1F:3D:8F:40:43:AA:98`
  - SHA-256: `29:56:29:29:11:9F:A4:75:E0:12:5C:E1:DD:57:F2:43:8A:A4:71:3C:26:A4:FF:06:2A:89:9C:B5:E8:68:75:4`
- الـkeystore نفسه **مش** في المستودع. محفوظ كأسرار في GitHub (شوف تحت).

## 4) أسرار المستودع (GitHub Actions secrets)

| السر | القيمة |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | ملف `shater-release-final.jks` بترميز base64 |
| `ANDROID_KEYSTORE_PASSWORD` | باسورد الـkeystore |
| `ANDROID_KEY_ALIAS` | `shater` |
| `ANDROID_KEY_PASSWORD` | باسورد المفتاح (نفس باسورد الـkeystore) |

الـworkflow بيقرأ الـkeystore من السر، بيوقّع بيه APK (v1+v2+v3) و AAB، وبيطلّعهم كـartifacts على صفحة الـrun.

## 5) قاعدة البيانات (نيون)

- المشروع: `shater` (فرانكفورت)، branch `production`، database `neondb`.
- سكيما `shater_template` قالب، وكل مستخدم ليه سكيما `u_<hash>` بتتعمل أول تسجيل دخول.
- المساحة `u_main` هي «التجربة العامة» (مشتركة لكل اللي بيدخل من غير حساب) وبتتمسح تلقائيًا كل ٢٤ ساعة (أول طلب `/api` بعد ما الـ٢٤ ساعة تخلص).
- السكيما بتتطبق من `neon/user-schema.sql` (استبدل `:schema` باسم السكيما).

## 6) الإصدارات

- رقم الإصدار اللي بيطلع من الـworkflow متحكم فيه من `env` في أول الملف: `APP_VERSION_CODE` و `APP_VERSION_NAME` (دلوقتي 6 و 1.2.5).
- زوّد `APP_VERSION_CODE` كل مرة تنشر بيلد جديد، وإلا أندرويد هيرفض التحديث فوق نسخة أعلى.

## 7) ملاحظات

- جوجل بيمنع تسجيل الدخول بـOAuth جوه WebView، فزر جوجل جوه تطبيق أندرويد ممكن يترفض (`disallowed_useragent`)؛ الحل تسجيل دخول أصلي عن طريق Capacitor plugin لو الكود موجود.
