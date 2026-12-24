# Departures – popis hry

Dec 23, 2026 · @Tomáš

## Vize a pilíře

Departures je webová izometrická hra o budování a optimalizaci letištního odbavení na nekonečném letišti. Hráč staví linky, kterými cestující a jejich zavazadla projdou od vstupu do letadla. Cílem je co nejvyšší průtok.

1. **Optimalizace bez časového tlaku.** Žádné odpočty ani zmeškané lety. Letadlo odletí, jakmile se naplní, a uvolní stání dalšímu. Pomalý systém jen méně vydělává.
2. **Člověk a zavazadlo jdou zvlášť.** U kontroly se rozdělí a musí se znovu sejít. Cestující bez svého zavazadla neodejde.
3. **Viditelná úzká hrdla.** Hráč na první pohled pozná, kde se tok zadrhává.
4. **Obtížnost si volí hráč** výběrem kontraktů.
5. **Výkon.** Plynulý chod i se stovkami cestujících.

### Herní smyčka

1. Přijmi kontrakt na lety.
2. Postav nebo uprav linku.
3. Sleduj tok a najdi úzké hrdlo.
4. Vydělej na odletech a rozšiř letiště.
5. Vezmi náročnější kontrakt.

Inspirací je Factorio a shapez.io. Hra ale neřeší celé letiště jako SimAirport, soustředí se na tok odbavením.

## Svět a cesta cestujícího

Letiště je čtvercová mřížka zobrazená izometricky. Hráč objekty umisťuje, otáčí, přesouvá a bourá. Plocha se rozšiřuje nákupem dalších parcel bez horního limitu. Simulaci lze pozastavit a zrychlit (1×, 2×, 4×), stavět jde i v pauze.

### Cesta cestujícího

1. Přijde vstupem s letem, gatem, příručním zavazadlem (batoh, kabelka, kufřík, příruční kufr) a někdy i s kufrem k odbavení.
2. Odbaví se na přepážce s logem své letecké společnosti a odloží tam odbavovaný kufr na pás.
3. Vystojí frontu na bezpečnostní kontrolu.
4. V odkládací zóně vezme 1–3 boxy, vyloží věci a zavazadlo a pošle je na pás k rentgenu.
5. Sám projde magnetickým rámem. Při pípnutí následuje ruční prohlídka. Bez jejího stanoviště ho prověří obsluha přímo v rámu a rám zatím stojí.
6. Na konci pásu čeká na všechny své věci. Podezřelé zavazadlo odbočí na dodatečnou kontrolu. Bez ní ho otevře obsluha rentgenu na místě a rentgen zatím stojí.
7. Sbalí se a prázdné boxy zůstanou ve výstupní zóně.
8. Pokud mu zbývá volný čas, může do obchodů.
9. Dojde ke gatu a čeká na nástup.

Letadlo odletí, když jsou na palubě všichni cestující i všechny jejich odbavené kufry. Jeden zaseknutý cestující tak blokuje celé stání.

### Pravidla toku

- Fronty a pásy mají omezenou kapacitu. Plný úsek zastaví vše před sebou.
- Pásy mají směr, napojují se na sebe, na rentgen a dají se větvit a slučovat.
- V rohu se pás sám zaoblí a na oba sousedy plynule naváže.
- Zavazadlo je vázané na konkrétního cestujícího. Cizí si nikdo nevezme.
- Zbourání nebo přesun objektu nikdy nic neztratí. Lidé a věci se vrátí do nejbližší fronty.
- Chybí-li cestující cesta k cíli, hra to viditelně označí.

### Spojky, rozdělovače a křížení

- **Spojka** slučuje 2–3 pásy do jednoho, například dvě odkládací zóny k jednomu rentgenu. Vstupy se střídají.
- **Rozdělovač** dělí 1 pás na 2–3, například z jednoho rentgenu do dvou vyzvedávacích zón. Ve výchozím režimu posílá věci do volné větve a jejich majitel jde za nimi.
- Když je za jednou větví rozdělovače dodatečná kontrola, posílá do ní sám jen podezřelé boxy a ostatní druhou větví.
- **Filtr** na rozdělovači třídí podle barvy a loga společnosti nebo podle výsledku kontroly (podezřelé boxy). Ostatní jde druhou větví. Podezřelý box jede dál sám, majitel počká na všechny.
- **Křížení** (most nebo tunel) vede jeden pás přes druhý bez propojení.
- **Podjezd** vede pás pod podlahou, takže přes něj přejdou lidé.

### Odbavená zavazadla

