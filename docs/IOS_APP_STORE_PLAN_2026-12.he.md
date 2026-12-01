# Formangle ב־App Store — תוכנית ביצוע (דצמבר 2026)

> מסמך לאישור. **שום קוד לא ישתנה לפני אישור.** אחרי האישור: עבודה בשלבים, commit לכל שלב, בדיקות בכל שלב.
> מחליף את סדר העבודה ב־`docs/IOS_APP_STORE_PLAN.md` (נובמבר) ומעדכן אותו לפי מה שנבדק היום.
> תאריך בדיקה: 2026-12-01. בסיס הקוד: `origin/main` = `4c78de4`.

---

## 1. השורה התחתונה

- **הגישה:** מעטפת native עם **Capacitor 8** סביב אותו build של האפליקציה (`/live/app`). ה־UI נארז **בתוך** האפליקציה (בלי `server.url`), ורק Supabase נגיש ברשת. זו אותה דרך ש־RAVO כבר הוכיחה: build חתום שהועלה ל־App Store Connect בהצלחה. RAVO עוד לא עבר ביקורת של Apple, ולכן הנתיב הוכח עד העלאה ולא עד אישור.
- **לא צריך Mac.** הבנייה רצה ב־GitHub Actions על מכונת macOS. הריפו ציבורי, ולכן הדקות חינם.
- **מה מבדיל אותנו מ"אתר עטוף" (הנחיה 4.2):** התראות push native לצוות על הזמנה או בקשה חדשה, רטט (haptics), גיליון השיתוף של iOS לקישורים ול־QR, קבצים שנשמרים ומשותפים כמו באפליקציה, והחוויה שכבר קיימת ב־main: NavBar, bottom sheets ו־pull to refresh.
- **עלות:** 0 ₪ נוספים אם משתמשים בחשבון ה־Developer של RAVO. 99 USD לשנה אם צריך חשבון חדש (ראו החלטה 3).
- **לוח זמנים:** בערך **שבועיים וחצי עד שלושה שבועות קלנדריים** עד הגשה, בתנאי שהחשבון הקיים משמש. כולל סבב דחייה אחד אפשרי.

---

## 2. מה נבדק — מקורות רשמיים (2026-12-01)

