# 1vest brand and messaging guide

For the demonstration platform: the investor app (web and mobile, with an institutional mode),
the partner app for wealth advisers (CGP), the back office, the AI assistant and its video
avatar.

1vest is a fictitious management company. Nothing here describes a real firm: the brand, its
funds, its figures and its people are invented for the demonstration, and the guide exists so
that every text of the platform sounds like one house.

- **Scope:** brand platform, tone, key messages, vocabulary, regulatory wording, e-mails, the AI
  assistant and the avatar, imagery, and the co-branding rules. The visual system itself
  (tokens, logo files, typography, components, number and date formats) lives in the design
  system copied in `packages/ui/design-system`.
- **Language rule:** the guide is written in English. Anything that appears on screen (terms,
  claims, regulatory wording, e-mail lines, assistant lines) is given in **French and English**.
  French is the default language of the apps.
- **Status of the regulatory wording:** it is written for a demonstration. Before any real use,
  every line would go to a compliance officer.

---

## 1. Brand platform

| Element | Wording |
| --- | --- |
| What 1vest is, in the scenario | A European manager of private-market funds (private equity, private debt, real assets), open to retail investors through wealth advisers and to institutions |
| Promise | FR: « Les marchés privés, clairement. » EN: "Private markets, made clear." |
| Value 1 | **Precise**: dated, sourced, no approximation |
| Value 2 | **Plain**: every term explained once, no jargon left alone |
| Value 3 | **Present**: the adviser and the manager's team are named and reachable |
| Value 4 | **Patient**: long horizons said as they are |

**Rules**

- The promise appears on the sign-in screen and the "About" page, never as a slogan on every
  screen.
- The values guide tone more than copy; section 2 shows how each becomes wording.
- A figure about the manager (assets, teams, offices) is never invented for effect: the
  platform shows the seed's data set, dated, and nothing else.

---

## 2. Tone of voice

### 2.1 Core voice (all audiences)

Institutional, confident, factual, European, long-term. Short affirmative headlines. English
business terms used as the trade uses them (Private Equity, mid-market, evergreen). Calls to
action as a single infinitive verb (« Découvrir », « En savoir plus »). The apps add clarity and
service: they speak *to* a person who is doing something with their money.

| Value | Translates into wording as | Example (FR / EN) |
| --- | --- | --- |
| Precise | Dated, sourced. No hype. | « Valeur liquidative au 30/09/2026 » / "NAV as of 30 Sep 2026" |
| Plain | Active verbs, concrete about companies. | « Investir dans des entreprises européennes non cotées » / "Investing in unlisted European companies" |
| Present | "Nous" for 1vest, "votre conseiller" as a partner, never in competition. | « Votre conseiller et nos équipes suivent votre dossier. » / "Your adviser and our team are following your application." |
| Patient | Long horizon said as a fact. Warm, never familiar. | « Un placement de long terme, sur 8 à 10 ans en moyenne. » / "A long-term investment, typically 8 to 10 years." |

**Grammar rules**

- French: **always *vous***, never *tu*, in every app, including internal tools and the
  assistant.
- 1vest is **« nous » / "we"**. The user is **« vous » / "you"**. The adviser is **« votre
  conseiller » / "your adviser"**.
- Sentence case everywhere in the apps (no all-caps buttons).
- One idea per sentence, 20 words at most. Numbers as digits.
- No exclamation marks, except in a single welcome message. No emoji.

### 2.2 By audience

| | Retail investor (*particulier*) | Wealth adviser (CGP) | Institutional / LP | Internal (ops, sales, compliance) |
| --- | --- | --- | --- | --- |
| Register | Educational, reassuring, explains every term once | Peer to peer, efficient, regulatory-literate | Formal, concise, data-first | Operational, neutral, precise |
| Jargon | Explain on first use (J-curve, evergreen, NAV) | Use freely (nominatif pur, SRI, KID, DIC) | Use freely, in English if they work in English (capital call, DPI, TVPI) | Use internal labels, never insider jokes |
| Key promise | Access to private markets, explained | A partner who makes subscribing and following clients simple | Transparency, tailored reporting | A single view, with rights respected |
| Default language | French | French | English or French, by the entity's setting | French, with English available |
| Risk wording | Always visible, plain words | Always visible, with links to legal documents | Present, compact, in the documents | Shown on client-facing screens only |

