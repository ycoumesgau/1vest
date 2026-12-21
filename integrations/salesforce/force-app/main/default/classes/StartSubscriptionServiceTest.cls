@IsTest
private class StartSubscriptionServiceTest {
    @IsTest
    static void anOpportunityStartsTheSubscriptionAndTakesItsStage() {
        Opportunity opp = CoreTestData.ready();
        CoreApiMock mock = new CoreApiMock().reply('POST', '/subscriptions', 201, CoreTestData.started()).install();
        Test.startTest();
        StartSubscriptionService.Result r = CoreTestData.startAs(opp.Id);
        Test.stopTest();

        Assert.isTrue(r.ok);
        Assert.areEqual('Onevest_Start_Done', r.label);
        Assert.areEqual('SOUS-11111111', r.reference);
        Assert.isNotNull(r.message);
        Opportunity after = [SELECT StageName, Core_Subscription_Id__c, Core_Status__c, Account.Core_Id__c FROM Opportunity WHERE Id = :opp.Id];
        Assert.areEqual(CoreTestData.SUBSCRIPTION_ID, after.Core_Subscription_Id__c);
        Assert.areEqual('Invitation sent', after.StageName);
        Assert.areEqual(CoreTestData.GROUP_CORE_ID, after.Account.Core_Id__c);

        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(mock.requests[0].getBody());
        Assert.areEqual(String.valueOf(opp.Id), body.get('opportunityId'));
        Assert.areEqual(500000000, ((Long) body.get('amount')));
        Assert.areEqual('EUR', body.get('currency'), 'the funds\' currency, not the org\'s');
        Assert.areEqual(CoreTestData.shareClass(), body.get('shareClassId'));
        Assert.areEqual('Paul Estève', body.get('inviteName'), 'the contact name when none is typed');
        Map<String, Object> owner = (Map<String, Object>) body.get('accountOwner');
        Assert.areEqual('demo+bo-sales@example.test', owner.get('email'));
        Assert.areEqual('Relations investisseurs', owner.get('title'));
        Map<String, Object> contact = (Map<String, Object>) body.get('contact');
        Assert.areEqual('demo+lp@example.test', contact.get('email'));
        Assert.areEqual('Directeur administratif et financier', contact.get('title'));
    }

    @IsTest
    static void aTypedNameIsTheNamePrefilled() {
        Opportunity opp = CoreTestData.ready();
        opp.Invite_Name__c = 'P. Estève';
        update opp;
        CoreApiMock mock = new CoreApiMock().reply('POST', '/subscriptions', 201, CoreTestData.started()).install();
        Test.startTest();
        CoreTestData.startAs(opp.Id);
        Test.stopTest();
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(mock.requests[0].getBody());
        Assert.areEqual('P. Estève', body.get('inviteName'));
    }

    @IsTest
    static void aSecondClickNeverMakesASecondSubscription() {
        // The state after a first click; each click is its own transaction in the org.
        Opportunity opp = CoreTestData.ready();
        opp.Core_Subscription_Id__c = CoreTestData.SUBSCRIPTION_ID;
        opp.StageName = 'Invitation sent';
        update opp;
        CoreApiMock mock = new CoreApiMock().reply('POST', '/subscriptions', 200, CoreTestData.started()).install();
        Test.startTest();
        StartSubscriptionService.Result second = CoreTestData.startAs(opp.Id);
        Test.stopTest();
        Assert.isTrue(second.ok);
        Assert.areEqual('Onevest_Start_Already', second.label);
        // The call carries the opportunity id, on which the platform is idempotent (#390).
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(mock.requests[0].getBody());
        Assert.areEqual(String.valueOf(opp.Id), body.get('opportunityId'));
        Assert.areEqual(1, [SELECT COUNT() FROM Opportunity WHERE Core_Subscription_Id__c = :CoreTestData.SUBSCRIPTION_ID]);
        Assert.areEqual('Invitation sent', [SELECT StageName FROM Opportunity WHERE Id = :opp.Id].StageName);
    }

