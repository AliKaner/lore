import { describe, expect, test } from "vitest";
import { analyzeStanza, heard, rhymeHead, rhymeOf, schemeMisses, strong, syllables } from "./poetry";

describe("poetry", () => {
  test("Turkish syllables are vowels", () => {
    expect(syllables("tr", "Bir ihtiyar kadın oturmuş")).toBe(9);
    expect(syllables("tr", "Sis, ağır, durgun bir deniz!")).toBe(8);
    expect(syllables("en", "Twinkle twinkle little star")).toBe(7);
  });

  test("Turkish numbers are read aloud", () => {
    // "iki" 2, "yüz" 1, "yirmi" 2
    expect(syllables("tr", "2 gün")).toBe(3);
    expect(syllables("tr", "120 yıl")).toBe(1 + 2 + 1);
    // "bin dokuz yüz seksen dört" = 1 + 2 + 1 + 2 + 1
    expect(syllables("tr", "1984")).toBe(7);
    expect(syllables("tr", "2000")).toBe(3);
    expect(syllables("tr", "0")).toBe(2);
    // "3'ü" is "üç" + the suffix "ü"
    expect(syllables("tr", "3'ü")).toBe(2);
  });

  test("abbreviations are spelled out", () => {
    // te-be-me-me
    expect(syllables("tr", "TBMM")).toBe(8);
    // a-şe
    expect(syllables("tr", "A.Ş.")).toBe(3);
    // A word in capitals with vowels is a word.
    expect(syllables("tr", "SEN GELDİN")).toBe(3);
    expect(syllables("en", "BBC")).toBe(3);
    expect(syllables("en", "TV")).toBe(2);
  });

  test("dashes part words", () => {
    expect(syllables("tr", "kara-kuru gün")).toBe(5);
    expect(syllables("tr", "yandı—sustu")).toBe(4);
  });

  test("English syllables", () => {
    const counts: Record<string, number> = {
      walked: 1, wanted: 2, makes: 1, boxes: 2, table: 2, whale: 1, yes: 1, idea: 3, radio: 3, nation: 2, quality: 3,
      beautiful: 3, fire: 1, every: 2, poem: 2, people: 2, agreed: 2, played: 1, loved: 1, the: 1, be: 1, ago: 2, tomatoes: 3,
    };
    for (const [word, n] of Object.entries(counts)) expect([word, syllables("en", word)]).toEqual([word, n]);
  });

  test("kafiye and redif", () => {
    // "yandı / kandı": -dı is redif, "an" is the rhyme: two sounds, tam.
    expect(rhymeOf("tr", "Gönlüm yine yandı", "Ateşe kandı")).toMatchObject({ kind: "tam", rhyme: "an", redif: "dı" });
    // "gül / dal" share one sound: yarım.
    expect(rhymeOf("tr", "Bahçede gül", "Elinde dal")?.kind).toBe("yarim");
    expect(rhymeOf("tr", "Bir kara gece", "Yine bir hece")).toMatchObject({ kind: "zengin", rhyme: "ece" });
    // Whole word repeated: redif.
    expect(rhymeOf("tr", "Gel bana gel", "Yine gel")).toMatchObject({ kind: "redif" });
    expect(rhymeOf("en", "Twinkle twinkle little star", "How I wonder what you are")).toMatchObject({ rhyme: "ar" });
  });

  test("Turkish rhyme is by ear", () => {
    expect(heard("tr", "kitab")).toBe("kitap");
    expect(heard("tr", "hilâl")).toBe("hilal");
    // The same sound written two ways is the same word to the ear: only redif.
    expect(rhymeOf("tr", "Sevdim bir ad", "Gönlüm bir at")?.kind).toBe("redif");
    expect(rhymeOf("tr", "Açtı kitab", "Kapadı hesap")).toMatchObject({ rhyme: "ap" });
    expect(rhymeOf("tr", "Gönül hilâl", "Düştü ya kal")).toMatchObject({ kind: "tam", rhyme: "al" });
  });

  test("dashes don't glue the last word", () => {
    expect(rhymeOf("tr", "Gel-git", "Dönüp bir kez git")).toMatchObject({ kind: "redif" });
  });

  test("stanza schemes", () => {
    const duz = analyzeStanza("tr", ["Gönlüm yine yandı", "Ateşe kandı", "Bir kara gece", "Yine bir hece"]);
    expect(duz.scheme).toBe("aabb");
    expect(duz.name).toBe("düz uyak");
    const capraz = analyzeStanza("tr", ["Bir kara gece", "Gönlüm yine yandı", "Yine bir hece", "Ateşe kandı"]);
    expect(capraz.name).toBe("çapraz uyak");
  });

  test("aaxa is a mani on seven syllables and a rubai otherwise", () => {
    const mani = analyzeStanza("tr", ["Çıkayım yüksek dağa", "Seslenirim ben bağa", "Gönlüm çok yorgun bugün", "Hasret kalmışım yağa"]);
    expect(mani.scheme).toBe("aaxa");
    expect(mani.meter).toBe("7");
    expect(mani.name).toBe("mani düzeni");
    const rubai = analyzeStanza("tr", ["Bir kara gece", "Yine bir hece", "Ay doğmadı", "Bu ne bilmece"]);
    expect(rubai.scheme).toBe("aaxa");
    expect(rubai.name).toBe("rubai düzeni");
  });

  test("a stanza knows its syllable range", () => {
    const info = analyzeStanza("tr", ["Bir kara gece", "Yine bir hece", "Ay doğmadı"]);
    expect(info.range).toEqual([4, 5]);
    expect(info.meter).toBeNull();
  });
});

