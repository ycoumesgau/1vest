/**
 * Writes a batch of the platform's changes into Salesforce. The platform is the source of the
 * holders, files and subscriptions (foundations 13): what it sends overwrites the fields it
 * owns, and nothing else.
 */
// Without sharing: the pull writes the platform's records (foundations 13) for the whole org,
// whoever queued it (« Synchroniser » runs as the user who clicked); its cursor is org-wide.
public without sharing class CoreSyncApplier {
    /** What an LP's subscription could not have made (CoreLpOpportunity), for Last_Error__c. */
    public String lpError;

    /** Applies the changes; answers the ids to write back to the platform. */
    public List<CoreApi.Link> apply(List<CoreApi.Change> changes) {
        // The last state of each subscription wins, if a batch holds it twice.
        Map<String, CoreApi.Change> bySubscription = new Map<String, CoreApi.Change>();
        for (CoreApi.Change c : changes) {
            if (c.subscriptionId != null) {
                bySubscription.put(c.subscriptionId, c);
            }
        }
        Map<String, Opportunity> opportunities = opportunitiesOf(bySubscription.values());
        // 0. An LP's subscription (#573) has no opportunity yet: it is made here.
        CoreLpOpportunity lp = new CoreLpOpportunity();
        opportunities.putAll(lp.make(bySubscription.values(), opportunities));
        lpError = lp.firstError;

        // 1. The vehicles, children of the group account.
        Map<String, Account> vehicles = new Map<String, Account>();
        for (CoreApi.Change c : bySubscription.values()) {
            Opportunity opp = opportunities.get(c.subscriptionId);
            if (opp == null || c.vehicle == null || c.vehicle.coreId == null) {
                continue;
            }
            vehicles.put(
                c.vehicle.coreId,
                new Account(
                    Core_Id__c = c.vehicle.coreId,
                    Name = c.vehicle.legalName,
                    ParentId = opp.AccountId,
                    // The group's account owner keeps its vehicle: the sales user, never the admin.
                    OwnerId = opp.Account.OwnerId,
                    Organisation_Kind__c = 'legal_entity',
                    Entity_Kind__c = c.vehicle.entityKind,
                    Registration_Number__c = c.vehicle.registrationNumber,
                    Jurisdiction__c = c.vehicle.jurisdiction
                )
            );
        }
        upsertOnCoreId(vehicles.values(), 'Account');

        // 2. The signatories and beneficial owners, contacts of the vehicle (or of the group
        //    before the vehicle is known). One person may be both.
        Map<String, Contact> contacts = new Map<String, Contact>();
        for (CoreApi.Change c : bySubscription.values()) {
            Opportunity opp = opportunities.get(c.subscriptionId);
            if (opp == null) {
                continue;
            }
            Id accountId = c.vehicle != null && vehicles.containsKey(c.vehicle.coreId)
                ? vehicles.get(c.vehicle.coreId).Id
                : opp.AccountId;
            for (CoreApi.Person p : orEmpty(c.signatories)) {
                Contact ct = contactFor(contacts, p, accountId);
                ct.Signed_At__c = p.signedAt == null ? null : (Datetime) JSON.deserialize('"' + p.signedAt + '"', Datetime.class);
                addRole(ct, 'signatory');
            }
            for (CoreApi.Person p : orEmpty(c.beneficialOwners)) {
                Contact ct = contactFor(contacts, p, accountId);
                ct.Ownership_Pct__c = p.ownershipPct;
                addRole(ct, 'beneficial_owner');
            }
        }
        upsertOnCoreId(contacts.values(), 'Contact');

        // 3. The opportunities: stage, status, vehicle, the shareable reason of a closed loss.
        List<Opportunity> updates = new List<Opportunity>();
        for (CoreApi.Change c : bySubscription.values()) {
            Opportunity opp = opportunities.get(c.subscriptionId);
            if (opp == null) {
                continue;
            }
            Opportunity next = new Opportunity(Id = opp.Id, Core_Subscription_Id__c = c.subscriptionId);
            next.Core_Status__c = c.status;
            if (c.reference != null) {
                next.Core_Reference__c = c.reference;
            }
            String stage = StageMap.stageFor(c.status);
            if (stage != null) {
                next.StageName = stage;
            }
            next.Shareable_Reason__c = StageMap.isTerminal(c.status) ? c.shareableReason : null;
            if (c.vehicle != null && vehicles.containsKey(c.vehicle.coreId)) {
                next.Vehicle__c = vehicles.get(c.vehicle.coreId).Id;
            }
            updates.add(next);
        }
        update updates;

        List<CoreApi.Link> links = linksFor(bySubscription.values(), opportunities, vehicles, contacts);
        links.addAll(lp.links);
        return links;
    }

    /** Found by the subscription id, or by the opportunity id before the first answer was stored. */
    private Map<String, Opportunity> opportunitiesOf(List<CoreApi.Change> changes) {
        Set<String> subscriptionIds = new Set<String>();
        Set<Id> opportunityIds = new Set<Id>();
        for (CoreApi.Change c : changes) {
            subscriptionIds.add(c.subscriptionId);
            Id oppId = toId(c.opportunityId);
            if (oppId != null) {
                opportunityIds.add(oppId);
            }
        }
        Map<String, Opportunity> found = new Map<String, Opportunity>();
        for (Opportunity opp : [
            SELECT Id, AccountId, Account.OwnerId, Core_Subscription_Id__c
            FROM Opportunity
            WHERE Core_Subscription_Id__c IN :subscriptionIds OR Id IN :opportunityIds
        ]) {
            if (opp.Core_Subscription_Id__c != null) {
                found.put(opp.Core_Subscription_Id__c, opp);
            }
            for (CoreApi.Change c : changes) {
                if (toId(c.opportunityId) == opp.Id && !found.containsKey(c.subscriptionId)) {
                    found.put(c.subscriptionId, opp);
                }
            }
        }
        return found;
    }

    /** A Salesforce id from the platform's text, or null when it is none. */
    public static Id toId(String value) {
        if (String.isBlank(value)) {
            return null;
        }
        try {
            return Id.valueOf(value);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Upserts on Core_Id__c. The platform is the source of these records (foundations 13): an
     * org's duplicate rules, which match a signatory to a seeded contact of the same name, never
     * refuse its write. An upsert statement takes no such option, so it is an insert and an update.
     */
    private static void upsertOnCoreId(List<SObject> records, String objectName) {
        Set<String> coreIds = new Set<String>();
        for (SObject r : records) {
            coreIds.add((String) r.get('Core_Id__c'));
        }
        Map<String, Id> existing = new Map<String, Id>();
        for (SObject e : Database.query('SELECT Id, Core_Id__c FROM ' + objectName + ' WHERE Core_Id__c IN :coreIds')) {
            existing.put((String) e.get('Core_Id__c'), e.Id);
        }
        List<SObject> inserts = new List<SObject>();
        List<SObject> updates = new List<SObject>();
        for (SObject r : records) {
            Id known = existing.get((String) r.get('Core_Id__c'));
            if (known == null) {
                inserts.add(r);
            } else {
                r.Id = known;
                updates.add(r);
            }
        }
        Database.DMLOptions options = new Database.DMLOptions();
        options.DuplicateRuleHeader.allowSave = true;
        options.OptAllOrNone = true;
        Database.insert(inserts, options);
        Database.update(updates, options);
    }

    private Contact contactFor(Map<String, Contact> contacts, CoreApi.Person p, Id accountId) {
        Contact ct = contacts.get(p.coreId);
        if (ct == null) {
            ct = new Contact(
                Core_Id__c = p.coreId,
                FirstName = p.firstName,
                LastName = p.lastName,
                Email = p.email,
                AccountId = accountId
            );
            contacts.put(p.coreId, ct);
        }
        return ct;
    }

    private void addRole(Contact ct, String role) {
        Set<String> roles = new Set<String>();
        if (String.isNotBlank(ct.Subscription_Roles__c)) {
            roles.addAll(ct.Subscription_Roles__c.split(';'));
        }
        roles.add(role);
        List<String> sorted = new List<String>(roles);
        sorted.sort();
        ct.Subscription_Roles__c = String.join(sorted, ';');
    }

    private List<CoreApi.Person> orEmpty(List<CoreApi.Person> people) {
        List<CoreApi.Person> kept = new List<CoreApi.Person>();
        if (people == null) {
            return kept;
        }
        for (CoreApi.Person p : people) {
            if (p != null && p.coreId != null && String.isNotBlank(p.lastName)) {
                kept.add(p);
            }
        }
        return kept;
    }

    /** The ids the platform does not hold yet, or holds wrong. */
    private List<CoreApi.Link> linksFor(
        List<CoreApi.Change> changes,
        Map<String, Opportunity> opportunities,
        Map<String, Account> vehicles,
        Map<String, Contact> contacts
    ) {
        Map<String, CoreApi.Link> links = new Map<String, CoreApi.Link>();
        for (CoreApi.Change c : changes) {
            Opportunity opp = opportunities.get(c.subscriptionId);
            if (opp == null) {
                continue;
            }
            if (toId(c.opportunityId) != opp.Id) {
                links.put(c.subscriptionId, new CoreApi.Link('subscription', c.subscriptionId, opp.Id));
            }
            if (c.vehicle != null && vehicles.containsKey(c.vehicle.coreId)) {
                Id sfId = vehicles.get(c.vehicle.coreId).Id;
                if (toId(c.vehicle.salesforceId) != sfId) {
                    links.put(c.vehicle.coreId, new CoreApi.Link('organisation', c.vehicle.coreId, sfId));
                }
            }
            List<CoreApi.Person> people = new List<CoreApi.Person>(orEmpty(c.signatories));
            people.addAll(orEmpty(c.beneficialOwners));
            for (CoreApi.Person p : people) {
                Id sfId = contacts.get(p.coreId).Id;
                if (toId(p.salesforceId) != sfId) {
                    links.put(p.coreId, new CoreApi.Link('person', p.coreId, sfId));
                }
            }
        }
        return links.values();
    }
}
