/**
 * The opportunity of an institutional subscription an LP started from the investor portal
 * (#573, `docs/adr/2026-12-07-salesforce-lp-subscriptions.md`). The platform sends it without
 * an opportunity id; the connector makes the opportunity on the client group's account, owned
 * by the account's owner, names the LP as its contact, and gives that owner a task to follow it
 * up. Its id goes back to the platform with the other links, after which the subscription is
 * followed as any other.
 *
 * Each record is saved on its own (all or none off): a refusal holds back that subscription
 * only, said in `firstError`, never the batch and its cursor. The subscription is made at its
 * next change, or a « Resynchroniser ».
 */
// Without sharing: run by the pull (CoreSyncJob), for the whole org.
public without sharing class CoreLpOpportunity {
    /** The ids the platform should hold: the opportunity's is sent by CoreSyncApplier. */
    public final List<CoreApi.Link> links = new List<CoreApi.Link>();
    /** What could not be made, said in Last_Error__c by the pull; null when all was. */
    public String firstError;

    /**
     * Makes the opportunities missing for the LPs' subscriptions among `changes`, and answers
     * them by subscription id, as CoreSyncApplier finds the others.
     */
    public Map<String, Opportunity> make(List<CoreApi.Change> changes, Map<String, Opportunity> found) {
        List<CoreApi.Change> missing = new List<CoreApi.Change>();
        for (CoreApi.Change c : changes) {
            // Only one never linked: a blank id. One whose opportunity was deleted here is not
            // made again, since the platform keeps the first id (409 `holds_another`).
            if (
                c.startedBy == 'lp' &&
                String.isBlank(c.opportunityId) &&
                !found.containsKey(c.subscriptionId) &&
                c.clientGroup != null &&
                c.clientGroup.coreId != null
            ) {
                missing.add(c);
            }
        }
        Map<String, Opportunity> made = new Map<String, Opportunity>();
        if (missing.isEmpty()) {
            return made;
        }
        Map<String, Account> groups = groupsOf(missing);
        List<CoreApi.Change> ready = new List<CoreApi.Change>();
        for (CoreApi.Change c : missing) {
            if (groups.containsKey(c.clientGroup.coreId)) {
                ready.add(c);
            }
        }
        if (ready.isEmpty()) {
            return made;
        }
        Map<String, Contact> contacts = contactsOf(ready, groups);

        Id recordType = Schema.SObjectType.Opportunity.getRecordTypeInfosByDeveloperName()
            .get(StartSubscriptionService.RECORD_TYPE)
            .getRecordTypeId();
        Set<String> classes = new Set<String>();
        Map<String, String> classLabels = new Map<String, String>();
        for (Schema.PicklistEntry e : Opportunity.Share_Class__c.getDescribe().getPicklistValues()) {
            if (e.isActive()) {
                classes.add(e.getValue());
                classLabels.put(e.getValue(), e.getLabel());
            }
        }
        List<Opportunity> inserts = new List<Opportunity>();
        for (CoreApi.Change c : ready) {
            Account g = groups.get(c.clientGroup.coreId);
            // A class the picklist does not know (generated from the seed) is left empty.
            String shareClass = classes.contains(c.shareClassId) ? c.shareClassId : null;
            String stage = StageMap.stageFor(c.status);
            Opportunity opp = new Opportunity(
                RecordTypeId = recordType,
                Name = (g.Name + ' – ' + (shareClass == null ? c.reference : classLabels.get(shareClass))).left(120),
                AccountId = g.Id,
                OwnerId = g.OwnerId,
                StageName = stage == null ? 'Opportunity created' : stage,
                CloseDate = Date.today().addMonths(3),
                Share_Class__c = shareClass,
                Amount = c.amount == null ? null : Decimal.valueOf(c.amount).divide(100, 2),
                Core_Subscription_Id__c = c.subscriptionId,
                Core_Reference__c = c.reference,
                Core_Status__c = c.status,
                Started_By_Lp__c = true
            );
            if (c.initiator != null && contacts.containsKey(c.initiator.coreId)) {
                opp.Invitee__c = contacts.get(c.initiator.coreId).Id;
            }
            inserts.add(opp);
        }
        List<Opportunity> saved = new List<Opportunity>();
        List<Database.SaveResult> results = Database.insert(inserts, options());
        for (Integer i = 0; i < results.size(); i++) {
            if (results[i].isSuccess()) {
                saved.add(inserts[i]);
            } else {
                refused('opportunity ' + inserts[i].Core_Reference__c, results[i]);
            }
        }

        // The sales side answers for it: a task for the account's owner, due today. None for
        // one already closed when first read (refused or cancelled before the pull).
        List<Task> tasks = new List<Task>();
        for (Opportunity opp : saved) {
            if (StageMap.isTerminal(opp.Core_Status__c)) {
                continue;
            }
            tasks.add(new Task(
                WhatId = opp.Id,
                WhoId = opp.Invitee__c,
                OwnerId = opp.OwnerId,
                Subject = System.Label.Onevest_Lp_Started_Task.left(255),
                Description = System.Label.Onevest_Lp_Started_Task_Detail + ' ' + opp.Core_Reference__c,
                ActivityDate = Date.today(),
                Priority = 'High',
                Status = 'Not Started'
            ));
        }
        List<Database.SaveResult> taskResults = Database.insert(tasks, options());
        for (Integer i = 0; i < taskResults.size(); i++) {
            if (!taskResults[i].isSuccess()) {
                refused('task', taskResults[i]);
            }
        }

        for (Opportunity opp : [
            SELECT Id, AccountId, Account.OwnerId, Core_Subscription_Id__c
            FROM Opportunity
            WHERE Id IN :saved
        ]) {
            made.put(opp.Core_Subscription_Id__c, opp);
        }
        return made;
    }

    /** Each record on its own; a value too long for its field is cut, never refused. */
    private static Database.DMLOptions options() {
        Database.DMLOptions o = new Database.DMLOptions();
        o.DuplicateRuleHeader.allowSave = true;
        o.AllowFieldTruncation = true;
        o.OptAllOrNone = false;
        return o;
    }

    private void refused(String what, Database.SaveResult r) {
        if (firstError == null) {
            String reason = r.getErrors().isEmpty() ? 'refused' : String.valueOf(r.getErrors()[0].getStatusCode());
            firstError = 'lp: ' + what + ' ' + reason;
        }
    }

    /**
     * The client groups' accounts, found by Core_Id__c, else by the Salesforce id the platform
     * holds; a group Salesforce does not know yet is made, owned by the invented sales user. An
     * inactive owner, who could own no new record, gives way to that user. Without one, nothing
     * is made for that group (rule 9: never the org's administrator).
     */
    private Map<String, Account> groupsOf(List<CoreApi.Change> changes) {
        Set<String> coreIds = new Set<String>();
        Set<Id> sfIds = new Set<Id>();
        for (CoreApi.Change c : changes) {
            coreIds.add(c.clientGroup.coreId);
            Id sf = CoreSyncApplier.toId(c.clientGroup.salesforceId);
            if (sf != null) {
                sfIds.add(sf);
            }
        }
        Id salesUser = salesOwner();
        Map<String, Account> groups = new Map<String, Account>();
        for (Account a : [
            SELECT Id, Name, OwnerId, Owner.IsActive, Core_Id__c
            FROM Account
            WHERE Core_Id__c IN :coreIds OR Id IN :sfIds
            ORDER BY CreatedDate
        ]) {
            for (CoreApi.Change c : changes) {
                Boolean byCoreId = a.Core_Id__c == c.clientGroup.coreId;
                // The account holding the core id wins over one matched by the Salesforce id.
                if (byCoreId || (a.Id == CoreSyncApplier.toId(c.clientGroup.salesforceId) && !groups.containsKey(c.clientGroup.coreId))) {
                    Account kept = a;
                    if (!a.Owner.IsActive) {
                        if (salesUser == null) {
                            noOwner(c);
                            continue;
                        }
                        kept = new Account(Id = a.Id, Name = a.Name, OwnerId = salesUser, Core_Id__c = a.Core_Id__c);
                    }
                    groups.put(c.clientGroup.coreId, kept);
                }
            }
        }
        List<Account> inserts = new List<Account>();
        for (CoreApi.Change c : changes) {
            if (groups.containsKey(c.clientGroup.coreId)) {
                continue;
            }
            if (salesUser == null) {
                noOwner(c);
                continue;
            }
            Account a = new Account(
                Name = c.clientGroup.legalName,
                Core_Id__c = c.clientGroup.coreId,
                Organisation_Kind__c = 'client_group',
                OwnerId = salesUser
            );
            groups.put(c.clientGroup.coreId, a);
            inserts.add(a);
        }
        List<Database.SaveResult> results = Database.insert(inserts, options());
        for (Integer i = 0; i < results.size(); i++) {
            if (!results[i].isSuccess()) {
                refused('account', results[i]);
                groups.remove((String) inserts[i].Core_Id__c);
            }
        }
        for (CoreApi.Change c : changes) {
            Account a = groups.get(c.clientGroup.coreId);
            if (a != null && CoreSyncApplier.toId(c.clientGroup.salesforceId) != a.Id) {
                links.add(new CoreApi.Link('organisation', c.clientGroup.coreId, a.Id));
            }
        }
        return groups;
    }

    private void noOwner(CoreApi.Change c) {
        if (firstError == null) {
            firstError = 'lp: no invented sales user to own ' + c.clientGroup.coreId;
        }
    }

    /** The LPs who started them, contacts of their group: found or made on Core_Id__c. */
    private Map<String, Contact> contactsOf(List<CoreApi.Change> changes, Map<String, Account> groups) {
        Set<String> coreIds = new Set<String>();
        for (CoreApi.Change c : changes) {
            if (c.initiator != null && c.initiator.coreId != null && String.isNotBlank(c.initiator.lastName)) {
                coreIds.add(c.initiator.coreId);
            }
        }
        // The seed's LP contacts are already in the org (scripts/seed.mjs): found, never doubled.
        Map<String, Contact> contacts = new Map<String, Contact>();
        for (Contact ct : [SELECT Id, Core_Id__c FROM Contact WHERE Core_Id__c IN :coreIds]) {
            contacts.put(ct.Core_Id__c, ct);
        }
        List<Contact> inserts = new List<Contact>();
        for (CoreApi.Change c : changes) {
            if (c.initiator == null || !coreIds.contains(c.initiator.coreId) || contacts.containsKey(c.initiator.coreId)) {
                continue;
            }
            Contact ct = new Contact(
                Core_Id__c = c.initiator.coreId,
                FirstName = c.initiator.firstName,
                LastName = c.initiator.lastName,
                // A masked address (•••@domain) is no address: left empty rather than refused.
                Email = c.initiator.email != null && c.initiator.email.startsWith('•') ? null : c.initiator.email,
                AccountId = groups.get(c.clientGroup.coreId).Id
            );
            contacts.put(c.initiator.coreId, ct);
            inserts.add(ct);
        }
        List<Database.SaveResult> results = Database.insert(inserts, options());
        for (Integer i = 0; i < results.size(); i++) {
            if (!results[i].isSuccess()) {
                // The opportunity is made all the same, without its contact.
                refused('contact', results[i]);
                contacts.remove((String) inserts[i].Core_Id__c);
            }
        }
        for (CoreApi.Change c : changes) {
            if (c.initiator != null && contacts.containsKey(c.initiator.coreId)) {
                Id sf = contacts.get(c.initiator.coreId).Id;
                if (CoreSyncApplier.toId(c.initiator.salesforceId) != sf) {
                    links.add(new CoreApi.Link('person', c.initiator.coreId, sf));
                }
            }
        }
        return contacts;
    }

    /** For the tests: the org's users are visible to them, so an org without one is pretended. */
    @TestVisible
    private static Boolean noSalesUser = false;

    /** The invented sales user (scripts/create-sales-user.mjs), the seed's owner of every group. */
    private static Id salesOwner() {
        if (noSalesUser) {
            return null;
        }
        String domain = '%' + CoreApi.DEMO_USER_DOMAIN;
        List<User> users = [
            SELECT Id FROM User WHERE IsActive = TRUE AND Username LIKE :domain ORDER BY CreatedDate LIMIT 1
        ];
        return users.isEmpty() ? null : users[0].Id;
    }
}