describe("rhyme scheme targets", () => {
  const kept = analyzeStanza("tr", ["Gönlüm yine yandı", "Bir kara gece", "Ateşe kandı", "Yine bir hece"]);
  const broken = analyzeStanza("tr", ["Gönlüm yine yandı", "Bir kara gece", "Ağır bir sis", "Yine bir hece"]);

  test("the lines that miss the scheme are the ones that should rhyme with an earlier line", () => {
    expect(schemeMisses("abab", kept)).toEqual([]);
    expect(schemeMisses("abab", broken)).toEqual([2]);
    expect(schemeMisses("aabb", kept)).toEqual([1, 3]);
  });

  test("a stanza still being written is not flagged for lines it doesn't have yet", () => {
    const partial = analyzeStanza("tr", ["Gönlüm yine yandı", "Bir kara gece"]);
    expect(schemeMisses("abab", partial)).toEqual([]);
  });

  test("x rhymes with nothing; a short target repeats down the stanza", () => {
    const mani = analyzeStanza("tr", ["Çıkayım yüksek dağa", "Seslenirim ben bağa", "Gönlüm çok yorgun bugün", "Hasret kalmışım yağa"]);
    expect(schemeMisses("aaxa", mani)).toEqual([]);
    const two = analyzeStanza("tr", ["Gönlüm yine yandı", "Ateşe kandı", "Bir kara gece", "Yine bir hece"]);
    expect(schemeMisses("aa", two)).toEqual([]);
    expect(schemeMisses("aa", analyzeStanza("tr", ["Gönlüm yine yandı", "Ateşe kandı", "Bir kara gece", "Ağır bir sis"]))).toEqual([3]);
  });

  test("which line a missed line should rhyme with", () => {
    expect(rhymeHead("abab", 2)).toBe(0);
    expect(rhymeHead("abab", 3)).toBe(1);
    expect(rhymeHead("abab", 6)).toBe(4);
    expect(rhymeHead("aabb", 3)).toBe(2);
  });
});

