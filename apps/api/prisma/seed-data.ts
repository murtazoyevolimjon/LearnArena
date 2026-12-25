// Namunaviy mavzular va 50 ta o'zbekcha savol. Seed shu faylni o'qiydi.
// Har bir savolda: matn (q), qisqa javob (a), tushuntirish (e), 4 ta variant (o), to'g'ri variant indeksi (c).

export type Diff = 'JUNIOR' | 'MIDDLE' | 'SENIOR';

export interface SeedQuestion {
  topic: string; // mavzu slug'i
  d: Diff;
  q: string;
  a: string;
  e: string;
  o: [string, string, string, string];
  c: 0 | 1 | 2 | 3;
  tags: string[];
  code?: string;
}

export const topics = [
  { slug: 'frontend', name: 'Frontend', icon: '🎨', order: 1, description: 'HTML, CSS, JavaScript, React va brauzer asoslari' },
  { slug: 'backend', name: 'Backend', icon: '⚙️', order: 2, description: 'Server, API, HTTP, autentifikatsiya' },
  { slug: 'databases', name: "Ma'lumotlar bazalari", icon: '🗄️', order: 3, description: 'SQL, indekslar, tranzaksiyalar, masshtablash' },
  { slug: 'devops', name: 'DevOps', icon: '🚀', order: 4, description: 'Docker, Git, CI/CD, Kubernetes' },
  { slug: 'security', name: 'Xavfsizlik', icon: '🔐', order: 5, description: "Veb-ilovalar xavfsizligi va keng tarqalgan hujumlar" },
  { slug: 'mobile', name: 'Mobil dasturlash', icon: '📱', order: 6, description: 'Android, Flutter, React Native' },
  { slug: 'data-ai', name: "Data va AI", icon: '🤖', order: 7, description: "Mashinali o'rganish va LLM asoslari" },
  { slug: 'soft-skills', name: "Soft skills", icon: '💬', order: 8, description: "Intervyu, jamoada ishlash va muloqot" },
] as const;

