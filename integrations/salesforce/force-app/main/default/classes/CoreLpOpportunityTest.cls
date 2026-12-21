@IsTest
private class CoreLpOpportunityTest {
    static final String LP_PERSON = 'cccccccc-0000-4000-8000-000000000001';

    /** A subscription Hugues Montclar started from the investor portal: no opportunity yet. */
    static Map<String, Object> lpChange(String groupCoreId, String groupSfId, String shareClass) {
        return new Map<String, Object>{
            'subscriptionId' => CoreTestData.SUBSCRIPTION_ID,
            'opportunityId' => null,
            'startedBy' => 'lp',
            'reference' => 'SOUS-11111111',
            'status' => 'invited',
            'statusChangedAt' => '2026-12-07T10:00:00.000Z',
            'clientGroup' => new Map<String, Object>{
                'coreId' => groupCoreId,
                'salesforceId' => groupSfId,
                'legalName' => 'Groupe Montclar'
            },
            'shareClassId' => shareClass,
            'amount' => 250000000,
            'currency' => 'EUR',
            'initiator' => new Map<String, Object>{
                'coreId' => LP_PERSON,
                'firstName' => 'Hugues',
                'lastName' => 'Montclar',
                'email' => 'demo+lp3-admin@example.test'
            },
            'signatories' => new List<Object>(),
            'beneficialOwners' => new List<Object>()
        };
    }

    static List<CoreApi.Link> run(List<Object> items) {
        new CoreApiMock().reply('GET', '/changes', 200, CoreTestData.page(items, 'c1', false)).install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        return CoreSyncJob.lastLinks;
    }

    static Map<String, String> byType(List<CoreApi.Link> links) {
        Map<String, String> found = new Map<String, String>();
        for (CoreApi.Link l : links) {
            found.put(l.type + ':' + l.coreId, l.salesforceId);
        }
        return found;
    }

    @IsTest
    static void anLpSubscriptionGetsItsOpportunityOnTheGroupAndATaskForItsOwner() {
        User owner = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(owner.Id);
        g.Core_Id__c = CoreTestData.GROUP_CORE_ID;
        update g;
        String shareClass = CoreTestData.shareClass();

        List<CoreApi.Link> links = run(new List<Object>{ lpChange(CoreTestData.GROUP_CORE_ID, null, shareClass) });

        Opportunity opp = [
            SELECT Id, AccountId, OwnerId, StageName, Amount, Share_Class__c, Started_By_Lp__c, RecordType.DeveloperName,
                Core_Subscription_Id__c, Core_Reference__c, Invitee__r.Core_Id__c, Invitee__r.AccountId
            FROM Opportunity
        ];
        Assert.areEqual(g.Id, opp.AccountId);
        Assert.areEqual(owner.Id, opp.OwnerId, 'the account owner answers for it');
        Assert.areEqual(StartSubscriptionService.RECORD_TYPE, opp.RecordType.DeveloperName);
        Assert.areEqual('Invitation sent', opp.StageName);
        Assert.areEqual(2500000, opp.Amount);
        Assert.areEqual(shareClass, opp.Share_Class__c);
        Assert.isTrue(opp.Started_By_Lp__c);
        Assert.areEqual(CoreTestData.SUBSCRIPTION_ID, opp.Core_Subscription_Id__c);
        Assert.areEqual(LP_PERSON, opp.Invitee__r.Core_Id__c);
        Assert.areEqual(g.Id, opp.Invitee__r.AccountId);

        List<Task> tasks = [SELECT OwnerId, WhatId, WhoId, ActivityDate FROM Task];
        Assert.areEqual(1, tasks.size());
        Assert.areEqual(owner.Id, tasks[0].OwnerId);
        Assert.areEqual(opp.Id, tasks[0].WhatId);
        Assert.areEqual(opp.Invitee__c, tasks[0].WhoId);
        Assert.areEqual(Date.today(), tasks[0].ActivityDate);

        // The opportunity, the group's account and the LP's contact go back to the platform.
        Map<String, String> sent = byType(links);
        Assert.areEqual(String.valueOf(opp.Id), sent.get('subscription:' + CoreTestData.SUBSCRIPTION_ID));
        Assert.areEqual(String.valueOf(g.Id), sent.get('organisation:' + CoreTestData.GROUP_CORE_ID));
        Assert.areEqual(String.valueOf(opp.Invitee__c), sent.get('person:' + LP_PERSON));
        Assert.isNull(Core_Sync_State__c.getOrgDefaults().Last_Error__c);
    }

    @IsTest
    static void aReplayedPageMakesNoSecondOpportunity() {
        User owner = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(owner.Id);
        g.Core_Id__c = CoreTestData.GROUP_CORE_ID;
        update g;
        Map<String, Object> item = lpChange(CoreTestData.GROUP_CORE_ID, null, CoreTestData.shareClass());
        run(new List<Object>{ item });
        // The same page before the link was written back, then after it: one opportunity, one task.
        CoreApi.Change again = (CoreApi.Change) JSON.deserialize(JSON.serialize(item), CoreApi.Change.class);
        new CoreSyncApplier().apply(new List<CoreApi.Change>{ again });
        Opportunity opp = [SELECT Id FROM Opportunity];
        item.put('opportunityId', opp.Id);
        item.put('status', 'vehicle_selected');
        CoreApi.Change linked = (CoreApi.Change) JSON.deserialize(JSON.serialize(item), CoreApi.Change.class);
        List<CoreApi.Link> links = new CoreSyncApplier().apply(new List<CoreApi.Change>{ linked });
        Assert.areEqual(1, [SELECT COUNT() FROM Opportunity]);
        Assert.areEqual(1, [SELECT COUNT() FROM Task]);
        Assert.areEqual('Vehicle known', [SELECT StageName FROM Opportunity].StageName);
        Assert.isFalse(byType(links).containsKey('subscription:' + CoreTestData.SUBSCRIPTION_ID));
    }

