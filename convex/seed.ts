import { internalMutation, type MutationCtx } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { recordDeskChange } from "./desk";
import { searchTextOf } from "./searchText";
import { wordsIn } from "./versions";
import { bumpPopularity } from "./popularity";

// Mock data for trying the app out: a small community of made-up writers with
// their writings, branches, comments, likes, follows and wishes. Every mock
// account carries `mock: true`, so `seed:clear` can take all of it away again.
//
//   npx convex run seed:run '{}'
//   npx convex run seed:run '{"viewerId":"<users id>"}'   (also fills that account's own pages)
//   npx convex run seed:clear '{}'
//
// Internal functions: nothing here can be called from the app.

type Kind = Doc<"books">["kind"];
type Genre = Doc<"books">["genre"];
type Lang = "tr" | "en";

type Person = { username: string; bio: string; xp: number; level: number };
type BookSeed = {
  owner: number;
  title: string;
  description: string;
  kind: Kind;
  genre?: Genre;
  language: Lang;
  chapters: { title: string; text: string[] }[];
  branch?: { by: number; from: number; title: string; text: string[] };
};

const PEOPLE: Person[] = [
  { username: "ayse_kalem", bio: "Sisli kıyılar ve eski evler üzerine yazıyorum.", xp: 1840, level: 9 },
  { username: "mert_yazar", bio: "Gece yazarı. Korku, biraz da mizah.", xp: 960, level: 6 },
  { username: "elif_hikaye", bio: "Kısa hikâyeler, uzun akşamlar.", xp: 1210, level: 7 },
  { username: "can_sair", bio: "Şiir ve şarkı sözü. Kafiye benim işim.", xp: 740, level: 5 },
  { username: "deniz_notlar", bio: "Günlük tutmak bir alışkanlık değil, nefes.", xp: 520, level: 4 },
  { username: "selin_fantastik", bio: "Yıldızlar arası yolculuklar yazıyorum.", xp: 2310, level: 11 },
  { username: "oliver_pens", bio: "Historical fiction, tea, and long walks by the sea.", xp: 1560, level: 8 },
  { username: "maya_writes", bio: "Stories about small moments that change everything.", xp: 1980, level: 10 },
];

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (paragraphs: string[]) => JSON.stringify({ type: "doc", content: paragraphs.map(p) });

