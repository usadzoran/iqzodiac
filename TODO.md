

## Clad Body API integration
- [x] Inspect the existing private 3D Body capture flow, viewer, storage bucket, tables, policies, and delete function before changing it.
- [x] Preserve the existing six private photo views and use the front view as the provider input because the official Clad photo endpoint accepts one photo plus a height in centimetres.
- [x] Add an authenticated server-only `body-model-reconstruct` Edge Function that reads `CLAD_API_KEY` from Supabase Edge Function environment variables, submits the photo to Clad, polls the returned job, validates the returned GLB, stores it privately, and persists returned measurements.
- [x] Add additive model metadata for provider state, job/reference identifiers, params, measurements, height, and safe processing error codes; do not delete or recreate existing tables or files.
- [x] Add height input, explicit Uploading/Processing/Completed/Failed states, and real measurement rendering to the existing Profile 3D Body card.
- [x] Render the six capture previews as compact, responsive cards on desktop and mobile; keep saved private photos as small thumbnails rather than full-size images.
- [x] Resize prepared views to a maximum 2000-pixel edge and compress each JPEG to at most 3 MiB before upload; enforce the same cap at the client upload boundary.
- [x] Verify the live `iqzodiac-body-private` bucket is private, accepts JPEG/GLB, has a 50 MiB per-object limit, and currently contains 0 objects; verify owner-scoped RLS and that `body-model-reconstruct` is deployed with JWT verification.
- [ ] Verify that `CLAD_API_KEY` is configured as a Supabase Edge Function Secret (set it through a secure secret-entry path if missing), then perform an authenticated reconstruction only when authorized; do not use user/test photos for a production smoke test.

## Discover Vault
- [x] Add an additive private Vault card inside the existing Discover page for images, videos, and audio recordings.
- [x] Store Vault metadata in an owner-only RLS table and files in a non-public Supabase Storage bucket scoped to the authenticated user.
- [x] Require WebAuthn platform user verification before revealing Vault media; supported devices may use Face ID, fingerprint, device PIN, or device pattern through the operating system.
- [x] Provide private upload, signed-url playback, lock, and delete controls without changing existing Discover destinations.
- [ ] Run an authenticated device test on iOS/Android to verify Face ID/device-lock prompts, upload/playback, cross-account denial, and deletion.

## Site Ads Manager
- [x] Create a separate private Ads Manager page, outside the member UI and separate from the general Admin Control Center UI.
- [x] Allow the advertising administrator to create, edit, preview, publish, draft, and delete HTML advertisements.
- [x] Preserve legacy multi-target campaigns and allow new campaigns to choose one page (or all supported pages) and one compatible placement per campaign; keep height and priority controls available as optional advanced settings.
- [x] Store ad records under RLS and restrict write access to the existing server-side admin identity.
- [x] Render published ads through sandboxed iframes so supplied HTML cannot access the IQZodiac page DOM or session.
- [x] Add protected per-ad analytics for unique daily views, clicks, and click-through rate, with event recording isolated from the ad iframe.
- [x] Keep the private Ads Studio in English and offer clear dependent Page and Placement dropdowns, defaulting to all supported content/member pages and Header; save targeting to the existing `site_ads.sections`, `site_ads.placements`, and `site_ads.placement` fields and confirm success only after a persisted row is returned.
- [x] Confirm save success only after Supabase returns the persisted ad row; preserve form contents and show an actionable error if insert/update fails or no row is returned.
- [x] Ensure published active ads are readable by anonymous visitors and render on all supported content/member pages at the selected header, main-content, or footer placement; retain Home post-feed and Reels between-video placements, refresh already-open pages, and keep drafts and out-of-window ads hidden.
- [ ] With explicit user approval, verify a real ad using the user's content; do not create or publish test data in production.


