import { describe, expect, it } from 'vitest'
import { accountUrl, opportunityUrl } from './salesforce'

const ID = '006Qy00000AbCdEFGH'

describe('BO-22: the opportunity in Salesforce, or no link', () => {
  it('links an opportunity in the org, whichever domain is given', () => {
    expect([
      opportunityUrl(ID, 'https://demo-org.lightning.force.com/'),
      opportunityUrl(ID, ' https://demo-org.my.salesforce.com '),
    ]).toEqual([
      `https://demo-org.lightning.force.com/lightning/r/Opportunity/${ID}/view`,
      `https://demo-org.my.salesforce.com/lightning/r/Opportunity/${ID}/view`,
    ])
  })

  it('gives no link without the variable, or with an address or an id that is not one', () => {
    expect([
      opportunityUrl(ID, undefined),
      opportunityUrl(ID, ''),
      opportunityUrl(ID, 'http://demo-org.lightning.force.com'),
      opportunityUrl(ID, 'https://example.com'),
      opportunityUrl(ID, 'not a url'),
      opportunityUrl('001Qy00000AbCdEFGH', 'https://demo-org.lightning.force.com'),
      opportunityUrl(null, 'https://demo-org.lightning.force.com'),
    ]).toEqual([null, null, null, null, null, null, null])
  })
})

describe('BO-32: the account in Salesforce, or no link', () => {
  it("links an account's id, and nothing else", () => {
    const account = '001Qy00000AbCdEFGH'
    expect([
      accountUrl(account, 'https://demo-org.lightning.force.com'),
      accountUrl(ID, 'https://demo-org.lightning.force.com'),
      opportunityUrl(account, 'https://demo-org.lightning.force.com'),
      accountUrl(account, undefined),
    ]).toEqual([
      `https://demo-org.lightning.force.com/lightning/r/Account/${account}/view`,
      null,
      null,
      null,
    ])
  })
})