| נושא | מה Apple דורשת היום | מה זה אומר אצלנו |
| --- | --- | --- |
| **4.2 Minimum Functionality** | האפליקציה צריכה "features, content, and UI that elevate it beyond a repackaged website". לפי 4.2.2 היא לא יכולה להיות בעיקר web clippings או אוסף קישורים. | הסיכון העיקרי שלנו. הטיפול בו בסעיף 6. |
| **2.1 App Completeness** | אם יש התחברות, חייבים לתת חשבון דמו פעיל ו־backend פעיל. | חשבון סוקר בעסק דמו ייעודי. **לא** Impact Networks ולא Zigel. |
| **3.1.1 / 3.1.3** | אסור למכור תוכן או פיצ'רים דיגיטליים בלי IAP, ואסור להפנות לרכישה מחוץ לאפליקציה (מחוץ לחנות ארה"ב). לפי 3.1.3(c) מותר להציג תוכן שנרכש מראש, באפליקציה שנמכרת ישירות לארגונים. | אין רכישה באפליקציה. העסקים חותמים מולנו מחוץ לאפליקציה. **צריך להסתיר בבנייה ה־native** את `/pricing`, `/demo`, `/tour`, `/themes`, `/operator` ואת קישורי המכירה. |
| **4.8 Login Services** | Sign in with Apple, או חלופה שקולה, נדרש רק אם יש התחברות דרך צד שלישי (Google או Facebook) לחשבון הראשי. אפליקציה שמשתמשת רק במערכת החשבונות של החברה עצמה פטורה. | **לא נדרש.** ב־main יש רק `signInWithPassword` (אימייל וסיסמה), בלי OAuth. |
| **5.1.1(v) מחיקת חשבון** | צריך להיות אפשר להתחיל את המחיקה מתוך האפליקציה, ולמחוק את החשבון ואת המידע האישי, לא רק להשבית. מותר שלב אישור. אסור שהמחיקה תעבור רק דרך שירות לקוחות. | **כבר קיים ב־main:** `AccountCard` → `account-deletion` (מוגן בהקלדת "מחיקה"). חסר רק שה־Edge Function יקבל את ה־origin של האפליקציה. |
| **5.1.1 פרטיות** | צריך קישור למדיניות פרטיות גם ב־App Store Connect וגם בתוך האפליקציה. | `/live/privacy` קיים. צריך לבדוק שהוא מכסה שמירת מידע, מחיקה והתראות push, ולקשר אליו מההגדרות באפליקציה. |
| **Privacy Nutrition Labels** | חובה לכל אפליקציה ולכל עדכון. צריך להצהיר על כל מידע שנשלח מהמכשיר ונשמר: Contact Info, User ID, User Content. אין tracking אם אין SDK של פרסום או אנליטיקה. | אני מכין את התשובות, ואתה ממלא ב־App Store Connect (סעיף 8). |
| **Privacy manifest** | `PrivacyInfo.xcprivacy` עם סיבות ל־required-reason APIs, נאכף בהעלאה. | נכלל בשלב 1. אם נשתמש ב־`@capacitor/preferences`, הוא נשען על UserDefaults ולכן צריך לציין סיבה. |
| **SDK מינימלי** | מאז 28.4.2026 חובה Xcode 26 או iOS 26 SDK ומעלה. | ב־GitHub Actions ‏`macos-latest` יש Xcode 26, ו־RAVO העלה איתו ב־1.9.2026. בשלב 1 נדפיס את `xcodebuild -version` ונוודא. |
| **Capacitor** | הגרסה העדכנית היא Capacitor 9.0.0, שדורשת **Xcode 27** ו־iOS 16+. Capacitor 8 עובד עם Xcode 26. | **ממליץ על Capacitor 8**: מוכח ב־RAVO ועובד על ה־runner. שדרוג ל־9 כשיהיה Xcode 27 מוכח ב־runner. |
| **צילומי מסך** | ל־iPhone חובה סט 6.1" (‏1206×2622 או 1179×2556), ו־6.9" אופציונלי. iPad נדרש רק אם האפליקציה רצה על iPad. | גרסה 1 ל־iPhone בלבד. 3–6 צילומים. |
| **דירוג גיל** | שיטה חדשה: 4+, 9+, 13+, 16+, 18+. ממלאים שאלון ב־App Store Connect. | כלי עבודה לעסקים, צפוי 4+. |
| **EU DSA (trader)** | מוכרים שמוגדרים trader חייבים לפרסם כתובת, טלפון ואימייל באיחוד האירופי. מי שלא מפיץ באיחוד לא פועל כ־trader שם, אבל עדיין צריך להצהיר על הסטטוס. | **ממליץ על הפצה בישראל בלבד** ועל הצהרת "לא trader באיחוד". כך לא מתפרסמים כתובת וטלפון (שמירה על אנונימיות). |
| **חשבון Developer** | ‏99 USD לשנה. בחשבון **Individual**, **השם המשפטי שלך מוצג כמוכר** ב־App Store. בחשבון Organization מוצג שם הישות המשפטית, ונדרש D-U-N-S. | **החלטה פתוחה מספר 3**: נוגעת ישירות לכלל האנונימיות. |

מקורות: developer.apple.com/app-store/review/guidelines, /support/offering-account-deletion-in-your-app, /news/upcoming-requirements, /programs/enroll, /app-store/app-privacy-details, /help/app-store-connect (screenshot specifications, age ratings, DSA); capacitorjs.com/docs (v9) ו־npm.

---

## 3. מה כבר קיים בריפו (נבדק ב־`origin/main`)

| קיים | איפה | הערה ל־native |
| --- | --- | --- |
| Manifest של PWA (`id: ./app`, ‏`display: standalone`, ‏RTL) | `public/manifest.webmanifest` | לא בשימוש ב־native. האייקונים משמשים מקור לאייקון האפליקציה |
| מסכי פתיחה ל־iPhone (light ו־dark) ו־`viewport-fit=cover` | `index.html`, `public/splash/`, `scripts/make-ios-assets.mjs` | הסקריפט ירחיב לאייקון 1024 ול־splash של Capacitor |
| iOS premium UX: ‏NavBar, push/pop, bottom sheets, action sheet, pull to refresh (רק כשמותקן), מקלדת "הבא", SF font | merged ב־`72b5c29` | מתאים ל־native כמו שהוא. pull to refresh צריך לזהות גם את ה־native shell |
| מחיקת חשבון | `src/pages/app/AccountCard.tsx`, `supabase/functions/account-deletion` | origin יחיד (`FORMANGLE_APP_ORIGIN`). צריך גם את `capacitor://localhost` |
| שיתוף | `SharePanel.tsx` משתמש ב־`navigator.share` | יוחלף ב־`@capacitor/share` ב־native |
| התחברות באימייל וסיסמה בלבד | `AuthProvider.tsx` | אין צורך ב־Sign in with Apple |
| Web Push לאורחים (תזכורות) | `public/push-sw.js`, `PushReminder.tsx` | **לא נוגעים.** נשאר מאחורי `REMINDERS_LIVE`, ורק באתר |
| אין מחירים בתוך `/app` | `Packages` מופיע רק ב־`Landing` וב־`Pricing` | הנתיבים עדיין קיימים ב־build. ב־native הם יופנו ל־`/app` |