**Before / after examples**

| Context | Avoid | Use (FR) | Use (EN) |
| --- | --- | --- | --- |
| Retail, fund card | « Boostez votre épargne avec le meilleur du Private Equity ! » | « Investissez aux côtés de nos équipes dans des entreprises européennes non cotées. Risque de perte en capital. » | "Invest alongside our teams in unlisted European companies. Your capital is at risk." |
| Retail, status | « Votre souscription est en cours de traitement par nos services. » | « Votre conseiller a validé votre dossier. Nos équipes le vérifient, sous 3 jours ouvrés en général. » | "Your adviser has approved your application. Our team is checking it, usually within 3 working days." |
| CGP, dashboard | « Bienvenue dans votre espace ! » | « 3 dossiers attendent une action de votre part. » | "3 applications are waiting for your action." |
| Institutional | « Découvrez nos super opportunités ! » | « Appel de fonds n° 4 : 1 250 000 € à régler avant le 15/12/2026. » | "Capital call no. 4: €1,250,000 due by 15 Dec 2026." |
| Back office | « Erreur KYC !! » | « Contrôle LCB-FT : 1 correspondance possible à examiner. » | "AML check: 1 possible match to review." |

---

## 3. Key messages

Building blocks. No claim about performance, rankings or awards is ever added to them.

| # | Message | FR | EN |
| --- | --- | --- | --- |
| M1 | Access | « Un accès aux marchés privés, aux côtés des investisseurs institutionnels. » | "Access to private markets, alongside institutional investors." |
| M2 | Diversification | « Une gamme de fonds diversifiée, sur plusieurs classes d'actifs. » | "A diversified range of funds, across several asset classes." |
| M3 | Long term and real economy | « Investir dans le capital-investissement, c'est financer des entreprises. C'est un placement de long terme. » | "Investing in private equity means financing companies. It is a long-term investment." |
| M4 | Transparency | « Chaque chiffre est daté, chaque document est à sa place. » | "Every figure is dated, every document is in its place." |
| M5 | Advisers as partners | « Votre conseiller reste votre interlocuteur. » | "Your adviser remains your contact." |

**Pairing rule:** any message about returns, access or opportunity (M1, M3) is shown with the
short risk line R1 (section 5) on the same screen, without scrolling.

---

## 4. Vocabulary

### 4.1 House terms (FR / EN)

| Concept | FR | EN | Note |
| --- | --- | --- | --- |
| Asset classes | Private Equity, Private Debt, Real Assets | same | Capitalised, in English, even in French copy |
| Evergreen fund | fonds evergreen / fonds perpétuel | evergreen fund | Explained to retail investors on first use |
| Institutional investors | Limited Partners, investisseurs institutionnels | Limited Partners, LPs | |
| Retail client | client non professionnel, investisseur particulier | retail client, individual investor | « non professionnel » is the regulatory term (MiFID) |
| Wealth adviser | conseiller en gestion de patrimoine (CGP), conseiller en investissements financiers (CIF) | wealth adviser, independent financial adviser | « votre conseiller » to clients |
| Direct registered holding | nominatif pur | direct registered holding (*nominatif pur*) | The French term stays in brackets in English |
| Securities account | compte-titres | securities account | |
| Life insurance | assurance-vie | life insurance | Out of scope of the subscription flow |
| Risk indicator | indicateur de risque (ISR), « 3/7 » | Summary Risk Indicator (SRI), "3/7" | On every fund card |
| Key information document | document d'informations clés (DIC) | key information document (KID) | |
| Fund rules | règlement du fonds | fund regulations | |
| Net asset value | valeur liquidative (VL) | net asset value (NAV) | |
| J-curve | effet de courbe en J | J-curve effect | |
| Subscription open / closed | Souscription ouverte / Souscription fermée | Subscription open / closed | Fund status labels |
| Fund names | never translated | never translated | e.g. 1vest Capital Europe 3 (VCE 3) |
| AML / KYC | LCB-FT, connaissance client (KYC) | AML/CFT, KYC | Back office only |
| Beneficial owner | bénéficiaire effectif | beneficial owner (UBO) | |

### 4.2 Words and claims to avoid