    @IsTest
    static void anIncompleteOpportunityIsNotSent() {
        Opportunity opp = CoreTestData.ready();
        CoreApiMock mock = new CoreApiMock().install();
        Test.startTest();
        opp.Amount = null;
        update opp;
        Assert.areEqual('Onevest_Start_No_Amount', CoreTestData.startAs(opp.Id).label);
        opp.Amount = 1000;
        opp.Share_Class__c = null;
        update opp;
        Assert.areEqual('Onevest_Start_No_Share_Class', CoreTestData.startAs(opp.Id).label);
        opp.Share_Class__c = CoreTestData.shareClass();
        opp.Invitee__c = null;
        update opp;
        Assert.areEqual('Onevest_Start_No_Invitee', CoreTestData.startAs(opp.Id).label);
        Contact untitled = new Contact(FirstName = 'Iris', LastName = 'Vaneau', Email = 'demo+untitled@example.test', AccountId = opp.AccountId);
        insert untitled;
        opp.Invitee__c = untitled.Id;
        update opp;
        Assert.areEqual('Onevest_Start_No_Invitee_Title', CoreTestData.startAs(opp.Id).label);
        untitled.Title = 'D'.repeat(121);
        update untitled;
        Assert.areEqual('Onevest_Start_No_Invitee_Title', CoreTestData.startAs(opp.Id).label);
        Test.stopTest();
        Assert.areEqual(0, mock.requests.size());
    }

    @IsTest
    static void onlyAnOpportunityOfAClientGroupStarts() {
        Opportunity opp = CoreTestData.ready();
        Account entity = new Account(Name = 'Entité', Organisation_Kind__c = 'legal_entity');
        insert entity;
        Test.startTest();
        opp.AccountId = entity.Id;
        update opp;
        Assert.areEqual('Onevest_Start_Not_Client_Group', CoreTestData.startAs(opp.Id).label);
        opp.AccountId = null;
        update opp;
        Assert.areEqual('Onevest_Start_No_Account', CoreTestData.startAs(opp.Id).label);
        Test.stopTest();
    }

    @IsTest
    static void aRefusalIsSaidAndKeptOnTheOpportunity() {
        Opportunity opp = CoreTestData.ready();
        new CoreApiMock()
            .reply('POST', '/subscriptions', 422, '{"error":"invalid","fields":{"accountOwner":"unknown"}}')
            .install();
        Test.startTest();
        StartSubscriptionService.Result r = CoreTestData.startAs(opp.Id);
        Test.stopTest();
        Assert.isFalse(r.ok);
        Assert.areEqual('Onevest_Start_Owner_Unknown', r.label);
        Opportunity after = [SELECT Core_Error__c, Core_Subscription_Id__c FROM Opportunity WHERE Id = :opp.Id];
        Assert.areEqual('invalid:accountOwner=unknown', after.Core_Error__c);
        Assert.isNull(after.Core_Subscription_Id__c);
    }

    @IsTest
    static void eachRefusalHasItsLabel() {
        Assert.areEqual('Onevest_Start_Not_Allowed', StartSubscriptionService.labelFor(new CoreApi.CoreApiException(401, 'unauthorized')));
        Assert.areEqual('Onevest_Start_Refused', StartSubscriptionService.labelFor(new CoreApi.CoreApiException(422, 'invalid:shareClassId=not_open')));
        Assert.areEqual('Onevest_Start_Refused', StartSubscriptionService.labelFor(new CoreApi.CoreApiException(409, 'taken:clientGroup.salesforceId=held')));
        Assert.areEqual('Onevest_Start_Cap', StartSubscriptionService.labelFor(new CoreApi.CoreApiException(429, 'daily_cap')));
        Assert.areEqual('Onevest_Start_Unreachable', StartSubscriptionService.labelFor(new CoreApi.CoreApiException(503, 'http_503')));
    }

    @IsTest
    static void anUnreachablePlatformIsSaid() {
        Opportunity opp = CoreTestData.ready();
        Test.setMock(HttpCalloutMock.class, new Unreachable());
        Test.startTest();
        StartSubscriptionService.Result r = CoreTestData.startAs(opp.Id);
        Test.stopTest();
        Assert.areEqual('Onevest_Start_Unreachable', r.label);
    }

    @IsTest
    static void aUserWhoCannotEditTheOpportunityCannotStartIt() {
        Opportunity opp = CoreTestData.ready();
        Profile readOnly = [SELECT Id FROM Profile WHERE Name IN ('Read Only', 'Lecture seule') LIMIT 1];
        User reader = new User(
            FirstName = 'Lecteur',
            LastName = 'Test',
            Email = 'demo+reader@example.test',
            Username = 'reader.' + Crypto.getRandomInteger() + '@1vest-test.invalid',
            Alias = 'readtest',
            ProfileId = readOnly.Id,
            TimeZoneSidKey = 'Europe/Paris',
            LocaleSidKey = 'fr_FR',
            LanguageLocaleKey = 'fr',
            EmailEncodingKey = 'UTF-8'
        );
        insert reader;
        CoreApiMock mock = new CoreApiMock().install();
        Test.startTest();
        System.runAs(reader) {
            Assert.areEqual('Onevest_Start_No_Access', StartSubscriptionService.start(opp.Id).label);
        }
        Test.stopTest();
        Assert.areEqual(0, mock.requests.size());
    }