Odbavené kufry jsou skutečná logistika, ne jen animace. Od přepážky jedou po vlastních pásech na **nakládku**, otvor ve vnější stěně vedle gatu. Nakládka se nestaví, patří ke gatu a převezme jeho společnost. Kufr má barvu své společnosti a hráč kufry slučuje a třídí filtrem podle barvy. Gate patří vždy jedné společnosti, takže barva určuje i cílovou nakládku. Bez všech kufrů letadlo neodletí. Na gate, ke kterému nevede pás kufrů od přepážky jeho společnosti, žádný let nepřiletí a hra to hráči ohlásí.

Přepážka nemá pevný směr. Její pás se sám otočí na tu stranu, kam hráč napojí další.

Tunel ve stěně se nestaví zvlášť. Vznikne sám tam, kde hráč přetáhne pás přes stěnu: ven z haly pro odbavené kufry, zpátky do haly pro prázdné boxy.

## Objekty, boxy a zaměstnanci

Časy jsou v sekundách simulace při rychlosti 1×. Všechny hodnoty jsou výchozí a budou se ladit.

| Objekt | Funkce | Obsluha | Výchozí čas | Vylepšení |
| --- | --- | --- | --- | --- |
| Vstup | přivádí cestující | ne | podle kontraktů | – |
| Check-in přepážka | odbavení pro společnost nebo let | 1 | 8 s | rychlost, samoobsluha |
| Odkládací zóna | vyložení věcí do boxů | ne | 10 s | přístup z obou stran, až 4 místa |
| Pás | dopravuje boxy a zavazadla | ne | 1 pole/s | rychlost, vždy pro celý úsek mezi stanicemi |
| Rentgen | kontroluje věci | 1 | 6 s na kus | rychlost, méně falešných poplachů |
| Magnetický rám | kontroluje osoby, každý se v něm zastaví s rozpaženýma rukama | 1 | 3,5 s | méně pípnutí, kratší průchod |
| Ruční prohlídka | osoby po pípnutí | 1 | 12 s | rychlost |
| Dodatečná kontrola | otevírá podezřelá zavazadla místo rentgenu, aby nestál | 1 | 15 s | rychlost |
| Vyzvedávací zóna | sbalení věcí | ne | 8 s | přístup z obou stran, až 4 místa |
| Vratný bod boxů | zásoba u odkládací zóny | 1 | – | větší kapacita |
| Gate | čekání a nástup | 1 | – | větší letadla |
| Obchod | příjem z volného času, bez dveří, nakupuje se uvnitř | 1 | 15 s | vyšší útrata |
| Spojka / rozdělovač | slučuje, dělí a třídí pásy | ne | rychlost pásu | rychlost s celým úsekem |
| Nakládka zavazadel | nakládá odbavené kufry u gatu | 1 | 3 s na kus | rychlost |
| Tunel kufrů | vznikne s pásem přes stěnu, kontroluje odbavené kufry | ne | 4 s na kus | rychlost |
| Tunel boxů | vznikne s pásem přes stěnu zpátky, vede prázdné boxy | ne | rychlost pásu | rychlost |

### Boxy

Boxů je omezený počet, na začátku 20, další se kupují. Nosič boxů je převáží po 5 z výstupní zóny k odkládací. Když boxy dojdou, odkládání stojí. Když se hromadí na výstupu, zablokují pás. Místo nosiče může boxy vracet pás: vede od konce vyzvedávací zóny přes stěnu až k vratnému bodu. Prostor pro něj si hráč musí vyřešit sám. Když je v dosahu odkládání víc vratných bodů, berou se boxy z nejplnějšího a nosiči si práci dělí.

### Vylepšení

- Kupují se u vybraného objektu, jedno po druhém, nejvýš dvě. U pásu platí pro celý souvislý úsek a cena je za pole.
- Bourání vrátí i cenu vylepšení.
- Samoobslužná přepážka nepotřebuje zaměstnance.
- Větší letadlo platí od dalšího letu a odveze až o polovinu víc lidí.

### Zaměstnanci

Zaměstnanec patří ke svému objektu a nepřesouvá se. Postavením objektu vzniká i pracovní místo a mzda se platí za herní den (výchozí 10 minut simulace). Nosič boxů patří k vratnému bodu.

## Kontrakty a ekonomika

Hráč si vybírá společnost přímo u prázdného gatu, kde vidí, na co se zaměřuje, kolik lidí a kufrů vozí a kolik platí. Výběrem se uzavře kontrakt. Vltavia Air létá regionálně, Solara na dovolenou, Nordika byznys a Kormorán dálkově. Každý kontrakt patří smyšlené letecké společnosti s vlastním logem a barvou. Logo hráč přiřazuje přepážkám. Aktivní kontrakt posílá lety, dokud ho hráč neukončí. Odletová tabule ukazuje let, gate, stav naplnění a chybějící cestující.