    @IsTest
    static void aGroupSalesforceDoesNotKnowIsMadeForTheInventedSalesUser() {
        CoreTestData.salesUser();
        // A class the picklist does not know is left empty, never refused.
        List<CoreApi.Link> links = run(new List<Object>{ lpChange(CoreTestData.GROUP_CORE_ID, null, 'not-a-class') });
        Account g = [SELECT Id, Owner.Username, Organisation_Kind__c, Name FROM Account WHERE Core_Id__c = :CoreTestData.GROUP_CORE_ID];
        // Users are org data a test sees: the org's own invented sales user may come first.
        Assert.isTrue(CoreApi.isDemoSalesUser(g.Owner.Username), 'never the org administrator');
        Assert.areEqual('client_group', g.Organisation_Kind__c);
        Opportunity opp = [SELECT AccountId, Share_Class__c, Name FROM Opportunity];
        Assert.areEqual(g.Id, opp.AccountId);
        Assert.isNull(opp.Share_Class__c);
        Assert.isTrue(opp.Name.contains('SOUS-11111111'));
        Assert.areEqual(String.valueOf(g.Id), byType(links).get('organisation:' + CoreTestData.GROUP_CORE_ID));
    }

    @IsTest
    static void aSalesforceSubscriptionWithoutItsOpportunityIsNeverMade() {
        Map<String, Object> item = lpChange(CoreTestData.GROUP_CORE_ID, null, CoreTestData.shareClass());
        // Salesforce's own, read before its id was stored: never made a second time here.
        item.put('startedBy', 'salesforce');
        run(new List<Object>{ item });
        Assert.areEqual(0, [SELECT COUNT() FROM Opportunity]);
        Assert.areEqual(0, [SELECT COUNT() FROM Task]);
    }

    @IsTest
    static void withoutAnInventedSalesUserNothingIsMadeAndItIsSaid() {
        CoreLpOpportunity.noSalesUser = true;
        List<CoreApi.Link> links = run(new List<Object>{ lpChange(CoreTestData.GROUP_CORE_ID, null, CoreTestData.shareClass()) });
        Assert.areEqual(0, [SELECT COUNT() FROM Account WHERE Core_Id__c = :CoreTestData.GROUP_CORE_ID]);
        Assert.areEqual(0, [SELECT COUNT() FROM Opportunity]);
        Assert.areEqual(0, links.size());
        Core_Sync_State__c state = Core_Sync_State__c.getOrgDefaults();
        Assert.isTrue(state.Last_Error__c.contains('no invented sales user'));
        // Only that subscription waits: the cursor moves.
        Assert.areEqual('c1', state.Cursor__c);
    }

    @IsTest
    static void theSeededLpContactIsFoundNeverDoubled() {
        User owner = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(owner.Id);
        g.Core_Id__c = CoreTestData.GROUP_CORE_ID;
        update g;
        Contact seeded = new Contact(FirstName = 'Hugues', LastName = 'Montclar', Core_Id__c = LP_PERSON, AccountId = g.Id);
        insert seeded;
        List<CoreApi.Link> links = run(new List<Object>{ lpChange(CoreTestData.GROUP_CORE_ID, null, CoreTestData.shareClass()) });
        Assert.areEqual(1, [SELECT COUNT() FROM Contact WHERE Core_Id__c = :LP_PERSON]);
        Assert.areEqual(seeded.Id, [SELECT Invitee__c FROM Opportunity].Invitee__c);
        Assert.areEqual(String.valueOf(seeded.Id), byType(links).get('person:' + LP_PERSON));
    }

    @IsTest
    static void anLpSubscriptionAlreadyLinkedButNotFoundIsNotMadeAgain() {
        // Its opportunity deleted here: the platform keeps the first id, so none is made.
        Map<String, Object> item = lpChange(CoreTestData.GROUP_CORE_ID, null, CoreTestData.shareClass());
        item.put('opportunityId', '006000000000000AAA');
        CoreTestData.salesUser();
        run(new List<Object>{ item });
        Assert.areEqual(0, [SELECT COUNT() FROM Opportunity]);
    }

    @IsTest
    static void theGroupIsFoundByTheSalesforceIdTheCoreHolds() {
        User owner = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(owner.Id);
        List<CoreApi.Link> links = run(new List<Object>{ lpChange(CoreTestData.GROUP_CORE_ID, g.Id, CoreTestData.shareClass()) });
        Assert.areEqual(g.Id, [SELECT AccountId FROM Opportunity].AccountId);
        Assert.isFalse(byType(links).containsKey('organisation:' + CoreTestData.GROUP_CORE_ID));
    }

    @IsTest
    static void aSubscriptionClosedBeforeItsFirstReadGetsNoTask() {
        CoreTestData.salesUser();
        Map<String, Object> closed = lpChange(CoreTestData.GROUP_CORE_ID, null, CoreTestData.shareClass());
        closed.put('subscriptionId', '22222222-2222-4333-8444-555555555555');
        closed.put('reference', 'SOUS-22222222');
        closed.put('status', 'cancelled');
        run(new List<Object>{ lpChange(CoreTestData.GROUP_CORE_ID, null, CoreTestData.shareClass()), closed });
        Assert.areEqual(2, [SELECT COUNT() FROM Opportunity]);
        Assert.areEqual(1, [SELECT COUNT() FROM Task]);
        Assert.areEqual('Closed Lost', [SELECT StageName FROM Opportunity WHERE Core_Reference__c = 'SOUS-22222222'].StageName);
    }
}