### בעיות שיפילו את האפליקציה ב־native אם לא נטפל בהן (מצאתי בקוד)

1. **קישורים לשיתוף:** `publicBaseUrl()` בנוי מ־`window.location.origin`, וב־native זה `capacitor://localhost`. קישורי הזמנה, QR, קישורי טפסים והזמנות לצוות ייצאו שבורים. הפתרון: `VITE_PUBLIC_APP_URL=https://formangle.rockstackds.com/live`.
2. **הורדת קבצים לא עובדת ב־WKWebView** (`<a download>` ו־`createObjectURL`): ייצוא CSV בדוחות (`ReportsPage.tsx`), הורדת QR ב־SVG (`VenueOverview.tsx`), ייצוא הגדרות (`Settings.tsx`), נתוני אורח (`GuestPrivacy.tsx`) וקובץ יומן ‎.ics (`calendar.ts`). כפתור שלא עושה כלום הוא סיבת דחייה לפי 2.1. הפתרון: שכבה אחת `saveFile()`. באתר היא מורידה כמו היום. ב־native היא כותבת קובץ ופותחת גיליון שיתוף, ומשם אפשר לשמור, לשלוח או להדפיס.
3. **`window.print()` ו־`window.open('', '_blank')`** (הדפסת דוח ופוסטר QR) לא עובדים ב־WKWebView. ב־native נעבור דרך אותו גיליון שיתוף, שיש בו גם "הדפסה".
4. **Edge Functions** בודקים origin יחיד, ולכן מחיקת חשבון מתוך האפליקציה תחזיר 403. הפתרון: רשימת origins מותרים בצד השרת. **פריסה לפרודקשן רק באישור נפרד.**
5. **העלאת תמונה** (`ImagePicker`, `MenuImages`) פותחת ב־iOS גם מצלמה. בלי `NSCameraUsageDescription` ו־`NSPhotoLibraryUsageDescription` ב־Info.plist האפליקציה קורסת.
6. **Realtime במסך המשמרת** מושהה כשהאפליקציה ברקע. נוסיף רענון אוטומטי כשהיא חוזרת לקדמה (`appStateChange`).

---

## 4. החלטות שמחכות לך (לפני שמתחילים)

| # | החלטה | ההמלצה שלי | למה |
| --- | --- | --- | --- |
| 1 | **Bundle ID** | `com.rockstackds.formangle` | קבוע לתמיד מרגע שנוצרת רשומה ב־App Store Connect |
| 2 | **שם האפליקציה בחנות** | שם: `Formangle`. כותרת משנה (עד 30 תווים): "הזמנות, שולחנות ובקשות לעסק" | האפליקציה כוללת את כל ה־`/app`, לא רק את Tables. Tables מקבל את החשיפה בכותרת המשנה ובצילומים. אם תעדיף `Formangle Tables`, זה אפשרי |
| 3 | **חשבון Apple Developer: אנונימיות** | לבדוק אם הצוות של RAVO רשום כ־**Individual** או כ־**Organization** (ב־developer.apple.com → Membership details) | ב־Individual **השם המשפטי שלך יוצג כמוכר** של Formangle, בניגוד לכלל האנונימיות. האפשרויות: (א) Organization קיים, ואז אין בעיה ואין עלות. (ב) רישום Organization חדש: צריך ישות משפטית ו־D-U-N-S (חינם), 99 USD לשנה, ובערך 1–3 שבועות המתנה. (ג) לקבל שהשם יוצג. **אני לא ממליץ על (ג) בלי החלטה מפורשת שלך** |
| 4 | **התראות push לבעלי חשבון שהתקינו את האפליקציה** | ✅ **הוחלט (1.12): חובה בגרסה 1** | ההגנה הכי חזקה מול 4.2, וערך אמיתי גם כשהאפליקציה סגורה. דורש מפתח APNs (אתה יוצר אותו), migration ו־Edge Function. מוסיף בערך 2–3 ימים. הפירוט בסעיף 5.2 |
| 5 | **הפצה** | ישראל בלבד, חינם, iPhone בלבד | בלי חשיפת פרטי trader באיחוד. iPad בגרסה מאוחרת יותר |
| 6 | **גרסת Capacitor** | 8.x | מוכח ב־RAVO ועובד עם Xcode 26. גרסה 9 דורשת Xcode 27 |
| 7 | **חשבון הסוקר** | עסק דמו חדש ("מסעדת דוגמה") על פרודקשן, **שאתה יוצר** דרך קונסולת ה־operator, עם משמרת והזמנות לדוגמה | Apple בודקת מול השרת האמיתי. אסור לגעת בלקוחות אמיתיים, ואני לא יוצר נתונים בפרודקשן |