    @IsTest
    static void aFunctionOfAHundredAndTwentyCharactersIsSent() {
        // The platform takes a function of at most 120 characters once trimmed (#451).
        Opportunity opp = CoreTestData.ready();
        Opportunity full = [
            SELECT Id, Amount, Share_Class__c, RecordType.DeveloperName, AccountId, Account.Organisation_Kind__c,
                Account.Owner.Username, Invitee__c, Invitee__r.AccountId, Invitee__r.Email, Invitee__r.Title
            FROM Opportunity
            WHERE Id = :opp.Id
        ];
        full.Invitee__r.Title = 'D'.repeat(120);
        Assert.isNull(StartSubscriptionService.missing(full));
        full.Invitee__r.Title = 'D'.repeat(118) + '      ';
        Assert.isNull(StartSubscriptionService.missing(full));
        full.Invitee__r.Title = 'D'.repeat(121);
        Assert.areEqual('Onevest_Start_No_Invitee_Title', StartSubscriptionService.missing(full));
    }

    @IsTest
    static void anotherRecordTypeDoesNotStart() {
        // The org's profiles show only « Souscription institutionnelle »: another record type is
        // read in memory, as the start reads it.
        Opportunity opp = CoreTestData.ready();
        Opportunity other = [SELECT Id, AccountId, Account.Organisation_Kind__c FROM Opportunity WHERE Id = :opp.Id];
        other.RecordType = new RecordType(DeveloperName = 'Other');
        Assert.areEqual('Onevest_Start_Not_Institutional', StartSubscriptionService.missing(other));
    }

    @IsTest
    static void aContactOfAnotherGroupIsNotInvited() {
        Opportunity opp = CoreTestData.ready();
        Account other = new Account(Name = 'Groupe Autre', Organisation_Kind__c = 'client_group');
        insert other;
        Contact elsewhere = new Contact(FirstName = 'Iris', LastName = 'Vaneau', Title = 'Directrice financière', Email = 'demo+other@example.test', AccountId = other.Id);
        insert elsewhere;
        opp.Invitee__c = elsewhere.Id;
        update opp;
        CoreApiMock mock = new CoreApiMock().install();
        Test.startTest();
        Assert.areEqual('Onevest_Start_Invitee_Elsewhere', CoreTestData.startAs(opp.Id).label);
        Test.stopTest();
        Assert.areEqual(0, mock.requests.size());
    }

    @IsTest
    static void aRealOwnerIsNeverSent() {
        // Rule 9: a group owned by the org's administrator (here, the running user) sends nothing.
        Opportunity opp = CoreTestData.ready();
        update new Account(Id = opp.AccountId, OwnerId = UserInfo.getUserId());
        CoreApiMock mock = new CoreApiMock().install();
        Test.startTest();
        Assert.areEqual('Onevest_Start_Owner_Unknown', CoreTestData.startAs(opp.Id).label);
        Test.stopTest();
        Assert.areEqual(0, mock.requests.size());
    }

    @IsTest
    static void aStartedSubscriptionKeepsItsClientGroup() {
        Opportunity opp = CoreTestData.ready();
        opp.Core_Subscription_Id__c = CoreTestData.SUBSCRIPTION_ID;
        update opp;
        Account other = new Account(Name = 'Groupe Autre', Organisation_Kind__c = 'client_group');
        insert other;
        opp.AccountId = other.Id;
        Boolean refused = false;
        try {
            update opp;
        } catch (DmlException e) {
            refused = e.getDmlType(0) == StatusCode.FIELD_CUSTOM_VALIDATION_EXCEPTION;
        }
        Assert.isTrue(refused);
    }

    private class Unreachable implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest req) {
            throw new CalloutException('Read timed out');
        }
    }

    @IsTest
    static void anOpportunityAnLpStartedIsNeverStartedAgain() {
        Opportunity opp = CoreTestData.ready();
        opp.Started_By_Lp__c = true;
        opp.Core_Subscription_Id__c = CoreTestData.SUBSCRIPTION_ID;
        update opp;
        CoreApiMock mock = new CoreApiMock().reply('POST', '/subscriptions', 201, CoreTestData.started()).install();
        Test.startTest();
        StartSubscriptionService.Result r = CoreTestData.startAs(opp.Id);
        Test.stopTest();
        Assert.isFalse(r.ok);
        Assert.areEqual('Onevest_Start_By_Lp', r.label);
        Assert.areEqual(0, mock.sent('POST', '/subscriptions').size());
    }
}
