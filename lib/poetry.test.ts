import { describe, expect, test } from "vitest";
import { analyzeStanza, heard, rhymeHead, rhymeOf, schemeMisses, syllables } from "./poetry";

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