## صفحات الموقع ومحررو المحتوى
- [x] من لوحة تحكم المسؤول، يمكن تعيين محرري محتوى لمستخدمين مسجلين عبر البريد المؤكد وإيقاف/إعادة تفعيل صلاحيتهم؛ هذا الدور مستقل عن مشرفي الغرف الصوتية والبث المباشر، ولا يمنح مسؤولية كاملة.
- [x] يتيح محررو المحتوى مساحة خاصة لإضافة وتعديل الصفحات/الأقسام العامة ثنائية اللغة (العنوان والمحتوى والرابط والترتيب)، ونشرها أو إخفاءها؛ يرى الزوار المنشور فقط ويمكنهم الوصول إليه من دليل صفحات ظاهر في الموقع.
- [x] يتيح محررو المحتوى إدارة تصنيفات Marketplace للمنتجات والخدمات (إنشاء وتعديل الأسماء والترتيب والإظهار/الإخفاء)، دون حذف سجلات التصنيفات أو امتلاك صلاحيات الأعضاء والمالية وميزات VIP أو إدارة المسؤولين.
- [x] تفرض RLS والدوال الخادمية نطاق الصلاحيات؛ يُعرض محتوى الصفحات كنص آمن لا HTML غير موثوق، وتبقى أدوار مشرفي الغرف وVIP دون تغيير.
- [x] تبقى واجهة إضافة التصنيفات من نوع Product/Service متاحة لمسؤولي الموقع، وتعمل إدارتها من لوحة محتوى المحررين دون التأثير في الإعلانات المرتبطة بها.

## صلاحيات إدارة هيكل الموقع للمسؤول
- [x] يستطيع المسؤول مشاهدة صفحات الموقع العامة المنشورة والمسودات، إضافة صفحة وتعديلها ونشرها أو إخفاءها، وحذفها مع تأكيد؛ يظل حذف الصفحات محصورًا بمسؤول الموقع وليس محرر المحتوى.
- [x] يستطيع المسؤول إنشاء قوائم تذييل متعددة، وإضافة/تعديل/حذف عناصرها وإعادة تسمية القوائم وترتيبها وإظهارها/إخفاؤها؛ تظهر القوائم المفعلة وروابطها في تذييلات صفحات الموقع.
- [x] تفرض RLS صلاحيات المسؤول على عمليات القوائم والحذف، ويظل الزوار قادرين على قراءة القوائم والعناصر المنشورة فقط.

## أقسام الموقع وأنواع القوائم
- [x] يختار المسؤول نوع المحتوى (صفحة مستقلة أو قسم) وموقع ظهور القسم (الرئيسية، Discover، Marketplace، الملف الشخصي، أو دليل الصفحات) مع عنوان EN/AR ومحتوى وترتيب وحالة نشر.
- [x] تظهر الأقسام المنشورة كنص آمن في موقع العرض المحدد، وتبقى الصفحات المستقلة في دليل الصفحات العامة.
- [x] يختار المسؤول نوع القائمة ومكانها (Footer، Header، Dropdown، User menu، Side menu)، ويدير اسم القائمة وروابطها وأسماء الروابط وترتيبها وإظهارها/إخفاءها وحذفها.

## Long-form Videos
- [x] Verify the existing production `videos` and `video_categories` schemas, public-read/published and owner-upload policies, and the private `iqzodiac-video-library` bucket before connecting the frontend; do not create test video or category rows in production.
- [x] Add a separate Videos section where signed-in users can preview and publish MP4/WebM videos up to 50 MiB, with no six-minute Reels duration cap, and all site visitors can watch published videos.
- [x] Add user-entered title, description, optional admin-created category, and explicit rights confirmation to video publishing; respect the existing database and storage policy constraints.
- [x] Add a protected Videos tab to the Admin Control Center that lets the administrator create bilingual video categories and show/hide them for upload and feed filters.
- [x] Add a Videos destination to the site navigation and translate its label in English and Arabic; keep the new section separate from Reels.
- [x] Validate scripts, forms, RLS-compatible payload fields and limits, category filtering, local preview, and player code paths through local checks and read-only review; do not write production test data.