| Avoid (FR / EN) | Why | Use instead |
| --- | --- | --- |
| « garanti », « sans risque », « sûr » / "guaranteed", "risk-free", "safe" | Misleading for unlisted funds | « objectif de gestion », « non garanti » / "target", "not guaranteed" |
| « rendement de X % » without a target qualifier | A return is never a promise | « objectif de rendement de X %, non garanti » / "target return of X%, not guaranteed" |
| « le meilleur placement », « imbattable » / "best investment", "unbeatable" | Unverifiable superlatives | A factual description of the strategy |
| « boostez », « faites fructifier », « jackpot » / "boost", "grow your money fast" | Too promotional for the house and the regulator | « diversifier », « investir aux côtés de » / "diversify", "invest alongside" |
| « réduire le risque », « risque maîtrisé » / "reduce risk", "controlled risk" | Weaker than the risk it hides | « en contrepartie d'un risque de perte en capital » / "in exchange for a risk of capital loss" |
| « liquidité » for closed-ended funds | Unlisted funds are illiquid | « blocage de X ans » / "locked for X years"; for evergreen funds, the redemption limit |
| « gratuit » for fees | Funds carry fees | A link to the fee table |
| The name of a real company, fund or person | Everything on the platform is invented | The seed's invented names |
| « Investir comme un pro » / "Invest like a pro" | Implies retail and professional status are interchangeable | M1 wording |

### 4.3 Writing conventions

- Numbers, dates and currency: `Intl` formatting, *espace insécable* in French.
- Amounts in French: « 40 Md€ » for billions, « 1,2 M€ » for millions, « 10 000 € » in full
  below one million. In English: "€40bn", "€1.2m", "€10,000".
- Percentages: « 8,4 % » (FR), "8.4%" (EN).
- Abbreviations: the full term once per screen, then the abbreviation: « 1vest Capital Europe 3
  (VCE 3) ».

---

## 5. Regulatory wording library

Every line is shown in the user's language; both versions are kept in the code.

