# Prompty do zdjęć — podgląd Atelier Nouvé

Zdjęcia generuje Michał w ChatGPT. Każdy plik zapisz pod podaną nazwą (PNG albo JPG — sam przytnę i skompresuję do WebP) i wrzuć do folderu `preview/nouve/img/`. Dopóki pliku nie ma, strona pokazuje w jego miejscu ciepłe tło zastępcze.

## Jak generować

1. Jedna rozmowa w ChatGPT na wszystkie zdjęcia — styl będzie spójniejszy.
2. Na początku wklej **przepis na styl** i poproś, żeby stosował go do każdego kolejnego zdjęcia.
3. Potem wklejaj prompty po jednym, razem z proporcjami.
4. Gdy kadr jest dobry, ale coś przeszkadza, napisz po polsku, co zmienić („ciemniejsze tło”, „bez pierścionka”, „więcej pustego miejsca po lewej”).
5. Odrzucaj zdjęcia z napisami, logotypami, zniekształconymi dłońmi i twarzą patrzącą w obiektyw.

## Zasady

- **Bez wizerunków Kingi i Agi** i bez rozpoznawalnych osób — twarze odwrócone, przycięte albo poza kadrem.
- **Bez logotypów i metek** znanych marek.
- To **ilustracje zastępcze** do podglądu. Na prawdziwej stronie zastąpią je zdjęcia salonu, fryzur i rzeczy z butiku — klientka nie może zobaczyć wnętrza ani ubrań, których na miejscu nie ma.

## Przepis na styl (wklej raz, na początku)

```
Style for every image in this conversation: editorial fashion and lifestyle photography shot on a 50mm lens, soft natural daylight from a window, warm muted palette of cream, beige, taupe, espresso brown and a touch of brushed gold, gentle film grain, matte finish, shallow depth of field, calm and elegant mood, photorealistic. No text, no logos, no watermarks, no brand labels. People are never looking at the camera and faces are turned away, cropped or out of frame. Keep the same colour grading in all images.
```

## Salon

| Plik | Proporcje | Gdzie |
|---|---|---|
| `salon-hero.webp` | pionowe 2:3 | baner strony salonu (tekst na środku i na dole) |
| `salon-fryzjerstwo.webp` | pionowe 4:5 | sekcja Fryzjerstwo — Kinga |
| `salon-styl.webp` | pionowe 4:5 | sekcja Styl & Moda — Aga |

**salon-hero**
```
Interior of a small boutique hair salon in an old townhouse: tall arched doorway, round white reception desk with a thin brushed-gold band, herringbone oak parquet floor, a vase of pale tulips, cream walls, one styling chair with a round mirror in the background. Bright but soft morning light, no people. Vertical composition with calm empty space in the centre and lower third for a title. Portrait 2:3.
```

**salon-fryzjerstwo**
```
Close-up from behind of a woman with long, healthy, softly waved honey-blonde hair sitting in a salon chair; a hairdresser's hands gently lifting a strand with a comb. Cream knit sweater, blurred cream salon interior behind. Face not visible. Portrait 4:5.
```

**salon-styl**
```
A stylist's hands holding a fan of fabric colour swatches in warm and cool tones next to a woman's shoulder and jawline, seen in profile and cropped below the eyes, during a personal colour analysis. Cream draping cape, soft daylight, beige background. Portrait 4:5.
```

## Butik

| Plik | Proporcje | Gdzie |
|---|---|---|
| `butik-hero.webp` | poziome 3:2 (kadr z miejscem po lewej) | baner Warm Collection |
| `butik-wnetrze.webp` | pionowe 4:5 | sekcja „Przymierz na miejscu” |
| `kat-vintage.webp` … `kat-accesories.webp` | pionowe 4:5 | kafle kategorii (9 sztuk) |
| `prod-plaszcz.webp`, `prod-ramoneska.webp`, `prod-jeansy.webp`, `prod-torebka.webp` | pionowe 3:4 | karty „Nowości” (na obu stronach) |

**butik-hero**
```
Woman standing by a pale stone wall of an old townhouse, wearing an oversized dark chocolate leather coat over a chunky cream turtleneck sweater, hair in a low bun, small gold earring, head turned away in profile looking down the street. She is placed on the right third of the frame; the left half is a softly blurred dark doorway with empty space for a headline. Late afternoon light. Landscape 3:2.
```

**butik-wnetrze**
```
Corner of a small curated clothing boutique: a brass clothing rail with a few carefully spaced garments in cream, camel and dark brown, a leather bag on a wooden stool, a tall mirror leaning against a cream wall, herringbone oak floor. Soft daylight, no people. Portrait 4:5.
```

**kat-vintage**
```
Close-up of a woman's shoulder and back in a beige vintage wool coat with a soft hood, light brown wavy hair falling over the collar, face not visible. Portrait 4:5.
```

**kat-premium**
```
Close-up of the lapel and collar of a tailored dark chocolate wool blazer worn over a bare neckline with a fine gold chain, face cropped out above the chin, dark warm background. Portrait 4:5.
```

**kat-warm**
```
Close-up of a thick cream cable-knit turtleneck sweater on a woman's shoulder and arm, soft blurred beige background, face not visible. Portrait 4:5.
```

**kat-jeans**
```
Close-up from behind of the back pocket and waistband of classic mid-blue straight jeans with a cream knit sweater tucked in, no visible brand label or patch. Portrait 4:5.
```

**kat-leather**
```
Close-up of the shoulder and sleeve of a dark espresso leather jacket with a soft sheen, worn by a woman seen from the side, face out of frame, dark warm background. Portrait 4:5.
```

**kat-basic**
```
Close-up of a plain off-white cotton t-shirt neckline and collarbone, light brown hair resting on the shoulder, face cropped out, soft beige background. Portrait 4:5.
```

**kat-shoes**
```
A pair of dark brown leather heeled ankle boots standing on a pale stone step, low angle, soft side light, warm neutral background. Portrait 4:5.
```

**kat-bags**
```
A burgundy leather shoulder bag with a simple flap and no logo, hanging against a cream wall, soft shadow, warm light. Portrait 4:5.
```

**kat-accesories**
```
A pair of chunky brushed-gold hoop earrings resting on the edge of a pale travertine block, soft directional light, warm beige background. Portrait 4:5.
```

**prod-plaszcz**
```
Product photo of a camel oversized wool coat on a wooden hanger against a plain warm cream wall, full garment visible, soft even daylight, slight natural shadow, no label. Portrait 3:4.
```

**prod-ramoneska**
```
Product photo of a dark brown leather jacket on a wooden hanger against a plain warm cream wall, full garment visible, soft even daylight, slight natural shadow, no label. Portrait 3:4.
```

**prod-jeansy**
```
Product photo of mid-blue high-waisted straight jeans hanging on a clip hanger against a plain warm cream wall, full garment visible, soft even daylight, no label. Portrait 3:4.
```

**prod-torebka**
```
Product photo of a burgundy leather shoulder bag standing on a pale wooden stool against a plain warm cream wall, soft even daylight, slight natural shadow, no logo. Portrait 3:4.
```

## Po wygenerowaniu

Wrzuć pliki do `preview/nouve/img/` i daj znać. Przytnę je do właściwych proporcji, skompresuję, sprawdzę czytelność tekstu na banerach i wgram podgląd ponownie.