| Typ kontraktu | Cestující na let | Zvláštnost | Odměna |
| --- | --- | --- | --- |
| Regionální | 12 | žádná, úvodní | nízká |
| Byznys | 20 | rychlí, často notebook navíc, rádi nakupují | vyšší za osobu |
| Dovolená | 40 | rodiny, pomalé vykládání, více boxů | střední |
| Dálkový | 80 | velká zavazadla, častější dodatečná kontrola | vysoká |

### Peníze a reputace

- **Peníze** plynou za každý odletěný let a z obchodů. Platí se jimi stavby, boxy, parcely, vylepšení a mzdy.
- **Reputace** roste s odlety a spokojenými cestujícími. Každý, kdo odletí, přidá půl bodu, spokojený celý. Odemyká větší kontrakty a nové objekty.
- **Spokojený** je ten, kdo došel ke gatu, než mu vypršel volný čas.
- Samostatné body hra nemá, v kariéře ale hráče vedou cíle.
- Více přijatých kontraktů znamená více cestujících. Více gatů umožní plnit více letů najednou.

### Komerční zóna

Každý cestující má při vstupu rozpočet volného času (výchozí 180 s). Co mu zbude po kontrole, může strávit v obchodech cestou ke gatu. Překročení nic netrestá, jen nenakupuje a je méně spokojený. Obchody zabírají místo, stojí mzdu a prodlužují cestu, takže jejich umístění je součást optimalizace. Cestující se vrátí ke gatu dřív, než mu volný čas vyprší. Navštíví nejvýš dva různé obchody, útrata a chuť nakupovat záleží na typu kontraktu.

Obchody mají čtyři podoby: novinky, kavárnu, duty free a módu. Nový dostane tu, které je na letišti nejméně.

### Kariéra a cíle

Čtrnáct cílů jde po sobě, od prvního odletu až po den, kdy odletí všechny čtyři společnosti. Každý vyplatí odměnu a poradí, jak na něj. Podle splněných cílů letiště stoupá: polní, regionální, mezinárodní, velké a světový uzel. Cíle nemají časový limit a po posledním se hraje dál. Jejich znění a hodnoty jsou v `src/data/goals.ts`.

### Přehled

Okno Přehled ukazuje označení letiště, celkové součty, lidi a příjmy za posledních čtrnáct dní, lety podle společností a všechny cíle.

### Ochrana před slepou uličkou

- Hra nemá prohru ani bankrot.
- Bourání vrací 100 % ceny, aby se přestavování vyplatilo.
- Při záporném zůstatku nelze stavět, dál ale jde bourat a ukončovat kontrakty.
- Úvodní kontrakt je ziskový i s jedinou základní linkou.

## Grafika a ovládání

Grafika je čistá a jednoduchá izometrie, čitelnost má přednost před detailem. V prvních fázích stačí geometrické tvary.

- Barva společnosti je čitelna na cestujícím i na všech jeho zavazadlech.
- Přepínatelná vrstva ukazuje fronty, zahlcená místa a vytížení stanic.
- Kliknutí na objekt zobrazí průtok, frontu a obsluhu.
- Panel ukazuje cestující za minutu, příjmy, mzdy a volné boxy.
- Primární cíl je desktop s myší a klávesnicí: stavění tažením, R pro otočení, mezerník pro pauzu, kolečko pro zoom. Všechny klávesy vypíše okno Jak se hraje.
- Krátký úvod vede hráče první linkou, zvýrazní stavbu, která je na řadě, a na požádání linku postaví sám.
- Zásah do letiště má odezvu: stavba dosedne na místo a zazní zvuk, po odletu se u gatu objeví vyplacená částka.

### Menu a uložené hry

Hlavní menu vypadá jako odletová tabule a za ním běží živé letiště. Nabízí pokračování, novou hru, uložené hry, nápovědu a nastavení. Esc ve hře otevře menu s pauzou.

| Režim | Co znamená |
| --- | --- |
| Kariéra | stavby a kontrakty se odemykají s reputací, vedou ji cíle |
| Odemčená hra | všechno je dostupné od začátku, peníze platí |
| Volné stavění | všechno odemčené a zdarma, bez cílů |

Hra má tři pozice a ukládá se sama každých patnáct vteřin i při odchodu. Uloženou hru jde vyvézt do souboru a zase nahrát.

### Nastavení

