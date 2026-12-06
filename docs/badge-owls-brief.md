# Rozet baykuşları — tasarım brifi

Booktions'ta 20 rozet var (`convex/badges.ts`, görünümleri `components/Badges.tsx`). Şu an her biri bir emoji.
Hepsi baykuşla değişecek: **her rozet = mascot baykuşun, rozete özel bir pozda ve bir aksesuarla çizimi.**

## Teknik şartlar (kit ile aynı)

- Çıktı: rozet başına **1 SVG**, `badge-<id>.svg` (id'ler aşağıda).
- **viewBox `-6 12 212 222`**, baykuş kit ile aynı koordinatlarda (gövde `M100 32 …`, yüz, gözlük, gaga değişmez). Üst üste konunca kaymasın.
- Renkler **sadece CSS değişkenleriyle** (inline SVG olarak kullanacağım, 20 temada renk değiştirmeli):
  `--owl-body` gövde · `--owl-wing` kanat · `--owl-face` yüz/karın/cam · `--owl-accent` gözlük, gaga, ayak · `--owl-eye` göz/ağız · `--owl-highlight` göz parıltısı · `--owl-book` · `--owl-ribbon`.
  Hardcoded hex yok. Aksesuar için yeni renk gerekiyorsa şu iki değişkenle sınırlı kalın:
  `--owl-prop` (ana aksesuar rengi) ve `--owl-prop-2` (ikincil / vurgu). Ben bunları temadan besleyeceğim.
- Class isimleri kit ile aynı: `c-body`, `c-wing`, `c-face`, `c-accent`, `c-eye`, `c-highlight` (+ `-s` stroke varyantları). Aksesuarlar `c-prop` / `c-prop-2`.
- Parça id'leri kitteki gibi (`owl`, `wing-left`, `wing-right`, `eyes`, `beak` …) + aksesuar için **`<g id="prop">`** (baykuşun arkasındakiler `<g id="prop-back">`). Kod tarafında kanat/göz değiştirebilmem için.
- Metadata (c2pa) olmasın, `<style>` bloğu olmasın; sadece class'lar.
- Boyut: 44 px'te de okunmalı (rozet rafında küçük görünüyor), 160 px'te de detaylı. Aksesuar kalın hatlı, basit olsun.
- Rozet çerçevesi/daire **çizmeyin**: onu kod tarafında yapıyorum (kazanıldı / kilitli durumları orada).

## Durumlar

- **Kazanıldı:** renkli, canlı poz.
- **Kilitli:** aynı SVG'yi CSS ile gri + soluk yapacağım; ayrı çizim gerekmiyor. Yalnızca "göz kapalı" gibi tek bir **kilitli poz** (uyuyan baykuş, `locked` varyantı) istiyorum: bütün kilitli rozetlerde ortak kullanılacak, aksesuarsız → **`badge-locked.svg`** (1 adet).

## Seviyeli rozetler

Kelime (1k → 100k) ve seri (3 → 30 gün) rozetleri aynı ailede: aynı poz, aksesuar büyüdükçe/zenginleştikçe seviyeyi göstersin (ör. tüy → kalem → kitap yığını → kütüphane → taç). Birbirlerinden bir bakışta ayrılmalı.

## Liste (20 rozet + 1 kilitli)

| id | Başlık | Ne zaman kazanılır | Poz önerisi (kit karesi) | Aksesuar önerisi |
|---|---|---|---|---|
| `firstWords` | İlk kelimeler | Yazmaya başladın | `talk` | Ucunda mürekkep damlası olan kalem, havada ilk harf |
| `firstChapter` | İlk bölüm | Bir bölüm yayınladın | `happy` | Kanadının altında tek bir sayfa/yaprak |
| `words1k` | Bin kelime | 1.000 kelime | `idle` | Tek bir tüy kalem |
| `words10k` | On bin kelime | 10.000 kelime | `happy` | Küçük kitap yığını |
| `words50k` | Elli bin kelime | 50.000 kelime (roman boyu) | `celebrate` | Büyük yığın + bir kitabın üstünde duruyor |
| `words100k` | Yüz bin kelime | 100.000 kelime | `celebrate` | Taç + kitap yığını, en gösterişlisi |
| `streak3` | Üç gün üst üste | 3 gün art arda | `idle` | Küçük bir alev |
| `streak7` | Bir hafta | 7 gün art arda | `point` | Orta alev, kanat işaret ediyor |
| `streak30` | Bir ay | 30 gün art arda | `explain` | Büyük alev / kuyruklu yıldız |
| `earlyBird` | Erkenci | Sabah 5–8 arası 500 kelime | `wave-a` | Doğan güneş + kahve fincanı |
| `nightOwl` | Gece kuşu | Gece 12–4 arası 500 kelime | `read` | Ay, yıldızlar, gece lambası/mum (gözler yarı kısık) |
| `firstReader` | İlk okur | Biri bölümünü okudu | `surprised` | İki göz / küçük bir okur silüeti, sayfa |
| `readers25` | Yirmi beş okur | 25 farklı okur | `happy` | Arkada kalabalık siluetleri / alkışlayan eller |
| `brancher` | Dal yazarı | Başkasının hikâyesine dal yazdın | `point` | Bir dalda duruyor, yeni filiz |
| `betaReader` | Beta okur | Bir yazara not bıraktın | `think` | Büyüteç + not kağıdı (post-it) |
| `follower` | İlk takipçi | Biri seni takip etti | `wink` | Kalp ya da el sıkışma |
| `followers10` | On takipçi | 10 takipçi | `celebrate` | Megafon / on küçük kalp |
| `worldBuilder` | Dünya kurucu | Evrende 10 kayıt | `explain` | Açılmış harita, pusula |
| `weaver` | Ağ örücü | 5 ilişki kurdun | `think` | Düğümlü iplik / karakterleri bağlayan ağ |
| `challenge` | Ayın yazarı | Aylık meydan okumayı tamamladın | `celebrate` | Kupa ya da madalya, kurdele |
| `locked` | (kilitli) | — | `blink` ya da uyuyan göz | Aksesuarsız |

Pozları değiştirmekte serbestsiniz; kitte olmayan bir poz gerekirse (ör. kalem tutan kanat) yeni kare olarak çizin, ama gövde/yüz/gözlük sabit kalsın.

## Teslim

1. 20 adet `badge-<id>.svg` + `badge-locked.svg`.
2. Her aksesuarın `prop` grubu ayrı olsun, ben isterim ki bazı rozetlerde baykuşu sabit tutup aksesuarı animasyonla (alev titremesi, yıldız parlaması) oynatabileyim.
3. Küçük bir `README`: kullanılan `--owl-prop` / `--owl-prop-2` rengi hangi parçalarda geçiyor.

## Benim tarafımda yapacaklarım (bilgi için)

- `components/Badges.tsx` içindeki emojiyi `<BadgeOwl id="…" />` ile değiştirmek (inline SVG, tema renkleri).
- Kazanıldı = renkli, kilitli = gri + `badge-locked`, ilerleme çubuğu aynı kalır.
- Yeni rozet kazanılınca baykuşun `celebrate` animasyonu + rozetin yerine oturması.
- Profil rafı, `/badges` sayfası ve yardım panelinde aynı bileşen.
