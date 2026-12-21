# RGAA 4.1 self-assessment

The conformity of the three portals with RGAA 4.1 (« Référentiel général d'amélioration de
l'accessibilité », 106 criteria in 13 themes), as the « Accessibilité » page states it
(`legal.accessibility.2.b`, issue #53). A self-assessment is admitted by RGAA's method; this one
was made by the build, not by an independent auditor.

- **Date:** 12 December 2026. The fixes of 14 and 15 December (below, issue #1046) were checked
  by their tests, not by a new pass over the sample.
- **Result:** 73 criteria met, 14 not met, 19 not applicable on 12 December: **84 %**; 82 met and
  5 not met with the fixes of 14 and 15 December: **94 %** of the applicable criteria (82 / 87),
  RGAA's global rate: a criterion is met only if it is met on every page of the sample where it
  applies. The average rate per page was not computed.
- **Level:** « partiellement conforme » (partially conformant): at least 50 % and below 100 %.

## Sample

49 pages, chosen by RGAA's method (home, sign-in, a form, a document, the accessibility page,
and every step of the main process, a subscription, from each side), each in the light theme at
1280 px and 320 px:

| Space | Pages |
| --- | --- |
| Investors (29) | `/` (home), `/connexion`, `/connexion/code`, `/inscription`, `/accessibilite`, `/portefeuille`, a position, a document (`/documents/{id}`), `/assistante`, a step of a guided journey (`/portefeuille?parcours=X1`), `/souscrire`, a fund, and the 17 steps of a subscription, from « Avant de commencer » to the file sent (amount, key information, identity, contact details, tax residence, situation, appropriateness test, declarations, bank details, summary, signature, payment among them) |
| Partners (12) | `/` (dashboard), `/clients`, a client, `/souscriptions/nouvelle` and four of its steps (amount, pieces, check, message), a step of the client's file (`remplir/identite`), `/cabinet/personnalisation`, `/agenda`, a fund |
| Back office (8) | `/` (work queue), `/souscriptions`, a subscription, a compliance review (`/conformite/dossiers/{id}`), `/pilotage`, « Annoncer une échéance », operations, centralisation |

The pages are those of the accessibility test (`scripts/accessibility.mjs`): the built portals
against its stand-in for `core`, with its invented data.

## Method

- **What a machine decides:** axe-core on 1,578 pages (every route, three themes, two widths), 45
  rules of WCAG 2.2 A and AA, no violation (`.accessibility/report.json` of the full level).
- **What the build checked in a browser:** on the sample, in Chromium driven by Playwright,
  measured by scripts, with no assistive technology: every stop of the keyboard
  with Tab and whether a focus indicator is drawn; the skip link; the tab's title; headings,
  landmarks, lists, tables, images, frames, media; every field's label, grouping, required mark
  and `autocomplete`; links and buttons by name; the page at 320 px (reflow); text spacing
  (WCAG 1.4.12's values) and text at 200 %; a Select and a dialog by keyboard (open, move,
  Escape, focus back); the document viewer. Then each criterion read against what was seen, and
  the code where a behaviour is not on the page (an error message, a filter's submission, the
  folded side menu, which the two widths of the sample never show). 7.1 and 4.13 rest on the
  code and on the keyboard, not on what a screen reader announces.
- **What axe leaves for review:** of its 7,190 results « to review » on every page, the 163 on
  the sample's pages (light theme) were each measured in the page: every contrast left for review
  (199 measurements, text over an image, a gradient or a translucent layer) reaches 4.5:1 (3:1
  for large text); 4 are decorative or carry no text (avatars hidden from assistive technology,
  a dot); 1 could not be measured (a back-office phone number in small text, read as met from
  its colours); every `aria-*` reference axe could not resolve exists on the page (27 pages).
  The results on the other pages and themes were not read one by one.
- **Declared not tested** (the owner's decision, 15 December 2026, #1046): a session with a
  screen reader (NVDA, VoiceOver) or a magnifier; Firefox and Safari; and, with them, a markup
  validator (8.2 was read in the DOM). The accessibility page says so. A limit of the method,
  not of that decision: the dark and contrast themes were checked by axe only. These are the limits of this assessment, not findings about the platform: a criterion
  these passes could contradict stays met as measured in Chromium.

## Fixed during the assessment

- **8.6, in part** Every tab read the space's name alone (« Back-office »). It now names the page
  first (« Pilotage – Back-office »), from the page's heading of level 1
  (`packages/portal/src/document-title.tsx`). Where that heading names a section rather than the
  page, the title is still not relevant: 8.6 stays not met (below).
- **10.11** At 320 px two pages scrolled sideways: a table's text for screen readers escaped the
  box that scrolls the table (`/pilotage`), and the client's banner did not wrap (partner file
  steps). Both fixed (`packages/ui/styles/kit.css`, `apps/partner/src/app/partner.css`).

## Fixed after the assessment (14 December 2026)

- **1.1** A PDF page in the viewer is a group named by its page, which carries the page's text
  for screen readers (`packages/ui/src/app/viewer.tsx`, `apps/investor/src/components/pdf-pages.tsx`).
- **8.6** The title names the step or the page under a section's heading, from the first
  `data-page-title` (`packages/portal/src/document-title.tsx`): a journey's current step, an
  « échéance »'s form.
- **9.1** The levels skipped on `/assistante`, the investor's steps, the cards and runs of the
  back office and the previews of `/cabinet/personnalisation` follow on; the charts of
  `/pilotage` are titled by an `h2` inside their caption.
- **10.4, 10.12** The titles, the firm's name, a Select's value, a file's name and the speaker
  wrap instead of being cut (`packages/ui/styles/kit.css`).
- **10.13** The folded menu's tooltip can be hovered, and Escape hides it.
- **11.13** `honorific-prefix`, `bday`, `address-line1`, `address-line2`, `postal-code`,
  `address-level2`, `country-name`, `email` on the investor's identity and contact details.
- **11.10** Every step of a journey with a field says, under its title, that every field is
  required unless marked « facultatif » (D0 v156); a form outside the journeys says it above its
  first field (`FieldsNote`). Not on a list's filters, a search, a setting saved as it changes, the
  sign-in code, nor a form whose every field may be left empty but one of them (the adviser's
  answer: a document, a message or both).
- **13.3, in part** The PDFs written on demand (`pdf-lib`: notices, statements, agreements,
  meeting packs with their cover) are tagged: structure tree in reading order, headings, the
  rules and the watermark as artifacts, the language (`apps/core/src/domain/documents/tagged.ts`).
  The running header and footer of the pages after the first are artifacts. The seed's papers
  whose bytes are pinned by their digest (the seed's sample pieces and notices, the stand-in DIC)
  stay untagged until a reset pins them again, and a pack's attached documents lose their own
  tags (`copyPages`): 13.3 stayed not met until 15 December (below).

## Fixed on 15 December 2026

- **13.3** The seed's papers whose bytes are pinned by their digest (the seed files' pieces, the
  seeded orders' notices, the stand-in DIC) are rendered tagged and pinned again
  (`seed/data/seed-pieces.json`, `seed-notices.json`, `demo-kids.json`). Their rows follow the
  pin at the next seed run, which every production build makes; the new bytes go under a new
  key, written at their first read. A meeting pack's attached document keeps its structure tree:
  its elements come after the pack's in the reading order, its keys moved past the pack's
  (`appendTagged`, `apps/core/src/domain/documents/tagged.ts`). A fund's DIC is attached
  as its model renders it. A PDF the
  demonstration wrote before 14 December and kept in the store (a statement, a notice of an order
  centralised then) stays as it was written, untagged. A limit
  kept: a table of these PDFs is read cell by cell, in reading order, as paragraphs, not as a
  table with header cells; a chart's shapes are artifacts, its labels and figures read as text. The
  full PDF/UA structure stays owed (#472); RGAA 13.3 asks for an accessible version, which the
  reading order and the headings give.

## Non-conformities

Struck from this table on 14 December: 1.1, 8.6, 9.1, 10.4, 10.12, 10.13, 11.10, 11.13 (above);
on 15 December: 13.3.

| Criterion | What fails | Where |
| --- | --- | --- |
| 4.1, 4.3, 4.5 | A fund's video (set in the CMS) has no transcript, and its captions and audio description are not verified | A fund's page |
| 7.4 | A list's filters, and the language choice, reload the page as soon as a choice is made, with no prior warning | Back-office lists, `/pilotage`, partner `/agenda`, the investor's operations, the sign-in pages |
| 12.1 | The investor and partner spaces offer one navigation system (the menu): no site map and no search of the site | Investors, partners |

## Not applicable

1.4, 1.5 (no CAPTCHA); 4.2, 4.4, 4.6 (no alternative to judge); 4.8, 4.9, 4.12 (no non-temporal
media); 5.1, 5.2 (no complex table); 5.3, 5.8 (no layout table); 7.2 (no script alternative);
8.10 (no change of reading direction); 9.4 (no quotation in the sample); 12.3, 12.4 (no site map); 13.4 (no accessible version to judge); 13.12 (no motion input).

## Met

1.1 to 1.3, 1.6 to 1.9; 2.1, 2.2; 3.1 to 3.3; 4.7, 4.10, 4.11, 4.13; 5.4 to 5.7; 6.1, 6.2; 7.1,
7.3, 7.5; 8.1 to 8.9; 9.1 to 9.3; 10.1 to 10.14; 11.1 to 11.13;
12.2, 12.5 to 12.11; 13.1 to 13.3, 13.5 to 13.11. Points worth recording:

- **3.2** Every contrast axe left for review was measured and passes (Method).
- **3.3** A field's border is `#85888d` on white, 3.6:1.
- **7.1, 7.3** The kit's Select is a `combobox` with `aria-activedescendant`; arrows move, Escape
  closes and keeps the focus. « Changer de profil » opens a modal dialog, named, focus inside,
  Escape returns the focus to its button.
- **8.2** Read in the DOM (no duplicate `id`, React's nesting), not by a markup validator.
- **10.7** Every stop of the keyboard on the sample draws an outline or a border.
- **12.10** The viewer's one-key shortcuts (`+`, `-`, `0`, `R`) work only while it is open.

## Exempt content

The funds' PDF documents are models rendered for the demonstration, outside the rate above:
their tagging was not assessed. The video assistant is live media; the written assistant is its
alternative, and it does not enter the rate either.

## Next

Each non-conformity is a change of its own. 4.1, 4.3, 4.5, 7.4 and 12.1 stay declared not
conformant (the owner, 13 and 14 December 2026), and the passes above declared not tested
(15 December 2026). 7.4 (a « Filtrer » button or a warning) and 12.1 (a site map or a search) change
designed screens: they go through design first. Repeat this assessment after them, and at least
once a year.