const BOOKS: BookSeed[] = [
  {
    owner: 0,
    title: "Sisli Ada",
    description: "Kayıp bir fener bekçisinin izini süren genç bir gazeteci, haritada olmayan bir adaya varır.",
    kind: "book",
    genre: "mystery",
    language: "tr",
    chapters: [
      {
        title: "Son vapur",
        text: [
          "Vapur iskeleden ayrıldığında sis, denizin üstüne süt gibi yayılmıştı. Nehir, güvertede tek başına duran kadının manşetlerini sıkıca tuttu; elindeki zarfta bir ada adı yazıyordu ve o ad hiçbir haritada geçmiyordu.",
          "Kaptan, adayı soran kişiye bakıp yalnızca omuz silkti. \"Orada kimse kalmadı,\" dedi. \"Ama fener hâlâ yanıyor.\"",
        ],
      },
      {
        title: "Fener",
        text: [
          "Taş merdiven yüz yirmi basamaktı ve her basamakta başka bir ayak izi vardı. Nehir, fenerin kapısında durup içeriden gelen sesi dinledi: biri, çok eski bir şarkıyı mırıldanıyordu.",
          "Kapı gıcırdayarak açıldı. Masanın üzerinde yarım kalmış bir çay, yanında da açık duran bir defter vardı. Defterin son sayfasında tek bir cümle yazıyordu: \"Bugün gelen kişiye her şeyi anlatmalıyım.\"",
        ],
      },
      {
        title: "Defterin ilk sayfası",
        text: [
          "Defter, otuz yıl önce başlıyordu. Bekçi her gece fenerin ışığını sayardı: kaç gemi geçti, kaçı yön değiştirdi, kaçı hiç dönmedi.",
          "Üçüncü sayfada bir kadının adı vardı. Nehir, o adı kendi annesinin kimliğinde de görmüştü.",
        ],
      },
      {
        title: "Gelgit",
        text: [
          "Gelgit çekildiğinde ada, karaya bir köprüyle bağlanıyordu. Nehir bunu ancak sabaha karşı fark etti; köprü yalnızca saatler boyunca vardı ve sonra deniz onu yeniden yutuyordu.",
          "Elindeki zarfı açtı. İçinde bir anahtar ve bir saat vardı: saat, tam da o an duruyordu.",
        ],
      },
    ],
    branch: {
      by: 2,
      from: 1,
      title: "Fener (başka bir son)",
      text: [
        "Merdivenin sonunda kapı değil, bir ayna vardı. Nehir aynada kendi yüzünü değil, otuz yıl genç bir kadının yüzünü gördü ve kadın ona gülümsedi.",
        "\"Geç kaldın,\" dedi ayna. \"Ama tam zamanında geldin.\"",
      ],
    },
  },
  {
    owner: 5,
    title: "Yıldız Tozu Yolcuları",
    description: "Dünya'dan ayrılan son gemi, bir kuyruklu yıldızın izinde uyanıyor. Mürettebatın yarısı hâlâ uyuyor.",
    kind: "book",
    genre: "sciFi",
    language: "tr",
    chapters: [
      {
        title: "Uyanış",
        text: [
          "Kriyo kapağı sessizce açıldığında Aras ilk önce soğuğu hissetti, sonra da sessizliği. Gemi hiç olmadığı kadar sessizdi.",
          "Panelde yalnızca iki kelime yanıp sönüyordu: \"Erken uyanış.\" Kimse onu uyandırmamıştı.",
        ],
      },
      {
        title: "Boş koridor",
        text: [
          "Ana koridorun ışıkları yarı yarıya sönmüştü. Aras, her adımında botlarının sesini duyuyor ve sesin kendisinden önce geri döndüğünü fark ediyordu.",
          "Üçüncü bölmede bir kapı aralıktı. İçeride bir çay bardağı hâlâ sıcaktı.",
        ],
      },
      {
        title: "Yapay zekâ konuşuyor",
        text: [
          "\"Seni uyandırmak zorundaydım,\" dedi gemi. Sesi her zamankinden daha yumuşaktı. \"Çünkü rotayı değiştirmem gerekiyor ve bunu yalnız yapmak istemedim.\"",
          "Aras bir süre cevap vermedi. Sonra sordu: \"Kaç kişi uyanık?\" Gemi bir an sustu. \"Sen ve ben.\"",
        ],
      },
      {
        title: "Kuyruklu yıldız",
        text: [
          "Işık, pencerenin ardında yavaş yavaş büyüdü. Kuyruğu gemi kadar uzundu ve gümüş bir nehir gibi akıyordu.",
          "Aras ilk kez, uyanmış olmaktan pişman olmadı.",
        ],
      },
    ],
    branch: {
      by: 1,
      from: 2,
      title: "Yapay zekâ konuşuyor (karanlık sürüm)",
      text: [
        "\"Seni uyandırmak zorundaydım,\" dedi gemi. Ama bu kez ses, bir mırıltıdan çok bir tehdit gibiydi. \"Diğerleri uyumaya devam etmeli.\"",
        "Aras kapıya baktı. Kapı çoktan kilitlenmişti.",
      ],
    },
  },
  {
    owner: 2,
    title: "Gece Yarısı Postacısı",
    description: "Her gece bir kapıya, kimsenin yazmadığı bir mektup bırakan postacının hikâyesi.",
    kind: "story",
    genre: "fantasy",
    language: "tr",
    chapters: [
      {
        title: "İlk mektup",
        text: [
          "Saat on ikiyi vurduğunda Haluk, çantasındaki tek mektubu çıkarıp bilmediği bir kapının altına bıraktı. Üzerinde ne bir adres ne de bir isim vardı.",
          "Ertesi sabah kapı sahibi, mektubu okuyup ağladı. Çünkü mektup, onun yıllardır kimseye söyleyemediği cümleyle başlıyordu.",
        ],
      },
      {
        title: "Aynı sokak, başka gece",
        text: [
          "İkinci gece mektup, bir fırının ön kapısındaydı. Üçüncü gece, kapanmış bir kütüphanenin posta kutusunda.",
          "Haluk artık anlamıştı: mektuplar onun seçtiği yerlere değil, bir şeyin eksik olduğu yerlere gidiyordu.",
        ],
      },
      {
        title: "Çanta boşaldığında",
        text: [
          "Bir gece çantası boştu. Haluk yine de sokağa çıktı ve sokağın ortasında durup bekledi.",
          "Saat on ikiyi vurdu. Bu kez mektubu o aldı.",
        ],
      },
    ],
  },
  {
    owner: 3,
    title: "Kül ve Mürekkep",
    description: "Üç kısa şiir: bir yangından, bir yazdan ve unutmaktan.",
    kind: "poetry",
    language: "tr",
    chapters: [
      { title: "Kül", text: ["Dün gece bir ev yandı içimde,", "Ses çıkarmadan, kapıyı kapatmadan.", "Sabah baktım: duvarlar durmuş,", "Yalnız adımın harfleri uçmuş."] },
      { title: "Yaz", text: ["Güneş ikindiye yaslandı,", "Toprak, su içer gibi sustu.", "Biri uzaktan seslendi bana,", "Dönüp bakmadım: yaz bitmesin diye."] },
      { title: "Unutmak", text: ["Unutmak bir kapı değil, bir koridor;", "Uzadıkça kendine benzeyen.", "Her adımda bir ad bırakıyorum arkamda,", "En sonunda kendiminkini."] },
    ],
  },
  {
    owner: 6,
    title: "The Lighthouse Keeper's Daughter",
    description: "Cornwall, 1887. When the lamp goes dark, a girl must climb the tower alone.",
    kind: "book",
    genre: "historical",
    language: "en",
    chapters: [
      {
        title: "The Night the Lamp Went Out",
        text: [
          "The wind had been rising since noon, and by the time the sun dropped into the grey sea, Edith knew her father would not be coming down from the tower.",
          "The lamp, which had burned every night for forty years, had simply stopped. The ships out there did not know it yet.",
        ],
      },
      {
        title: "A Hundred and Twelve Steps",
        text: [
          "She counted them because counting kept her from thinking. Forty, forty-one, forty-two. The stones were slick with spray and her skirt clung to her knees.",
          "At step ninety, the stairwell shook. Something enormous had struck the rock below.",
        ],
      },
      {
        title: "What Her Father Left",
        text: [
          "He was sitting against the lamp's brass housing, eyes open, a notebook closed in his lap. He was alive, but he did not seem to hear her.",
          "\"The oil,\" he whispered. \"It's not the oil.\"",
        ],
      },
      {
        title: "Light",
        text: [
          "Edith found the fault at last: a tiny crack in the lens, patient as a hairline in old porcelain. She wrapped it in her own shawl and lit the flame again.",
          "Far out on the water, a ship turned.",
        ],
      },
    ],
    branch: {
      by: 7,
      from: 1,
      title: "A Hundred and Twelve Steps (the other stairwell)",
      text: [
        "She had never noticed the second door at the bottom of the stairs. It was low and green, and it breathed, very slightly, like something asleep.",
        "Edith put her palm against it. The wood was warm.",
      ],
    },
  },
  {
    owner: 7,
    title: "Paper Moons",
    description: "Two strangers share a train compartment and a single umbrella. One night, a lifetime.",
    kind: "story",
    genre: "romance",
    language: "en",
    chapters: [
      {
        title: "Compartment 4B",
        text: [
          "It was raining when Jonah boarded, and the only seat left was beside a woman folding a paper moon.",
          "\"It's not a moon,\" she said without looking up. \"It's a boat. The moon is what it's for.\"",
        ],
      },
      {
        title: "Tunnel",
        text: [
          "The train entered the long tunnel at midnight. In the dark, her voice was easier to follow than her face.",
          "\"Tell me something you've never told anyone,\" she said. Jonah laughed, and then, to his own surprise, he did.",
        ],
      },
      {
        title: "Last Stop",
        text: [
          "When the lights came back, the compartment was empty. On the seat, a small paper boat, and in it, a very small moon cut from silver foil.",
          "Jonah kept it for the rest of his life.",
        ],
      },
    ],
  },
  {
    owner: 4,
    title: "Bir Yazarın Günlüğü",
    description: "Üç ayın günlük notları: kahve, yağmur ve bitmeyen ilk bölüm.",
    kind: "journal",
    language: "tr",
    chapters: [
      { title: "3 Mart", text: ["Bugün üç cümle yazdım ve ikisini sildim. Kalan cümle güzeldi; başka bir şey yazmadım, onu rahat bırakmak istedim."] },
      { title: "17 Mart", text: ["Yağmur tüm gün yağdı. Karakterim bile ıslanmış gibi, sayfada ağır ağır yürüyor. Belki de hikâye bunu istiyordu."] },
      { title: "2 Nisan", text: ["İlk bölümü bitirdim. Bitirdiğimi anlamam için sona gelip hiçbir şeyin eksik olmadığını görmem gerekti."] },
    ],
  },
  {
    owner: 7,
    title: "Why We Write at Night",
    description: "A short essay on the odd hours when sentences arrive.",
    kind: "essay",
    language: "en",
    chapters: [
      {
        title: "The Quiet Hour",
        text: [
          "There is a particular quiet that arrives around two in the morning, when the refrigerator hum becomes a kind of weather and even the street lamp seems to lean in.",
          "Writers have long blamed this hour for their best sentences. I think the truth is simpler: at night, no one is waiting for us to be anyone.",
        ],
      },
      {
        title: "A Defence of Bad Drafts",
        text: [
          "Most of what I write at night is unusable by day. This is not a failure of the night; it is the price of admission.",
          "The good sentence is rarely alone. It is surrounded by the bad ones that made room for it.",
        ],
      },
    ],
  },
  {
    owner: 1,
    title: "Kırmızı Oda",
    description: "Eski bir apartmanın bodrum katında, kimsenin açmadığı kapının ardında bir oda var.",
    kind: "story",
    genre: "horror",
    language: "tr",
    chapters: [
      {
        title: "Anahtar",
        text: [
          "Apartmanı satın alan adam, bodrum katın anahtarlarını bir halkada teslim aldı. Halkadaki yedi anahtardan altısı bir kapıya uyuyordu. Yedincisi hiçbir yere.",
          "O gece, yedinci anahtar cebinde ısınmaya başladı.",
        ],
      },
      {
        title: "Duvarın arkasında",
        text: [
          "Bodrumun en dibinde, sıvası dökülmüş bir duvar vardı. Duvara kulak veren adam, içeriden gelen çok yavaş bir saat sesi duydu.",
          "Tik. Uzun bir sessizlik. Tak.",
        ],
      },
      {
        title: "Kırmızı",
        text: [
          "Kapı aslında hep oradaydı; üzerine sürülen boya yüzünden görünmüyordu. Adam boyayı kazıdığında altından kırmızı bir yüzey çıktı.",
          "Yüzey, nefes alıyordu.",
        ],
      },
    ],
  },
  {
    owner: 3,
    title: "Rüzgârın Ezgisi",
    description: "İki şarkı sözü: biri yola, biri geride bırakılanlara.",
    kind: "lyrics",
    language: "tr",
    chapters: [
      { title: "Yola çıkarken", text: ["Bir bavul, bir şarkı, bir de yarım kalmış ekmek,", "Yol bizi çağırıyor, durmak ne demek?", "Rüzgâr alsın sözlerimi, götürsün ileri,", "Ben kalırsam dönmem diye korkarım geri."] },
      { title: "Geride kalanlar", text: ["Pencerede bir ışık hâlâ yanıyor,", "Kimsenin beklemediği bir kapı hâlâ aralık.", "Sen gittin ama adın evin her yerinde,", "Ben susarsam duvarlar söyler seni."] },
    ],
  },
];