---

## 5. הגישה הטכנית

### 5.1 מעטפת native: Capacitor 8 (נבחר)

- `webDir` מצביע על build נפרד של **האפליקציה בלבד**: `VITE_BASE=/`, ‏`VITE_FORMANGLE_MODE=production`, ‏`VITE_NATIVE=1`, ‏`VITE_PUBLIC_APP_URL=https://formangle.rockstackds.com/live`. אותו קוד ואותם מפתחות ציבוריים כמו ב־`build:cloudflare`.
- **בלי `server.url`**, כלומר ה־UI ארוז באפליקציה. שני יתרונות: Apple לא רואה בה אתר מרוחק, ו־deploy שבור באתר לא שובר אפליקציות מותקנות.
- `iosScheme` נשאר ברירת המחדל (`capacitor`), ולכן ה־origin הוא `capacitor://localhost`. לפי התיעוד של Capacitor 9 אי אפשר להגדיר `https`.
- הגדרות שנלמדו מ־RAVO: `contentInset: 'never'` (ה־CSS כבר משלם את ה־safe area), `Keyboard.resize: 'none'` (ה־sheets מודדים לפי visualViewport), שמירת `App.xcscheme` משותף, `ITSAppUsesNonExemptEncryption=false`, ויעד מינימלי iOS 15. נבדוק מול דרישת Capacitor 8.
- **Plugins:** `@capacitor/app` ‏(resume, כפתור back), `haptics`, `share`, `filesystem` (שמירת קבצים לשיתוף), `status-bar`, `splash-screen`, `keyboard`, `push-notifications`, `preferences` (שמירת ה־session ב־UserDefaults ולא ב־localStorage של ה־WebView, כדי שהתחברות לא "תיעלם").
- **ניתוב:** `BrowserRouter`. בשלב 1 נבדוק שרענון בתוך האפליקציה ופתיחה מחדש חוזרים ל־`/app` ולא למסך ריק. אם לא, נעבור ל־`appStartPath`.
- **Universal Links** (פתיחת `https://.../live/app/...` ישר באפליקציה): **לא בגרסה 1.** דורשים קובץ AASA באתר ו־entitlement, ודפי האורחים `/live/t/*` חייבים להישאר בדפדפן. אפשר בגרסה 1.1.

### 5.2 התראות push (חובה בגרסה 1)

**מי מקבל:** כל משתמש עם חשבון שהתקין את האפליקציה ואישר התראות. ההתראות מגיעות לכל מכשיר שלו ולכל עסק שהוא חבר בו. בעל עסק וגם איש צוות מקבלים לפי ההרשאה שלהם. אורחים לא מקבלים: התזכורות שלהם נשארות Web Push באתר, מאחורי `REMINDERS_LIVE`.

**אילו אירועים (ברירת מחדל: הכול פועל, וכל משתמש יכול לכבות כל סוג בהגדרות):**

| אירוע | דוגמת טקסט (עברית, בלי פרטים רגישים במסך הנעילה) | פתיחה בלחיצה |
| --- | --- | --- |
| הזמנת שולחן חדשה | "הזמנה חדשה · שישי 20:30 · 4 סועדים" | ההזמנה במסך המשמרת |
| ביטול או שינוי הזמנה על ידי האורח | "הזמנה בוטלה · שישי 20:30" | ההזמנה |
| הצטרפות לרשימת המתנה | "רשימת המתנה · 2 סועדים" | רשימת ההמתנה |
| בקשה חדשה מטופס | "בקשה חדשה · <שם התהליך>" | הבקשה |

