@IsTest
private class CoreSyncJobTest {
    static Opportunity started() {
        Opportunity opp = CoreTestData.ready();
        opp.Core_Subscription_Id__c = CoreTestData.SUBSCRIPTION_ID;
        update opp;
        return [SELECT Id, AccountId, Account.OwnerId FROM Opportunity WHERE Id = :opp.Id];
    }

    @IsTest
    static void theStageFollowsTheSubscription() {
        Opportunity opp = started();
        new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ CoreTestData.change(opp, 'kyb_in_progress', false) }, 'c1', false))
            .install();
        Test.startTest();
        System.enqueueJob(new CoreSyncJob());
        Test.stopTest();
        Opportunity after = [SELECT StageName, Core_Status__c FROM Opportunity WHERE Id = :opp.Id];
        Assert.areEqual('KYB in progress', after.StageName);
        Assert.areEqual('kyb_in_progress', after.Core_Status__c);
        Core_Sync_State__c state = Core_Sync_State__c.getOrgDefaults();
        Assert.areEqual('c1', state.Cursor__c);
        Assert.isNotNull(state.Last_Success_At__c);
        Assert.isNull(state.Last_Error__c);
    }

    @IsTest
    static void theVehicleSignatoriesAndOwnersComeBackOnce() {
        Opportunity opp = started();
        Object item = CoreTestData.change(opp, 'commitment_confirmed', true);
        new CoreApiMock().reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ item }, 'c1', false)).install();
        Test.startTest();
        CoreSyncJob.run();
        List<CoreApi.Link> firstLinks = CoreSyncJob.lastLinks;
        // The same change again (a replayed page): nothing doubles. Applied directly, since a
        // second callout after the first run's writes is refused within one test transaction.
        CoreApi.Change again = (CoreApi.Change) JSON.deserialize(JSON.serialize(item), CoreApi.Change.class);
        new CoreSyncApplier().apply(new List<CoreApi.Change>{ again });
        Test.stopTest();

        Opportunity after = [SELECT StageName, Vehicle__c, Vehicle__r.ParentId, Vehicle__r.Entity_Kind__c, Vehicle__r.OwnerId FROM Opportunity WHERE Id = :opp.Id];
        Assert.areEqual('Closed Won', after.StageName);
        Assert.areEqual(opp.AccountId, after.Vehicle__r.ParentId, 'the vehicle is a child account of the group');
        Assert.areEqual('holding', after.Vehicle__r.Entity_Kind__c);
        Assert.areEqual(opp.Account.OwnerId, after.Vehicle__r.OwnerId);
        Assert.areEqual(1, [SELECT COUNT() FROM Account WHERE Core_Id__c = 'aaaaaaaa-0000-4000-8000-000000000001']);

        List<Contact> people = [SELECT LastName, AccountId, Subscription_Roles__c, Ownership_Pct__c, Signed_At__c FROM Contact WHERE Core_Id__c LIKE 'bbbbbbbb%' ORDER BY Core_Id__c];
        Assert.areEqual(2, people.size());
        // A multi-select reads back in the picklist's order, whatever order it was written in.
        Assert.areEqual(
            new Set<String>{ 'beneficial_owner', 'signatory' },
            new Set<String>(people[0].Subscription_Roles__c.split(';'))
        );
        Assert.areEqual(40.5, people[0].Ownership_Pct__c);
        Assert.isNotNull(people[0].Signed_At__c);
        Assert.areEqual(after.Vehicle__c, people[0].AccountId);
        Assert.areEqual('beneficial_owner', people[1].Subscription_Roles__c);

        // The vehicle and both people are written back (the opportunity id is already right).
        Set<String> types = new Set<String>();
        for (CoreApi.Link l : firstLinks) {
            types.add(l.type);
        }
        Assert.areEqual(3, firstLinks.size());
        Assert.isTrue(types.contains('organisation') && types.contains('person'));
    }

    @IsTest
    static void aRejectionClosesLostWithTheShareableReasonOnly() {
        Opportunity opp = started();
        Map<String, Object> item = CoreTestData.change(opp, 'rejected', false);
        item.put('shareableReason', 'Le dossier est incomplet.');
        new CoreApiMock().reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ item }, 'c1', false)).install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Opportunity after = [SELECT StageName, Shareable_Reason__c FROM Opportunity WHERE Id = :opp.Id];
        Assert.areEqual('Closed Lost', after.StageName);
        Assert.areEqual('Le dossier est incomplet.', after.Shareable_Reason__c);
    }

    @IsTest
    static void aResyncReadsAgainFromTheStart() {
        Opportunity opp = started();
        Core_Sync_State__c state = CoreSyncJob.state();
        state.Cursor__c = 'old';
        upsert state;
        CoreApiMock mock = new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>(), 'old', true))
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ CoreTestData.change(opp, 'signed', false) }, 'fresh', false))
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        List<HttpRequest> sent = mock.sent('GET', '/changes');
        Assert.isTrue(sent[0].getEndpoint().contains('cursor=old'));
        Assert.isFalse(sent[1].getEndpoint().contains('cursor='));
        Assert.areEqual('fresh', Core_Sync_State__c.getOrgDefaults().Cursor__c);
        Assert.areEqual('Signed', [SELECT StageName FROM Opportunity WHERE Id = :opp.Id].StageName);
    }

    @IsTest
    static void aResyncFailingAfterItsResetReadsFromTheStartNextTime() {
        Core_Sync_State__c state = CoreSyncJob.state();
        state.Cursor__c = 'old';
        upsert state;
        new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>(), 'old', true))
            .reply('GET', '/changes', 503, '{"error":"unavailable"}')
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Core_Sync_State__c after = Core_Sync_State__c.getOrgDefaults();
        Assert.isNull(after.Cursor__c);
        Assert.isNotNull(after.Last_Error__c);
    }

    @IsTest
    static void aFullPageReadsTheNext() {
        Opportunity opp = started();
        List<Object> full = new List<Object>();
        for (Integer i = 0; i < CoreApi.PAGE_SIZE; i++) {
            full.add(CoreTestData.change(opp, 'invited', false));
        }
        CoreApiMock mock = new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(full, 'p1', false))
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ CoreTestData.change(opp, 'vehicle_selected', false) }, 'p2', false))
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Assert.areEqual(2, mock.sent('GET', '/changes').size());
        Assert.areEqual('Vehicle known', [SELECT StageName FROM Opportunity WHERE Id = :opp.Id].StageName, 'the last state wins');
    }

    @IsTest
    static void aFailureKeepsTheCursorAndSaysIt() {
        Core_Sync_State__c state = CoreSyncJob.state();
        state.Cursor__c = 'kept';
        upsert state;
        new CoreApiMock().reply('GET', '/changes', 503, '{"error":"unavailable"}').install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Core_Sync_State__c after = Core_Sync_State__c.getOrgDefaults();
        Assert.areEqual('kept', after.Cursor__c);
        Assert.isTrue(after.Last_Error__c.contains('503'));
    }

    @IsTest
    static void anUnknownSubscriptionIsLeftAlone() {
        Map<String, Object> item = new Map<String, Object>{ 'subscriptionId' => 'unknown', 'opportunityId' => 'not-an-id', 'status' => 'invited' };
        new CoreApiMock().reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ item }, 'c1', false)).install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Assert.areEqual('c1', Core_Sync_State__c.getOrgDefaults().Cursor__c);
        Assert.areEqual(0, CoreSyncJob.lastLinks.size());
    }

    @IsTest
    static void theLinksJobWritesBackAndSurvivesAFailure() {
        CoreApiMock mock = new CoreApiMock().reply('PUT', '/links', 200, '{}').reply('PUT', '/links', 500, '{"error":"x"}').install();
        List<CoreApi.Link> links = new List<CoreApi.Link>{ new CoreApi.Link('person', 'p', '003000000000001AAA') };
        Test.startTest();
        new CoreLinksJob(links).execute(null);
        new CoreLinksJob(links).execute(null);
        Test.stopTest();
        Assert.areEqual(2, mock.sent('PUT', '/links').size());
        Assert.isTrue(Core_Sync_State__c.getOrgDefaults().Last_Error__c.startsWith('links:'));
    }

    @IsTest
    static void moreThanAHundredLinksGoInSeveralCalls() {
        CoreApiMock mock = new CoreApiMock().reply('PUT', '/links', 200, '{}').install();
        List<CoreApi.Link> links = new List<CoreApi.Link>();
        for (Integer i = 0; i < 101; i++) {
            links.add(new CoreApi.Link('person', 'p' + i, '003000000000001AAA'));
        }
        Test.startTest();
        new CoreLinksJob(links).execute(null);
        Test.stopTest();
        List<HttpRequest> sent = mock.sent('PUT', '/links');
        Assert.areEqual(2, sent.size());
        Map<String, Object> first = (Map<String, Object>) JSON.deserializeUntyped(sent[0].getBody());
        Assert.areEqual(100, ((List<Object>) first.get('links')).size());
        Map<String, Object> second = (Map<String, Object>) JSON.deserializeUntyped(sent[1].getBody());
        Assert.areEqual(1, ((List<Object>) second.get('links')).size());
        Assert.isNull(Core_Sync_State__c.getOrgDefaults().Last_Error__c);
    }

    @IsTest
    static void aRefusedChunkDoesNotStopTheNext() {
        CoreApiMock mock = new CoreApiMock()
            .reply('PUT', '/links', 409, '{"error":"taken","fields":{"links.0":"held"}}')
            .reply('PUT', '/links', 409, '{"error":"taken","fields":{"links.0":"holds_another"}}')
            .install();
        List<CoreApi.Link> links = new List<CoreApi.Link>();
        for (Integer i = 0; i < 101; i++) {
            links.add(new CoreApi.Link('person', 'p' + i, '003000000000001AAA'));
        }
        Test.startTest();
        new CoreLinksJob(links).execute(null);
        Test.stopTest();
        Assert.areEqual(2, mock.sent('PUT', '/links').size());
        String error = Core_Sync_State__c.getOrgDefaults().Last_Error__c;
        Assert.isTrue(error.startsWith('links:'));
        // The first refusal is the one said.
        Assert.isTrue(error.contains('held'), error);
        Assert.isFalse(error.contains('holds_another'), error);
    }

    @IsTest
    static void syncNowQueuesThePull() {
        new CoreApiMock().reply('GET', '/changes', 200, CoreTestData.page(new List<Object>(), 'c1', false)).install();
        Test.startTest();
        Assert.isNotNull(CoreSyncController.syncNow());
        Test.stopTest();
        Assert.areEqual('c1', Core_Sync_State__c.getOrgDefaults().Cursor__c);
    }

    @IsTest
    static void aWriteTheOrgRefusesIsSaidAndTheCursorStays() {
        Opportunity opp = started();
        Map<String, Object> item = CoreTestData.change(opp, 'vehicle_selected', true);
        // A vehicle with no name: Salesforce refuses an account without one.
        ((Map<String, Object>) item.get('vehicle')).put('legalName', null);
        new CoreApiMock().reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ item }, 'c9', false)).install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Core_Sync_State__c state = Core_Sync_State__c.getOrgDefaults();
        Assert.isNull(state.Cursor__c, 'the refused changes are read again');
        Assert.isNotNull(state.Last_Error__c);
        Assert.isNotNull(state.Last_Run_At__c);
        Assert.areEqual(0, [SELECT COUNT() FROM Account WHERE Core_Id__c = 'aaaaaaaa-0000-4000-8000-000000000001']);
    }
}