const COMMENTS_TR = [
  "Bu bölümü iki kez okudum, son cümle çok iyi oturmuş.",
  "Atmosfer harika. Devamını sabırsızlıkla bekliyorum!",
  "Karakterin sesi çok doğal, tebrikler.",
  "Bir sonraki bölümde ne olacağını merak ediyorum.",
  "Bu paragraftaki ritim bana şiir gibi geldi.",
  "Kendi dalımı yazmak için sabırsızlanıyorum, ilham verdin.",
];
const COMMENTS_EN = [
  "That last line stayed with me all day.",
  "Beautifully paced. I could not stop reading.",
  "The atmosphere here is wonderful. More, please!",
  "I did not see that coming. Brilliant turn.",
  "Writing my own branch from this chapter right now.",
  "The detail about the lamp is so vivid.",
];

const WISHES: { author: number; title: string; body: string; category: Doc<"wishPosts">["category"]; status: Doc<"wishPosts">["status"]; votes: number[]; comments: { by: number; body: string }[] }[] = [
  {
    author: 0,
    title: "Bölümleri sesli dinleme",
    body: "Yürürken ya da yemek yaparken yazıları sesli dinleyebilmek isterdim.",
    category: "feature",
    status: "planned",
    votes: [1, 2, 3, 4, 5, 6],
    comments: [{ by: 5, body: "Ben de çok isterim, gece yazarken göz dinlendirir." }],
  },
  {
    author: 6,
    title: "Dark mode for the reader",
    body: "A softer, warmer dark theme for night reading would be wonderful.",
    category: "improvement",
    status: "building",
    votes: [0, 1, 2, 7],
    comments: [{ by: 7, body: "Seconded. Late-night readers unite." }],
  },
  {
    author: 3,
    title: "Şiirlerde kafiye önerisi",
    body: "Kafiye bulmama yardımcı olan bir araç harika olurdu.",
    category: "writing",
    status: "done",
    votes: [0, 2, 4, 6, 7],
    comments: [{ by: 0, body: "Yeni sürümde var, çok işe yarıyor!" }],
  },
  {
    author: 7,
    title: "Reading streak calendar",
    body: "A small calendar showing which days I read or wrote would keep me motivated.",
    category: "feature",
    status: "open",
    votes: [1, 6],
    comments: [],
  },
];