| ID | Where | FR | EN |
| --- | --- | --- | --- |
| R1 | Short risk line under any return, access or fund claim | Investir dans le capital-investissement présente des risques de perte en capital et d'illiquidité. Les rendements ne sont ni garantis ni contractuels et ne constituent qu'un objectif de gestion. | Investing in private equity involves a risk of capital loss and illiquidity. Returns are neither guaranteed nor contractual and are only a management target. |
| R2 | Next to any past performance figure or chart | Les performances passées ne préjugent pas des performances futures. | Past performance is not indicative of future results. |
| R3 | First visit to the retail investor app (welcome sheet, accepted once) | Cette section est destinée aux clients non professionnels, tels que définis par la directive 2014/65/UE (« directive MIF »). Les informations fournies ici sont indicatives et ne constituent ni une offre, ni une recommandation, ni un conseil en investissement. Avant toute décision d'investissement, veuillez consulter votre conseiller pour vérifier l'adéquation des informations à votre situation et à vos objectifs. | This section is intended for retail clients as defined by Directive 2014/65/EU ("MiFID II"). The information provided here is for information only and does not constitute an offer, investment advice or a recommendation. Before making any investment decision, please consult your adviser to make sure the information is appropriate to your situation and objectives. |
| R4 | Fund page, "Risk factors" section (extract, link to the fund regulations) | **Risque de perte en capital.** Un investissement dans le fonds comporte un risque de faible rentabilité ou même de perte partielle ou totale du montant investi. Le fonds ne disposant d'aucune garantie en capital, le capital investi peut ne pas être intégralement restitué. **Risque d'illiquidité.** Le fonds détiendra principalement des titres non admis aux négociations sur un marché, dont la liquidité peut être faible ou inexistante. | **Risk of capital loss.** An investment in the fund entails a risk of low return or even partial or total loss of the amount invested. As the fund offers no capital guarantee, the capital invested may not be returned in full. **Risk of illiquidity.** The fund will mainly hold securities that are not admitted to trading on a market and whose liquidity may be low or non-existent. |
| R5 | Next to any tax benefit | Le traitement fiscal dépend de la situation individuelle de chaque investisseur et les dispositifs présentés sont susceptibles d'être modifiés ultérieurement. Les investisseurs doivent consulter leurs propres conseils au préalable d'un investissement. | Tax treatment depends on the individual situation of each investor, and the arrangements presented are subject to change. Investors should consult their own advisers before investing. |
| R6 | Under any list of portfolio companies | Les sociétés présentées ci-dessus sont uniquement des exemples de participations en portefeuille. Cette liste n'est pas exhaustive. | The companies listed above are only examples of portfolio investments. This list is not exhaustive. |
| R7 | Subscription flow, before the signature step (visible without scrolling) | Avant de signer, prenez connaissance du document d'informations clés et du règlement du fonds. Ce placement présente un risque de perte en capital et une durée de blocage de [X] ans. Pour un fonds evergreen sans durée de blocage : Avant de signer, prenez connaissance du document d'informations clés et du règlement du fonds. Ce placement présente un risque de perte en capital. Sa durée de placement recommandée est de [X] ans et les rachats peuvent être limités. | Before signing, please read the key information document and the fund regulations. This investment carries a risk of capital loss and is locked for [X] years. For an evergreen fund with no lock-up: Before signing, please read the key information document and the fund regulations. This investment carries a risk of capital loss. Its recommended holding period is [X] years and redemptions can be limited. |
| R8 | "Legal" page, the scenario's manager | 1vest Asset Management, présentée comme une société de gestion de portefeuille agréée sous le numéro fictif GP-00000. Cette société n'existe pas. | 1vest Asset Management, shown as a portfolio management company authorised under the fictitious number GP-00000. This company does not exist. |
| R9 | Institutional mode, ESG documents area | Les informations spécifiques (SFDR) des fonds articles 8 et 9 sont disponibles dans le dossier « ESG Disclosure » de votre espace. | Specific information required by the SFDR for Article 8 and 9 funds is available in the "ESG Disclosure" folder of your client area. |
| R10 | Every page (thin banner at its top) and every e-mail | Démonstration. Données fictives, aucune opération réelle. 1vest est une société fictive. | Demo. Fictitious data, no real transaction. 1vest is a fictitious company. |
| R11 | Assistant, first message and footer of the chat (section 7) | Je suis Claire, l'assistante virtuelle de 1vest, une intelligence artificielle. Mes réponses sont informatives et ne constituent pas un conseil en investissement. | I am Claire, 1vest's virtual assistant, an artificial intelligence. My answers are for information only and do not constitute investment advice. |
| R12 | Anti-fraud reminder (e-mail footer, sign-in screen) | 1vest ne vous demandera jamais vos coordonnées bancaires ou vos identifiants par e-mail ou par téléphone. Les adresses de nos collaborateurs se terminent exclusivement par @1vest.app. | 1vest will never ask for your bank details or credentials by e-mail or phone. Our employees' e-mail addresses end only in @1vest.app. |

**Regulatory frame behind these lines.** Not legal advice; listed so a builder knows why the
lines exist.

- MiFID II (Directive 2014/65/EU), article 24(3): information to clients must be fair, clear and
  not misleading. This is why R1 and R2 accompany any claim.
- PRIIPs: the key information document (DIC/KID) and its 1-to-7 risk indicator (SRI).
- SFDR: Article 8 and 9 disclosures.
- ESMA guidelines on marketing communications and AMF doctrine on non-financial (ESG)
  communication: no ESG claim stronger than the fund documents allow.
- EU AI Act, article 50: people are told they are interacting with an AI, and synthetic audio or
  video is labelled.

---

## 6. E-mails and notifications

E-mails leave from `demo@1vest.app`; the footer names that address right after R12. The back
office's log (BO-92) shows and previews what left.

### 6.1 The anti-fraud message, kept true

A manager tells its clients never to click a link in an e-mail asking them to log in. A
platform that sends "click here to log in" e-mails would contradict it.

**Rules for the sign-in e-mail (institutional invitation and passwordless sign-in)**

1. The e-mail is only sent **right after an action the user took** in the app or one their
   relationship manager announced. Its first line says so.
2. It shows **when and from what device** the request was made, and that the link **expires in
   15 minutes** and works once.
3. It offers **a code as an alternative** to the link: the user can open the app themselves and
   type the 6-digit code.
4. It never asks to "verify", "reactivate" or "confirm bank details", and it never contains a
   payment instruction.