describe("syllable counting: boundaries and invariants", () => {
  test("lines with nothing to sing have no syllables", () => {
    for (const lang of ["tr", "en"] as const) {
      for (const line of ["", " ", "\t\n", "...", "— — —", "!?", "' '"]) expect([lang, line, syllables(lang, line)]).toEqual([lang, line, 0]);
    }
  });

  test("Turkish: a syllable per vowel, ğ and the circumflex vowels included", () => {
    const table: Record<string, number> = {
      dağ: 1, yağmur: 2, öğretmen: 3, hilâl: 2, mûsiki: 3, kâğıt: 2, şükür: 2, İstanbul: 3, ISIK: 2, DİKKAT: 2, ÇIKIŞ: 2,
      "ğğğ": 0, "bcd": 0, "Ağrı": 2,
    };
    for (const [line, n] of Object.entries(table)) expect([line, syllables("tr", line)]).toEqual([line, n]);
  });

  test("Turkish casing: capital I is ı and İ is i, both vowels, so upper- and lower-case lines count alike", () => {
    const lines = ["Bir ihtiyar kadın oturmuş", "Işığın içinde ısınan çocuk", "İğne ile iplik", "Öğle ışığı"];
    for (const line of lines) {
      const upper = line.toLocaleUpperCase("tr-TR");
      expect([upper, syllables("tr", upper)]).toEqual([upper, syllables("tr", line)]);
      expect(syllables("tr", line.toLocaleLowerCase("tr-TR"))).toBe(syllables("tr", line));
    }
  });

  test("punctuation, quotes and spacing don't change the beat", () => {
    const base = syllables("tr", "gönlüm yine yandı");
    for (const dressed of ["Gönlüm, yine yandı!", "  «gönlüm»   yine\tyandı…  ", "\"Gönlüm yine yandı\"", "(gönlüm) yine; yandı?"]) {
      expect([dressed, syllables("tr", dressed)]).toEqual([dressed, base]);
    }
  });

  test("a line is the sum of its words, wherever it is cut at a space", () => {
    const words = ["Gönlüm", "yine", "yandı", "2", "gün", "TBMM", "A.Ş.", "kâğıt", "ağır-ağır", "1984'te"];
    for (const lang of ["tr", "en"] as const) {
      for (let cut = 1; cut < words.length; cut++) {
        const left = words.slice(0, cut).join(" ");
        const right = words.slice(cut).join(" ");
        expect([lang, cut, syllables(lang, `${left} ${right}`)]).toEqual([lang, cut, syllables(lang, left) + syllables(lang, right)]);
      }
    }
  });

  test("huge lines are counted in one pass", () => {
    const line = "ala ".repeat(20000);
    expect(syllables("tr", line)).toBe(40000);
    expect(syllables("en", "cat ".repeat(20000))).toBe(20000);
  });

  test("Turkish numbers across their boundaries", () => {
    // "on bir" is two syllables, "yüz on" two, "iki yüz" three.
    const table: Record<string, number> = {
      "1": 1, "7": 2, "9": 2, "10": 1, "11": 2, "19": 3, "20": 2, "99": 4,
      "100": 1, "101": 2, "110": 2, "200": 3, "999": 7,
      "1000": 1, "1001": 2, "2000": 3, "10000": 2, "100000": 2, "200000": 4, "999999": 15,
    };
    for (const [n, expected] of Object.entries(table)) expect([n, syllables("tr", n)]).toEqual([n, expected]);
  });

  test("numbers of seven digits or more are read digit by digit", () => {
    expect(syllables("tr", "1234567")).toBe(7);
    expect(syllables("tr", "12345678901234567890")).toBe(20);
  });

  test("a number glued to a suffix counts the number and the suffix", () => {
    // iki bin yirmi dört = 6, plus "te"
    expect(syllables("tr", "2024'te")).toBe(7);
    expect(syllables("tr", "3 kez, 5 kez")).toBe(syllables("tr", "üç kez beş kez"));
  });

  test("abbreviations: two to six capitals with no vowel are spelled letter by letter", () => {
    expect(syllables("tr", "TBMMXY")).toBe(12); // six letters, each "be"-like
    expect(syllables("tr", "TBMMXYZ")).toBe(0); // seven is no abbreviation: a word with no vowel
    expect(syllables("tr", "T.C.")).toBe(4);
    expect(syllables("tr", "AB")).toBe(1); // a vowel in capitals makes it a word
    expect(syllables("en", "WWW")).toBe(9); // double-u is three syllables
    expect(syllables("en", "NASA")).toBe(2); // vowels: a word
  });
});