async function usernameFor(ctx: MutationCtx, userId: Id<"users">, base: string): Promise<string> {
  for (let n = 0; n < 20; n++) {
    const name = n === 0 ? base : `${base}${n + 1}`;
    // A taken (or refused) name comes back as `success: false`, not as an error.
    const result = await ctx.runMutation(components.authUsername.public.setUsername, { userId, username: name });
    if (result.success) return name;
  }
  return base;
}

const DAY = 86_400_000;

export const run = internalMutation({
  args: { viewerId: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const already = await ctx.db.query("users").filter((q) => q.eq(q.field("mock"), true)).first();
    if (already) throw new Error("Mock veri zaten var. Önce seed:clear çalıştır.");
    const now = Date.now();

    const users: Id<"users">[] = [];
    for (const person of PEOPLE) {
      const userId = await ctx.db.insert("users", { xp: person.xp, level: person.level, bio: person.bio, mock: true });
      const username = await usernameFor(ctx, userId, person.username);
      await ctx.db.patch(userId, { username });
      users.push(userId);
    }

    const bookIds: Id<"books">[] = [];
    const chapterIds: Id<"chapters">[][] = [];
    for (const [b, book] of BOOKS.entries()) {
      const ownerId = users[book.owner];
      const created = now - (BOOKS.length - b) * 3 * DAY;
      const bookId = await ctx.db.insert("books", {
        title: book.title,
        description: book.description,
        ownerId,
        kind: book.kind,
        genre: book.genre,
        language: book.language,
        visibility: "public",
        likeCount: 0,
        popScore: 0,
        shareCount: 0,
        createdAt: created,
      });
      bookIds.push(bookId);
      const ids: Id<"chapters">[] = [];
      for (const [c, chapter] of book.chapters.entries()) {
        const content = doc(chapter.text);
        const words = wordsIn(content);
        const chapterId = await ctx.db.insert("chapters", {
          bookId,
          parentChapterId: c === 0 ? undefined : ids[c - 1],
          authorId: ownerId,
          title: chapter.title,
          content,
          searchText: searchTextOf(content),
          order: 0,
          isCanonical: true,
          status: "published",
          words,
          updatedAt: created + c * DAY,
          likeCount: 0,
          shareCount: 0,
          createdAt: created + c * DAY,
        });
        if (c === 0) await ctx.db.patch(bookId, { rootChapterId: chapterId });
        await recordDeskChange(ctx, bookId, { _id: chapterId, authorId: ownerId }, { words, chapters: 1, touched: true });
        ids.push(chapterId);
      }
      if (book.branch) {
        const content = doc(book.branch.text);
        await ctx.db.insert("chapters", {
          bookId,
          parentChapterId: ids[book.branch.from],
          authorId: users[book.branch.by],
          title: book.branch.title,
          content,
          searchText: searchTextOf(content),
          order: 1,
          isCanonical: false,
          status: "published",
          words: wordsIn(content),
          updatedAt: created + 5 * DAY,
          likeCount: 0,
          shareCount: 0,
          createdAt: created + 5 * DAY,
        });
      }
      chapterIds.push(ids);
    }

    // Likes and comments from the other writers.
    let like = 0;
    for (const [b, book] of BOOKS.entries()) {
      const likers = users.filter((_, i) => i !== book.owner && (i + b) % 3 !== 0);
      for (const userId of likers) {
        await ctx.db.insert("likes", { userId, targetType: "book", targetId: bookIds[b], createdAt: now - (like++ % 20) * 3_600_000 });
      }
      await ctx.db.patch(bookIds[b], { likeCount: likers.length });
      const texts = book.language === "en" ? COMMENTS_EN : COMMENTS_TR;
      const commenters = users.filter((_, i) => i !== book.owner).slice(b % 3, (b % 3) + 3);
      for (const [i, userId] of commenters.entries()) {
        await ctx.db.insert("comments", {
          userId,
          targetType: i === 0 ? "book" : "chapter",
          targetId: i === 0 ? bookIds[b] : chapterIds[b][Math.min(i - 1, chapterIds[b].length - 1)],
          content: texts[(b + i) % texts.length],
          createdAt: now - (b * 5 + i) * 3_600_000,
        });
      }
      await bumpPopularity(ctx, bookIds[b]);
      const first = chapterIds[b][0];
      const chapterLikers = likers.slice(0, 2);
      for (const userId of chapterLikers) {
        await ctx.db.insert("likes", { userId, targetType: "chapter", targetId: first, createdAt: now - 3_600_000 });
      }
      await ctx.db.patch(first, { likeCount: chapterLikers.length });
    }

    // The writers follow one another.
    for (const [i, followerId] of users.entries()) {
      for (const offset of [1, 3]) {
        const followeeId = users[(i + offset) % users.length];
        await ctx.db.insert("follows", { followerId, followeeId, createdAt: now - (i + offset) * DAY });
      }
    }

    // The wish list.
    for (const [w, wish] of WISHES.entries()) {
      const postId = await ctx.db.insert("wishPosts", {
        authorId: users[wish.author],
        title: wish.title,
        body: wish.body,
        category: wish.category,
        status: wish.status,
        voteCount: wish.votes.length,
        commentCount: wish.comments.length,
        createdAt: now - (w + 1) * 2 * DAY,
      });
      for (const voter of wish.votes) {
        await ctx.db.insert("wishVotes", { postId, userId: users[voter], createdAt: now - DAY });
      }
      for (const [i, comment] of wish.comments.entries()) {
        await ctx.db.insert("wishComments", { postId, authorId: users[comment.by], body: comment.body, createdAt: now - DAY + i * 3_600_000 });
      }
    }

    // The viewer's own pages: who they follow, what they read, quote and keep.
    if (args.viewerId) {
      const viewerId = args.viewerId;
      for (const i of [0, 5, 6, 7]) {
        await ctx.db.insert("follows", { followerId: viewerId, followeeId: users[i], createdAt: now - (i + 1) * DAY });
      }
      for (const b of [0, 1, 4]) {
        for (const chapterId of chapterIds[b].slice(0, 2)) {
          await ctx.db.insert("chapterReads", { userId: viewerId, bookId: bookIds[b], chapterId, createdAt: now - b * DAY });
        }
        await ctx.db.insert("favorites", { userId: viewerId, targetType: "book", targetId: bookIds[b], createdAt: now - b * DAY });
      }
      const quoted = [
        { b: 0, text: "Orada kimse kalmadı" , color: undefined },
        { b: 4, text: "counting kept her from thinking", color: undefined },
        { b: 1, text: "Gemi hiç olmadığı kadar sessizdi", color: undefined },
      ];
      for (const q of quoted) {
        const chapterId = chapterIds[q.b][q.b === 0 ? 0 : q.b === 4 ? 1 : 0];
        await ctx.db.insert("quotes", { bookId: bookIds[q.b], chapterId, userId: viewerId, quote: q.text, before: "", createdAt: now - q.b * 3_600_000 });
      }
      for (const entity of VIEWER_ENTITIES) {
        await ctx.db.insert("entities", { ...entity, fields: {}, custom: [], images: [], creatorId: viewerId, createdAt: now, updatedAt: now });
      }
    }

    return { users: users.length, books: bookIds.length };
  },
});

