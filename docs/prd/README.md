# Product requirements

The product documents of the demonstration platform.
They bind: if an implementation pushes against a principle or a decision marked [D], stop and
ask (AGENTS.md, section 6).

| File                     | Content                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `00-foundations.md`      | The shared model: objects, statuses, rights, matrix, compliance, payments, documents, AI, e-mails, demo data |
| `01-screen-inventory.md` | Every screen, with its identifier (INV, MOB, PAR, BO) and its tier                                           |
| `10-prd-investor.md`     | Investor portal, institutional mode and mobile shell                                                         |
| `20-prd-partner.md`      | Partner portal                                                                                               |
| `30-prd-backoffice.md`   | Back office                                                                                                  |
| `40-build-plan.md`       | Lot 0, design passes, tracks, rules between sessions                                                         |
| `50-demo-guidance.md`    | The guided journeys: the catalogue, the demonstration layer, what several visitors at once ask of `core`     |

Paths written inside these documents are those of the folder they were drafted in, not this
repository's:

| In the documents                                    | In this repository                                  |
| --------------------------------------------------- | --------------------------------------------------- |
| `marque/onevest-brand-guide.md`                     | `docs/brand/onevest-brand-guide.md`                 |
| `design/passes/`, `design/illustrations/`, `build/` | not kept: briefs for design and build sessions      |
| `src/firmcolor.py` in `design/passes/D0/`           | `packages/ui/src/firmcolor.ts`, its port            |

A research note the documents cite (on distributor remuneration, on the obligations to keep
investor data up to date) is not in the repository. `50-demo-guidance.md` is written here, and
its paths are this repository's. A change to a document is made in the same pull request as the
code that follows it, or ahead of that code when the pull request names the issues that owe it.