## Match discovery and real compatibility
- [ ] Reuse the existing signup, discovery-profile setup, Match, privacy adapter, Supabase tables, and like/skip/mutual-match flows; do not create another Match page or repeat site sections or the setup questionnaire unnecessarily.
- [ ] Use the saved discovery profile and answers created during account onboarding. Signup already collects date of birth; calculate/save its zodiac without asking for the same date again. Preserve interests, all 12 personality answers, zodiac, Fire/Earth/Water/Air element, questionnaire version, and completion status in `discovery_profiles` plus `discovery_answers`; use the existing user/profile key and answer conflict key, with no duplicate profiles, deletes, demo members, or loss of existing rows. Ask only for the specific missing field(s).
- [ ] On `match.html`, verify the authenticated session and read the signed-in member's current discovery profile from Supabase. If it is complete and discoverable, load real eligible candidates directly without opening the setup page or rerunning the questionnaire. If it is incomplete, explain only what is missing and link to `discovery-profile.html` to resume from saved answers.
- [ ] Repair the live-compatible `search_compatible_profiles` contract so it requires completed, discoverable, non-self candidates with sufficient real discovery data; exclude profiles already passed/liked by the viewer; calculate compatibility from actual shared interests and comparable personality answers, with zodiac and element as smaller additional factors. Do not return a fabricated baseline score. Keep the existing like, skip, and mutual-match RPC behavior.
- [ ] Candidate cards show pseudonym; age only when its privacy setting allows; actual shared interests; zodiac and personality element; a real calculated compatibility percentage; Online/Offline state; and only profile media explicitly public under the member's current photo/privacy settings. Never expose email, phone, real name, private age/location, private media paths, or private photos.
- [ ] Retain the existing Match design and phone support. Fix the malformed `\1` navigation fragment in `match.html` without duplicating navigation.
- [ ] Run local syntax/static checks and a read-only production schema/eligibility review without writing synthetic users or test records. Complete the requested end-to-end cycle only with two genuinely eligible, real accounts and avoid writes to their answers/profile or likes/skips unless explicitly approved; record any production-data blocker rather than claiming an unperformed test.

> Status (2026-11-24): the additive Supabase migration is applied and read-only checks confirm Match RPC grants/RLS with no profile/answer row-count changes. Production currently has 2 discovery profiles, 13 answer rows, and 0 completed/discoverable profiles, so the two-real-account end-to-end test remains blocked. No synthetic users, likes, skips, or profile/answer changes were written; frontend changes remain local and unpushed.


## بطاقات ملفات Your Feed والصداقة وبحث Find Your Orbit
- [x] عند الضغط على الاسم أو الصورة العامة لصاحب منشور/تعليق في Your Feed، افتح بطاقة ملف حقيقية من Supabase تعرض الاسم المستعار الذي اختاره المستخدم واسم المستخدم واهتماماته/هواياته وما يحبّه كما حُفظت في ملف الاكتشاف؛ لا تنشئ بيانات وهمية ولا تكشف الاسم القانوني أو العمر أو الموقع أو الوسائط الخاصة.
- [x] تحتوي البطاقة على Like وزر Add Friend؛ يُحفظ Like في سجل ملف منفصل عن إعجابات Match، ويُحفظ طلب الصداقة كطلب معلّق. لا يصبح الطرفان صديقين إلا بعد أن يقبل المستقبِل الطلب، مع إمكانية قبول الطلب أو رفضه من واجهة قابلة للوصول.
- [x] تعرض صفحة Profile الطلبات الواردة والأصدقاء المقبولين فعليًا من قاعدة البيانات. يظهر Online أو Offline للأصدقاء المقبولين فقط، باستخدام حضور متجدد أثناء نشاط العضو في صفحات الموقع ومهلة Offline عند غياب heartbeat؛ لا تكشف الحالة للغرباء ولا تعتبر طلبًا معلّقًا صداقة.
- [x] فرض RLS وصلاحيات RPC على الإعجاب وطلبات الصداقة وقبولها وقائمة الأصدقاء وبطاقات الملفات؛ لا يُسمح للعميل بتغيير الطرف المستقبِل/حالة القبول مباشرة، ولا تُستخدم `match_likes` أو mutual matches بديلاً عن الصداقة.
- [x] في Find Your Orbit داخل Match، يستطيع المستخدم البحث عن ملف بواسطة `@username` أو UUID دقيق. يظل البحث خاضعًا لاكتمال ملف الاكتشاف وقابليته للاكتشاف، ويستبعد الحساب الحالي ويحافظ على إعدادات الخصوصية وسلوك التخطي/الإعجاب والتوافق الحالي؛ لا تُعرض نتائج أو نسب توافق مصطنعة.
- [ ] اختبر محليًا JavaScript وSQL والتغييرات المتجاوبة؛ راجع الصلاحيات من قاعدة Supabase للقراءة فقط بعد تطبيق migration، ولا تُنشئ حسابات/طلبات/إعجابات تجريبية في قاعدة الإنتاج.