**איך זה בנוי:**
- טבלת `device_tokens` עם RLS: משתמש רואה ומוחק רק את הטוקנים שלו. רישום וביטול עוברים דרך RPC מסוג SECURITY DEFINER.
- העדפות התראה לכל משתמש ולכל סוג אירוע.
- טריגר על הזמנה, ביטול, רשימת המתנה ובקשה מכניס שורה לתור. אם הטריגר נכשל, ההזמנה עדיין נשמרת.
- Edge Function אחת שולחת מהתור ל־APNs עם JWT שנחתם במפתח ה־`.p8` (סוד ב־Supabase, לא בקוד). טוקן שמוחזר כלא תקף נמחק אוטומטית.
- ביציאה מהחשבון ובמחיקת חשבון הטוקנים של המכשיר נמחקים.
- בקשת ההרשאה מופיעה ב־iOS אחרי ההתחברות הראשונה, עם מסך הסבר קצר, ולא מיד בפתיחה. אם המשתמש סירב, בהגדרות יש קישור להגדרות iOS.
- בלי שירות צד שלישי (לא Firebase ולא OneSignal): APNs ישירות, בחינם, ובלי SDK נוסף שצריך privacy manifest.

**בדיקות:** pgTAP ל־RLS, ל־RPC ולטריגרים. vitest לבניית ה־JWT, לגוף ההתראה ולטיפול בטוקן לא תקף. e2e מקומי עם שליחה מדומה. הבדיקה האמיתית על iPhone נעשית ב־TestFlight (סביבת APNs production).

### 5.3 חלופות שנבדקו ונדחו

| חלופה | למה לא |
| --- | --- |
| PWA בלבד (מה שיש היום) | לא נכנס ל־App Store. זה מה שיש עכשיו, והמטרה היא חנות |
| Capacitor עם `server.url` לאתר החי | Apple רואה בזה אתר עטוף (4.2), ו־deploy שבור שובר את האפליקציה |
| React Native או Expo, כתיבה מחדש | שבועות רבים של עבודה ושתי אפליקציות לתחזק. אין הצדקה |
| Capacitor 9 | דורש Xcode 27, שעוד לא הוכח על ה־runner שלנו |
| EAS או Xcode Cloud | ‏EAS לא בונה פרויקט Capacitor, ו־Xcode Cloud דורש Mac לחיבור הראשוני (לקח מ־RAVO) |

### 5.4 בנייה בלי Mac

- Workflow חדש: `.github/workflows/ios-build.yml`, שמבוסס על RAVO. רץ על `macos-latest` עם תקרה של 45 דקות, בשני מצבים:
  - `compile-check`: בנייה לא חתומה. לא צריך חשבון Apple, ומוכיח שהפרויקט מתקמפל על חומרה של Apple.
  - `archive`: ‏IPA חתום, אימות (חתימה, entitlements, כתובת Supabase של פרודקשן בתוך ה־bundle, בלי סודות, בלי localhost), והעלאה ל־TestFlight עם `altool` ומפתח API של App Store Connect.
- **אבטחת הסודות בריפו ציבורי:** הסודות נשמרים ב־**GitHub Environment** בשם `ios-release`, עם אישור ידני שלך לכל ריצת `archive`. אין `pull_request` trigger. ה־workflow רץ רק ידנית.
- **מגבלה של GitHub:** אפשר להפעיל `workflow_dispatch` רק כשקובץ ה־workflow נמצא ב־`main`. לכן:
  - `compile-check` ירוץ על push לענף ה־iOS (מוגבל לנתיבים `ios/**` ו־`capacitor.config.ts`, בלי סודות).
  - כדי להריץ `archive`, ה־workflow צריך להגיע ל־`main`. זה ייקרה רק ב־merge **שאתה מאשר**. כל השינויים ב־web יהיו מוגנים ב־`isNative()`, כך שהאתר לא משתנה.
- סקריפט שמירה `npm run check:ios` (מבוסס על RAVO): בודק bundle id, ‏scheme משותף, privacy manifest, מחרוזות Info.plist, שאין `server.url` ושאין localhost. ירוץ ב־CI.

---

## 6. סיכוני דחייה ואיך מטפלים בהם

