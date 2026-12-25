# LearnArena

Intervyu va imtihonga savol-javob, flashcard, AI fikr-mulohaza va multiplayer o'yinlar orqali tayyorlanish platformasi.
Interfeys tili: o'zbekcha (i18n tayyor, inglizcha keyin).

**Holat:** (a) auth + rollar va (b) mavzular, savollar, flashcard, test, progress tayyor. Qolgan bosqichlar: (c) admin panel, (d) o'yinlar, (e) PDF import, (f) AI.

## (b) bosqich: o'rganish

| Sahifa | Nima qiladi |
|---|---|
| `/` | Shaxsiy panel: streak, test aniqligi, takrorlash kerak kartalar, mavzular bo'yicha progress |
| `/topics`, `/topics/:slug` | Mavzular katalogi; savollar ro'yxati: qiyinlik filtri, qidiruv, teg, sahifalash |
| `/flashcards` | Flip-kartalar, "Bildim / Bilmadim", SM-2 takrorlash (Space: aylantirish) |
| `/practice` | Test: har javobdan keyin darhol to'g'ri/noto'g'ri va tushuntirish |

API (hammasi `Authorization: Bearer` talab qiladi, to'liq hujjat `/docs` da):
`GET /topics`, `GET /questions?topic&difficulty&tags&q&page&limit`, `GET /questions/:id`,
`GET /flashcards/due`, `POST /flashcards/:id/review`, `POST /practice/sessions`, `POST /practice/answer`, `GET /progress/dashboard`.

- **SM-2:** "Bildim" -> 1 kun -> 6 kun -> oldingi interval x easeFactor. "Bilmadim" -> zanjir uziladi, karta 10 daqiqada qaytadi. Interval 21 kundan oshsa karta "o'zlashtirilgan".
- **Anti-cheat:** test savollarida to'g'ri javob mijozga yuborilmaydi, u faqat javob berilgandan keyin serverdan keladi.
- **Seed:** `npm run db:seed` 8 mavzu va 50 ta o'zbekcha savolni yuklaydi (qayta ishga tushirsa ham takrorlamaydi). `ADMIN_EMAIL` dagi hisob ADMIN rolini oladi.

## Arxitektura

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA (Vite)\n/ foydalanuvchi ilovasi\n/admin (lazy, faqat ADMIN)"]
  end
  subgraph API["Express API (Node, TS)"]
    MW["helmet · CORS · rate limit · Zod · pino"]
    AUTH["auth / users"]
    FUT["topics · questions · flashcards (b)"]
    ADM["admin · analytics (c)"]
    GAME["Socket.io game engine (d)"]
    PDF["PDF import (e)"]
    AI["AiService (f)"]
  end
  PG[("PostgreSQL\nPrisma")]
  RD[("Redis\nrate limit · xonalar · presence")]
  CL["Anthropic Claude API"]

  SPA -- "REST + JWT" --> MW --> AUTH & FUT & ADM & PDF & AI
  SPA -- "WebSocket" --> GAME
  AUTH & FUT & ADM & PDF & AI --> PG
  MW & GAME --> RD
  AI & PDF -- "faqat backenddan" --> CL
```

Monorepo (npm workspaces):

```
packages/shared   Zod sxemalar, DTO turlari (klient va server umumiy)
apps/api          Express API + Prisma (modullar funksiya bo'yicha: src/modules/*)
apps/web          React + Vite + Tailwind + React Router + TanStack Query
```

## Ishga tushirish

Talablar: Node 20+, PostgreSQL 16, (ixtiyoriy) Redis 7. Docker bo'lsa:

```bash
docker compose up -d          # postgres + redis
```

Docker'siz: PostgreSQL'ni o'zingiz o'rnating, `DATABASE_URL` ni moslang. `REDIS_URL` ni bo'sh qoldirsangiz, rate limit xotirada ishlaydi.

```bash
cp .env.example .env          # Windows: copy .env.example .env
npm install
npm run prisma:generate -w @learnarena/api   # npm 11+ postinstall'ni o'tkazib yuborishi mumkin
npm run db:migrate            # birinchi marta nom so'raydi: "init"
npm run db:seed               # admin foydalanuvchini yaratadi
npm run dev:api               # http://localhost:4000  (Swagger: /docs)
npm run dev:web               # http://localhost:5173
```

Admin: `.env` dagi `ADMIN_EMAIL` / `ADMIN_PASSWORD` (standart: `admin@learnarena.uz` / `ChangeMe123!`). Productionda o'zgartiring.

Testlar va tekshiruvlar:

```bash
npm test            # API testlari (DB/Redis kerak emas)
npm run typecheck
npm run build
```

## Admin: savol qo'shish va fayl yuklash

Admin (`/admin`, yoki Mavzular sahifasidagi tugmalar) quyidagilarni qila oladi:

- **Qo'lda savol qo'shish** (`/admin/questions/new`): javob **ixtiyoriy**. Javobsiz savol qoralama bo'lib saqlanadi, **"AI javob yozsin"** tugmasi javob, tushuntirish, teglar va 3 ta noto'g'ri variantni (test uchun) yozib beradi.
- **Fayl yuklash** (`/admin/import`): PDF, DOCX yoki TXT (10 MB gacha). Savollar ajratiladi, javobi bor bo'lsa shu olinadi, yo'q bo'lsa (ixtiyoriy) AI yozadi. Natija **qoralama**: admin tahrirlab, so'ng nashr qiladi. Faqat javobi bor savollar nashr qilinadi.
- Eski `.doc` va skaner qilingan (rasmli) PDF qo'llab-quvvatlanmaydi.

Xavfsizlik va xarajat: fayl turi mazmunidan aniqlanadi (nomidan emas), fayl diskka saqlanmaydi, soatiga 30 ta yuklash limiti, 40 bo'lakdan (~240 ming belgi) katta fayl rad etiladi, har AI chaqiruvi `AiUsageLog` ga narx bilan yoziladi, hujjat matni AI uchun "ishonchsiz ma'lumot" sifatida beriladi. AI yozgan javoblar `aiGenerated` deb belgilanadi va admin ko'rib chiqquncha nashr qilinmaydi. Server qayta ishga tushganda tugamagan importlar `FAILED` bo'ladi.

AI faqat `GEMINI_API_KEY` yoki `ANTHROPIC_API_KEY` bo'lganda ishlaydi; bo'lmasa oddiy parser (raqamlangan "1. 2. 3." savollar va "Javob:" qatorlari) ishlaydi.

## Muhit o'zgaruvchilari

| Nomi | Izoh |
|---|---|
| `DATABASE_URL` | PostgreSQL ulanish satri |
| `REDIS_URL` | Ixtiyoriy. Bor bo'lsa rate limit hisoblagichlari Redis'da (ko'p instansiya uchun) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Kamida 32 belgi, bir-biridan farqli |
| `ACCESS_TTL_MIN` / `REFRESH_TTL_DAYS` | Token muddatlari (15 daq / 7 kun) |
| `CORS_ORIGINS` | Vergul bilan ajratilgan ruxsat etilgan originlar |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Kod xatlari uchun. Gmail: `smtp.gmail.com`, `465`, parol sifatida **App password**. `SMTP_HOST` bo'sh bo'lsa dev'da kod API konsoliga chiqadi, productionda xato |
| `TELEGRAM_BOT_TOKEN` | @BotFather bergan token. Bo'sh bo'lsa Telegram orqali kirish o'chiq |
| `AI_PROVIDER` | `gemini` yoki `anthropic`. Bo'sh bo'lsa kaliti bor provayder olinadi (ikkalasi bo'lsa Claude) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Google Gemini (aistudio.google.com, bepul tarifi bor). Model standarti `gemini-flash-latest` |
| `ANTHROPIC_API_KEY` | Faqat backendda. Fayldan savol ajratish va AI javob uchun (ixtiyoriy) |
| `AI_MODEL` | Claude modeli (standart `claude-opus-5-5`; arzonroq: `claude-sonnet-5-5`, `claude-haiku-5-5`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed yaratadigan admin |
| `VITE_API_URL` | Web uchun API manzili (standart `/api/v1`, dev'da Vite proxy qiladi) |

## Auth qanday ishlaydi

**Kod faqat birinchi marta (ro'yxatdan o'tishda) so'raladi:**
1. `POST /auth/register`: hisob yaratiladi, emailga (yoki Telegramga) 6 xonali kod yuboriladi. Token **berilmaydi**.
2. `POST /auth/verify {identifier, code}`: kod to'g'ri bo'lsa hisob tasdiqlanadi va tokenlar beriladi.
3. Keyingi kirishlar: `POST /auth/login {identifier, password}` darhol tokenlarni beradi, kod so'ralmaydi.

Hisob hali tasdiqlanmagan bo'lsa (kod kiritilmagan), `login` token o'rniga `codeRequired` qaytaradi va kodni qayta yuboradi.

Kod xavfsizligi: 10 daqiqa amal qiladi, bir marta ishlaydi, DB'da faqat HMAC hashi saqlanadi, qayta yuborish 60 soniyada bir marta (`/auth/resend`), mavjud bo'lmagan identifikator uchun ham xuddi shu javob.

Kod ikkala kanalda ham **6 xonali**, bitta kodga 5 ta urinish.

**Telegram orqali (emailsiz):** ro'yxatdan o'tishda `telegram` username kiritiladi. Telegram bot foydalanuvchiga o'zi birinchi yoza olmaydi, shuning uchun oqim shunday:
1. `register` javobida `telegramLink` (`https://t.me/<bot>?start=<token>`) qaytadi.
2. Foydalanuvchi havolani ochib **Start** bosadi. Bot chat ID'ni hisobga bog'laydi va 6 xonali kodni yuboradi.
3. Kod `verify` ga yuboriladi. Keyingi kirishlarda Telegram username va parol yetarli.

Bot "Start" bosgan odamning username'i ro'yxatdan o'tishda kiritilganga **mos kelishini tekshiradi** (aks holda birov boshqaning username'i bilan hisob ochib, uni o'ziga ulab olardi). Bot long polling bilan ishlaydi (ochiq URL kerak emas), faqat bitta API instansiyasida yoqing.

Token tafsilotlari:

- **Access token** (JWT, 15 daq) javobda keladi va faqat brauzer xotirasida saqlanadi.
- **Refresh token** (JWT, 7 kun) httpOnly cookie (`la_rt`, path `/api/v1/auth`). DB'da faqat SHA-256 hashi turadi.
- Har refresh'da token **aylantiriladi**. Eskisi qayta ishlatilsa (o'g'irlik belgisi), butun sessiya zanjiri bekor qilinadi. Parallel tab uchun 10 soniyalik himoya oynasi bor.
- Har so'rovda foydalanuvchi DB'dan o'qiladi: bloklash va rol o'zgarishi darhol kuchga kiradi.
- Cookie endpointlari (`/refresh`, `/logout`) `Origin` ni `CORS_ORIGINS` bilan solishtiradi (CSRF).
- **Productionda** web va API bir sayt (site) ostida bo'lishi kerak (masalan `app.example.uz` va `api.example.uz`), chunki cookie `SameSite=Lax`.

## API hujjati

Swagger UI: `http://localhost:4000/docs`, JSON: `/docs.json`. Har bosqichda yangilanadi.
