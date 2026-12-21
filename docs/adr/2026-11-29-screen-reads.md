# The reads of the S-A screens

Status: proposed by the core session of lot 1 (issue #139, 2026-11-29). The reads are what the
issue asks for. They take the form of the domain API decision (`2026-11-26-domain-api.md`) and
change no answer that already exists. The rules below are the session's reading, written for the
owner to accept or change.

## Context

The screens of S-A (#136 to #138) read a fund catalogue, a fund, a holder's positions with their
figures, and the adviser's dashboard. The domain API had none of these reads. The domain API
decision is at its size cap, so these reads get a file of their own.

## Decision

- **`GET /v1/{audience}/funds`**
  - Lists the funds open for subscription. With `?open=false`, it lists every fund (INV-30:
    the closed ones included, as documentation).
  - The list is ordered by name, a page at a time (`?cursor=…&limit=…`). The cursor is the id
    of the last fund of the previous page.
  - Each fund carries the share classes the session may subscribe or hold, with their latest
    NAV, and `reservedClasses`, the count of the other classes (INV-31: « réservée à un autre
    type d'investisseur »).
  - An `open` value that is neither `true` nor `false` is refused with 400.
  - To the back office only (BO-60, 7 December 2026), each fund also carries `institutional`
    (a simulated fund none of whose classes opens to a person), `subscribing` (whether it takes
    an order now, by the day the order's check uses) and `nextDate` (its next centralisation
    while it subscribes, else its next event announced or confirmed, with its demonstration
    mark), and the page carries `may` (`fund`, `nav`, `events`: what the staff may open).
- **`GET /v1/backoffice/search?q=`** (BO-11, 7 December 2026): two characters or more. Each kind
  (persons, entities, client groups, firms, subscriptions by the start of their reference, funds
  by name or ISIN) is read by its list's read, so the session's rights hold; `searched` names the
  kinds read, each group gives three lines and its total, `opens.fund` whether BO-61 opens.
- **`GET /v1/{audience}/funds/{id}`**
  - Answers with the fund, its management company, the same classes with their NAV history,
    `reservedClasses`, and the fund's documents the session reads.
  - Each document is checked by `authorize`. A class's own document is shown only with its
    class.
  - A fund with no class for the session is still found.
- **Who sees which class:** the classes the session may subscribe, as the write path takes them,
  and the classes the holders it reads hold.
  - The back office sees every class, to a staff member with a role in force. A staff member
    with none reads no fund.
  - An adviser's order and a direct order take a retail class; an LP team's order takes an
    institutional class. So the partner portal sees the retail classes, and the investor portal
    the institutional ones for a session that acts for a client group, the retail ones for any
    other session.
  - The classes are the same for every client of a firm, so PAR-31's « parts ouvertes au cabinet
    et à ce client » needs no holder parameter.
  - For a partner session each retail class says `openToFirm`: one of its firms' distribution
    agreements covers it on the day in Paris (PAR-40, PAR-41, D2 v137), and `retrocessionBp`,
    the yearly retrocession that agreement sets (D2 v138), or null. An advised order is taken
    only on a class the agreement of the client's own firm covers that day, else
    `400 { fields: { shareClassId: 'not_in_agreement' } }`: a right checked on the server
    (rule 6), never by the screen alone. The list also says, for a partner session only,
    `heldByClients`: a client of the firm holds units of the fund (« Tous les fonds »).
  - One fund, for a partner session, also says `clients` (PAR-41 on a closed fund, D2 v138):
    the adviser's own clients' lines in the fund, as « Mes clients » counts them, each with its
    class, the units the firm reads and their value at the latest NAV, then the names of the
    firm's other advisers who are referents of clients holding units of the fund, whose clients
    the table leaves out.
- **`GET /v1/{audience}/holders/{id}/positions`**
  - Answers for a holder the session reads (`holder.read`, else 404).
  - For each position:
    - the units, their value at the latest NAV (rounded half up), and its NAV history;
    - its operations;
    - the figures of foundations 4.4: invested, entry fees, paid in, distributed, redeemed,
      gain, TVPI, DPI and RVPI (two decimals, rounded half up), and the yearly return (XIRR,
      actual/365), told once the first payment is twelve months old on the day of the read.
  - Then come the totals in euros and the holder's commitments.
  - The figures take every flow up to today. The units held are valued at the last NAV
    (`figuresAt`), less the distributions paid since (`distributedSinceNav`): the NAV rolled
    forward (foundations 4.4); the value is on `valueOn`, where the yearly return closes.
  - The entry fee is read on the subscription that issued the units. That is the first of the
    two sources foundations 4.4 names, the other being the matched payments (#74). The canvases
    show the amount paid in with its fee, so the interim « without the fee » gives way to them.
  - Money paid in is a subscription with its fee, or a capital call. Money received is a
    distribution or a redemption. A transfer is no flow.
- **`GET /v1/{audience}/book?holders=a,b`** (D1 (suite) v64 4 c, Portefeuille « Titulaire : Tout »)
  - The books of up to ten holders as one: the investor's own and his companies'. More, or an id
    that is not a UUID, is refused with 400; none is a 404.
  - Each holder is read as `holders/{id}/positions` reads it; one the session does not read makes
    the whole answer a 404.
  - Each position and commitment says its `holderId`. The totals sum the amounts of every book;
    the yearly return is one XIRR on every flow of every book, never an average. `directValue`
    is null: a firm's « en direct » share is told on one client's book only.
- **`GET /v1/partner/dashboard`**
  - The blocks of PAR-10 other than « Prochaines échéances », which is P1 (#136).
  - The other audiences get 404.
  - `?scope=mine|firm`. The default is the firm for a firm head, and the adviser's own clients
    for an adviser (PAR-10). `mine` covers the holders the session reads whose referent the
    adviser is, or with an order the adviser advises.
  - `?since=` is an ISO date-time with its offset; without it, the last 7 days. Any other value
    of either parameter is refused with 400.
  - The holders are narrowed in SQL by `holderScope`. Every order, request, file, timeline line
    and document shown is then checked by `authorize`; a class's own document only with its
    class. Amounts carry their currency.

## How it is held

The isolation matrix (`access/isolation.db.test.ts`, "the reads of the S-A screens") checks
these reads for every user of the fixture:
- positions iff `holder.read`, and every position, operation and commitment of the answer the
  holder's own;
- a book of several holders iff `holder.read` on each, every line saying its own holder;
- the classes of each session, by hand, and every fund found;
- a fund's documents as `document.read` allows;
- the dashboard in the partner portal only, each firm on its own clients, and `mine` on the
  adviser's own. A referent or an order's adviser is no right: a holder the session does not
  read never shows.

`reads/screens.db.test.ts` holds the figures on the seed, and S-A walks the routes.