| סיכון | הנחיה | הסבירות בלי טיפול | הטיפול |
| --- | --- | --- | --- |
| "זה רק אתר" | 4.2 | **גבוהה** | ‏UI ארוז בפנים. push לבעלי חשבון (חובה, סעיף 5.2), haptics, גיליון שיתוף, שמירת קבצים native, רענון כשחוזרים לאפליקציה, NavBar ו־sheets קיימים, בלי שום סרגל דפדפן. ב־Review Notes: הסבר קצר מה עושים באפליקציה ביום עבודה (משמרת, הזמנות, הודעה על הזמנה חדשה) |
| הסוקר לא מצליח להיכנס או רואה מסך ריק | 2.1 | בינונית | חשבון סוקר בעסק דמו עם משמרת פעילה והזמנות. סיסמה ב־Review Notes (אתה מקליד). בדיקה שלי של החשבון לפני הגשה (קריאה בלבד) |
| כפתור שלא עובד (הורדה או הדפסה) | 2.1 | **גבוהה** כרגע | שכבת `saveFile` וגיליון שיתוף (סעיף 3, בעיות 2–3). מעבר אוטומטי על כל הכפתורים בבדיקות |
| הפניה לרכישה או מחירים | 3.1.1 | בינונית | נתיבי השיווק מופנים ל־`/app` ב־native, וקישורי מכירה מוסתרים. בדיקת `check:ios` שמחפשת ב־bundle מחרוזות של מחירים |
| "איך נרשמים?" (אין הרשמה באפליקציה) | 3.1.3(c), 2.1 | נמוכה–בינונית | ב־Review Notes: החשבונות נפתחים לעסקים על ידי RockStack, ואין רכישה באפליקציה. במסך ההתחברות: שורה "החשבון נפתח על ידי העסק שלך" |
| מחיקת חשבון לא עובדת מהאפליקציה | 5.1.1(v) | **ודאית** בלי תיקון | origin allow-list. בדיקת e2e מול stack מקומי. פריסה לפרודקשן באישור |
| מדיניות פרטיות חסרה או לא מעודכנת | 5.1.1 | נמוכה | קישור מההגדרות. עדכון הטקסט ב־`/privacy` (push, מחיקה, שמירת מידע). **אישור שלך על הנוסח** |
| קריסה בהעלאת תמונה | 2.1 | ודאית בלי תיקון | מחרוזות שימוש במצלמה ובתמונות ב־Info.plist |
| ‏Labels לא תואמים | 5.1.2 | נמוכה | אני מכין טבלת תשובות מדויקת לפי מה שהקוד שולח (סעיף 8) |
| הסוקר בודק על iPad | 2.1 | נמוכה | iPhone בלבד. ב־iPad זה רץ במצב תאימות, ונבדוק בדפדפן headless בגודל iPad |
| צילומי מסך מטעים | 2.3 | נמוכה | צילומים של האפליקציה עצמה עם נתוני דמו, בלי טקסט שיווקי מוגזם |

**אם תגיע דחייה:** Apple מציינת את ההנחיה. אני מכין תשובה ב־Resolution Center ותיקון ממוקד. אתה שולח. בחשבון: סבב אחד של 3–5 ימים.

---

## 7. ענף ו־worktree