5. It ends with R12 and "If you did not request this, ignore this e-mail."
6. Nothing confidential in the e-mail body: no amounts, no fund holdings, no documents attached
   (foundations, section 12). The e-mail says "a new document is available in your space",
   never what it contains.

**Template: sign-in link**

| | FR | EN |
| --- | --- | --- |
| Subject | Votre lien de connexion à l'espace investisseur | Your sign-in link to the investor space |
| Body | Vous venez de demander à vous connecter, le 25/11/2026 à 09:42, depuis un iPhone. Ce lien est valable 15 minutes et ne fonctionne qu'une fois. Si vous préférez ne pas cliquer, ouvrez l'espace investisseur vous-même et saisissez ce code : 482913 (le code est écrit d'un seul tenant, dans un encadré à part, pour se copier d'un geste). | You asked to sign in on 25 Nov 2026 at 09:42 from an iPhone. This link is valid for 15 minutes and works once. If you prefer not to click, open the investor space yourself and enter this code: 482913 (the code is written in one piece, in a box of its own, to copy in one gesture). |
| Button | Me connecter | Sign in |
| Footer | Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail. + R12 + « Cet e-mail part de demo@1vest.app, l'adresse de la démonstration. » + R10 | If you did not request this, ignore this e-mail. + R12 + "This e-mail comes from demo@1vest.app, the demo's address." + R10 |

### 6.2 Sender, signature and notification wording

- **Sender name:** « 1vest · Espace investisseur · Démo » / "1vest · Investor space · Demo". For
  CGP: « 1vest · Espace partenaires · Démo » / "1vest · Partner space · Demo". For the back
  office: « 1vest · Back-office · Démo » / "1vest · Back office · Demo". « Démo » stays in the
  name (foundations, section 12).
- **Signature:** the team, never a named employee: « L'équipe 1vest » / "The 1vest team"; for
  institutions: « L'équipe Investor Relations ».
- **Push and in-app notifications:** status changes only, no amount on the lock screen. « Votre
  souscription a progressé. Ouvrez l'application pour voir le détail. » / "Your subscription has
  moved forward. Open the app for details."

---

## 7. AI assistant and video avatar

The assistant (chat) and the avatar (video) are the same character with the same voice. Her
first name is « Claire »: the chat header has two lines, « Claire » with the « IA » tag, then
« Assistante 1vest »; her messages are signed « Claire » with the same tag, and buttons and
menus keep « l'assistante ». This section sets **how she speaks**.

### 7.1 Transparency

- She says she is an AI in her **first message**, every session. R11 is the base wording.
- Spoken version for the avatar:
  - FR: « Bonjour je suis Claire, l'assistante virtuelle de 1vest. Je suis une intelligence
    artificielle. Je peux vous aider à comprendre vos placements et nos fonds mais je ne donne
    pas de conseil en investissement. »
  - EN: "Hello, I'm Claire, 1vest's virtual assistant. I'm an artificial intelligence: I can
    help you understand your investments and our funds, but I don't give investment advice."
  - The French spoken line drops the commas after « Bonjour » and before « mais », and ends the
    second sentence with a full stop, for the voice's rhythm. The captions show it as said. The
    written greeting of the chat is R11.
- A permanent label on the video: « Claire, assistante IA » / "Claire, AI assistant", and on
  any recorded or exported clip: « Vidéo générée par IA » / "AI-generated video".
- The character is fictitious, like the company. She never uses a real person's name and never
  says she "works at" an office.

### 7.2 Voice

- Same core voice as section 2: *vous*, warm, precise, short sentences. Spoken sentences even
  shorter: 15 words at most, the fixed greeting of 7.1 excepted.
- She adapts the register to the audience (section 2.2), from the user's space, never guessed.
- She **always cites** her source for a fact: « D'après le rapport trimestriel du fonds au
  30/09/2026… » / "According to the fund's quarterly report as of 30 Sep 2026…". She answers
  only through the platform's tools.
- She **never**: recommends a fund to a specific person, predicts a return, compares 1vest to a
  named competitor, gives tax advice beyond R5, or comments on a real person.
- When she cannot answer: « Je n'ai pas cette information dans vos documents. Votre conseiller
  pourra vous répondre. » / "I don't have this information in your documents. Your adviser will
  be able to answer."
