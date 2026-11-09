# LearnArena

Intervyu va imtihonga savol-javob, flashcard, AI fikr-mulohaza va multiplayer o'yinlar orqali tayyorlanish platformasi.
Interfeys tili: o'zbekcha (i18n tayyor, inglizcha keyin).

**Holat:** (a) bosqich tugadi: auth + rollar. Qolgan bosqichlar: (b) savollar/flashcard, (c) admin panel, (d) o'yinlar, (e) PDF import, (f) AI.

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

## Muhit o'zgaruvchilari

| Nomi | Izoh |
|---|---|
| `DATABASE_URL` | PostgreSQL ulanish satri |
| `REDIS_URL` | Ixtiyoriy. Bor bo'lsa rate limit hisoblagichlari Redis'da (ko'p instansiya uchun) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Kamida 32 belgi, bir-biridan farqli |
| `ACCESS_TTL_MIN` / `REFRESH_TTL_DAYS` | Token muddatlari (15 daq / 7 kun) |
| `CORS_ORIGINS` | Vergul bilan ajratilgan ruxsat etilgan originlar |
| `ANTHROPIC_API_KEY` | Faqat backendda; (e), (f) bosqichlarda kerak |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed yaratadigan admin |
| `VITE_API_URL` | Web uchun API manzili (standart `/api/v1`, dev'da Vite proxy qiladi) |

## Auth qanday ishlaydi

- **Access token** (JWT, 15 daq) javobda keladi va faqat brauzer xotirasida saqlanadi.
- **Refresh token** (JWT, 7 kun) httpOnly cookie (`la_rt`, path `/api/v1/auth`). DB'da faqat SHA-256 hashi turadi.
- Har refresh'da token **aylantiriladi**. Eskisi qayta ishlatilsa (o'g'irlik belgisi), butun sessiya zanjiri bekor qilinadi. Parallel tab uchun 10 soniyalik himoya oynasi bor.
- Har so'rovda foydalanuvchi DB'dan o'qiladi: bloklash va rol o'zgarishi darhol kuchga kiradi.
- Cookie endpointlari (`/refresh`, `/logout`) `Origin` ni `CORS_ORIGINS` bilan solishtiradi (CSRF).
- **Productionda** web va API bir sayt (site) ostida bo'lishi kerak (masalan `app.example.uz` va `api.example.uz`), chunki cookie `SameSite=Lax`.

## API hujjati

Swagger UI: `http://localhost:4000/docs`, JSON: `/docs.json`. Har bosqichda yangilanadi.