> Status (2026-11-26): Applied feed-profile/friendship and exact Match username/UUID migrations to Supabase. Read-only checks confirm SECURITY DEFINER RPCs are granted to authenticated/service_role as intended and `friendships` has RLS enabled with no direct client policies (RPC-only access). JavaScript syntax and `git diff --check` pass. Real two-account and interactive responsive-browser tests have not been run; no test users or production likes/friendships were created.


## إعادة بناء لوحة إدارة IQZodiac — وحدة المستخدمين (المرحلة الأولى)
- [x] ابدأ من صفحة الإدارة الحالية دون إنشاء لوحة ثانية، واجعلها أساسًا نظيفًا يعرض وحدة `users` فقط حاليًا، من دون المساس بتسجيل دخول الموقع العام أو ميزاته وصفحاته وبياناته.
- [ ] اعرض قائمة حسابات الموقع مع معلومات Auth الأساسية وحقول الملف الشخصي الحالية المعروفة: الاسم الأول والأخير، العمر، الهاتف، الاسم الظاهر، handle، إعدادات الخصوصية، البلد والمدينة، بلد/مدينة الميلاد، بلد/مدينة الإقامة، اللغة، تاريخ الإنشاء، وتواريخ تأكيد البريد/الهاتف وآخر دخول وحالة التعليق.
- [ ] أتح تعديل بيانات الملف، ودعوة/إضافة مستخدم عبر بريد تحقق آمن، وطلب إعادة تعيين كلمة المرور عبر البريد، وتعليق الحساب وإعادة تفعيله، وحذفه حذفًا دائمًا بعد تأكيد البريد المستهدف؛ احمِ حسابات المالك من الحذف/التعليق.
- [x] لا تعرض كلمات المرور التي استخدمها المستخدمون أو hashes أو tokens، ولا تخزنها. وضّح أن Supabase Auth لا يتيح استرجاع كلمات المرور كنص واضح، وقدّم إعادة تعيين رسمية عبر البريد بدلًا منها.
- [ ] نفّذ قراءة/تعديل/إضافة/تعليق/حذف Auth من Edge Function خادمية تتحقق من JWT ثم من دور المالك `owner` في `salon_owner_roles` في كل طلب. لا تثق بحراسة الواجهة وحدها، ولا تكشف `service_role` في JavaScript أو الاستجابات.
- [x] أعد حقولًا صريحة ومحدودة فقط من `profiles` وAuth؛ لا تستخدم `select('*')` ولا تكشف أسرارًا أو بيانات غير لازمة. اجعل الوصول للحقول الشخصية محصورًا بالمالك المخول، واستخدم استجابات `no-store`.
- [ ] سجّل أفعال الإدارة في سجل التدقيق القائم مع هوية الفاعل والوقت، ولا تختبر الكتابة أو البريد أو الحذف على حسابات/بيانات الإنتاج المشتركة.
- [x] اختبر syntax ومراجعة الكود محليًا فقط، ولا تطبق migration أو تنشر Edge Function أو تدفع إلى GitHub ضمن هذه المرحلة؛ اذكر أي خطوة نشر/تحقق حي متبقية بوضوح.