describe("English syllables beyond the basics", () => {
  test("a table of ordinary words", () => {
    const counts: Record<string, number> = {
      cat: 1, little: 2, twinkle: 2, wonder: 2, water: 2, beautiful: 3, remember: 3, together: 3, banana: 3,
      "don't": 1, "I'm": 1, "o'clock": 2, queen: 1, quiet: 2, quality: 3, hours: 1, rhythm: 1, rhythms: 1,
      eyes: 1, tried: 1, noted: 2, going: 2, seeing: 2,
    };
    for (const [word, n] of Object.entries(counts)) expect([word, syllables("en", word)]).toEqual([word, n]);
  });

  test("every word has at least one syllable, however few vowels it shows", () => {
    for (const word of ["a", "I", "the", "rhythm", "by", "my", "ed", "es", "e", "hmm", "shh", "x"]) {
      expect([word, syllables("en", word) >= 1]).toEqual([word, true]);
    }
  });

  test("case doesn't matter", () => {
    for (const line of ["Twinkle twinkle little star", "Beautiful people everywhere"]) {
      expect(syllables("en", line.toUpperCase())).toBe(syllables("en", line));
    }
  });
});

describe("heard: a word as it sounds", () => {
  test("Turkish final b, c, d, g harden; only the last letter, only at the end", () => {
    const table: Record<string, string> = { kitab: "kitap", ad: "at", ruc: "ruç", psikolog: "psikolok", abdal: "abdal", kebap: "kebap", dağ: "dağ", gece: "gece" };
    for (const [word, sound] of Object.entries(table)) expect([word, heard("tr", word)]).toEqual([word, sound]);
  });

  test("Turkish: circumflex vowels sound plain, and the length never changes", () => {
    for (const word of ["hilâl", "dikkât", "mûsiki", "îman", "kâğıd", "ad", "sevgi", ""]) {
      expect(heard("tr", word)).toHaveLength(word.length);
      expect(heard("tr", word)).not.toMatch(/[âîû]/u);
      // Hearing a word that is already heard changes nothing.
      expect(heard("tr", heard("tr", word))).toBe(heard("tr", word));
    }
  });

  test("English: a silent final e doesn't sound, but a vowel before it keeps it, and short words are left alone", () => {
    expect(heard("en", "stone")).toBe("ston");
    expect(heard("en", "are")).toBe("ar");
    expect(heard("en", "tree")).toBe("tree");
    expect(heard("en", "sea")).toBe("sea");
    expect(heard("en", "me")).toBe("me");
    expect(heard("en", "be")).toBe("be");
  });
});