- ענף: `feat/ios-app-store` מ־`origin/main` (`4c78de4`).
- Worktree נפרד: `C:\Users\lielbs\CODEX PROJECTS\FORMZELO-ios-app-store`, באותו דפוס כמו `FORMZELO-tables-reports`. ה־checkout הראשי (`production-v1`) לא מתלכלך.
- commit לכל שלב, עם `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **בלי push בלי אישור.** את ה־push הראשון של הענף נצטרך כדי להריץ את `compile-check` בשלב 1, ואבקש עליו אישור.
- `marketing/` לא נכנס ל־commit. `ios/` נכנס, למעט `ios/App/Pods`, ‏build ו־`public` שנוצרים.

---

## 8. שלבי הביצוע

| שלב | מה | בדיקות | מי |
| --- | --- | --- | --- |
| **0** | אישור התוכנית והחלטות 1–7 | — | אתה |
| **1. שלד native** | ‏Capacitor 8, ‏`capacitor.config.ts`, build ל־native (`build:native`), פרויקט `ios/`, אייקון 1024, splash (light ו־dark), `PrivacyInfo.xcprivacy`, Info.plist (מצלמה, תמונות, הצפנה), scheme משותף, workflow ‏`compile-check`, `check:ios` | ‏typecheck, lint, vitest, `check:ios`, ריצת `compile-check` ירוקה | אני (push לענף באישור) |
| **2. native-safe** | `isNative()`, ‏`VITE_PUBLIC_APP_URL` לכל קישור משותף, הפניית נתיבי שיווק ו־operator, שכבת `saveFile` וגיליון שיתוף (CSV, QR, ‎.ics, JSON, הדפסה), haptics בלחיצות ובדוק, status bar לפי light/dark, רענון ב־resume, session ב־Preferences, שורת "החשבון נפתח על ידי העסק" | ‏vitest לכל פונקציה חדשה. ‏e2e (Playwright) עם `VITE_NATIVE=1` מדומה: אין קישור `capacitor://`, אין נתיב שיווקי. צילומי light ו־dark עם `e2e/mock/dark-contrast.mjs` | אני |
| **3. שרת** | origin allow-list ב־4 ה־Edge Functions (`FORMANGLE_APP_ORIGINS`), עם בדיקות יחידה | vitest. פונקציות מקומיות | אני. **פריסה לפרודקשן באישור נפרד** |
| **4. Push לבעלי חשבון** (חובה, סעיף 5.2) | טבלת `device_tokens` עם RLS, העדפות לפי סוג אירוע, RPC לרישום וביטול, תור וטריגרים (הזמנה, ביטול, רשימת המתנה, בקשה), Edge Function ששולחת ל־APNs (JWT מ־`.p8`), מסך הסבר והרשאה, מסך "התראות" בהגדרות, ניתוב בלחיצה | ‏pgTAP ל־RLS ול־RPC, vitest לבניית ה־JWT והבקשה, e2e מקומי. **migration לפרודקשן באישור נפרד** | אני ואתה (מפתח APNs) |
| **5. Apple (במקביל משלב 1)** | ראו סעיף 9 | — | אתה |
| **6. TestFlight** | ריצת `archive`, אימות ה־IPA, העלאה, ובדיקה על iPhone אמיתי לפי רשימה שאכין (על בסיס הרשימה של RAVO: התקנה, התחברות, משמרת, הזמנה, שיתוף, ייצוא, push, מחיקת חשבון בחשבון בדיקה, RTL, dark mode, מקלדת, safe areas) | הרשימה מסומנת | אני (workflow) ואתה (iPhone) |
| **7. חנות** | טקסטים בעברית (שם, כותרת משנה, תיאור, מילות מפתח, Review Notes), טבלת Privacy Labels, תשובות לשאלון הגיל, 3–6 צילומים בגודל 1206×2622 מהאפליקציה עם נתוני הדמו | אתה מאשר כל טקסט וצילום | אני מכין ואתה ממלא |
| **8. הגשה** | Submit for Review | — | **אתה** |

### טבלת Privacy Labels (טיוטה, תאומת מול הקוד בשלב 7)

| סוג מידע | נאסף? | מקושר למשתמש | Tracking | שימוש |
| --- | --- | --- | --- | --- |
| Contact Info: Name, Email | כן (חשבון הצוות) | כן | לא | App Functionality |
| Contact Info: Name, Phone, Email של אורחים שהעסק מזין | כן | כן | לא | App Functionality |
| Identifiers: User ID | כן | כן | לא | App Functionality |
| User Content: Other (הערות, בקשות, תמונות תפריט) | כן | כן | לא | App Functionality |
| Identifiers: Device ID (טוקן push) | כן | כן | לא | App Functionality |
| Diagnostics, Usage Data, Location, Financial | לא | — | — | — |

---

## 9. מה אתה צריך לעשות בעצמך

אני לא מקליד סיסמאות, לא יוצר חשבונות ולא לוחץ על שום דבר ב־Apple. אני מכין לכל פעולה הוראות מדויקות צעד אחר צעד.