> Status (2026-11-28): Replaced the existing admin page locally with the Arabic users module and added the owner-checked `admin-users` Edge Function source plus a dedicated password-recovery page. Local JavaScript/TypeScript syntax, HTML/route JSON, browser-secret scan, HTTP static routes, and `git diff --check` pass. The Edge Function is not deployed, so account operations are not live; no invitation/reset email or production account write was performed. Existing local edits in `admin.js` and the permissions migration were inherited and not applied to Supabase.

## Reels and Videos in Admin Control Center
- [x] Add Reels and Videos tabs, private previews, publisher identity, dates, category/status and pagination.
- [x] Add owner-only uploads using existing private buckets, server-derived ownership, file/type/size and rights checks, and cleanup if row creation fails.
- [x] Add explicitly confirmed deletion with server-side storage-path lookup.
- [x] Add written in-app warnings, moderation records and correct notification routing; no real warning sent.
- [x] Reuse `video_categories`; add bilingual Reels categories and optional Reel association with restricted public reads and owner-checked writes.
- [x] Extend `admin-users` with JWT/owner checks, limited responses and no-store behavior; extend notification schema and routing additively.
- [x] Local JS/npm/TypeScript, HTML structure/duplicate-ID, browser-secret and `git diff --check` validations pass. Read-only checks confirm relevant foreign keys cascade and storage admin policies exist.
- [ ] Apply migration, deploy Edge Function and verify live operation only as a separately authorized release step. No production writes, deployment or GitHub push occurred here.


## مركز الأخبار
- [x] أضف صفحة أخبار عامة متاحة من Discover، تعرض الأخبار المنشورة من قاعدة البيانات فقط، مع بحث وتصنيف واختيار ترتيب «الأحدث» أو «الأكثر شعبية»، وتعمل بالعربية RTL وعلى الهاتف.
- [x] أضف إلى لوحة المالك تبويب أخبار يعرض المحتوى ويسمح بتحريره ونشره/إخفائه؛ يدعم الخبر النص اليدوي ومعاينة مستوردة من رابط HTTPS أو JSON API عام مع مراجعة المحتوى قبل الحفظ.
- [x] اسمح بإنشاء/تعديل أسماء التصنيفات العربية والإنجليزية وترتيبها وتفعيلها/إخفائها، وربط كل خبر بتصنيف اختياري؛ إخفاء التصنيف لا يحذف محتواه.
- [x] تحقّق وظيفة الاستيراد من HTTPS والتحويلات وتحظر مضيفات محلية/خاصة، وتفرض مهلة وحدًا للحجم وتنظف HTML إلى نص. لا تخزن مفاتيح API في قاعدة البيانات أو الواجهة؛ يدعم الاستيراد API عامًّا لا يحتاج اعتمادًا سريًا.
- [x] أضف تسجيل مشاهدة فريدة لكل حساب عبر RPC محمية وترتيب الشعبية حسب المشاهدات الفريدة ثم تاريخ النشر؛ لا تكتب سجلات أثناء عرض القائمة.
- [x] أبقِ جداول `discover_news_sources` و`discover_news_articles` ومحتواها دون تغيير، ووحّد بطاقة Today’s news في Daily مع أخبار وتصنيفات `news_articles` و`news_categories` التي يديرها تبويب الأخبار.
- [x] تحقّق كتابات الإدارة داخل Edge Function من JWT ودور `owner`؛ تتيح RLS للزوار قراءة الأخبار المنشورة والتصنيفات النشطة فقط، وتبقى سجلات المشاهدة وRPC محصورة بالمستخدمين المسجلين.
- [x] شغّل الفحوص المحلية، ثم طبّق ترحيل الأخبار الأساسي وقراءة الزوار وانشر الوظيفة إلى Supabase. ارفع التغييرات إلى GitHub بعد المراجعة، وادمج طلب التغيير رقم 10 إلى `main` بعد نجاح الفحوص.

