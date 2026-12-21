/** The contact requests of the platform (INV-105) as cases, made once and written back. */
@IsTest
private class CoreCaseApplierTest {
    static final String PERSON_ID = 'aaaaaaaa-1111-4222-8333-444444444444';
    static final String REQUEST_ID = 'bbbbbbbb-1111-4222-8333-444444444444';

    static void turnOn() {
        Core_Sync_State__c state = CoreSyncJob.state();
        state.Read_Contact_Requests__c = true;
        upsert state;
    }

    static CoreApi.ContactRequest typed(Map<String, Object> raw) {
        return (CoreApi.ContactRequest) JSON.deserialize(JSON.serialize(raw), CoreApi.ContactRequest.class);
    }

    static Map<String, Object> request(String id, String personId, String groupId, String documentName) {
        return new Map<String, Object>{
            'id' => id,
            'reference' => 'DEM-2026-00017',
            'subject' => 'documents',
            'subjectLabel' => 'Une question sur mes documents',
            'message' => 'Où trouver l’attestation ?',
            'documentName' => documentName,
            'createdAt' => '2026-12-06T20:00:00.000Z',
            'personId' => personId,
            'clientGroupId' => groupId,
            'holderOrganisationId' => null
        };
    }

    static Map<String, Object> page(List<Object> items) {
        return new Map<String, Object>{ 'items' => items };
    }