| # | פעולה | איפה | זמן משוער |
| --- | --- | --- | --- |
| 1 | לבדוק את סוג החשבון (Individual או Organization) ולהחליט בהחלטה 3 | developer.apple.com → Account → Membership | 2 דקות |
| 2 | ליצור App ID ‏`com.rockstackds.formangle`, עם יכולת Push Notifications | Certificates, Identifiers & Profiles | 5 דקות |
| 3 | מפתח APNs (`.p8`). אפשר מפתח קיים של החשבון אם יש. אתה שומר אותו כסוד ב־Supabase, בשם שאגיד, ומעביר לי רק את ה־Key ID וה־Team ID | Keys | 5 דקות |
| 4 | Provisioning profile מסוג App Store ל־App ID החדש. תעודת ה־Distribution של RAVO משמשת שוב | Profiles | 5 דקות |
| 5 | ליצור Environment ‏`ios-release` ב־GitHub עם אישור ידני שלך, ולהכניס את הסודות: `APPLE_TEAM_ID`, `APPLE_DIST_CERT_P12`, `APPLE_DIST_CERT_PASSWORD`, `APPLE_PROVISIONING_PROFILE`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `ASC_APP_ID`. אתה מדביק את הערכים | GitHub → Settings → Environments | 15 דקות |
| 6 | רשומת אפליקציה חדשה: שם, עברית כשפה ראשית, Bundle ID, ‏SKU, ‏Privacy Policy URL ‏(`/live/privacy`), ‏Support URL (עמוד עם contact@rockstackds.com), מחיר חינם, זמינות בישראל, דירוג גיל, Privacy Labels, ‏export compliance, סטטוס trader | App Store Connect | 30–45 דקות |
| 7 | לפתוח עסק דמו ומשתמש סוקר בפרודקשן דרך קונסולת ה־operator, ולמלא משמרת והזמנות לדוגמה (אתן רשימה) | `/live/operator` ו־`/live/app` | 20 דקות |
| 8 | להתקין TestFlight, לעבור על רשימת הבדיקה, ולאשר או לצלם צילומי מסך | iPhone | 30 דקות |
| 9 | ללחוץ Submit for Review ולענות ל־Apple אם צריך (אני מכין את הנוסח) | App Store Connect | 5 דקות |

**אין צורך ב־Mac.** אם ה־runner של GitHub ייכשל באופן קבוע (לא צפוי), החלופות הן Mac בענן או שירות בנייה בתשלום. אבדוק עלות רק אם זה יקרה.

---

## 10. עלויות

| פריט | עלות |
| --- | --- |
| Apple Developer Program | **0** (חשבון RAVO קיים) או **99 USD לשנה** (חשבון Organization חדש) |
| D-U-N-S (רק לחשבון Organization חדש) | חינם |
| בנייה ב־GitHub Actions macOS | חינם (ריפו ציבורי) |
| Capacitor ו־plugins | חינם (קוד פתוח) |
| APNs (push) | חינם |
| Supabase | ללא שינוי צפוי (טבלה קטנה ו־Edge Function אחת) |
| Mac | לא נדרש |
| **סה"כ** | **0 ₪** עם החשבון הקיים |

---

## 11. לוח זמנים (בהנחה שהחלטה 3 = חשבון קיים)

| שבוע | מה |
| --- | --- |
| **שבוע 1** (2–8.12) | שלב 1 (יום), שלב 2 (1–2 ימים), שלב 3 (חצי יום). במקביל אתה עושה את פעולות 1–7 בסעיף 9 |
| **שבוע 2** (9–15.12) | שלב 4, push (2–3 ימים). פריסות לפרודקשן באישור. ריצת `archive` ראשונה ו־TestFlight |
| **שבוע 3** (16–22.12) | בדיקה על iPhone ותיקונים, צילומים וטקסטים, הגשה. ביקורת של Apple נמשכת בדרך כלל יום עד יומיים |
| **מרווח** | סבב דחייה אחד: 3–5 ימים |

אם צריך חשבון Organization חדש, מוסיפים 1–3 שבועות של המתנה לאישור Apple ו־D-U-N-S. עבודת הקוד (שלבים 1–4) לא מחכה לזה.

---

## 12. מה לא נכלל בגרסה 1

- iPad כאפליקציה מלאה, Android ו־Universal Links: גרסה 1.1.
- תזכורות אורחים: נשארות כבויות מאחורי `REMINDERS_LIVE`, באתר בלבד.
- אין שינוי בעיצוב האתר. כל ההתנהגות של native מוגנת ב־`isNative()`.
- RAVO: קריאה בלבד, כמקור לקחים. לא נוגעים בו.

## 13. חזרה לאחור

- כל שלב הוא commit נפרד על ענף נפרד, ואפשר לבטל אותו עם `git revert`.
- השינויים ב־web מוגנים ב־`isNative()`, כך שאחרי merge האתר מתנהג בדיוק כמו היום.
- migration של push: ‏`down` מוכן (מחיקת הטבלה והטריגר), והטריגר נכשל בשקט כדי שלא יחסום הזמנה.
- Edge Functions: הרשימה המותרת מוגדרת דרך משתנה סביבה. חזרה לערך הקודם מבטלת את השינוי בלי deploy.
- אפליקציה בחנות: אפשר להוריד מהמכירה (Remove from Sale) בלחיצה ב־App Store Connect.