describe("rhymeOf: kinds, boundaries and invariants", () => {
  test("nothing to rhyme with", () => {
    for (const lang of ["tr", "en"] as const) {
      expect(rhymeOf(lang, "", "gece")).toBeNull();
      expect(rhymeOf(lang, "gece", "   ")).toBeNull();
      expect(rhymeOf(lang, "...", "!?")).toBeNull();
    }
    expect(rhymeOf("tr", "Bir kara gece", "Yürüdü yol")).toBeNull();
    expect(rhymeOf("en", "the cat", "a dog")).toBeNull();
  });

  test("the number of matching sounds gives the kind: one yarım, two tam, three or more zengin", () => {
    const table: [string, string, number, string][] = [
      ["gül", "dal", 1, "yarim"],
      ["kuş", "taş", 1, "yarim"],
      ["yürek", "gerek", 3, "zengin"],
      ["dağ", "bağ", 2, "tam"],
      ["bilmece", "hece", 3, "zengin"],
      ["gönül", "könül", 4, "zengin"],
    ];
    for (const [a, b, sounds, kind] of table) {
      const r = rhymeOf("tr", `Ey ${a}`, `Ah ${b}`);
      expect([a, b, r?.sounds, r?.kind]).toEqual([a, b, sounds, kind]);
    }
  });

  test("the rhyme and the redif together make up the shared ending", () => {
    const r = rhymeOf("tr", "Gönlüm yine yandı", "Ateşe kandı")!;
    expect(r.rhyme + r.redif).toBe("andı");
    expect(r.sounds).toBe([...r.rhyme].length);
  });

  test("a suffix is only redif when a stem of three letters is left in front of it", () => {
    // kuşlar / taşlar: -lar is redif, "ş" the only rhyme.
    expect(rhymeOf("tr", "kuşlar", "taşlar")).toMatchObject({ kind: "yarim", rhyme: "ş", redif: "lar", sounds: 1 });
    // alar / çalar: stripping -lar would leave a stem of one letter; it all stays rhyme.
    expect(rhymeOf("tr", "alar", "çalar")).toMatchObject({ kind: "zengin", rhyme: "alar", redif: "" });
    // Only the redif is shared when the sounds in front of the suffix differ: -ım after "ar" / "al".
    expect(rhymeOf("tr", "yarım", "kalım")).toEqual({ sounds: 0, kind: "redif", rhyme: "", redif: "ım" });
  });

  test("whole repeated words at the end are redif, whatever precedes them", () => {
    expect(rhymeOf("tr", "Sen gittin gel", "Ben döndüm gel")).toMatchObject({ kind: "redif", sounds: 0, redif: "gel" });
    expect(rhymeOf("tr", "Aşk ile yanar gel", "Ben de kanar gel")).toMatchObject({ kind: "zengin", rhyme: "anar", redif: "gel" });
    expect(rhymeOf("tr", "Gel gel gel", "Git gel gel")).toMatchObject({ redif: "gel gel" });
  });

  test("a last word on its own repeated is redif only", () => {
    expect(rhymeOf("tr", "gül", "gül")).toEqual({ sounds: 0, kind: "redif", rhyme: "", redif: "gül" });
    expect(rhymeOf("en", "star", "star")).toMatchObject({ kind: "redif", sounds: 0 });
  });

  test("case and punctuation don't matter; capital I and İ are lowered the Turkish way", () => {
    const pairs: [string, string][] = [
      ["Gönlüm yine yandı", "Ateşe kandı"],
      ["Işık düştü ışığa", "Karşı çıktı kışa"],
      ["Bir kara gece", "Yine bir hece"],
      ["İçimde bir dağ", "Dört yanım bağ"],
    ];
    for (const [a, b] of pairs) {
      const plain = rhymeOf("tr", a, b);
      expect(rhymeOf("tr", a.toLocaleUpperCase("tr-TR"), b.toLocaleUpperCase("tr-TR"))).toEqual(plain);
      expect(rhymeOf("tr", `${a}!`, `"${b}…"`)).toEqual(plain);
      expect(rhymeOf("tr", ` ${a} `, b.replace(/ /gu, "  "))).toEqual(plain);
    }
  });

  test("it makes no difference which line comes first", () => {
    const tr = ["Gönlüm yine yandı", "Ateşe kandı", "Bir kara gece", "Yine bir hece", "Bahçede gül", "Elinde dal", "Gel bana gel", "Yine gel", "Sevdim bir ad", "Gönlüm bir at", "kuşlar", "taşlar", "Yürüdü yol", "Kitab", "Hesap"];
    for (const a of tr) {
      for (const b of tr) {
        const ab = rhymeOf("tr", a, b);
        const ba = rhymeOf("tr", b, a);
        expect([a, b, ab]).toEqual([a, b, ba]);
      }
    }
    const en = ["How I wonder what you are", "Twinkle twinkle little star", "The cat sat", "A big black hat", "Come to the sea", "Set me free", "Night", "light"];
    for (const a of en) {
      for (const b of en) expect([a, b, rhymeOf("en", a, b)?.kind]).toEqual([a, b, rhymeOf("en", b, a)?.kind]);
    }
  });

  test("the rhyme is always a common ending of the two last words, as heard", () => {
    const words = ["gece", "hece", "yandı", "kandı", "kitab", "hesap", "gül", "dal", "yürek", "gerek", "bilmece", "dağ", "bağ", "hilâl", "kal", "kuşlar", "taşlar"];
    for (const a of words) {
      for (const b of words) {
        const r = rhymeOf("tr", a, b);
        if (!r || !r.rhyme) continue;
        expect(heard("tr", a).endsWith(r.rhyme + r.redif)).toBe(true);
        expect(heard("tr", b).endsWith(r.rhyme + r.redif)).toBe(true);
      }
    }
  });

  test("English: the last vowel and what follows must match", () => {
    expect(rhymeOf("en", "the cat", "a hat")).toMatchObject({ kind: "tam", rhyme: "at" });
    expect(rhymeOf("en", "my love", "a dove")).toMatchObject({ kind: "tam", rhyme: "ov" });
    expect(rhymeOf("en", "the night", "so light")).toMatchObject({ kind: "zengin", rhyme: "ight" });
    expect(rhymeOf("en", "the tree", "so free")).toMatchObject({ kind: "zengin", rhyme: "ree" });
    // Only a shared consonant is no rhyme.
    expect(rhymeOf("en", "a cat", "a cut")).toBeNull();
    expect(rhymeOf("en", "a cat", "a dog")).toBeNull();
  });

  test("English has no Turkish suffixes: -dı is not redif", () => {
    expect(rhymeOf("en", "bandı", "kandı")).toMatchObject({ rhyme: "andı", redif: "" });
  });
});