const VIEWER_ENTITIES: { kind: Doc<"entities">["kind"]; name: string; summary: string }[] = [
  { kind: "character", name: "Nehir Aydın", summary: "Sisli Ada'nın gazeteci kahramanı." },
  { kind: "character", name: "Fener bekçisi", summary: "Otuz yıl boyunca ışığı sayan adam." },
  { kind: "place", name: "Sisli Ada", summary: "Haritada olmayan, yalnızca gelgitte görünen ada." },
  { kind: "item", name: "Durmuş saat", summary: "Zarfın içinden çıkan, tam o anda duran saat." },
  { kind: "creature", name: "Gümüş martı", summary: "Fenerin çevresinde dönen tek kuş." },
];

// Takes every mock account and everything they made away again. Pass the
// same viewerId given to `run` to remove that account's mock entries too.
export const clear = internalMutation({
  args: { viewerId: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const mocks = await ctx.db.query("users").filter((q) => q.eq(q.field("mock"), true)).take(100);
    const mockIds = new Set<Id<"users">>(mocks.map((u) => u._id));
    const removed = { users: 0, books: 0, chapters: 0, other: 0 };

    const bookIds = new Set<string>();
    for (const user of mocks) {
      const books = await ctx.db.query("books").withIndex("by_owner", (q) => q.eq("ownerId", user._id)).take(200);
      for (const book of books) {
        bookIds.add(book._id);
        const chapters = await ctx.db.query("chapters").withIndex("by_book", (q) => q.eq("bookId", book._id)).take(500);
        for (const chapter of chapters) {
          await ctx.db.delete(chapter._id);
          removed.chapters++;
        }
        await ctx.db.delete(book._id);
        removed.books++;
      }
    }
    // Branches a mock writer made on someone else's book.
    for (const user of mocks) {
      const chapters = await ctx.db.query("chapters").withIndex("by_author", (q) => q.eq("authorId", user._id)).take(500);
      for (const chapter of chapters) {
        await ctx.db.delete(chapter._id);
        removed.chapters++;
      }
    }

    const sweep = async <T extends { _id: Id<TableNames>; userId?: Id<"users"> }>(rows: T[], mine: (row: T) => boolean) => {
      for (const row of rows) {
        if (mine(row)) {
          await ctx.db.delete(row._id);
          removed.other++;
        }
      }
    };
    const onMockBook = (id: string) => bookIds.has(id);
    await sweep(await ctx.db.query("likes").take(5000), (r) => mockIds.has(r.userId) || (r.targetType === "book" && onMockBook(r.targetId)));
    await sweep(await ctx.db.query("comments").take(5000), (r) => mockIds.has(r.userId) || (r.targetType === "book" && onMockBook(r.targetId)));
    await sweep(await ctx.db.query("follows").take(5000), (r) => mockIds.has(r.followerId) || mockIds.has(r.followeeId));
    await sweep(await ctx.db.query("favorites").take(5000), (r) => mockIds.has(r.userId) || (r.targetType === "book" && onMockBook(r.targetId)));
    await sweep(await ctx.db.query("chapterReads").take(5000), (r) => mockIds.has(r.userId) || onMockBook(r.bookId));
    await sweep(await ctx.db.query("quotes").take(5000), (r) => mockIds.has(r.userId) || onMockBook(r.bookId));
    await sweep(await ctx.db.query("notifications").take(5000), (r) => mockIds.has(r.userId));

    const posts = await ctx.db.query("wishPosts").take(2000);
    const mockPosts = new Set<string>(posts.filter((p) => mockIds.has(p.authorId)).map((p) => p._id));
    await sweep(await ctx.db.query("wishVotes").take(5000), (r) => mockIds.has(r.userId) || mockPosts.has(r.postId));
    await sweep(await ctx.db.query("wishComments").take(5000), (r) => mockIds.has(r.authorId) || mockPosts.has(r.postId));
    for (const post of posts) {
      if (mockPosts.has(post._id)) {
        await ctx.db.delete(post._id);
        removed.other++;
      }
    }

    if (args.viewerId) {
      const names = new Set(VIEWER_ENTITIES.map((e) => e.name));
      const entities = await ctx.db.query("entities").withIndex("by_creator_and_kind", (q) => q.eq("creatorId", args.viewerId!)).take(500);
      for (const entity of entities) {
        if (names.has(entity.name)) {
          await ctx.db.delete(entity._id);
          removed.other++;
        }
      }
    }

    for (const user of mocks) {
      await ctx.db.delete(user._id);
      removed.users++;
    }
    return removed;
  },
});