Hlasitost hudby, zvuků a ruchu letiště zvlášť, ostrost obrazu, velikost panelů, méně animací, ukazatel snímků, celá obrazovka, posun mapy u kraje obrazovky a pauza při přepnutí jinam. Automatická ostrost se sama sníží, když počítač nestíhá.

### Zvuk a hudba

Hra nemá žádné zvukové soubory. Efekty, ruch letiště i nástroje si při startu spočítá sama a hudbu z nich skládá za běhu ve čtyřech klidných stylech. Zvuky z mapy (pípnutí rámu, poplach rentgenu, kufr na váze) přicházejí ze strany, kde se staly, a s oddálením slábnou. Letadla nejsou vidět, odlet je jen slyšet.

### Postavy a zavazadla

Vzorem jsou jednotky v Age of Empires: každá postava má vlastní podobu, a přesto je zřejmé, komu patří.

- Postavy se liší postavou, vlasy, oblečením a doplňky. Nejsou to jednobarevné siluety.
- Každý cestující viditelně nese své příruční zavazadlo a kufr k odbavení, pokud ho má.
- Batohy, kabelky, kufříky i kufry mají více tvarových variant.
- Barva společnosti je jen část vzhledu, například bunda, čepice, pruh nebo visačka. Zbytek má neutrální a přirozené tóny.
- Barva musí být poznat i při oddálení. Malý tvarový znak společnosti pomáhá při poruchách barvocitu.
- Kvůli výkonu se varianty skládají z vrstev ve sprite atlasu a přebarvuje se jen vrstva společnosti.

### Schvalování vizuálů

Vizuály všech objektů, postav a zavazadel vytvoří Opus a předloží je ke schválení, než je zapojí do hry. Ukáže je jako samostatnou přehledovou stránku v izometrii, v herní velikosti i zvětšené, ve všech barvách společností.

### Barvy a styl

Plochá izometrie bez přechodů a stínů. Šedé je letiště, výrazná barva patří jen společnostem, toku a problémům.

- Podlaha #E4E7E2, objekty #B9C0C8, pásy #4C5666, text a UI #1C2430.
- Plynulý stav #2E8B57, fronta #F2B705, zácpa #D13B2E.
- Vltavia Air: #2457D6, kruh. Solara: #B85400, trojúhelník. Nordika: #0B6E64, čtverec. Kormorán: #6B2FA0, kosočtverec.
- Písma: Space Grotesk pro nadpisy a čísla, Inter pro text, IBM Plex Mono pro odletovou tabuli.

## Technické požadavky

- TypeScript, Vite, vlastní vykreslování ve WebGL 2 bez knihovny (všechny obrázky v jedné dávce, bez vyhlazování celého plátna), UI v HTML/CSS. Bez backendu.
- Simulace je oddělená od vykreslování: čisté TypeScript jádro bez DOM, běžící ve Web Workeru.
- Pevný tick 20 Hz, vykreslování mezi tiky interpoluje.
- Deterministická simulace se seedovaným generátorem náhody, aby šly chyby zopakovat.
- Hledání cest pomocí flow fieldů pro každý cíl, přepočet jen po změně mapy.
- Object pooling, sprite atlas, vykreslování jen viditelných částí mapy.
- Parametry objektů, kontraktů a ekonomiky jsou v datových souborech, ne v kódu.
- Automatické ukládání do IndexedDB s verzí formátu, export a import uložené hry.
- Testy ve Vitest nad simulací bez grafiky.

**Cíl výkonu:** 60 FPS při 1000 cestujících na běžném notebooku. Ověří se zátěžovou scénou.

**Nasazení:** GitHub Pages přes GitHub Actions. Hra je čistě statická, Vite má nastavené `base` na název repozitáře. Nepoužívá SharedArrayBuffer, data z Web Workeru předává přes postMessage.

## Zóny, rozměry a začátek hry

### Veřejná a bezpečnostní zóna

Letiště dělí pevná bezpečnostní stěna. Před ní je vstup a check-in, za ní obchody a gaty. Lidé projdou jen magnetickým rámem, příruční věci jen rentgenem a odbavené kufry jen tunelem. Rentgen a rám hráč umísťuje do stěny, tunel vznikne s pásem. S novou parcelou se stěna prodlouží sama.

### Vstupy a gaty