describe("analyzeStanza: schemes, rhyme marks and meter", () => {
  const A = ["Gönlüm yine yandı", "Ateşe kandı"]; // andı
  const B = ["Bir kara gece", "Yine bir hece"]; // ece

  test("lettering follows first appearance; lines with no rhyme stay x", () => {
    const table: [string[], string][] = [
      [[A[0], B[0], A[1], B[1]], "abab"],
      [[A[0], A[1], B[0], B[1]], "aabb"],
      [[A[0], B[0], B[1], A[1]], "abba"],
      [[A[0], A[1], "Yürüdü yol", B[1]], "aaxx"],
      [[B[0], B[1], B[0], B[1]], "aaaa"],
      [["Yürüdü yol", A[0], "Sustu dünya", A[1]], "xaxa"],
      [["Tek bir satır"], "x"],
      [["Yürüdü yol", "Sustu dünya"], "xx"],
    ];
    for (const [lines, scheme] of table) expect([lines, analyzeStanza("tr", lines).scheme]).toEqual([lines, scheme]);
  });

  test("the scheme names of Turkish poetics", () => {
    const C = ["Sustu bütün orman", "Doldu gözüm duman"]; // man
    const name = (lines: string[]) => analyzeStanza("tr", lines).name;
    expect(name(A)).toBe("beyit");
    expect(name([...A, ...B])).toBe("düz uyak");
    expect(name([...A, ...B, ...C])).toBe("düz uyak"); // aabbcc
    expect(name([A[0], B[0], A[1], B[1]])).toBe("çapraz uyak");
    const D = ["Aldı sazı eline", "Düştü yolu çöline"]; // line
    expect(analyzeStanza("tr", [A[0], B[0], A[1], B[1], C[0], D[0], C[1], D[1]])).toMatchObject({ scheme: "ababcdcd", name: "çapraz uyak" });
    expect(name([A[0], B[0], B[1], A[1]])).toBe("sarma uyak");
    expect(name([B[0], B[1], B[0], B[1]])).toBe("tek uyak");
    expect(name(["Tek bir satır"])).toBeNull();
    expect(name(["Yürüdü yol", "Sustu dünya"])).toBeNull();
  });
});

