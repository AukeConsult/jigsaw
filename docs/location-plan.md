# Plan: location on pictures

**Status, 14 December 2026: built** (not committed or deployed). The suggested answers to the open questions were used. Where it differs from the text below: the map is **not part of the app** but read from the service when it is needed (`GET /jigsaw-map`); the points on the map are not named; the rules as built are in `docs/guide/` (finding-and-lists, forms-and-pages, ai-classification). Circle search is built too (25, 100 or 500 km, on the filter's map).

**Later the same day** the map became OpenStreetMap, served by OpenFreeMap, with town names; our own outlines are the fallback. This replaces "no outside map service" below.

Status: **draft for discussion, nothing is built** (written 2026-12-14). Do not implement from this file until the open questions at the end are answered. When it is built, its rules move into the guides in `docs/guide/` and this file goes away.

## Goal

A picture can say where it is from, and people can filter by that. **Setting it and filtering by it must be as easy as possible.**

## Decided (2026-12-14)

- **Location is a separate filter property, not a category.** Ticks in one group mean "any of these" and groups together mean "both", so only a separate property gives "Norway and Mountains". It also takes none of a picture's 3 categories.
- **Location is part of the filter.**
- **Our own country map is in the first version.** No outside map service.
- **Circle search comes later** (a spot on the map and an area round it).
- **A rounded point is kept already in the first version,** so pictures won't need setting again when circle search comes.
- **The location is read from the photo at upload, when the file has one, in the first version.**
- **The filtering that exists today must not be harmed** (section 8).
- **Packages have a location too.**

Everything else below is proposed.

## 1. What a location is

Three things, all optional:

| Field | What it is | Used for |
|---|---|---|
| **Country** | a code: ISO 3166-1 (`NO`), or only a continent when the country is not known | the filter |
| **Place** | one free field for a region, a city or a spot ("Lofoten", "Bergen") | shown, and ticked under its country in the filter |
| **Point** | latitude and longitude, rounded to about 10 km (one decimal) | circle search, later |

- **Only the country is chosen; the continent follows from it.** It is worked out, not stored.
- **One location per picture.**
- A place and a point belong to the country: changing the country takes both away, and taking the place away takes the point too.
- **The service rounds the point** before it is stored, so nothing more exact is ever kept.
- Continents are stored as UN M49 numbers (`150` Europe, `142` Asia, `002` Africa, `003` North America, `005` South America, `009` Oceania) or `AQ` for Antarctica.
- **Country and continent names need no translating:** the browser gives them (`Intl.DisplayNames`) in every language of the app. Checked for the continents and Norway in all 13. Place names have no such list and are kept as written.

## 2. Setting a location

```
Location
Recent:  [Norway] [Spain] [Italy]
[Type a country or place…]           [Map]
Place: [Lofoten]
```

The quickest first:

0. **The photo says it:** offered when the file has a position (below).
1. **The AI fills it** when the picture makes it certain (a famous landmark) or the words say it ("Summer in Lofoten"). An ordinary garden or forest gets none. It fills only empty fields, and what it filled can be taken away with one press.
2. **Recent countries:** one press. Kept on the device; offered, never chosen beforehand.
3. **Typing:** a few letters find a country or a continent. What is typed can also be a place: "Lofoten" sets Norway and Lofoten.
4. **The map:** tap the country (section 4).

**One spelling of a place:** the AI and the typing list are offered the places already used in that country first, so "Lofoten" and "Lofoten Islands" don't become two.

**The point** comes from the photo, or with the place from the AI. It is shown on the map, where it can be moved or taken away. A tap that chooses a country sets no point: it says nothing about where in the country.

### In the picture form

The fold-out **"Advanced"** (`play.advanced`, "Avansert") becomes **"Categories"**, and **"Location"** gets a fold-out of its own under it:

```
Gårdsbygning ved kysten
> Categories
> Location
Who sees it
```

- Each is opened and closed by itself and remembered on the device (as `play.addPictureAdvanced` is today). Each opens when the AI has filled something in it.
- **A closed heading says what is chosen** ("Location: Norway, Lofoten"), so it need not be opened to be checked (proposed).
- **The motive difficulty** is under "Advanced" today and stays with the categories (proposed).
- The new words go in every language. No help page names "Advanced" in English; the other languages are checked when it is changed.

### Reading it from the photo

```
This photo was taken in Norway.   [Use it]  [No]
```

- The page reads the position from the chosen file **on the device**, before it draws the picture anew. The stored pictures, the original too, still carry nothing the camera wrote.
- **It is offered, never filled in by itself:** a photo from home would otherwise give away roughly where somebody lives. It is offered only while the picture has no location.
- **No:** nothing of the position is kept or sent.
- **Use it:** the point is rounded to about 10 km on the device, and the country is looked up in our own map outlines, with no outside service. Near borders and coasts it can be wrong, and can be changed.
- **Place:** the AI is given the rounded point to suggest a name.
- **Only at upload.** Pictures already added cannot get it, since the position was not kept.
- **It will often be missing:** phones often remove it when a photo is picked in a browser, and messaging apps remove it. **Not tested on real phones yet;** that is done early, to know what to expect.
- The apps ask for no new permission (today: the internet, and the camera where Take a photo needs it), so there too the position may be missing.

**The AI is given the name and description** of the picture for this, besides the picture. Today it gets only the picture.

| Where | How |
|---|---|
| Add picture, and the page of a picture (`play-picture-form`) | The control above, beside the categories |
| AI (`POST /jigsaw/:id/classify`) | Part of the classification, as categories are; the use is kept on the owner as now |
| Many at once, package uploads | One "Location for all" choice, and one tick to use the positions in the photos (see question 9) |
| Admin (`app-admin-classify`) | Beside name and categories, on public and owner public pictures |
| Packages (`feed-form`) | The same control, beside the categories (below) |

### Packages

- A package has **its own location**, one, with the same three fields. It is not worked out from its pictures, which have their own.
- Set by the publisher, or an admin, where the categories are set. A package has no photo of its own to read a position from.
- When pictures are uploaded into it, its location is offered as "Location for all".
- The filter finds a package by its own location, and counts it there. **Without one it is left out while a location is ticked,** as a package without categories is left out by a category. Existing packages start without one.
- A picture that is moved into a package or taken out keeps its own location.

## 3. Filtering

A group **Location** on the filter page (`/play/prefs`), under Category:

```
Location
[Norway 18] [Italy 9] [Spain 7] [France 5]    [Map]
  Norway, more exactly (optional)
  [Lofoten 6] [Bergen 4]
```

- **Countries directly, the most used first,** one press each, with the count.
- **Places appear under a country once it is ticked,** as sub-categories do.
- **Continent buttons appear only when the list is long** (say more than 12 countries); ticking a continent means every country in it.
- Only places that have pictures are offered.
- Several places mean "any of these". Location and category together mean "both".
- While a location is ticked, pictures without one are not listed.
- At most 10 at once (categories: 6).
- The choice is kept on the device and with the account, like the rest of the filter (`listFilter`).
- When somebody saves a picture, its location is added to their filter if a location is ticked, so the new picture is not left out (as `JigsawFilters.withCategories` does).

## 4. The map

**Our own drawing of the countries of the world:**

- **Setting:** tap a country and it is chosen. The point of a place is shown on it and can be moved.
- **Filtering:** countries that have pictures are highlighted; tap to tick or untick.

How it is made:

- A simplified country outline that comes with the app, for example from Natural Earth (public domain), keyed by ISO code. It is **loaded only when the map is first opened**. Its size depends on how detailed it is (roughly 100 KB to a few hundred).
- It opens over the page (the dialog layer, `--app-z-dialog`), fills the screen on a phone, and can be zoomed. Its colours come from the theme (`styles.scss`).
- **Nothing is sent anywhere:** no key, no cost, no new recipient in the privacy statement.
- **The map is never the only way.** Small countries are hard to tap on a phone, and a coarse outline leaves some out; typing covers them, and keyboard and screen reader use.

## 5. Showing it

With a pin icon (`bi-geo-alt`), the place and the country where categories are shown: under the picture on the page before the puzzle, on a tile at the level "details", in My pictures, in many at once, and for a package where its categories are shown.

## 6. Later, not in the first version

- **Circle search:** on the map, tap a spot and pick 25, 100 or 500 km. Fixed distances are easier than dragging a circle. It needs city dots with names and more detailed outlines, so that the spot can be found. Speed is no problem: the service already filters in memory. Pictures with no point fall outside every circle.
- **A register of regions and cities** (GeoNames is one), for separate levels and names in every language.

## 7. What it touches

| Area | Files |
|---|---|
| Model (`functions/src/models/shared/`) | a new `location.ts` (codes, place, point, rounding and rules), `jigsaw-settings.ts`, `field-change.ts`, `jigsaw-search.ts` (`SUMMARY_FIELDS`, the query, matching, counts), `jigsaw-filter.ts` (a filter kept before has no locations and must stay valid), `home-feed.ts`, `feed-item.ts`, `classification.ts` |
| Service | the classify route, `feed-engine.ts`, the country table (see below) |
| App | a location picker and tags (as `category-picker/`, `category-tags/`), **a new map component with its country outlines**, **reading the position from the chosen file and finding its country**, `jigsaw-filter/`, the picture, batch, package and admin forms |
| Texts | the labels in every language, the help pages of the pages that change |
| Privacy statement and terms | `jigsaw-privacy.md` and `jigsaw-terms.md` in every language, with new dates. **Both say today that where a photo was taken is not kept:** this changes to what is read, when it is offered and that it is rounded. Country, place and point are added to "Your pictures". What is sent to OpenAI is checked, since the name, description and rounded point go with the picture |
| Tests | model (also the rounding), reading the position, finding the country, search, filter, counts, packages, AI reading; every code on the map is a country the service knows |

**No new database index and no rules deploy:** the service filters in memory on what it has read.

**The country table.** Today the service owns the list of countries (`functions/src/jigsaw/locale-data.ts`, read by the app from `GET /jigsaw/api/jigsaw-locale`), and the app keeps none. The continent of each country should go there too, and be served the same way. The shared model would then check only the form of a code and the rules of ticking; the service checks that the code is real. The map's outlines carry codes only, no names.

**Existing pictures** start with no location. The AI is not run over them automatically, since its use is recorded on each owner. An admin can set the front page ones by hand.

## 8. Not harming the filtering that exists

**The rule: with no location ticked, every list, count and order is exactly as today.** Location only ever narrows, and only once somebody ticks it.

Where it can go wrong (found by reading the code on 2026-12-14):

| Risk | What must be done |
|---|---|
| **Everybody's saved filter is thrown away.** A kept filter is checked whole (`JigsawFilters.is`); one without the new list would be refused, on the device and in the account | A missing location list reads as empty, as was done for kinds and motives; `stored()` and `empty()` give it |
| **Any text is accepted as a location.** `JigsawFilters.toggled` falls back to "any text" for a list it has no check for | Location gets its own check |
| **A tick does nothing.** The service reads only the names it lists (`JigsawSearch.parse`) | The new name is added there, and in `JigsawSearchRequest` |
| **Every package stays listed.** A package passes a filter unless a rule stops it (`PackageItem.matchesFilter`) | It gets the location rule |
| **Counts disagree with the list** | Location joins the lists left out one at a time in `JigsawSearch.facets`, and the package counts in `HomeFeed.counted` |
| **A place name breaks the address.** Lists are written with commas, and `/` separates a sub-choice ("Washington, D.C.") | A place may have no comma and no `/` |
| **The filter looks off while it is on** | `JigsawFilters.isOn` counts location |
| **The location is not there to filter on** | It is added to `SUMMARY_FIELDS`, and every way of saving a picture keeps it |

**Stays as it is:** information and offers are always shown, whatever is filtered; My pictures, the pages of an account and the lists of games do not use this filter; the word search looks where it looks today; no change to who sees what. The kept home page needs nothing, since its key is made from the whole question.

**How it is checked:**

- The tests that exist pass with the same expected results. The only change allowed is the empty location list in an expected filter.
- New tests: a filter kept before location is still accepted and unchanged; with no location ticked, results, counts and order are the same for pictures with and without one; location with each other filter means "both"; packages are left out and counted by the same rule.
- In the browser: a filter chosen before the update is still there after it.
- The service and the app are published together, so the app never asks for a filter the service does not know.

## Open questions

1. **What does the location mean:** where the photo was taken, or what the picture shows? They differ for a painting of Venice, a model or an AI-made picture. A position read from a photo says where it was taken, and the person can say no to it. *Suggested: what it shows.*
2. **One Place field, or region and city separately?** *Suggested: one.*
3. **One location per picture, or several** (a collage, a border)? *Suggested: one.*
4. **Should the AI suggest it,** and be given the name and description? A wrong guess is worse than none. *Suggested: yes, only when certain.*
5. **A place typed by hand:** should the AI be asked for its point when the picture is saved? It is one more AI call; without it the picture has no point. *Suggested: yes.*
6. **Should the form say that the location is seen by everyone who sees the picture?** *Suggested: a short line under the field.*
7. **Existing pictures:** leave empty, set by hand, or offer the owner a button to ask the AI? *Suggested: leave empty, admins set the front page ones.*
8. **Disputed borders:** any world map takes a side. Is that acceptable, with the outlines as the source draws them? *Suggested: yes, and no borders are argued in the app.*
9. **Positions in many photos at once:** one tick for all of them, or ask for each? *Suggested: one tick, off to begin with.*