export const questions: SeedQuestion[] = [
  // ============ FRONTEND (8) ============
  {
    topic: 'frontend', d: 'JUNIOR', tags: ['html', 'asoslar'],
    q: "HTML'dagi <div> va <span> elementlari o'rtasidagi asosiy farq nima?",
    a: "<div> blokli element: yangi qatordan boshlanadi va butun kenglikni egallaydi. <span> esa qatorli (inline) element: faqat o'z mazmuni qadar joy oladi.",
    e: "Blokli elementlar ustma-ust joylashadi, inline elementlar matn oqimi ichida yonma-yon turadi. Buni CSS'dagi display xususiyati bilan o'zgartirish mumkin.",
    o: ["<div> qatorli, <span> blokli", "<div> blokli, <span> qatorli (inline)", "Ikkalasi bir xil, farqi yo'q", "<span> faqat rasmlar uchun ishlatiladi"], c: 1,
  },
  {
    topic: 'frontend', d: 'JUNIOR', tags: ['css', 'asoslar'],
    q: "CSS'dagi 'box model' ichkaridan tashqariga qaysi qismlardan iborat?",
    a: "Content (mazmun) -> padding (ichki bo'shliq) -> border (chegara) -> margin (tashqi bo'shliq).",
    e: "Padding mazmun bilan chegara orasidagi joy, margin esa element bilan qo'shni elementlar orasidagi masofa.",
    o: ["content -> margin -> padding -> border", "border -> content -> padding -> margin", "padding -> content -> margin -> border", "content -> padding -> border -> margin"], c: 3,
  },
  {
    topic: 'frontend', d: 'JUNIOR', tags: ['javascript', 'asoslar'],
    q: "JavaScript'da var, let va const o'rtasidagi asosiy farq nima?",
    a: "var funksiya doirasiga (function scope) ega. let va const blok doirasiga (block scope) ega, const'ga qiymatni qayta tayinlab bo'lmaydi.",
    e: "Zamonaviy kodda odatda const ishlatiladi, qayta tayinlash kerak bo'lsagina let. var hoisting sababli kutilmagan xatolarga olib kelishi mumkin.",
    o: ["Uchalasi ham bir xil ishlaydi", "var blok doirasiga, let funksiya doirasiga ega", "let va const blok doirasiga ega, var esa funksiya doirasiga", "const qiymatini o'zgartirib bo'lmaydigan Object.freeze'ga teng"], c: 2,
  },
  {
    topic: 'frontend', d: 'JUNIOR', tags: ['javascript', 'asoslar'],
    q: "JavaScript'da '==' va '===' operatorlari qanday farq qiladi?",
    a: "'==' qiymatlarni turini o'zgartirib (type coercion) solishtiradi. '===' esa tur va qiymatni qat'iy solishtiradi.",
    e: "Masalan, 0 == '0' true, lekin 0 === '0' false. Kutilmagan natijalardan qochish uchun odatda '===' ishlatiladi.",
    o: ["Farqi yo'q, ikkalasi sinonim", "'==' qat'iy solishtiradi, '===' turni o'zgartiradi", "'===' tur va qiymatni qat'iy solishtiradi, '==' esa turni o'zgartirib solishtiradi", "Ular faqat satrlar uchun farq qiladi"], c: 2,
  },
  {
    topic: 'frontend', d: 'MIDDLE', tags: ['react', 'hooks'],
    q: "React'da useEffect hook'ining ikkinchi argumenti (dependency array) nima uchun kerak?",
    a: "Effekt qachon qayta ishga tushishini belgilaydi: [] bo'lsa faqat birinchi renderdan keyin, qiymatlar berilsa shu qiymatlar o'zgarganda, umuman berilmasa har renderdan keyin.",
    e: "Dependency'larni noto'g'ri ko'rsatish eskirgan qiymatlar (stale closure) yoki cheksiz sikllarga olib keladi.",
    o: ["Effektning nomini belgilaydi", "Effekt qachon qayta ishlashini belgilaydi", "Effektni faqat serverda ishlatadi", "Komponentni qayta renderdan to'xtatadi"], c: 1,
  },
  {
    topic: 'frontend', d: 'MIDDLE', tags: ['react', 'performance'],
    q: "Virtual DOM nima va nima uchun ishlatiladi?",
    a: "Haqiqiy DOM'ning xotiradagi yengil nusxasi. O'zgarishlar avval unda hisoblanadi (diffing), so'ng haqiqiy DOM'ga faqat kerakli o'zgarishlar qo'llanadi.",
    e: "DOM operatsiyalari qimmat, shuning uchun o'zgarishlarni to'plab, minimal miqdorda qo'llash ilovani tezlashtiradi.",
    o: ["Brauzerning ikkinchi, yashirin DOM daraxti", "Haqiqiy DOM'ning xotiradagi nusxasi, faqat kerakli o'zgarishlar haqiqiy DOM'ga qo'llanadi", "CSS animatsiyalar uchun maxsus kutubxona", "Serverda HTML yaratish usuli"], c: 1,
  },
  {
    topic: 'frontend', d: 'MIDDLE', tags: ['javascript', 'closure'],
    q: "Quyidagi kodda closure (yopilma) qanday ishlaydi va next() ikkinchi chaqirilganda nima qaytaradi?",
    a: "Closure: ichki funksiya tashqi funksiya tugagandan keyin ham uning o'zgaruvchilariga (n) kirishni saqlab qoladi. Ikkinchi chaqiruvda 2 qaytadi.",
    e: "n o'zgaruvchisi counter() tugagach ham xotirada qoladi, chunki qaytarilgan funksiya unga havola saqlaydi.",
    code: "function counter() {\n  let n = 0;\n  return () => ++n;\n}\nconst next = counter();\nnext(); // 1\nnext(); // ?",
    o: ["1", "2", "undefined", "Xato beradi, chunki n tashqarida"], c: 1,
  },
  {
    topic: 'frontend', d: 'SENIOR', tags: ['javascript', 'event-loop'],
    q: "JavaScript event loop'da microtask (Promise.then) va macrotask (setTimeout) qanday tartibda bajariladi?",
    a: "Joriy sinxron kod tugagach avval barcha microtask'lar (Promise.then, queueMicrotask) bajariladi, keyin keyingi macrotask (setTimeout, I/O).",
    e: "Shuning uchun setTimeout(..., 0) har doim Promise.then'dan keyin ishlaydi. Cheksiz microtask zanjiri esa macrotask'larni 'och qoldirishi' mumkin.",
    o: ["Macrotask'lar avval, microtask'lar keyin", "Ikkalasi bir vaqtda parallel ishlaydi", "Microtask'lar avval, so'ng keyingi macrotask", "Tartib har safar tasodifiy"], c: 2,
  },

  // ============ BACKEND (7) ============
  {
    topic: 'backend', d: 'JUNIOR', tags: ['http', 'asoslar'],
    q: "HTTP'da GET va POST metodlarining asosiy farqi nima?",
    a: "GET ma'lumotni o'qish uchun (parametrlar URL'da, keshlanadi, xavfsiz va idempotent). POST yangi ma'lumot yuborish/yaratish uchun (ma'lumot so'rov tanasida).",
    e: "Parol kabi maxfiy ma'lumotni hech qachon GET orqali (URL'da) yubormang: u loglarga va brauzer tarixiga tushadi.",
    o: ["GET yaratadi, POST o'qiydi", "Farqi yo'q", "GET o'qish uchun (tanasiz), POST ma'lumot yuborish/yaratish uchun", "POST faqat fayl yuklash uchun"], c: 2,
  },
  {
    topic: 'backend', d: 'JUNIOR', tags: ['http', 'rest'],
    q: "HTTP status kodlaridan 404 va 500 nimani anglatadi?",
    a: "404: so'ralgan resurs topilmadi (mijoz xatosi). 500: serverning ichki xatosi (server tomonidagi nosozlik).",
    e: "4xx kodlar mijoz xatolari, 5xx kodlar server xatolari. 2xx muvaffaqiyat, 3xx yo'naltirish.",
    o: ["404: server xatosi, 500: topilmadi", "404: resurs topilmadi, 500: serverning ichki xatosi", "Ikkalasi ham ruxsat yo'qligini bildiradi", "404: muvaffaqiyat, 500: yo'naltirish"], c: 1,
  },
  {
    topic: 'backend', d: 'JUNIOR', tags: ['nodejs', 'asoslar'],
    q: "Node.js nima?",
    a: "Chrome'ning V8 dvigateli asosidagi, JavaScript'ni brauzerdan tashqarida (serverda) ishlatish imkonini beruvchi runtime muhit.",
    e: "Node.js hodisalarga asoslangan, bloklanmaydigan (non-blocking) I/O modelidan foydalanadi, shuning uchun ko'p parallel ulanishni yaxshi boshqaradi.",
    o: ["JavaScript'ning yangi versiyasi", "Frontend freymvorki", "JavaScript'ni serverda ishlatish uchun runtime muhit (V8 asosida)", "Ma'lumotlar bazasi turi"], c: 2,
  },
  {
    topic: 'backend', d: 'MIDDLE', tags: ['http', 'rest'],
    q: "Idempotent HTTP metod nima? Qaysi metodlar idempotent?",
    a: "Bir xil so'rovni bir necha marta yuborish natijasi bir marta yuborgandek bo'lsa. GET, PUT, DELETE idempotent, POST esa emas.",
    e: "Tarmoq uzilganda so'rovni xavfsiz qayta yuborish mumkinligi uchun muhim. POST'ni takrorlash ikkita buyurtma yaratib qo'yishi mumkin.",
    o: ["Faqat GET idempotent", "GET, PUT va DELETE idempotent, POST emas", "Faqat POST idempotent", "Hech bir metod idempotent emas"], c: 1,
  },
  {
    topic: 'backend', d: 'MIDDLE', tags: ['auth', 'jwt'],
    q: "JWT (JSON Web Token) qanday qismlardan iborat?",
    a: "Uch qism, nuqta bilan ajratilgan: header.payload.signature. Imzo (signature) tokenning o'zgartirilmaganini tasdiqlaydi.",
    e: "Payload shifrlanmagan, faqat Base64 kodlangan. Shuning uchun unga parol kabi maxfiy ma'lumot yozilmaydi.",
    o: ["Faqat payload", "header.payload.signature", "username.password.salt", "Faqat shifrlangan matn"], c: 1,
  },
  {
    topic: 'backend', d: 'MIDDLE', tags: ['express', 'middleware'],
    q: "Express'da middleware nima?",
    a: "So'rov (req) va javob (res) orasida ishlaydigan funksiya. U so'rovni o'zgartirishi, tekshirishi yoki next() bilan keyingisiga uzatishi mumkin.",
    e: "Autentifikatsiya, loglash, validatsiya, xatolarni qayta ishlash kabi umumiy ishlar middleware sifatida yoziladi.",
    o: ["Ma'lumotlar bazasi drayveri", "So'rov va javob orasida ishlaydigan, next() bilan zanjir qiladigan funksiya", "Frontend komponenti", "Fayllarni siqish dasturi"], c: 1,
  },
  {
    topic: 'backend', d: 'SENIOR', tags: ['xavfsizlik', 'arxitektura'],
    q: "Rate limiting nima uchun kerak va qaysi algoritmlar bilan amalga oshiriladi?",
    a: "Bitta mijoz yubora oladigan so'rovlar sonini cheklaydi (DDoS, brute-force va xarajatdan himoya). Algoritmlar: fixed window, sliding window, token bucket, leaky bucket.",
    e: "Bir nechta server bo'lsa, hisoblagich umumiy joyda (masalan, Redis) saqlanishi kerak, aks holda limit har serverda alohida hisoblanadi.",
    o: ["Faqat ma'lumotlar bazasini tezlashtiradi", "Mijoz so'rovlarini cheklaydi: token bucket, sliding window kabi algoritmlar bilan", "Parollarni hashlaydi", "Rasmlarni siqadi"], c: 1,
  },

  // ============ MA'LUMOTLAR BAZALARI (7) ============
  {
    topic: 'databases', d: 'JUNIOR', tags: ['sql', 'asoslar'],
    q: "SQL'da PRIMARY KEY nima?",
    a: "Jadvaldagi har bir qatorni noyob aniqlaydigan ustun (yoki ustunlar guruhi). U NULL bo'lmaydi va takrorlanmaydi.",
    e: "Odatda id ustuni PRIMARY KEY bo'ladi. Boshqa jadvallar unga FOREIGN KEY orqali bog'lanadi.",
    o: ["Ma'lumotlarni shifrlash kaliti", "Har bir qatorni noyob aniqlovchi, NULL bo'lmaydigan ustun", "Jadvalning nomi", "Parolni saqlaydigan ustun"], c: 1,
  },
  {
    topic: 'databases', d: 'JUNIOR', tags: ['sql', 'asoslar'],
    q: "SELECT * FROM users WHERE age > 18; so'rovi nima qiladi?",
    a: "users jadvalidan yoshi 18 dan katta bo'lgan barcha foydalanuvchilarning hamma ustunlarini qaytaradi.",
    e: "Amalda '*' o'rniga kerakli ustunlarni sanab yozish yaxshiroq: kam ma'lumot uzatiladi va so'rov aniqroq bo'ladi.",
    o: ["Barcha foydalanuvchilarni o'chiradi", "Yoshi 18 dan katta foydalanuvchilarni qaytaradi", "Yoshi 18 bo'lganlarni yangilaydi", "Yangi foydalanuvchi qo'shadi"], c: 1,
  },
  {
    topic: 'databases', d: 'JUNIOR', tags: ['sql', 'join'],
    q: "INNER JOIN va LEFT JOIN o'rtasidagi farq nima?",
    a: "INNER JOIN faqat ikkala jadvalda mos keluvchi qatorlarni qaytaradi. LEFT JOIN chap jadvalning barcha qatorlarini qaytaradi, o'ng tomonda mos topilmasa NULL qo'yadi.",
    e: "Masalan, buyurtmasi yo'q foydalanuvchilarni ham ko'rish kerak bo'lsa, LEFT JOIN ishlatiladi.",
    o: ["LEFT JOIN chap jadvalning barcha qatorlarini saqlaydi, INNER JOIN faqat mos keluvchilarni", "Farqi yo'q", "INNER JOIN barcha qatorlarni saqlaydi", "LEFT JOIN faqat bitta ustun bilan ishlaydi"], c: 0,
  },
  {
    topic: 'databases', d: 'MIDDLE', tags: ['indeks', 'performance'],
    q: "Indeks (index) nima va u so'rovlarni nega tezlashtiradi?",
    a: "Ustun qiymatlari bo'yicha tartiblangan yordamchi tuzilma (odatda B-tree). Butun jadvalni o'qish o'rniga logarifmik vaqtda qidirish imkonini beradi, lekin yozishni sekinlashtiradi va joy egallaydi.",
    e: "WHERE, JOIN va ORDER BY'da tez-tez ishlatiladigan ustunlarga indeks qo'yiladi. Har bir ustunga qo'yish esa yozish tezligini pasaytiradi.",
    o: ["Jadvalning zaxira nusxasi", "Ustunni shifrlaydi", "Tartiblangan yordamchi tuzilma, qidirishni tezlashtiradi, lekin yozishni sekinlashtiradi", "Ma'lumotlarni avtomatik o'chiradi"], c: 2,
  },
  {
    topic: 'databases', d: 'MIDDLE', tags: ['tranzaksiya', 'acid'],
    q: "ACID xususiyatlari nimani anglatadi?",
    a: "Atomicity (hammasi yoki hech narsa), Consistency (ma'lumot qoidalari buzilmaydi), Isolation (tranzaksiyalar bir-biriga xalaqit bermaydi), Durability (tasdiqlangan o'zgarish yo'qolmaydi).",
    e: "Masalan, bank o'tkazmasida bir hisobdan yechish va ikkinchisiga qo'shish yo bir vaqtda bajariladi, yo umuman bajarilmaydi (atomarlik).",
    o: ["Atomicity, Consistency, Isolation, Durability", "Access, Control, Index, Data", "Array, Cache, Index, Database", "Atomicity, Cache, Isolation, Delete"], c: 0,
  },
  {
    topic: 'databases', d: 'MIDDLE', tags: ['orm', 'performance'],
    q: "N+1 muammosi nima?",
    a: "Ro'yxat uchun 1 ta so'rov, so'ng har bir element uchun bog'liq ma'lumotni olishga yana N ta so'rov yuborish. Natijada bazaga ortiqcha so'rovlar ketadi.",
    e: "Yechim: JOIN yoki ORM'ning eager loading imkoniyati (include/with), yoki bog'liq ma'lumotlarni bitta so'rovda (IN bilan) olish.",
    o: ["Bazada N+1 ta jadval bo'lishi", "Ro'yxat uchun 1 so'rov va har element uchun yana N ta so'rov yuborish", "Indeksning N+1 ta ustundan iborat bo'lishi", "Tranzaksiyaning N+1 marta qaytarilishi"], c: 1,
  },
  {
    topic: 'databases', d: 'SENIOR', tags: ['masshtablash', 'arxitektura'],
    q: "Replication va sharding o'rtasidagi farq nima?",
    a: "Replication: ma'lumotning to'liq nusxalarini bir nechta serverda saqlash (o'qishni masshtablash, chidamlilik). Sharding: ma'lumotni kalit bo'yicha bo'laklarga ajratib turli serverlarga taqsimlash (hajm va yozishni masshtablash).",
    e: "Amalda ikkalasi birga ishlatiladi: har shard o'z replikalariga ega bo'ladi. Sharding murakkabroq: JOIN va tranzaksiyalar shardlar orasida qiyinlashadi.",
    o: ["Ikkalasi bir xil narsa", "Replication ma'lumotni bo'laklarga ajratadi, sharding nusxa qiladi", "Replication to'liq nusxalar yaratadi, sharding ma'lumotni serverlar bo'yicha taqsimlaydi", "Sharding faqat zaxira nusxa uchun"], c: 2,
  },

  // ============ DEVOPS (6) ============
  {
    topic: 'devops', d: 'JUNIOR', tags: ['docker', 'asoslar'],
    q: "Docker image va container o'rtasidagi farq nima?",
    a: "Image: ilova va uning muhiti haqida o'zgarmas shablon. Container: image'dan ishga tushirilgan, ishlab turgan nusxa.",
    e: "Bir image'dan ko'plab container ishga tushirish mumkin, xuddi bitta sinfdan ko'p obyekt yaratgandek.",
    o: ["Ular bir xil narsa", "Image ishlab turgan nusxa, container shablon", "Image o'zgarmas shablon, container undan ishga tushirilgan nusxa", "Container faqat ma'lumotlarni saqlaydi"], c: 2,
  },
  {
    topic: 'devops', d: 'JUNIOR', tags: ['git', 'asoslar'],
    q: "'git pull' buyrug'i nima qiladi?",
    a: "Masofaviy repozitoriydan o'zgarishlarni yuklab oladi (fetch) va ularni joriy shoxga birlashtiradi (merge).",
    e: "Faqat yuklab olib, birlashtirmaslik uchun 'git fetch' ishlatiladi. Bu birlashtirishdan oldin o'zgarishlarni ko'rib chiqishga imkon beradi.",
    o: ["Mahalliy o'zgarishlarni serverga yuboradi", "Yangi shox yaratadi", "Faylni o'chiradi", "Masofaviy o'zgarishlarni yuklab olib, joriy shoxga birlashtiradi (fetch + merge)"], c: 3,
  },
  {
    topic: 'devops', d: 'MIDDLE', tags: ['ci-cd', 'asoslar'],
    q: "CI/CD nimani anglatadi?",
    a: "CI (Continuous Integration): kod o'zgarishlari tez-tez birlashtirilib, avtomatik build va testdan o'tkaziladi. CD (Continuous Delivery/Deployment): tekshirilgan kod avtomatik tarzda tayyorlanadi yoki productionga chiqariladi.",
    e: "Maqsad: xatolarni erta topish, chiqarish jarayonini tez, takrorlanadigan va xavfsiz qilish.",
    o: ["Code, Input, Control, Data", "Continuous Integration va Continuous Delivery/Deployment", "Cache, Index, Cluster, Database", "Faqat testlarni yozish usuli"], c: 1,
  },
  {
    topic: 'devops', d: 'MIDDLE', tags: ['docker', 'compose'],
    q: "docker-compose nima uchun ishlatiladi?",
    a: "Bir nechta konteynerdan iborat ilovani (masalan, API, baza, Redis) bitta YAML fayl bilan tasvirlash va bitta buyruq bilan ishga tushirish uchun.",
    e: "Lokal rivojlanishda butun muhitni 'docker compose up' bilan tez ko'tarish imkonini beradi.",
    o: ["Image'larni siqish uchun", "Bir nechta konteynerli ilovani bitta YAML fayl bilan tasvirlash va ishga tushirish uchun", "Kodni kompilyatsiya qilish uchun", "Git shoxlarini birlashtirish uchun"], c: 1,
  },
  {
    topic: 'devops', d: 'MIDDLE', tags: ['deploy', 'strategiya'],
    q: "Blue-green deployment nima?",
    a: "Ikkita bir xil muhit (blue — joriy, green — yangi versiya) saqlanadi. Yangi versiya green'da tekshirilgach, trafik bir zumda unga o'tkaziladi. Muammo bo'lsa, tezda blue'ga qaytariladi.",
    e: "Afzalligi: deyarli to'xtashsiz yangilash va oson rollback. Kamchiligi: ikki muhit uchun ikki barobar resurs.",
    o: ["Kodni ikki xil rangda yozish", "Ikki muhit orasida trafikni almashtirib, to'xtashsiz yangilash usuli", "Faqat dizayn nomi", "Bazani ikkiga bo'lish usuli"], c: 1,
  },
  {
    topic: 'devops', d: 'SENIOR', tags: ['kubernetes', 'arxitektura'],
    q: "Kubernetes'da Deployment va StatefulSet o'rtasidagi farq nima?",
    a: "Deployment holatsiz (stateless) ilovalar uchun: podlar bir-biridan farqsiz va almashtiriladi. StatefulSet holatli ilovalar (masalan, bazalar) uchun: barqaror nom, tartib va har pod uchun doimiy saqlash joyi.",
    e: "StatefulSet podlari tartib bilan yaratiladi va o'chadi (db-0, db-1...), qayta ishga tushganda ham o'z nomi va diskini saqlaydi.",
    o: ["Farqi yo'q", "Deployment holatli ilovalar uchun, StatefulSet holatsizlar uchun", "StatefulSet faqat tarmoq sozlamalari uchun", "Deployment holatsiz ilovalar uchun, StatefulSet barqaror nom va doimiy saqlash kerak bo'lgan ilovalar uchun"], c: 3,
  },

  // ============ XAVFSIZLIK (6) ============
  {
    topic: 'security', d: 'JUNIOR', tags: ['sql-injection', 'hujumlar'],
    q: "SQL injection nima va undan qanday himoyalanish kerak?",
    a: "Foydalanuvchi kiritgan ma'lumot orqali SQL so'rovga zararli kod qo'shish hujumi. Himoya: parametrlashtirilgan so'rovlar (prepared statements) yoki ORM, so'rovni satrlarni qo'shib yasamaslik.",
    e: "Misol: \"SELECT * FROM users WHERE name='\" + input + \"'\" kodiga input = ' OR '1'='1 kiritilsa, barcha foydalanuvchilar qaytadi.",
    code: "// XAVFLI:\ndb.query(\"SELECT * FROM users WHERE name='\" + input + \"'\");\n// XAVFSIZ:\ndb.query('SELECT * FROM users WHERE name = $1', [input]);",
    o: ["Parametrlashtirilgan so'rovlardan foydalanish", "Parolni ko'proq belgidan iborat qilish", "Saytni HTTPS'ga o'tkazish", "Bazani faqat kechasi ishlatish"], c: 0,
  },
  {
    topic: 'security', d: 'JUNIOR', tags: ['parol', 'asoslar'],
    q: "Foydalanuvchi parollari bazada qanday saqlanishi kerak?",
    a: "Hech qachon ochiq matnda emas. Sekin ishlaydigan, tuzli (salt) hash algoritmi bilan: bcrypt, scrypt yoki Argon2.",
    e: "SHA-256 kabi tez hashlar parollar uchun yaroqsiz: hujumchi sekundiga milliardlab variantni sinab ko'ra oladi.",
    o: ["Ochiq matnda, tez qidirish uchun", "Base64 bilan kodlab", "bcrypt yoki Argon2 kabi sekin, tuzli hash bilan", "Oddiy MD5 bilan"], c: 2,
  },
  {
    topic: 'security', d: 'MIDDLE', tags: ['xss', 'hujumlar'],
    q: "XSS (Cross-Site Scripting) hujumi nima?",
    a: "Hujumchi saytga zararli JavaScript kodini kiritadi va u boshqa foydalanuvchilar brauzerida ishlaydi (cookie yoki sessiyani o'g'irlash mumkin). Himoya: chiqishni escape qilish, CSP, httpOnly cookie.",
    e: "React kabi freymvorklar matnni odatda avtomatik escape qiladi, lekin dangerouslySetInnerHTML xavfli.",
    o: ["Serverni o'chirib qo'yish hujumi", "Saytga kiritilgan zararli JS boshqa foydalanuvchilar brauzerida ishga tushadi", "Parolni taxmin qilish hujumi", "Bazani o'chirish hujumi"], c: 1,
  },
  {
    topic: 'security', d: 'MIDDLE', tags: ['csrf', 'hujumlar'],
    q: "CSRF hujumi nima va undan qanday himoyalanish mumkin?",
    a: "Foydalanuvchi tizimga kirgan paytda, hujumchi uning brauzeri orqali o'z nomidan so'rov yuborishga majburlaydi. Himoya: CSRF token, SameSite cookie, Origin/Referer tekshiruvi.",
    e: "Brauzer cookie'ni avtomatik yuboradi. Shuning uchun faqat cookie'ga tayanadigan holat o'zgartiruvchi so'rovlar himoyasiz bo'ladi.",
    o: ["Parolni taxmin qilish", "Foydalanuvchi brauzeri orqali uning nomidan soxta so'rov yuborish; himoya: CSRF token va SameSite", "Serverga ko'p so'rov yuborib to'xtatish", "Ma'lumotni shifrlash usuli"], c: 1,
  },
  {
    topic: 'security', d: 'MIDDLE', tags: ['https', 'tls'],
    q: "HTTPS qanday xavfsizlikni ta'minlaydi?",
    a: "TLS orqali uch narsani: shifrlash (ma'lumotni uchinchi tomon o'qiy olmaydi), yaxlitlik (o'zgartirib bo'lmaydi) va server haqiqiyligini tasdiqlash (sertifikat orqali).",
    e: "HTTPS faqat tarmoqdagi uzatishni himoyalaydi. U serverdagi zaifliklarni (masalan, SQL injection) bartaraf etmaydi.",
    o: ["Saytni hujumlardan to'liq himoya qiladi", "Shifrlash, yaxlitlik va server haqiqiyligini ta'minlaydi", "Faqat saytni tezlashtiradi", "Faqat reklamani bloklaydi"], c: 1,
  },
  {
    topic: 'security', d: 'SENIOR', tags: ['cors', 'brauzer'],
    q: "CORS nima? U serverni himoya qilish vositasimi?",
    a: "CORS: brauzerning qoidasi, boshqa origindan kelgan javoblarni sahifa JavaScript'iga o'qishga ruxsat berish yoki bermaslikni belgilaydi. Bu serverni himoya qilmaydi (curl yoki Postman uni aylanib o'tadi), faqat brauzerdagi foydalanuvchini himoyalaydi.",
    e: "Server tomonda autentifikatsiya va avtorizatsiya baribir majburiy. CORS ularning o'rnini bosmaydi.",
    o: ["Serverni hujumlardan himoya qiluvchi firewall", "Parollarni shifrlash usuli", "Brauzerdagi origin qoidasi, serverni himoya qilmaydi", "Ma'lumotlar bazasi sozlamasi"], c: 2,
  },

  // ============ MOBIL (5) ============
  {
    topic: 'mobile', d: 'JUNIOR', tags: ['asoslar'],
    q: "Native va cross-platform (Flutter, React Native) mobil ilovalarning asosiy farqi nima?",
    a: "Native ilova har platforma uchun o'z tilida (Kotlin/Swift) yoziladi, eng yuqori tezlik va to'liq imkoniyat beradi. Cross-platform bitta kod bazasi bilan ikkala platformaga chiqish imkonini beradi.",
    e: "Cross-platform ishlab chiqish vaqtini va xarajatni kamaytiradi, lekin ayrim platforma imkoniyatlari uchun native kod kerak bo'lishi mumkin.",
    o: ["Farqi yo'q", "Native faqat web uchun", "Cross-platform har platforma uchun alohida kod talab qiladi", "Native — platformaning o'z tilida, cross-platform — bitta kod bazasi bilan ikki platformaga"], c: 3,
  },
  {
    topic: 'mobile', d: 'JUNIOR', tags: ['android'],
    q: "Android'da Activity nima?",
    a: "Foydalanuvchi interfeysi bilan ishlaydigan bitta ekran. U o'z hayot sikliga (onCreate, onStart, onResume, onPause, onStop, onDestroy) ega.",
    e: "Hayot siklini bilish muhim: masalan, ekran aylantirilganda Activity qayta yaratiladi va holatni saqlash kerak bo'ladi.",
    o: ["Ma'lumotlar bazasi", "Foydalanuvchi interfeysi uchun bitta ekran, o'z hayot siklini ega", "Tarmoq kutubxonasi", "Ilovaning ikonkasi"], c: 1,
  },
  {
    topic: 'mobile', d: 'MIDDLE', tags: ['flutter'],
    q: "Flutter'da StatelessWidget va StatefulWidget o'rtasidagi farq nima?",
    a: "StatelessWidget o'zgarmas: faqat berilgan ma'lumotga qarab chiziladi. StatefulWidget ichki holatga (state) ega va setState bilan holat o'zgarganda qayta chiziladi.",
    e: "Hisoblagich, forma maydoni kabi vaqt o'tishi bilan o'zgaradigan interfeyslar StatefulWidget talab qiladi.",
    o: ["StatefulWidget o'zgarmas, StatelessWidget holatga ega", "Ikkalasi bir xil", "StatelessWidget o'zgarmas, StatefulWidget esa ichki holatga ega va o'zgarganda qayta chiziladi", "StatefulWidget faqat animatsiya uchun"], c: 2,
  },
  {
    topic: 'mobile', d: 'MIDDLE', tags: ['offline', 'saqlash'],
    q: "Mobil ilovada ma'lumotni offline (qurilmada) saqlashning qanday usullari bor?",
    a: "Kichik sozlamalar uchun key-value (SharedPreferences, UserDefaults), tuzilgan ma'lumotlar uchun lokal baza (SQLite, Room, Realm), fayllar uchun fayl tizimi.",
    e: "Maxfiy ma'lumotlar (token, parol) uchun platformaning xavfsiz saqlagichi (Keychain, Keystore) ishlatiladi.",
    o: ["Faqat server orqali", "Key-value, lokal baza (SQLite/Room/Realm) va fayl tizimi", "Faqat RAM'da", "Hech qanday usul yo'q"], c: 1,
  },
  {
    topic: 'mobile', d: 'SENIOR', tags: ['react-native', 'arxitektura'],
    q: "React Native'da 'bridge' nima va yangi arxitektura (JSI) nimani o'zgartirdi?",
    a: "Eski arxitekturada JavaScript va native qism o'rtasida xabarlar asinxron, JSON ko'rinishida bridge orqali uzatilardi. JSI JavaScript'ga native obyektlarga to'g'ridan-to'g'ri havola berib, serializatsiyasiz sinxron chaqiruvga imkon beradi.",
    e: "Natijada ko'p xabar almashadigan ilovalarda kechikish kamayadi va ishlash tezligi oshadi.",
    o: ["Bridge — Wi-Fi sozlamasi", "Eski bridge xabarlarni asinxron JSON bilan uzatardi, JSI esa to'g'ridan-to'g'ri sinxron chaqiruvga imkon beradi", "JSI faqat dizayn uchun", "Yangi arxitektura JavaScript'dan voz kechadi"], c: 1,
  },

  // ============ DATA VA AI (5) ============
  {
    topic: 'data-ai', d: 'JUNIOR', tags: ['ml', 'asoslar'],
    q: "Mashinali o'rganishda supervised va unsupervised learning o'rtasidagi farq nima?",
    a: "Supervised: model javoblari (yorliqlari) ma'lum ma'lumotlarda o'qitiladi (masalan, spam/spam emas). Unsupervised: yorliqsiz ma'lumotlardan yashirin tuzilmalarni (masalan, klasterlarni) topadi.",
    e: "Klassifikatsiya va regressiya supervised'ga, klasterlash esa unsupervised'ga misol.",
    o: ["Supervised yorliqli ma'lumotlarda o'qitiladi, unsupervised yorliqsiz ma'lumotlardan tuzilma topadi", "Farqi yo'q", "Unsupervised yorliqli ma'lumot talab qiladi", "Supervised faqat rasmlar bilan ishlaydi"], c: 0,
  },
  {
    topic: 'data-ai', d: 'JUNIOR', tags: ['ml', 'asoslar'],
    q: "Overfitting (haddan tashqari moslashish) nima?",
    a: "Model o'quv ma'lumotlarini shu qadar yodlab oladiki, yangi (ko'rilmagan) ma'lumotlarda yomon ishlaydi: o'quvda xatolik past, testda yuqori.",
    e: "Yechimlar: ko'proq ma'lumot, oddiyroq model, regularizatsiya, dropout, erta to'xtatish (early stopping).",
    o: ["Model juda sekin o'qitilishi", "Model o'quv ma'lumotini yodlab oladi va yangi ma'lumotda yomon ishlaydi", "Ma'lumotning yetishmasligi", "Modelning juda kichik bo'lishi"], c: 1,
  },
  {
    topic: 'data-ai', d: 'MIDDLE', tags: ['ml', 'baholash'],
    q: "Ma'lumotlar nima uchun train, validation va test to'plamlariga bo'linadi?",
    a: "Train: modelni o'qitish. Validation: giperparametrlarni sozlash va modelni tanlash. Test: yakuniy, xolis baholash uchun, u o'qitish davomida umuman ishlatilmaydi.",
    e: "Agar testda sozlasangiz, natija 'sizib' o'tadi (data leakage) va real sifat balandroq ko'rinadi.",
    o: ["Faqat tezlik uchun", "Train'da o'qitiladi, validation'da sozlanadi, test'da xolis baholanadi", "Uchalasi bir xil vazifani bajaradi", "Faqat xotirani tejash uchun"], c: 1,
  },
  {
    topic: 'data-ai', d: 'MIDDLE', tags: ['ml', 'baholash'],
    q: "Precision va recall o'rtasidagi farq nima?",
    a: "Precision = TP / (TP + FP): modelning 'ha' degan javoblarining qanchasi to'g'ri. Recall = TP / (TP + FN): haqiqiy 'ha'larning qanchasini model topdi.",
    e: "Kasallikni aniqlashda recall muhimroq (kasalni o'tkazib yubormaslik), spam filtrida esa precision (oddiy xatni spam qilmaslik).",
    o: ["Ikkalasi bir xil", "Precision: topilganlarning to'g'riligi, recall: haqiqiylarning qanchasi topilgani", "Recall: topilganlarning to'g'riligi, precision: topilgan miqdor", "Faqat regressiyada ishlatiladi"], c: 1,
  },
  {
    topic: 'data-ai', d: 'SENIOR', tags: ['llm', 'rag'],
    q: "RAG (Retrieval-Augmented Generation) nima va qanday muammoni hal qiladi?",
    a: "LLM javob berishdan oldin tashqi bilim bazasidan tegishli hujjatlarni qidirib, kontekstga qo'shadi. Bu yangi yoki maxsus ma'lumotdan foydalanishga imkon beradi va to'qima javoblarni (gallyutsinatsiya) kamaytiradi.",
    e: "Odatda hujjatlar embedding'larga aylantirilib vektor bazasida saqlanadi, so'rovga eng yaqinlari topiladi va promptga qo'shiladi.",
    o: ["Modelni noldan qayta o'qitish usuli", "LLM'dan oldin bilim bazasidan tegishli hujjatlarni topib, kontekstga qo'shish", "Rasm yaratish usuli", "Ma'lumotlarni shifrlash"], c: 1,
  },

  // ============ SOFT SKILLS (6) ============
  {
    topic: 'soft-skills', d: 'JUNIOR', tags: ['intervyu'],
    q: "Intervyuda \"O'zingiz haqingizda gapirib bering\" degan savolga qanday javob berish kerak?",
    a: "1-2 daqiqada qisqa, tuzilgan javob: hozirgi kasbiy holat, asosiy tajriba va yutuqlar, nima uchun aynan shu lavozim. Hayotingizni boshidan hikoya qilmang.",
    e: "Bu savol sizni taqdim etish imkoniyati. Javobni lavozim talablariga moslab tayyorlab boring.",
    o: ["Butun hayotingizni bolalikdan boshlab batafsil aytish", "Qisqa va tuzilgan: kasbiy holat, asosiy tajriba va nega bu lavozim", "Javob bermaslik", "Faqat oilangiz haqida gapirish"], c: 1,
  },
  {
    topic: 'soft-skills', d: 'JUNIOR', tags: ['intervyu', 'star'],
    q: "Xulq-atvor savollariga javobda STAR usuli nima?",
    a: "Situation (vaziyat), Task (vazifa), Action (siz qilgan harakat), Result (natija). Javobni shu tartibda tuzib, aniq misol bilan berish usuli.",
    e: "Natijani raqamlar bilan ifodalash javobni ishonarliroq qiladi, masalan, 'yuklanish vaqtini 40% ga qisqartirdim'.",
    o: ["Situation, Task, Action, Result", "Start, Test, Ask, Repeat", "Skill, Time, Answer, Rating", "Savolni takrorlash usuli"], c: 0,
  },
  {
    topic: 'soft-skills', d: 'MIDDLE', tags: ['jamoa', 'muloqot'],
    q: "Jamoadoshingiz bilan texnik masalada kelishmovchilik chiqsa, qanday yo'l tutasiz?",
    a: "Avval uning fikrini tinglab, tushunganimni tasdiqlayman. Keyin gapni shaxsdan emas, dalil va ma'lumotga (benchmark, talablar) olib boraman. Kelisha olmasak, tech lead yoki jamoaviy qaror bilan hal qilaman.",
    e: "Maqsad 'g'alaba qozonish' emas, mahsulot uchun eng yaxshi yechimni topish. Qaror qabul qilingach, hamma unga amal qiladi.",
    o: ["Bahsni to'xtatib, jamoadoshim bilan gaplashmay qo'yaman", "O'z fikrimni majburlayman", "Tinglayman, dalillarga tayanaman, kerak bo'lsa tech lead bilan hal qilamiz", "Menejerga shikoyat qilaman"], c: 2,
  },
  {
    topic: 'soft-skills', d: 'MIDDLE', tags: ['intervyu'],
    q: "Intervyuda bilmaydigan savolga duch kelsangiz nima qilasiz?",
    a: "Halol ayting, bilmasligingizni yashirmang, lekin to'xtab qolmang: bilganingiz bilan bog'liq narsani ayting, mantiqiy fikrlash jarayonini ko'rsating va qanday o'rganishingizni tushuntiring.",
    e: "Intervyuer ko'pincha aniq javobdan ko'ra siz qanday fikrlashingiz va qiyinchilikka qanday munosabatda bo'lishingizni kuzatadi.",
    o: ["O'ylab topilgan javob berish", "Halol aytib, fikrlash jarayonini va qanday o'rganishimni ko'rsataman", "Jim turaman", "Intervyuni tark etaman"], c: 1,
  },
  {
    topic: 'soft-skills', d: 'MIDDLE', tags: ['code-review', 'muloqot'],
    q: "Code review'da berilgan tanqidiy fikr-mulohazani qanday qabul qilish kerak?",
    a: "Fikrni shaxsga emas, kodga qaratilgan deb qabul qilish, savollar berib aniqlashtirish, asosli bo'lsa tuzatish va rahmat aytish. Rozi bo'lmasangiz, dalil bilan muloyim tushuntirish.",
    e: "Code review jamoaviy o'rganish vositasi. Tanqidga ochiq bo'lish tezroq o'sishga yordam beradi.",
    o: ["Har bir fikrga shaxsiy hujum sifatida javob berish", "Kodga qaratilgan deb qabul qilish, aniqlashtirish va asosli bo'lsa tuzatish", "Hamma izohni e'tiborsiz qoldirish", "Reviewer'ni almashtirishni so'rash"], c: 1,
  },
  {
    topic: 'soft-skills', d: 'SENIOR', tags: ['tech-debt', 'muloqot'],
    q: "Texnik qarzni (tech debt) biznes tomoniga/menejerga qanday tushuntirasiz?",
    a: "Texnik tilda emas, biznes ta'siri tilida: qarz tezlikni qancha sekinlashtirmoqda, xatolar va to'xtashlar xavfini qanday oshirmoqda, uni hal qilish qancha vaqt oladi va nimani tejaydi. Aniq raqam va variantlar bilan.",
    e: "Masalan: 'Bu modul tufayli har yangi funksiya 30% uzoqroq olinadi. 2 haftalik refaktoring keyingi choraklarda shuni tiklaydi.'",
    o: ["Faqat murakkab texnik atamalar bilan", "Ko'rsatmay, shunchaki vaqt so'rayman", "Biznes ta'sirida: tezlik, xavf, narx va foyda aniq raqamlar bilan", "Menejerga tushuntirmayman, o'zim jim tuzataman"], c: 2,
  },
];