- Vstupy stojí od začátku na kraji vlevo nahoře, gaty s nakládkou na kraji vpravo dole. Nekupují se, nepřesouvají ani nebourají.
- Při rozšíření se posunou na nový kraj. Pás kufrů vedoucí k nakládce se protáhne za nimi.
- Na začátku je jeden vstup a dva gaty. Každá parcela do stran (vlevo dole nebo vpravo nahoře) přidá jeden vstup a jeden gate.
- Gate je na začátku prázdný. Hráč na něj klikne a vybere společnost, pro kterou ho vyhradí. Volný gate nestojí mzdu.
- Za vstupy vede příjezdová cesta s chodníkem, stanovištěm taxi, zastávkou autobusu a přechody ke dveřím. Je jen na ozdobu.
- Pult a dveře gatu jsou u vnější stěny a za okrajem letiště vede tubus k letadlu.

### Rozměry objektů

Objekty lze otáčet. Pás vstupuje na jedné kratší straně a vystupuje na protější, lidé přistupují z delší strany.

Velikost plochy, parcel i objektů a všechny časy jsou nastavitelné v datových souborech. Ve vývojové verzi je ladicí panel, kde jdou měnit za běhu.

| Objekt | Pole |
| --- | --- |
| Pás, spojka, rozdělovač, křížení, podjezd, vstup, vratný bod, nakládka, ruční prohlídka | 1×1 |
| Odkládací a vyzvedávací zóna, tunel kufrů, tunel boxů, rám s pracovníkem | 1×2 |
| Přepážka s váhou, obchod, dodatečná kontrola | 2×2 |
| Rentgen s pracovištěm obsluhy | 2×3 |
| Gate | 3×4 |

### Začátek hry

- Plocha se stěnou uprostřed. Výchozí odhad 20×14 polí se bude ladit za běhu.
- Peníze na jednu základní linku a přibližně 20 % rezervy.
- Zbytek téhle části platí pro kariéru. V ostatních režimech je odemčené všechno.
- Odemčeno: check-in, pásy, odkládání, rentgen, rám, vyzvedávání, vratný bod a podjezd.
- První kontrakt: regionální lety Vltavia Air.
- Spojky, rozdělovače a filtr se odemknou s druhou společností.
- Reputace odemkne obchod (12), ruční prohlídku (24) a dodatečnou kontrolu (36). Nordika se ozve při 24, Solara při 120 a Kormorán při 300.

### Fronty a příchody

- Cestující si vybere vhodnou stanici s nejkratším odhadem chůze a čekání a frontu už nemění.
- Každé pole pojme jednoho cestujícího. Lidé neprocházejí skrz sebe ani cizí frontou, obcházejí je.
- Fronta zabírá skutečné místo a nikdy nepřehradí průchod. Kde na ni místo není, zůstane krátká a lidé čekají o stanici dřív.
- Frontu u přepážky, odkládání a rámu může hráč vytvarovat páskami, třeba do písmene S. Vchází se do ní koncem a mezi páskami nikdo neprochází.
- Zaměstnanci frontou projdou a obejdou jen toho, kdo opravdu stojí v cestě.
- Když se dva potkají v úzké chodbě, vyhnou se každý ke své pravé straně.
- Nástup začne, až je v čekárně 60 % letu.
- Cestující jednoho letu přicházejí rovnoměrně během 60 s.
- Další let se ohlásí po odletu předchozího.
- Když je vstup plný, další cestující čekají venku bez postihu.

## Fáze vývoje

Pracuj po fázích. Po každé nech hru spustitelnou, popiš, jak ji vyzkoušet, a počkej na schválení.

| Fáze | Obsah | Hotovo, když |
| --- | --- | --- |
| 1. Jádro | mřížka, cestující, fronty, pásy, spojky, rozdělovače, testy | testy ověří cestu od vstupu ke gatu |
| 2. Hratelný prototyp | jedna linka, 2D čtverečky, stavění, odlet letadla, ladicí panel | hráč postaví linku a letadlo odletí |
| 3. Boxy a personál | koloběh boxů, nosiči, mzdy, přehled vytížení | nedostatek boxů viditelně brzdí tok |
| 4. Progres | kontrakty s logy, odbavené kufry a nakládka, peníze, reputace, parcely, ukládání | hru lze hrát hodinu a načíst zpět |
| 5. Izometrie | návrh vizuálů ke schválení, pak grafika, animace, optimalizace | 60 FPS při 1000 cestujících |
| 6. Rozšíření | obchody, typy cestujících, dodatečná kontrola, vylepšení | každý prvek mění, jak hráč staví |
| 7. Dokončení | menu, režimy, cíle, zvuk a hudba, nastavení, přehled, zveřejnění | hra je celá a běží na GitHub Pages |

## Mimo první verzi a otevřené otázky

Mimo první verzi: multiplayer, mobilní ovládání, přílety a přestupy.

- [ ] Ceny objektů, mzdy a odměny: první návrh udělá vývoj ve fázi 4, základní linka se má zaplatit asi za 5 letů
