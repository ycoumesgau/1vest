import type { MessageKey } from '@1vest/i18n'
import { COUNTRIES, NATIONALITIES } from '@1vest/places'
import { notFound, redirect } from 'next/navigation'
import type { PieceCapture } from '@/components/file/phone-code'
import { api } from '@/lib/core'
import {
  type DossierFrame,
  editIn,
  fillsIn,
  heldIn,
  preparingIn,
  spaceOf,
} from '@/lib/dossier-frame'
import {
  cardAnchor,
  PERSON_DOCUMENT_TYPES,
  REFUSAL_ANCHOR,
  RELATIVE_LINKS,
  RULE_BOX,
} from '@/lib/entity-people'
import { readEntityPeople } from '@/lib/entity-people-read'
import { cardViews, refusalOf, ruleEditOf, ruleOf } from '@/lib/entity-people-view'
import { writeHref } from '@/lib/file-refused'
import { pieceCapture } from '@/lib/piece-capture'
import { sectionPiecesTexts } from '@/lib/section-pieces'
import { sayer } from '@/lib/text'
import { readEntityFile } from '@/lib/tunnel'
import { type PeopleBar, type PeopleRefusal, PeopleStep, type PeopleTexts } from './people-step'
import type { PersonFormTexts } from './person-form'

/**
 * INV-64 « Personnes » (investor PRD 10, D1 v269 `Personnes`; (suite) v29 `FiscalitePersonnesEtats`
 * points 11 and 15): a section of INV-61's file, opened from it. One card per person of the
 * entity, its identity piece deposited and read on the card; the signature rule beside. A reader
 * of the file reads it (v29 point 2); a file gone whole to 1vest says so atop it (point 3); past
 * 1vest's review, or an order whose phase 2 is not open, back to the file.
 */
