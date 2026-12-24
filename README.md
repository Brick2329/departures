# Departures

Izometrická hra o odbavení na letišti. Stavíš přepážky, rentgeny a pásy, kterými lidé a jejich zavazadla projdou od vchodu až ke gatu, a hledáš místo, kde se to celé zadrhává.

**[Hrát v prohlížeči](https://brick2329.github.io/departures/)**

![Letiště se dvěma společnostmi](docs/hra.png)

## O co jde

- Cestující a jeho věci jdou kontrolou zvlášť a za ní se musí znovu sejít.
- Boxy se samy nevrátí. Odveze je nosič, nebo pro ně postavíš pás.
- Kufry od přepážky jedou po vlastních pásech, třídí se podle společnosti a bez nich letadlo neodletí.
- Žádné odpočty, žádná prohra. Pomalé letiště jen méně vydělá a bourání vrací celou cenu.
- Kariéra se čtrnácti cíli, odemčená hra a volné stavění.

Hraje se myší a klávesnicí v aktuálním Firefoxu, Chromu, Edgi nebo Safari s WebGL 2. Ovládání vysvětlí okno Jak se hraje.

## Spuštění

Je potřeba Node.js 24 nebo novější.

```bash
npm install
```

```bash
npm run dev
```

| Příkaz | Co udělá |
| --- | --- |
| `npm test` | testy simulace, zvuku a ukládání |
| `npm run typecheck` | kontrola typů |
| `npm run build` | sestavení do `dist` |
| `npm run sim` | simulace v terminálu bez grafiky |

Ve vývojové verzi je v horní liště ladicí panel. Zkušební scény se otevřou adresou, například `?scene=stress` nebo `?scene=secured`. Ve zveřejněné hře k nim přidej `&debug`.

## Jak je to udělané

- `src/sim` je deterministická simulace bez grafiky, běží ve Web Workeru dvacetkrát za vteřinu.
- `src/data` obsahuje ceny, časy, kontrakty, cíle a další hodnoty k ladění.
- `src/render` kreslí WebGL 2 bez knihovny. Obrázky vznikají při startu z popisu tvarů, celá mapa jde na kartu v jedné dávce.
- `src/audio` počítá zvuky a skládá hudbu, žádné zvukové soubory hra nemá.
- `src/ui` je menu, panely a stavění v HTML a CSS.

Podrobný návrh je v souboru [Departures - popis hry.md](<Departures - popis hry.md>).
