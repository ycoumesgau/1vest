/**
 * The platform's contact requests (INV-105) as cases: the investor's form keeps the request in
 * the platform with its reference, and the pull makes its case afterwards, so a Salesforce
 * outage never shows the investor an error (D1 v239). A case is made once, found again by the
 * request's id (Core_Id__c).
 */
// Without sharing: the pull writes for the whole org, whoever queued it, as CoreSyncApplier.
public without sharing class CoreCaseApplier {
    public static final String LINK_TYPE = 'contact_request';
    /** The first case the org refused in the last apply, or null. */
    public String firstError;

    /** Makes or updates the cases; answers the links to write back. */
    public List<CoreApi.Link> apply(List<CoreApi.ContactRequest> requests) {
        Map<String, CoreApi.ContactRequest> byId = new Map<String, CoreApi.ContactRequest>();
        Set<String> coreIds = new Set<String>();
        for (CoreApi.ContactRequest r : requests) {
            if (String.isBlank(r.id)) {
                // Nothing to find it again by: no case, but said, so it is not lost silently.
                firstError = firstError == null ? 'a request without its id' : firstError;
                continue;
            }
            byId.put(r.id, r);
            addIfSet(coreIds, r.personId);
            addIfSet(coreIds, r.clientGroupId);
            addIfSet(coreIds, r.holderOrganisationId);
        }
        if (byId.isEmpty()) {
            return new List<CoreApi.Link>();
        }
        Map<String, Contact> contacts = new Map<String, Contact>();
        for (Contact c : [SELECT Id, Core_Id__c FROM Contact WHERE Core_Id__c IN :coreIds]) {
            contacts.put(c.Core_Id__c, c);
        }
        Map<String, Account> accounts = new Map<String, Account>();
        for (Account a : [SELECT Id, Core_Id__c, OwnerId FROM Account WHERE Core_Id__c IN :coreIds]) {
            accounts.put(a.Core_Id__c, a);
        }
        // Core_Id__c is unique without regard to case, as SOQL compares it: so is the lookup.
        Map<String, Id> existing = new Map<String, Id>();
        for (Case c : [SELECT Id, Core_Id__c FROM Case WHERE Core_Id__c IN :byId.keySet()]) {
            existing.put(c.Core_Id__c.toLowerCase(), c.Id);
        }

        List<CoreApi.Link> links = new List<CoreApi.Link>();
        List<Case> inserts = new List<Case>();
        for (CoreApi.ContactRequest r : byId.values()) {
            Id known = existing.get(r.id.toLowerCase());
            if (known == null) {
                inserts.add(caseFor(r, contacts, accounts));
            } else {
                // Made by an earlier run whose write-back was lost: found, not made again.
                links.add(new CoreApi.Link(LINK_TYPE, r.id, known));
            }
        }
        Database.DMLOptions options = new Database.DMLOptions();
        options.DuplicateRuleHeader.allowSave = true;
        options.OptAllOrNone = false;
        List<Database.SaveResult> saved = Database.insert(inserts, options);
        for (Integer i = 0; i < saved.size(); i++) {
            if (saved[i].isSuccess()) {
                links.add(new CoreApi.Link(LINK_TYPE, inserts[i].Core_Id__c, saved[i].getId()));
            } else if (firstError == null) {
                Database.Error e = saved[i].getErrors()[0];
                firstError = inserts[i].Core_Id__c + ': ' + e.getStatusCode() + ' ' + e.getMessage();
            }
        }
        return links;
    }

    @TestVisible
    private static Case caseFor(CoreApi.ContactRequest r, Map<String, Contact> contacts, Map<String, Account> accounts) {
        Contact person = r.personId == null ? null : contacts.get(r.personId);
        Account account = accountOf(r, accounts);
        String subject = String.isBlank(r.subjectLabel) ? r.subject : r.subjectLabel;
        String description = r.message == null ? '' : r.message;
        // Only that there is one: a file's name, typed by whoever sent it, stays in the platform.
        if (String.isNotBlank(r.documentName)) {
            description += '\n\n' + System.Label.Onevest_Case_Attachment;
        }
        Case c = new Case(
            Core_Id__c = r.id,
            Origin = 'Web',
            Subject = ((String.isBlank(r.reference) ? '' : r.reference + ' · ') + (subject == null ? '' : subject)).left(255),
            Description = description.left(32000),
            ContactId = person?.Id,
            AccountId = account?.Id
        );
        // The group's or entity's owner, the sales user, answers it. A retail request has no
        // account in Salesforce (foundations 13): it stays with the user the pull runs as.
        if (account != null && account.OwnerId != null) {
            c.OwnerId = account.OwnerId;
        }
        return c;
    }

    private static Account accountOf(CoreApi.ContactRequest r, Map<String, Account> accounts) {
        if (r.clientGroupId != null && accounts.containsKey(r.clientGroupId)) {
            return accounts.get(r.clientGroupId);
        }
        if (r.holderOrganisationId != null && accounts.containsKey(r.holderOrganisationId)) {
            return accounts.get(r.holderOrganisationId);
        }
        return null;
    }

    private static void addIfSet(Set<String> ids, String value) {
        if (String.isNotBlank(value)) {
            ids.add(value);
        }
    }
}