describe("analyzeStanza: per-line facts", () => {
  const lines = ["Gönlüm yine yandı", "Bir kara gece", "Ateşe kandı", "Yürüdü yol"];
  const info = analyzeStanza("tr", lines);

  test("each line keeps its text, its own syllable count and its letter", () => {
    expect(info.lines.map((l) => l.text)).toEqual(lines);
    expect(info.lines.map((l) => l.syllables)).toEqual(lines.map((l) => syllables("tr", l)));
    expect(info.lines.map((l) => l.letter)).toEqual(["a", null, "a", null]);
  });

  test("lines that rhyme carry the rhyme; lonely lines carry none", () => {
    expect(info.lines[0].rhyme).toMatchObject({ rhyme: "an", redif: "dı" });
    expect(info.lines[2].rhyme).toMatchObject({ rhyme: "an", redif: "dı" });
    expect(info.lines[1].rhyme).toBeNull();
    expect(info.lines[3].rhyme).toBeNull();
  });

  test("the meter is the count every line shares, and null for one line or for lines that differ", () => {
    expect(analyzeStanza("tr", ["Bir kara gece", "Yine bir hece"]).meter).toBe("5");
    expect(analyzeStanza("tr", ["Bir kara gece"]).meter).toBeNull();
    expect(analyzeStanza("tr", ["Bir kara gece", "Yine bir hece", "Ay doğmadı"]).meter).toBeNull();
    expect(analyzeStanza("tr", ["", ""]).meter).toBe("0");
  });

  test("invariants over many stanzas: one letter per line, range bounds every count, meter agrees with range", () => {
    const pool = [
      "Gönlüm yine yandı", "Ateşe kandı", "Bir kara gece", "Yine bir hece", "Yürüdü yol", "Sustu dünya", "Gel bana gel", "Yine gel",
      "Kitab", "Hesap", "İçimde bir dağ", "Dört yanım bağ", "", "2024'te", "TBMM", "Işık", "ışığın",
    ];
    for (let size = 1; size <= 6; size++) {
      for (let start = 0; start < pool.length; start++) {
        const stanza = Array.from({ length: size }, (_, k) => pool[(start * 3 + k * 5) % pool.length]);
        const r = analyzeStanza("tr", stanza);
        const counts = r.lines.map((l) => l.syllables);
        expect(r.lines).toHaveLength(size);
        expect(r.scheme).toHaveLength(size);
        expect(r.range).toEqual([Math.min(...counts), Math.max(...counts)]);
        expect(r.meter === null || (r.range[0] === r.range[1] && size > 1)).toBe(true);
        r.lines.forEach((l, i) => {
          expect(r.scheme[i]).toBe(l.letter ?? "x");
          // A letter shared by lines means every one of them rhymes with the first of them.
          if (l.letter) expect(r.lines.filter((o) => o.letter === l.letter).length).toBeGreaterThan(1);
        });
        // Letters are handed out in order, with no gaps.
        const used = [...new Set(r.scheme.replace(/x/gu, ""))];
        expect(used).toEqual(used.map((_, k) => String.fromCharCode(97 + k)));
      }
    }
  });

  test("English stanzas work the same way", () => {
    const r = analyzeStanza("en", ["Twinkle twinkle little star", "How I wonder what you are", "Up above the world so bright", "Like a diamond in the night"]);
    expect(r.scheme).toBe("aabb");
    expect(r.name).toBe("düz uyak");
    expect(r.lines.slice(0, 3).map((l) => l.syllables)).toEqual([7, 7, 7]);
    expect(r.meter).toBeNull(); // "Like a diamond in the night" runs longer
  });
});

describe("mani and rubai: the same aaxa, told apart by seven syllables", () => {
  const rhymingAnd = (third: string, a = "Çıkayım yüksek dağa", b = "Seslenirim ben bağa", d = "Hasret kalmışım yağa") => analyzeStanza("tr", [a, b, third, d]);

  test("seven in every line is a mani; any other count is a rubai", () => {
    expect(rhymingAnd("Gönlüm çok yorgun bugün")).toMatchObject({ scheme: "aaxa", meter: "7", name: "mani düzeni" });
    // The free third line is eight syllables: no longer a mani.
    expect(rhymingAnd("Gönlüm çok yorgun bu akşam")).toMatchObject({ scheme: "aaxa", name: "rubai düzeni" });
    // Six in the free line.
    expect(rhymingAnd("Gönlüm çok yorgun")).toMatchObject({ name: "rubai düzeni" });
  });

  test("a stanza that is not aaxa is never named for either", () => {
    const r = analyzeStanza("tr", ["Çıkayım yüksek dağa", "Seslenirim ben bağa", "Gönlüm çok yorgun bugün", "Bir başka sözüm yok"]);
    expect(r.scheme).toBe("aaxx");
    expect(r.name).toBeNull();
  });
});

describe("strong: rhyme enough to hear", () => {
  test("two sounds, one sound with a redif, or redif alone — but not a single bare sound", () => {
    expect(strong(null)).toBe(false);
    expect(strong({ sounds: 1, kind: "yarim", rhyme: "l", redif: "" })).toBe(false);
    expect(strong({ sounds: 1, kind: "yarim", rhyme: "ş", redif: "lar" })).toBe(true);
    expect(strong({ sounds: 2, kind: "tam", rhyme: "al", redif: "" })).toBe(true);
    expect(strong({ sounds: 3, kind: "zengin", rhyme: "ece", redif: "" })).toBe(true);
    expect(strong({ sounds: 0, kind: "redif", rhyme: "", redif: "gel" })).toBe(true);
  });

  test("lines sharing a single sound do not make a letter", () => {
    const r = analyzeStanza("tr", ["Bahçede gül", "Elinde dal", "Yürüdü yol"]);
    expect(r.scheme).toBe("xxx");
  });
});