export async function PeopleView({ frame }: { frame: DossierFrame }) {
  const { key: id, dossier } = frame
  const [file, people] = await Promise.all([readEntityFile(id), readEntityPeople(id)])
  if (!file || !people || !file.fileId) notFound()
  const sentWhole = file.status === 'submitted' || file.status === 'in_review'
  const preparing = preparingIn(frame, file.status)
  if (!preparing && !sentWhole) redirect(dossier)
  const section = file.sections.find((s) => s.key === 'people')
  if (!section) redirect(dossier)
  // From INV-71's update, filled once « Modifier » opened the card's change, else read ((suite) v61 4).
  const fills = fillsIn(frame, file.canFill, 'people')
  // The card's change opened from the update: « Enregistrer » once nothing is owed (v61 4 a-c).
  const editing = fills && !!editIn(frame, 'people')
  const mode = sentWhole ? 'sent' : fills ? 'fill' : 'reader'
  const x = await sayer()
  const preparer = file.team.find((m) => m.role === 'preparer' && !m.you)?.name

  // A refusal the team reads without its message: who explains it ((suite) v34 7).
  const adviser = file.team.find((m) => m.role === 'outside_adviser')
  const entity = adviser ? await api.holder(file.holderId) : null
  const explainer = adviser
    ? {
        kind: 'adviser' as const,
        name: adviser.name,
        write: writeHref(entity, 'investor_file'),
      }
    : { kind: 'contact' as const, name: frame.contact?.name ?? null }
  // From the update with no change open, each card read only: nothing given nor changed here.
  const cards = cardViews(people, x, explainer).map((c) => heldIn(frame, c, 'people'))
  const todo = cards.filter((c) => c.pieceMissing || c.answers > 0)
  const missingPieces = section.totals.toProvide + section.totals.refused
  // The people's item refused by 1vest ((suite) v32 `PersonnesPieceRefusee`).
  const refused = refusalOf(people, cards, x, explainer)
  // The bar (v269): the cards left, with the first; else « Section complète » and « Envoyer pour
  // revue »; else why the section cannot go, with « Revenir au dossier » ((suite) v20 state 5).
  // Refused, the item counts once until a new piece is given, then names it (v32 2 b).
  // A rule that named a person taken off the file counts as a point (13 c), after the cards.
  const ruleReview = (people.rule.review?.length ?? 0) > 0
  const bar: PeopleBar =
    (todo.length > 0 || ruleReview) && mode === 'fill'
      ? {
          kind: 'left',
          n: todo.length + (ruleReview ? 1 : 0),
          name: todo[0]?.name ?? x.say('inv.ep.rule.review.title'),
          href: todo[0] ? `#${cardAnchor(todo[0].id)}` : `#${RULE_BOX}`,
          points: ruleReview,
        }
      : refused && mode === 'fill' && !section.canSend
        ? { kind: 'refused', reading: refused.reading }
        : (editing ? missingPieces === 0 : section.canSend && (!sentWhole || fills))
          ? refused?.received
            ? { kind: 'send', say: refused.received }
            : { kind: 'send' }
          : !editing && section.state === 'complete'
            ? { kind: 'say', say: x.say('inv.ei.foot.complete') }
            : !editing && section.sendRefusal === 'waiver_pending'
              ? { kind: 'say', say: x.say('inv.ei.foot.waiver') }
              : (editing || section.sendRefusal === 'items_missing') && missingPieces > 0
                ? {
                    kind: 'say',
                    say: x.say(`inv.ei.foot.missing.${missingPieces === 1 ? 'one' : 'other'}`, {
                      n: missingPieces,
                    }),
                  }
                : {
                    kind: 'say',
                    say: section.sentAt
                      ? x.say('inv.ei.foot.nothing_new.since', { date: x.day(section.sentAt) })
                      : x.say('inv.ei.foot.nothing_new'),
                  }

  // « Voir la première » (v269's band): the first piece left to the reader. A person's piece on
  // this page, an identity piece on INV-62's, any other on INV-61's ((suite) v29 point 1).
  const owedItems = file.sections
    .flatMap((s) => s.items)
    .filter((i) => i.addressee?.you && (i.status === 'requested' || i.status === 'refused'))
  const firstItem = owedItems.find((i) => i.status === 'refused') ?? owedItems[0]
  // Refused, the band reads the reason (v32 1 a): a card is replaced on its own, never the first.
  const first =
    refused && !refused.received
      ? refused.reason
        ? `#${REFUSAL_ANCHOR}`
        : null
      : firstItem
        ? firstItem.id === people.itemId && cards.some((c) => c.pieceMissing && c.can.provide)
          ? `#piece-${firstItem.id}`
          : firstItem.section === 'identity'
            ? `${dossier}/identite#piece-${firstItem.id}`
            : `${dossier}#piece-${firstItem.id}`
        : null
  const actor = frame.who
  const who =
    refused && !refused.received && actor?.who === 'me'
      ? { ...actor, children: x.say('inv.ep.refused.band') }
      : actor
  const n = cards.length
  const heading = [
    x.say(`inv.ep.persons.${n === 1 ? 'one' : 'other'}`, { n }),
    ...(todo.length > 0
      ? [x.say(`inv.ep.todo.${todo.length === 1 ? 'one' : 'other'}`, { n: todo.length })]
      : refused
        ? [refused.heading]
        : []),
  ].join(', ')
  // Under the heading: the refusal (v32 1 a, 3 a); sent again, the review of the whole item (3 b).
  // To who fills the file only: its words ask to replace and send (v32 draws no reader's view).
  const banner: PeopleRefusal | null = refused
    ? mode === 'fill'
      ? refused.banner
      : null
    : section.state === 'in_review' && people.persons.some((c) => c.piece.replaces)
      ? {
          anchor: false,
          tone: 'info',
          title: section.sentAt
            ? x.say('inv.ei.review.title', { date: x.day(section.sentAt) })
            : x.say('inv.ef.state.review'),
          body: x.say('inv.ep.review.again'),
        }
      : null
  const nationalities = NATIONALITIES.map((e) =>
    x.l === 'en'
      ? { value: e.iso2, label: e.en }
      : { value: e.iso2, label: e.fr, aliases: e.frMasculine === e.fr ? [] : [e.frMasculine] },
  )
  const types = PERSON_DOCUMENT_TYPES.map((t) => ({
    value: t,
    label: x.say(`inv.file.identity.type.${t}`),
  }))
  // The phone (MOB-06) for a card that may take its piece, on the item, as the person's.
  const captures: Record<string, PieceCapture> = {}
  if (people.itemId)
    for (const c of cards)
      if (c.can.provide)
        captures[c.id] = pieceCapture(x, {
          holderId: file.holderId,
          fileId: file.fileId,
          category: 'identity_document',
          requirementId: people.itemId,
          personId: c.id,
        })
  const piece = {
    over: x.say('inv.es.drop.over'),
    hint: x.say('inv.ep.drop.hint'),
    phone: x.say('inv.es.phone'),
    camera: x.say('inv.es.camera'),
    received: x.say('inv.file.piece.received'),
    kept: '',
    failed: x.say('inv.ask.send.failed'),
    type: x.say('inv.ask.send.type'),
    size: x.say('inv.ask.send.size'),
  }
  const texts: PeopleTexts = {
    title: x.say('inv.ep.title'),
    back: x.say('inv.ei.back'),
    heading,
    list: x.say('inv.ep.list'),
    stateReading: x.say('inv.ep.state.reading'),
    stateCheckOne: x.say('inv.ep.state.check.one'),
    stateCheckOther: x.say('inv.ep.state.check.other', { n: '{{n}}' }),
    statePiece: x.say('inv.ep.state.piece'),
    stateAnswersOne: x.say('inv.ep.state.answers.one'),
    stateLink: x.say('inv.ep.state.link'),
    stateAnswersOther: x.say('inv.ep.state.answers.other', { n: '{{n}}' }),
    pieceHint: x.say('inv.ep.piece.hint'),
    replaceLabel: x.say('inv.ep.replace.label', { name: '{{name}}' }),
    removeLabel: x.say('inv.ep.remove.label', { name: '{{name}}' }),
    reading: x.say('inv.ep.reading'),
    readingRow: x.say('ui.file.reading'),
    type: x.say('inv.ep.field.type'),
    number: x.say('inv.ep.field.number'),
    expires: x.say('inv.ep.field.expires'),
    birthDate: x.say('inv.ep.field.birth_date'),
    birthPlace: x.say('inv.ep.field.birth_place'),
    nationality: x.say('inv.ep.field.nationality'),
    readSource: x.say('inv.ep.read.source'),
    acceptAll: x.say('inv.ep.accept_all'),
    unread: x.say('inv.ep.unread'),
    saveFailed: x.say('inv.ep.save.failed'),
    removeFailed: x.say('inv.ep.remove.failed'),
    outAction: x.say('inv.ep.out'),
    outTitle: x.say('inv.ep.out.title', { name: '{{name}}' }),
    outBody: x.say('inv.ep.out.body'),
    outBodyRule: x.say('inv.ep.out.body.rule'),
    outKeep: x.say('inv.ep.out.keep'),
    outConfirm: x.say('inv.ep.out.confirm'),
    outFailed: x.say('inv.ep.out.failed'),
    outFailedBody: x.say('inv.ep.out.failed.body'),
    outToast: x.say('inv.ep.out.toast', { name: '{{name}}' }),
    outUndo: x.say('inv.ep.out.undo'),
    backToast: x.say('inv.ep.back.toast', { name: '{{name}}' }),
    backFailed: x.say('inv.ep.back.failed', { name: '{{name}}' }),
    backRetry: x.say('inv.ep.back.retry'),
    fixedLine: x.say('inv.ep.fixed.line'),
    ruleReviewTitle: x.say('inv.ep.rule.review.title'),
    ruleReviewAction: x.say('inv.ep.rule.review.action'),
    dateError: x.say('ui.date.help'),
    ruleTitle: x.say('inv.ep.rule.title'),
    ruleWho: x.say('inv.ep.rule.who'),
    ruleProof: x.say('inv.ep.rule.proof'),
    note: x.say('inv.ep.note'),
    send: x.say('inv.ei.send'),
    sendFailed: x.say('inv.ei.send.failed'),
    sentToast: x.say('inv.ei.sent.toast'),
    complete: x.say('inv.ei.complete'),
    sentBar: x.say('inv.ei.sent.bar', { date: x.day(new Date().toISOString()) }),
    helpTitle: x.say('inv.vehicle.help.title'),
    helpBody: x.say(frame.order ? 'inv.vehicle.help.body' : 'inv.ex.help.body'),
    risk: x.say('inv.risk'),
    later: x.say('inv.journey.later'),
    footBack: x.say('inv.ei.foot.back'),
    mobile: x.say('inv.journey.mobile'),
    handoverTitle: x.say('inv.journey.handover.title'),
    handoverBody: x.say('inv.journey.handover.body'),
    close: x.say('inv.close'),
    first: refused && !refused.received ? x.say('inv.ep.refused.read') : x.say('inv.ef.first'),
    stateEditing: x.say('inv.ep.state.editing'),
    edit: x.say('inv.ep.edit'),
    completeCard: x.say('inv.ep.complete_card'),
    savedToast: x.say('inv.ep.form.saved', { name: '{{name}}' }),
    stateRefused: x.say('inv.ep.state.refused'),
    stateReview: x.say('inv.ei.review.badge'),
    readReason: x.say('inv.ep.refused.read'),
    replace: x.say('inv.ep.refused.replace'),
    refusedHint: x.say('inv.ep.refused.hint'),
    refusedDrop: x.say('inv.ep.refused.drop.zone'),
    cancel: x.say('inv.ep.form.cancel'),
    refusedBar: x.say('inv.ep.refused.bar'),
    refusedReading: x.say('inv.ep.refused.reading'),
  }
  const k = (key: string) => x.say(`inv.ep.form.${key}` as MessageKey)
  const formTexts: PersonFormTexts = {
    roles: k('roles'),
    rolesHelp: k('roles.help'),
    legalRep: k('role.legal_rep'),
    legalRepDesc: k('role.legal_rep.desc'),
    legalRepRegister: k('register'),
    signatory: k('role.signatory'),
    signatoryDesc: k('role.signatory.desc'),
    ubo: k('role.ubo'),
    uboDesc: k('role.ubo.desc'),
    uboGraph: k('role.ubo.graph'),
    contact: k('role.contact'),
    contactDesc: k('role.contact.desc'),
    identity: k('identity'),
    civility: k('civility'),
    name: k('name'),
    birthDate: k('birth_date'),
    birthPlace: k('birth_place'),
    nationality: k('nationality'),
    piece: k('piece'),
    identityRead: k('identity.read'),
    report: {
      action: x.say('inv.ep.report.action'),
      title: x.say('inv.ep.report.title'),
      body: x.say('inv.ep.report.body'),
      infos: x.say('inv.ep.report.infos'),
      identity: x.say('inv.ep.report.info.identity'),
      document: x.say('inv.ep.report.info.document'),
      function: x.say('inv.ep.report.info.function'),
      other: x.say('inv.ep.report.info.other'),
      data: x.say('inv.ep.report.data'),
      missingData: x.say('inv.ep.report.missing.data'),
      fields: {
        last_name: x.say('inv.ep.report.data.last_name'),
        first_names: x.say('inv.ep.report.data.first_names'),
        birth_date: x.say('inv.ep.report.data.birth_date'),
        birth_place: x.say('inv.ep.report.data.birth_place'),
        nationality: x.say('inv.ep.report.data.nationality'),
        id_number: x.say('inv.ep.report.data.id_number'),
        id_expires_on: x.say('inv.ep.report.data.id_expires_on'),
        // Not offered in the dialog (v47): compliance names them when it corrects.
        birth_country: '',
        entity_function: '',
      },
      text: x.say('inv.ep.report.text'),
      note: x.say('inv.ep.report.note', { date: x.day(new Date().toISOString()) }),
      cancel: x.say('inv.ep.report.cancel'),
      send: x.say('inv.ep.report.send'),
      missingInfo: x.say('inv.ep.report.missing.info'),
      missingText: x.say('inv.ep.report.missing.text'),
      failed: x.say('inv.ep.report.failed'),
      closed: x.say('inv.ep.report.closed'),
    },
    pieceLabel: k('piece.label'),
    residence: k('residence'),
    address: k('address'),
    postalCode: k('postal_code'),
    city: k('city'),
    country: k('country'),
    residenceHelp: k('residence.help'),
    function: k('function'),
    functionLabel: k('function.label'),
    functionExample: k('function.example'),
    functionHelp: k('function.help'),
    functionRegister: k('register'),
    pep: k('pep'),
    pepSelf: k('pep.self'),
    pepClose: k('pep.close'),
    yes: k('pep.yes'),
    no: k('pep.no'),
    pepHelp: k('pep.help'),
    pepOwn: k('pep.own'),
    pepFn: k('pep.fn'),
    pepFnExample: k('pep.fn.example'),
    pepCountry: k('pep.country'),
    pepStart: k('pep.start'),
    pepEnd: k('pep.end'),
    pepEndHelp: k('pep.end.help'),
    pepOngoing: k('pep.ongoing'),
    relative: k('pep.relative'),
    relativeName: k('pep.relative.name'),
    relativeLink: x.say('inv.ep.form.pep.relative.link', { name: '{{name}}' }),
    relativeAdd: k('pep.relative.add'),
    pepLock: k('pep.lock'),
    holding: x.say('inv.ep.row.holding'),
    holdingLabel: x.say('inv.ep.holding.label'),
    errBirthDate: k('error.birth_date'),
    errBirthPlace: k('error.birth_place'),
    errNationality: k('error.nationality'),
    errAddress: k('error.address'),
    errPostalCode: k('error.postal_code'),
    errCity: k('error.city'),
    errCountry: k('error.country'),
    errAnswer: k('error.answer'),
    errFn: k('error.fn'),
    errCityNew: k('new.error.city'),
    errFnNew: k('new.error.fn'),
    errPepCountry: k('error.pep_country'),
    errStart: k('error.start'),
    errEnd: k('error.end'),
    errRelativeName: k('error.relative_name'),
    errRelativeLink: k('error.relative_link'),
    dateError: x.say('ui.date.help'),
    dayHint: k('day_hint'),
    cancel: k('cancel'),
    saveCard: k('save.card'),
    saveChanges: k('save.changes'),
    failed: k('failed'),
    pieceFirst: k('piece.first'),
    pieceFirstHelp: k('piece.first.help'),
    lastName: k('last_name'),
    firstNames: k('first_names'),
    civilityM: x.say('inv.ep.civility.M'),
    civilityMme: x.say('inv.ep.civility.Mme'),
    nationalityAdd: k('nationality.add'),
    errRoles: k('error.roles'),
    errLastName: k('error.last_name'),
    errFirstNames: k('error.first_names'),
    errCivility: k('new.error.civility'),
    errBirthDateNew: k('new.error.birth_date'),
    errBirthWrong: k('new.error.birth_date.wrong'),
    errBirthFuture: k('new.error.birth_date.future'),
    errCommune: k('new.error.commune'),
    errBirthCity: k('new.error.birth_city'),
    errNationalityNew: k('new.error.nationality'),
    errAnswerNew: k('new.error.answer'),
  }
  const r = (key: string) => x.say(`inv.ep.rule.dialog.${key}` as MessageKey)
  const pieceWords = sectionPiecesTexts(x)
  // « Aller aux statuts » (v34 4): their line on « Identité de l'entité », where they are dropped.
  const articlesItem = file.sections
    .flatMap((s) => s.items)
    .find((i) => i.kind === 'articles_of_association')
  const editOf = ruleEditOf(people, x)
  const ruleEdit = editOf
    ? {
        ...editOf,
        articlesHref: articlesItem ? `${dossier}/identite#piece-${articlesItem.id}` : null,
      }
    : null
  const ruleTexts = {
    edit: x.say('inv.ep.rule.edit'),
    title: x.say('inv.ep.rule.title'),
    kind: r('kind'),
    kinds: { one_of_n: r('one_of_n'), two_of_n: r('two_of_n'), delegation: r('delegation') },
    delegationDesc: r('delegation.desc'),
    who: r('who'),
    whoHelp: r('who.help'),
    limit: r('limit'),
    limitHelp: r('limit.help'),
    proof: r('proof'),
    proofClause: r('proof.clause'),
    proofDelegation: r('proof.delegation'),
    articles: r('articles'),
    articlesHelp: r('articles.help'),
    article: r('article'),
    articleHelp: r('article.help'),
    delegation: r('delegation.label'),
    delegationDrop: r('delegation.drop'),
    delegationHint: r('delegation.hint'),
    over: pieceWords.over,
    received: r('received'),
    receivedPages: { one: r('received.pages.one'), other: r('received.pages.other') },
    replace: r('replace'),
    chooseAnother: pieceWords.chooseAnother,
    mb: pieceWords.mb,
    refused: pieceWords.refused,
    note: r('note'),
    cancel: r('cancel'),
    save: r('save'),
    count: {
      one_of_n: r('count.one_of_n'),
      two_of_n: r('count.two_of_n'),
      delegation: r('count.delegation'),
    },
    below: r('below'),
    limitMissing: r('limit.missing'),
    articleMissing: r('article.missing'),
    pieceMissing: r('piece.missing'),
    articlesMissing: r('articles.missing'),
    articlesNone: r('articles.none'),
    articlesNote: r('articles.note'),
    articlesGo: r('articles.go'),
    articlesGoTail: r('articles.go.tail'),
    staged: r('staged'),
    remove: r('remove'),
    failed: r('failed'),
  }
  const countries = COUNTRIES.map((c) =>
    x.l === 'en'
      ? {
          value: c.iso2,
          label: new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(c.iso2) ?? c.name,
        }
      : { value: c.iso2, label: c.name },
  )
  const links = RELATIVE_LINKS.map((l) => ({ value: l, label: k(`pep.link.${l}`) }))
  const contact = frame.contact
  return (
    <PeopleStep
      id={id}
      dossier={frame.back.href}
      fileId={file.fileId}
      itemId={people.itemId}
      phases={frame.phases}
      at={frame.at}
      // « À vous : … » only where something is the reader's to act on (v29 points 2 and 3).
      who={who?.who === 'me' && mode !== 'fill' && !firstItem ? null : who}
      first={first}
      cards={cards}
      captures={captures}
      rule={ruleOf(people, x)}
      // « Modifier » (point 14) while the team types on the cards, as the cards' own forms.
      ruleEdit={mode === 'fill' && section.state === 'open' ? ruleEdit : null}
      ruleTexts={ruleTexts}
      mode={mode}
      saved={mode === 'fill' && file.savedAt ? x.hour(file.savedAt) : null}
      note={
        file.canFill
          ? null
          : preparer
            ? x.say('inv.es.reader.note.named', { name: preparer })
            : x.say('inv.es.reader.note')
      }
      sentBanner={
        sentWhole
          ? {
              title: file.submittedAt
                ? x.say('inv.es.sent.title', { date: x.day(file.submittedAt) })
                : x.say('inv.es.sent.title.undated'),
              body: x.say('inv.es.sent.body'),
            }
          : null
      }
      refusal={banner}
      bar={bar}
      types={types}
      nationalities={nationalities}
      pieceTexts={{
        front: { ...piece, drop: x.say('inv.ep.drop') },
        back: { ...piece, drop: x.say('inv.ep.drop.back') },
      }}
      contact={
        contact
          ? {
              name: contact.name,
              role: contact.position || x.say('inv.group.contact.role'),
              email: contact.email,
              phone: contact.phone ?? '',
              tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
            }
          : undefined
      }
      texts={texts}
      // The team types on the cards while its section is open (v32 3 b: nothing once sent).
      editable={mode === 'fill' && section.state === 'open'}
      formTexts={formTexts}
      countries={countries}
      links={links}
      formPieceHint={k('piece.hint')}
      formPieceDrop={k('piece.drop')}
      // « Ajouter une personne » ((suite) v31 point 9) while the team types on the cards.
      add={
        mode === 'fill' && section.state === 'open' && people.canAdd
          ? {
              label: x.say('inv.ep.add'),
              // The phone (MOB-06): filed on the file for nobody yet, read as a drop is.
              capture: pieceCapture(x, {
                holderId: file.holderId,
                fileId: file.fileId,
                category: 'identity_document',
              }),
              texts: {
                title: x.say('inv.ep.new.title'),
                meta: x.say('inv.ep.new.meta'),
                badge: x.say('inv.ep.new.badge'),
                checkOne: texts.stateCheckOne,
                checkOther: texts.stateCheckOther,
                source: texts.readSource,
                acceptAll: texts.acceptAll,
                reading: texts.reading,
                removeFailed: texts.removeFailed,
                replaceLabel: texts.replaceLabel,
                removeLabel: texts.removeLabel,
                dropHint: x.say('inv.ep.new.drop.hint'),
                types: Object.fromEntries(types.map((t) => [t.value, t.label])),
                receivedRead: x.say('inv.ep.new.received'),
                abandon: {
                  title: x.say('inv.ep.abandon.title'),
                  body: x.say('inv.ep.abandon.body'),
                  keep: x.say('inv.ep.abandon.keep'),
                  confirm: x.say('inv.ep.abandon.confirm'),
                  failed: x.say('inv.ep.abandon.failed'),
                  failedBody: x.say('inv.ep.abandon.failed.body'),
                },
                roles: {
                  legalRep: x.say('inv.ep.role.legal_rep'),
                  signatory: x.say('inv.ep.role.signatory'),
                  ubo: x.say('inv.ep.role.ubo'),
                  contact: x.say('inv.ep.role.contact'),
                },
              },
            }
          : null
      }
      // Outside an order: the space's shell (D1 (suite) v61, #1214).
      space={spaceOf(frame, x, file.status, { title: x.say('inv.ep.title'), card: 'people' })}
      locale={x.l}
    />
  )
}
