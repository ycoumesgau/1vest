/**
 * Fixtures of a person's file, for tests only: kept apart from the test kit so that a unit test
 * reads them without a database.
 */
/** A day `days` from today, as YYYY-MM-DD. */
const dayFrom = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

/**
 * A person's six blocks, whole and without a blocking point today (INV-41 to INV-45): what a new
 * file needs before it is submitted. Each names `documentId` where the block names a document.
 */
export function wholePersonBlocks(documentId: string): Record<string, Record<string, unknown>> {
  return {
    identity: {
      civility: 'Mme',
      firstNames: 'Camille',
      lastName: 'Vasseur',
      birthName: 'Vasseur',
      birthDate: '1980-04-12',
      birthCountry: 'FR',
      birthCommune: '69123',
      birthPlace: 'Lyon',
      birthDepartment: '69',
      nationalities: ['FR'],
      idDocument: {
        type: 'identity_card',
        number: 'DEMO00000001',
        issuingCountry: 'FR',
        issuedOn: '2024-02-15',
        expiresOn: '2034-02-14',
        effectiveExpiresOn: '2034-02-14',
        documentId,
        // Both sides of the card (INV-41), one document here.
        backDocumentId: documentId,
        source: 'client_upload',
        receivedOn: dayFrom(-5),
      },
    },
    contact: {
      address: {
        line1: '1 rue de la Démonstration',
        postalCode: '69001',
        city: 'Lyon',
        country: 'FR',
      },
      phone: '+33639980001',
      proof: {
        type: 'energy_bill',
        date: dayFrom(-10),
        documentId,
        source: 'client_upload',
        receivedOn: dayFrom(-5),
      },
    },
    wealth_and_source_of_funds: {
      professionalStatus: 'employee',
      profession: 'Ingénieure',
      sector: 'naf_c',
      incomeBand: '100k_to_150k',
      netWealthBand: 'over_1m',
      financialAssetsBand: '300k_to_1m',
      debtServiceBand: 'none',
      sourceOfFunds: ['savings'],
    },
    tax_residence: {
      residences: [{ country: 'FR', tin: '0000000000001' }],
      usPerson: false,
      selfCertification: true,
    },
    pep_status: { isPep: false, closeToPep: false },
    bank_details: {
      iban: 'FR7600000000000000000000000',
      bic: 'DEMOFRPP',
      accountHolder: 'Camille Vasseur',
      documentId,
      source: 'client_upload',
      receivedOn: dayFrom(-5),
    },
  }
}