describe("rhyme scheme targets: invariants", () => {
  const stanzas = [
    ["Gönlüm yine yandı", "Bir kara gece", "Ateşe kandı", "Yine bir hece"],
    ["Gönlüm yine yandı", "Ateşe kandı", "Bir kara gece", "Yine bir hece"],
    ["Gönlüm yine yandı", "Bir kara gece", "Yine bir hece", "Ateşe kandı", "Yürüdü yol", "Sustu dünya"],
    ["Yürüdü yol", "Sustu dünya"],
    ["Bir kara gece"],
    [],
  ];

  test("a stanza always meets the target that is its own scheme", () => {
    for (const lines of stanzas) {
      const info = analyzeStanza("tr", lines);
      if (!info.scheme) continue;
      expect([lines, schemeMisses(info.scheme, info)]).toEqual([lines, []]);
    }
  });

  test("misses are line indexes in order, never the first line of a letter and never a free (x) line", () => {
    for (const lines of stanzas.filter((l) => l.length > 0)) {
      const info = analyzeStanza("tr", lines);
      for (const target of ["aa", "aabb", "abab", "abba", "aaxa", "axxa", "xxxx", "a", "abcabc"]) {
        const misses = schemeMisses(target, info);
        expect(misses).toEqual([...misses].sort((p, q) => p - q));
        for (const m of misses) {
          expect(m).toBeGreaterThanOrEqual(0);
          expect(m).toBeLessThan(lines.length);
          expect(target[m % target.length]).not.toBe("x");
          expect(rhymeHead(target, m)).toBeLessThan(m);
        }
      }
    }
  });

  test("a stanza that rhymes nowhere misses every line that is meant to rhyme with an earlier one", () => {
    const info = analyzeStanza("tr", ["Yürüdü yol", "Sustu dünya", "Bahçede gül", "Elinde dal"]);
    expect(schemeMisses("aabb", info)).toEqual([1, 3]);
    expect(schemeMisses("abab", info)).toEqual([2, 3]);
    expect(schemeMisses("abba", info)).toEqual([2, 3]);
    expect(schemeMisses("xxxx", info)).toEqual([]);
  });

  test("a target shorter than the stanza starts over on each repetition", () => {
    const info = analyzeStanza("tr", ["Gönlüm yine yandı", "Bir kara gece", "Ateşe kandı"]);
    expect(schemeMisses("aa", info)).toEqual([1]); // gece does not rhyme with yandı; line 2 starts a new pair
    expect(schemeMisses("a", info)).toEqual([]); // each line is its own repetition
  });

  test("a stanza with no lines has nothing to miss", () => {
    expect(schemeMisses("abab", { lines: [], scheme: "", name: null, meter: null, range: [0, 0] })).toEqual([]);
  });

  test("rhymeHead: the first line of its letter in the same repetition of the target", () => {
    const table: [string, number, number][] = [
      ["abab", 0, 0], ["abab", 1, 1], ["abab", 2, 0], ["abab", 3, 1], ["abab", 4, 4], ["abab", 6, 4], ["abab", 7, 5],
      ["aabb", 1, 0], ["aabb", 3, 2], ["abba", 3, 0], ["abba", 2, 1], ["aaxa", 2, 2], ["aaxa", 3, 0], ["a", 5, 5], ["aa", 5, 4],
    ];
    for (const [target, index, head] of table) expect([target, index, rhymeHead(target, index)]).toEqual([target, index, head]);
  });

  test("rhymeHead agrees with the letters of the target over many indexes", () => {
    for (const target of ["aa", "aabb", "abab", "abba", "aaxa", "abcabc"]) {
      for (let index = 0; index < 20; index++) {
        const head = rhymeHead(target, index);
        expect(head).toBeLessThanOrEqual(index);
        expect(Math.floor(head / target.length)).toBe(Math.floor(index / target.length));
        expect(target[head % target.length]).toBe(target[index % target.length]);
        expect(target.indexOf(target[head % target.length])).toBe(head % target.length);
      }
    }
  });
});
