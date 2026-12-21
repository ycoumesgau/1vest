# Reading a firm's site: a typed address really read, the seed's simulated

Status: accepted (2026-12-13). The behaviour is the owner's choice of 13 December 2026 on PAR-61
« Relire le site » (lot 10, #576): a typed address is really read; the seed's firm, whose site is
a reserved domain, gets what its space was prepared with. The guards and the contract are the
building session's, proposed in the pull request; the cap's numbers (10 a visitor, 200 in all
a day) the owner confirmed on 15 December 2026.

## Context

PRD `brand.website` (PAR-61): the space is prepared from the firm's site, « the AI applies the
logo and a colour found on the site », and the firm head can ask for it to be read again (D2 v201
states 6, 9 and 10). The seed's firm is invented: its address (`helianthe-patrimoine.example`)
is a reserved domain no request reaches. Reading a typed address makes `core` send requests to
an address anyone signed in as a firm head chose: a server-side request forgery surface.

## Decision

- `POST /v1/partner/firm/brand/site` `{ url }`, for the firm's head only (`firm.manage`),
  counted in the day's cap `demo.site_readings_per_day` (10 per visitor of a demo profile by
  default) under an overall `demo.site_readings_ceiling_per_day` (200), both set in the CMS
  only. A staff-only line `firm.site_read` (the host) is written before the first request, so a
  reading that hangs or fails is counted; `firm.site_result` (host, outcome, the logo's key, the
  colour as read) follows. Nothing is saved: « Enregistrer » (`PUT firm/brand`) takes the logo
  by the key the reading gave and marks a part « repris de votre site » only when it is the last
  reading's.
- The seed's reserved sites answer from the code (`domain/firm/site.ts`), only to the firm
  whose record holds that address, uncounted; any other `.example` host is never requested.
- A live reading (`reading/site.ts`) requests the home page (1 MB at most, HTML only), up to two
  of its style sheets (300 KB each, for the colours), and the logo chosen (256 KB, SVG, PNG or
  JPEG, then the same checks as an uploaded logo, an SVG's scripts refused). Mistral Small, the
  reading's model (EU), chooses among the images named like a logo and the colours the page
  declares, by their hints only; without a key or an answer, the page's own order decides.
- Outbound guards: http or https on ports 80 and 443; a host name with a dot, never an address
  in figures or `localhost`; no credentials in the address; every address the name resolves to
  must be public (no loopback, private, link-local, shared, documentation, multicast, or IPv4
  written as IPv6), checked in the socket's own lookup so that the address checked is the one
  connected to; no pooled socket; three redirects at most, each checked again; six seconds per
  request and thirty for the whole reading, by the clock and not only by silence; `identity`
  encoding, so a size limit is a size limit. The page is scanned within its first 300 KB, each
  search bounded, so a hostile page costs no more than a plain one.

## Consequences

- A page that draws its logo with a script, or keeps its colours in a third style sheet, reads
  less well: the head uploads a logo or types a colour, as before.
- What a site serves is never shown before the checks: the logo is shown from the bytes `core`
  kept, as a `data:` URL, after its type, size and an SVG's content were checked.
- The demo's firms are shared: a real firm's logo read and saved on the seed's firm shows to
  every visitor until BO-94's reset puts the seed's back. The same holds for an uploaded logo.
- A save that takes the reading's logo or colour is recorded as an accepted AI proposal
  (`ai_proposal_accepted`, foundations 11.1.3); a save by hand stays `in_app`.
- An SVG logo read is drawn as a PNG in the browser and sent on « Enregistrer », as an uploaded
  SVG is, for the PDFs that embed no SVG.
- No proxy and no allow-list of hosts: the guards above are the boundary. A new outbound feature
  reuses `fetchPublic` rather than a bare `fetch`.