> حالة مركز الأخبار (2026-11-30): طُبّق الترحيلان على مشروع Supabase Zodiaque، ونُشرت `admin-news` مع تحقق JWT. تحققت قراءة `anon` وسياسات RLS، ولم تُنشأ أي مقالات أو تصنيفات إنتاجية للاختبار. اجتاز `npm run check` وفحص وظيفة TypeScript وHTML والتبويبات و`git diff --check`. ترتيب الشعبية يعرض الأعلى مشاهدة ضمن أفضل 100 نتيجة مطابقة، وتُسجّل المشاهدات الفريدة للحسابات المسجلة فقط.


## IQZodiac Visual Website Builder
- [x] أضف Visual Website Builder داخل `iqz-control-7f3a91c2.html` الحالية فقط، دون إنشاء لوحة Admin ثانية أو رابط عام للمحرر، ودون حذف أو استبدال HTML/CSS/JavaScript أو كسر المصادقة والأقسام والقوائم وFooter وMatch وDiscover والرسائل والملفات الشخصية وMarketplace والغرف والبث.
- [x] اكتشف الصفحات الموجودة فعليًا من ملفات HTML وخريطة `routeFiles` الحالية، واعرض الاسم والرابط والنوع وحالة الإعدادات وتاريخ آخر تعديل؛ لا تخترع صفحات أو تغيّر الروابط، واسمح بفتح الصفحة في المحرر وفق الصلاحية.
- [x] وفّر مكتبة عناصر مصنفة Basic/Layout/Advanced داخل الوحدة الحالية: Section, Container, Row, Column, Grid, Divider, Spacer؛ وContent: Heading, Text, Image, Video, Button, Icon, Link, Badge, Card, Banner, Carousel؛ وWebsite Components: Navigation Menu, Footer, Header, Announcement Bar, Advertisement Block, Profile Card, Product Card, Custom Content Block.
- [~] اسمح بإضافة العناصر إلى قائمة العناصر مع السحب وإعادة الترتيب والتكرار والنسخ/اللصق والتراجع/الإعادة؛ ما يزال nesting/canvas handles والحذف المحمي المتقدم قيد التنفيذ، تحريكها لأعلى/أسفل، إعادة ترتيب الأقسام، نقلها بين الحاويات المتوافقة، تكرارها، إخفائها، حذف العناصر الجديدة فقط، والتراجع/الإعادة؛ استخدم fallback بأزرار واضحة للهاتف، واحمِ المكونات الديناميكية من الحذف أو فقدان Event Handlers.
- [~] اسمح بتحرير الخصائص المرئية الأساسية والـ responsive overrides؛ ما تزال Effects وFlex/Grid المتقدمة غير مكتملة: النص والخط والحجم والوزن والتباعد والمحاذاة والألوان والخلفية والتدرج والحدود والأبعاد والمسافات وFlex/Grid والمظهر والظلال والشفافية والانتقالات والصور وalt/object-fit وأزرار النص والرابط والألوان والحجم؛ لا تسمح بتعديل منطق التطبيق الداخلي أو مفاتيح Supabase أو الدفع أو المصادقة.
- [x] وفّر أوضاع معاينة Desktop وTablet وMobile مع fallback أصلي وTablet وMobile، مع تحديث فوري في canvas دون نشر تلقائي، وحافظ على التصميم الأصلي كـ fallback إذا فشل Supabase أو فشل التحقق.
- [~] أضف CSS Editor محدودًا مع validation وpreview وSave Draft؛ ما تزال scopes وline numbers/search/reset المتقدمة غير مكتملة يحافظ على ملفات CSS الأصلية ويدعم Global/Page/Component scope وDesktop/Tablet/Mobile وhover/animation، مع line numbers/search/formatting/error detection/validation وSave Draft/Preview/Publish/Reset/Enable/Disable؛ ارفض القواعد غير الآمنة أو غير المحدودة النطاق.
- [x] أضف JavaScript Editor مع validation وsandboxed iframe وemergency disable دون تنفيذ عام مع validation/error reporting وdraft/preview/publish/enable-disable/page selection/version history، لكن شغّل الكود في sandboxed iframe فقط مع CSP وصلاحيات محدودة؛ لا تستخدم `eval()` أو `new Function()` أو script injection في الموقع الرئيسي، ولا تسمح بالوصول إلى tokens أو Supabase أو بيانات المستخدم أو storage أو APIs غير المصرح بها، ويظل التنفيذ معطلًا افتراضيًا مع emergency disable.
- [x] أضف جداول additive للمستندات والإصدارات والصلاحيات مع revisions وsnapshot والإصدارات والصلاحيات فقط بعد فحص schema؛ افصل `draft_config` عن `published_config`، وسجّل المسؤول والتوقيت والـ revisions، وارفض الكتابة فوق تعديل متزامن، ولا تحذف التاريخ السابق.
- [x] طبّق RLS صارمًا ودوالًا server-side للمسودات والنشر والاستعادة والصلاحيات ودوالًا متحققة server-side: الزوار يقرأون المنشور فقط، والمشرف/الموظف المفوض صراحة يقرأ المسودات ويعدل وينشر ويستعيد؛ لا يستطيع المستخدم العادي منح نفسه الصلاحية أو الوصول إلى unpublished scripts.
- [x] اجعل Publish يتحقق من الإعداد وCSS/JavaScript وينشئ snapshot قبل النشر من configuration وCSS وJavaScript، ويتحقق من الصلاحية، وينشئ snapshot قبل النشر، ويسجل من نشر ومتى، ويجعل الإعداد الفعلي قابلًا للقراءة بكفاءة دون إعادة كتابة الملفات الأصلية.
- [x] أضف Version History مع Compare وRestore وRollback وتعطيل طارئ للسكريبت يعرض رقم النسخة والمسؤول والتاريخ والوصف مع Preview وCompare وRestore وRollback؛ أنشئ snapshot قبل الاستعادة ولا تحذف السجلات، ووفر تعطيلًا طارئًا لتصميم/سكريبت منشور معيب.
- [x] حمّل كود المحرر داخل لوحة الإدارة فقط، مع runtime منشور خفيف وfallback داخل لوحة الإدارة فقط، ولا تحمّل مكتباته للزوار؛ طبّق طبقة runtime خفيفة على الصفحات المنشورة فقط، مع cache/fallback وعدم التأثير الكبير على الهاتف أو الأداء.
- [ ] نفّذ الفحوص الفعلية قبل إعلان الاكتمال: دخول المشرف، منع المستخدم غير المصرح، اكتشاف الصفحات، إضافة وترتيب العناصر، تعديل النصوص والصور والأزرار والألوان والأبعاد، معاينة CSS، عزل JavaScript، بقاء المسودة غير منشورة، نشر يغيّر الموقع العام، استمرار التخطيط على الهاتف والكمبيوتر، استعادة نسخة، fallback عند فشل الطلب، وعدم كسر Auth/Match/Discover/messages/profile/live وبقاء التنقل المباشر بعد refresh.

> حالة Visual Builder (2026-12-03): النسخة الأساسية والمigrations مطبقة ومرفوعة سابقًا في `86d3f98`. التوسعة الحالية محلية وتشمل مكتبة العناصر، Inspector، responsive overrides، toolbar، drag/reorder، autosave، page status، وruntime آمن. لم تُنفذ بعد صفحات مخصصة/templates/reusable components أو اختبار publish/restore تفاعلي بحساب حقيقي؛ لذلك تبقى شروط القبول النهائية غير مكتملة.