    @IsTest
    static void aRequestOfAnLpBecomesACaseOfItsGroupAndComesBack() {
        Opportunity opp = CoreTestData.ready();
        Account grp = [SELECT Id, OwnerId FROM Account WHERE Id = :opp.AccountId];
        grp.Core_Id__c = CoreTestData.GROUP_CORE_ID;
        update grp;
        Contact lp = [SELECT Id FROM Contact WHERE AccountId = :grp.Id LIMIT 1];
        lp.Core_Id__c = PERSON_ID;
        update lp;
        turnOn();
        new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>(), 'c1', false))
            .reply('GET', '/contact-requests', 200, page(new List<Object>{ request(REQUEST_ID, PERSON_ID, CoreTestData.GROUP_CORE_ID, 'releve.pdf') }))
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Case c = [SELECT Id, Origin, Subject, Description, ContactId, AccountId, OwnerId, Core_Id__c FROM Case];
        Assert.areEqual('Web', c.Origin);
        Assert.areEqual('DEM-2026-00017 · Une question sur mes documents', c.Subject);
        Assert.isTrue(c.Description.startsWith('Où trouver'), c.Description);
        // That there is an attachment, never its name: a name typed by a person stays home.
        Assert.isTrue(c.Description.endsWith(System.Label.Onevest_Case_Attachment), c.Description);
        Assert.isFalse(c.Description.contains('releve'), c.Description);
        Assert.areEqual(lp.Id, c.ContactId);
        Assert.areEqual(grp.Id, c.AccountId);
        Assert.areEqual(grp.OwnerId, c.OwnerId);
        Assert.areEqual(1, CoreSyncJob.lastLinks.size());
        CoreApi.Link link = CoreSyncJob.lastLinks[0];
        Assert.areEqual('contact_request', link.type);
        Assert.areEqual(REQUEST_ID, link.coreId);
        Assert.areEqual(c.Id, link.salesforceId);
        Core_Sync_State__c state = Core_Sync_State__c.getOrgDefaults();
        Assert.areEqual('c1', state.Cursor__c);
        Assert.isNull(state.Last_Error__c);
    }

    @IsTest
    static void aReplayedRequestMakesNoSecondCase() {
        CoreApi.ContactRequest r = (CoreApi.ContactRequest) JSON.deserialize(
            JSON.serialize(request(REQUEST_ID, null, null, null)),
            CoreApi.ContactRequest.class
        );
        Test.startTest();
        List<CoreApi.Link> first = new CoreCaseApplier().apply(new List<CoreApi.ContactRequest>{ r });
        List<CoreApi.Link> again = new CoreCaseApplier().apply(new List<CoreApi.ContactRequest>{ r });
        Test.stopTest();
        Assert.areEqual(1, [SELECT COUNT() FROM Case]);
        Assert.areEqual(first[0].salesforceId, again[0].salesforceId);
    }

    @IsTest
    static void aRetailRequestCarriesOnlyItsText() {
        // A retail investor is not in Salesforce (foundations 13): no contact, no account, and
        // no attachment line when there is no attachment.
        CoreApi.ContactRequest r = (CoreApi.ContactRequest) JSON.deserialize(
            JSON.serialize(request(REQUEST_ID, PERSON_ID, null, null)),
            CoreApi.ContactRequest.class
        );
        Test.startTest();
        new CoreCaseApplier().apply(new List<CoreApi.ContactRequest>{ r });
        Test.stopTest();
        Case c = [SELECT ContactId, AccountId, Description FROM Case];
        Assert.isNull(c.ContactId);
        Assert.isNull(c.AccountId);
        Assert.areEqual('Où trouver l’attestation ?', c.Description);
    }

    @IsTest
    static void offTheRequestsAreNotRead() {
        CoreApiMock mock = new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>(), 'c1', false))
            .reply('GET', '/contact-requests', 200, page(new List<Object>{ request(REQUEST_ID, null, null, null) }))
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Assert.areEqual(0, mock.sent('GET', '/contact-requests').size());
        Assert.areEqual(0, [SELECT COUNT() FROM Case]);
    }

    @IsTest
    static void aRequestOnBehalfOfAnEntityGoesToItsAccount() {
        User owner = CoreTestData.salesUser();
        Account entity = new Account(Name = 'Holding Montclar', Organisation_Kind__c = 'legal_entity', OwnerId = owner.Id, Core_Id__c = 'cccccccc-1111-4222-8333-444444444444');
        insert entity;
        Map<String, Object> raw = request(REQUEST_ID, null, null, null);
        raw.put('holderOrganisationId', entity.Core_Id__c);
        Test.startTest();
        new CoreCaseApplier().apply(new List<CoreApi.ContactRequest>{ typed(raw) });
        Test.stopTest();
        Case c = [SELECT AccountId, OwnerId FROM Case];
        Assert.areEqual(entity.Id, c.AccountId);
        Assert.areEqual(owner.Id, c.OwnerId);
    }

    @IsTest
    static void aRefusedCaseHoldsBackNeitherTheOthersNorTheSubscription() {
        Opportunity opp = CoreTestData.ready();
        opp.Core_Subscription_Id__c = CoreTestData.SUBSCRIPTION_ID;
        update opp;
        turnOn();
        // An id longer than Core_Id__c's 36 characters: the org refuses that case alone.
        String tooLong = REQUEST_ID + '-too-long';
        new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>{ CoreTestData.change(opp, 'kyb_in_progress', false) }, 'c1', false))
            .reply('GET', '/contact-requests', 200, page(new List<Object>{ request(tooLong, null, null, null), request(REQUEST_ID, null, null, null) }))
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Assert.areEqual(1, [SELECT COUNT() FROM Case WHERE Core_Id__c = :REQUEST_ID]);
        Assert.areEqual('KYB in progress', [SELECT StageName FROM Opportunity WHERE Id = :opp.Id].StageName);
        Core_Sync_State__c state = Core_Sync_State__c.getOrgDefaults();
        Assert.areEqual('c1', state.Cursor__c);
        Assert.isTrue(state.Last_Error__c.startsWith('requests: ' + tooLong), state.Last_Error__c);
        Boolean linked = false;
        for (CoreApi.Link l : CoreSyncJob.lastLinks) {
            linked = linked || (l.type == 'contact_request' && l.coreId == REQUEST_ID);
            Assert.areNotEqual(tooLong, l.coreId);
        }
        Assert.isTrue(linked);
    }

    @IsTest
    static void aRefusedCaseLinkLeavesTheRecordsLinksWritten() {
        CoreApiMock mock = new CoreApiMock()
            .reply('PUT', '/links', 200, '{}')
            .reply('PUT', '/links', 400, '{"error":"invalid","fields":{"links.0.type":"invalid"}}')
            .install();
        List<CoreApi.Link> links = new List<CoreApi.Link>{
            new CoreApi.Link('contact_request', REQUEST_ID, '500000000000001AAA'),
            new CoreApi.Link('person', PERSON_ID, '003000000000001AAA')
        };
        Test.startTest();
        new CoreLinksJob(links).execute(null);
        Test.stopTest();
        List<HttpRequest> sent = mock.sent('PUT', '/links');
        Assert.areEqual(2, sent.size());
        Assert.isTrue(sent[0].getBody().contains('"person"'), sent[0].getBody());
        Assert.isFalse(sent[0].getBody().contains('contact_request'), sent[0].getBody());
        Assert.isTrue(sent[1].getBody().contains('contact_request'), sent[1].getBody());
        Assert.isTrue(Core_Sync_State__c.getOrgDefaults().Last_Error__c.startsWith('links:'));
    }

    @IsTest
    static void aRefusedReadOfTheRequestsIsSaidAndHoldsNoCursor() {
        turnOn();
        new CoreApiMock()
            .reply('GET', '/changes', 200, CoreTestData.page(new List<Object>(), 'c1', false))
            .reply('GET', '/contact-requests', 503, '{"error":"unavailable"}')
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        Core_Sync_State__c state = Core_Sync_State__c.getOrgDefaults();
        Assert.areEqual('c1', state.Cursor__c);
        Assert.isTrue(state.Last_Error__c.startsWith('requests:'), state.Last_Error__c);
    }

    @IsTest
    static void aGroupComesBeforeTheEntityItActsFor() {
        User owner = CoreTestData.salesUser();
        Account grp = new Account(Name = 'Famille Montclar', Organisation_Kind__c = 'client_group', OwnerId = owner.Id, Core_Id__c = 'dddddddd-1111-4222-8333-444444444444');
        Account entity = new Account(Name = 'Holding Montclar', Organisation_Kind__c = 'legal_entity', Core_Id__c = 'cccccccc-1111-4222-8333-444444444444');
        insert new List<Account>{ grp, entity };
        Map<String, Object> raw = request(REQUEST_ID, null, grp.Core_Id__c, null);
        raw.put('holderOrganisationId', entity.Core_Id__c);
        Test.startTest();
        new CoreCaseApplier().apply(new List<CoreApi.ContactRequest>{ typed(raw) });
        Test.stopTest();
        Case c = [SELECT AccountId, OwnerId FROM Case];
        Assert.areEqual(grp.Id, c.AccountId);
        Assert.areEqual(owner.Id, c.OwnerId);
    }

    @IsTest
    static void aRequestWithoutItsLabelOrReferenceKeepsItsSubject() {
        Map<String, Object> raw = request(REQUEST_ID, null, null, null);
        raw.put('subjectLabel', null);
        raw.put('reference', null);
        Test.startTest();
        new CoreCaseApplier().apply(new List<CoreApi.ContactRequest>{ typed(raw) });
        Test.stopTest();
        Assert.areEqual('documents', [SELECT Subject FROM Case].Subject);
    }

    @IsTest
    static void aRequestWithoutItsIdIsSaid() {
        CoreCaseApplier applier = new CoreCaseApplier();
        Test.startTest();
        List<CoreApi.Link> links = applier.apply(new List<CoreApi.ContactRequest>{ typed(request(null, null, null, null)), typed(request(REQUEST_ID, null, null, null)) });
        Test.stopTest();
        Assert.areEqual(1, [SELECT COUNT() FROM Case]);
        Assert.areEqual(1, links.size());
        Assert.areEqual('a request without its id', applier.firstError);
    }

    @IsTest
    static void aCaseIsFoundAgainWhateverTheCaseOfItsId() {
        Test.startTest();
        List<CoreApi.Link> first = new CoreCaseApplier().apply(new List<CoreApi.ContactRequest>{ typed(request(REQUEST_ID, null, null, null)) });
        CoreCaseApplier again = new CoreCaseApplier();
        List<CoreApi.Link> second = again.apply(new List<CoreApi.ContactRequest>{ typed(request(REQUEST_ID.toUpperCase(), null, null, null)) });
        Test.stopTest();
        Assert.areEqual(1, [SELECT COUNT() FROM Case]);
        Assert.isNull(again.firstError);
        Assert.areEqual(first[0].salesforceId, second[0].salesforceId);
    }

    @IsTest
    static void bothFailuresAreSaid() {
        turnOn();
        new CoreApiMock()
            .reply('GET', '/changes', 503, '{"error":"unavailable"}')
            .reply('GET', '/contact-requests', 503, '{"error":"unavailable"}')
            .install();
        Test.startTest();
        CoreSyncJob.run();
        Test.stopTest();
        String said = Core_Sync_State__c.getOrgDefaults().Last_Error__c;
        Assert.isFalse(said.startsWith('requests:'), said);
        Assert.isTrue(said.contains(' | requests: '), said);
    }
}