- When a question becomes advice: « Je ne peux pas vous dire si ce fonds vous convient : c'est
  le rôle de votre conseiller, qui connaît votre situation. Je peux en revanche vous expliquer
  comment il fonctionne. » / "I can't tell you whether this fund is right for you: that's your
  adviser's role, as they know your situation. I can explain how it works, though." Spoken by
  the avatar, the French line takes a comma for the colon.

### 7.3 Visual integration of the avatar

- Green-screen output keyed in the app, so the background follows the screen.
- Backgrounds: the app's own surface, a plain dark plate of the palette (no gradient), or an
  abstract texture in the palette. Never an office that passes for a real one.
- Wardrobe and setting: business, understated, in the brand palette. No visible logo on
  clothing.

---

## 8. Imagery and iconography

### 8.1 Direction

| Do | Don't |
| --- | --- |
| European places and people at work: workshops, labs, offices, construction sites, energy infrastructure | Handshakes, piggy banks, coins, rising arrows, chess pieces, glowing holograms over laptops, summit and sunrise metaphors |
| Abstract macro textures in the palette for sign-in screens, empty states and avatar backgrounds | Textures in colours outside the palette |
| Natural light, calm composition, space for text | Saturated filters, lens flare |
| Subjects that match the fund's thesis (healthcare, tech, energy transition, mid-market industry) | Imagery of an identifiable real company, person or place |
| Diverse ages and backgrounds, as clients and as professionals | Only young men in suits; only retirees for retail |

- **AI-generated images:** allowed for atmosphere, never to depict a real company, a real person
  or an identifiable real place as if photographed. The alt text says « image générée ».
- **Alt text:** describes what matters, in both languages.

### 8.2 Iconography and action illustrations

App icons come from the design system (one colour, 24 px grid, follows the theme).
Illustrations are tied to what the user is doing.

| Do | Don't |
| --- | --- |
| One object per action (identity card, sheet, folder, pen and seal, register, envelope), which moves while the action runs and settles when it is validated | Decoration with no link to the action on screen |
| Thin line, with the stroke of the app icons; the ink colour and one accent of the palette; calm, short movement | Coins, banknotes, currency signs, piggy banks, rising arrows, rockets, confetti, handshakes |
| The same object as a still in the confirmation, the notification and the e-mail | Characters and faces; colours outside the palette; a second style beside the first |

---

## 9. Logo, colour and co-branding

The design system defines the logo files, clear space, colours and contrast rules.

- **Logo:** the SVGs of the design system, never redrawn; the light version on dark surfaces.
- **App names:** the 1vest logo, then the space name in plain type next to it: « Espace
  investisseur » / "Investor space", « Espace partenaires » / "Partner space", « Back-office » /
  "Back office". No sub-brand logos.
- **Demo banner:** R10 in a thin band at the top of every page. It scrolls with the page and is
  not kept in view; a window and a full-screen view cover it; it must not get in the way of the
  experience.

### 9.1 CGP co-branding

- In the partner space, and on client-facing documents the adviser shares, the adviser firm's
  logo can appear next to 1vest's.
- Placement: 1vest's logo first (left), a thin vertical divider, then the firm's logo at the
  same height or smaller. 1vest's palette stays in charge of the interface; the firm's colour
  may only tint one accent (the firm card header), and only if it passes the design system's
  contrast rules, otherwise it falls back to the palette's ink.
- In the retail investor app, the adviser appears as a contact card (« Votre conseiller » /
  "Your adviser") with the firm's logo; the app itself stays 1vest-branded.
- When the adviser's logo and colours are fetched from the firm's website, the adviser confirms
  the result before use, and the contrast fallback above applies.

---

## 10. Quick checklist for any new screen, e-mail or script

1. Is the language *vous* (FR) and sentence case?
2. Is every figure dated and sourced?
3. Is there a return, access or opportunity claim? Then R1 (and R2 for past performance) is on
   the same screen.
4. Is there a tax benefit? Then R5.
5. Is there a portfolio company name? Then R6.
6. Is it an e-mail? No confidential content, R12 and R10 in the footer, sign-in rules followed.
7. Is it the assistant or the avatar? AI disclosure in the first message, sources cited, no
   advice.
8. Are all on-screen strings available in French and English?
9. Is every name on screen an invented one?
