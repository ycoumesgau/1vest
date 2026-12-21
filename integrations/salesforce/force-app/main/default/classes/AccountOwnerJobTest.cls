@IsTest
private class AccountOwnerJobTest {
    @IsTest
    static void aNewOwnerOfAKnownGroupGoesToThePlatform() {
        User first = CoreTestData.salesUser();
        User second = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(first.Id);
        g.Core_Id__c = CoreTestData.GROUP_CORE_ID;
        update g;
        String path = '/client-groups/' + CoreTestData.GROUP_CORE_ID + '/account-owner';
        CoreApiMock mock = new CoreApiMock().reply('PUT', path, 200, '{}').install();
        Test.startTest();
        g.OwnerId = second.Id;
        update g;
        Test.stopTest();
        List<HttpRequest> sent = mock.sent('PUT', path);
        Assert.areEqual(1, sent.size());
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(sent[0].getBody());
        Assert.areEqual(String.valueOf(second.Id), body.get('salesforceId'));
    }

    @IsTest
    static void aGroupThePlatformDoesNotKnowSendsNothing() {
        User first = CoreTestData.salesUser();
        User second = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(first.Id);
        CoreApiMock mock = new CoreApiMock().install();
        Test.startTest();
        g.OwnerId = second.Id;
        update g;
        Test.stopTest();
        Assert.areEqual(0, mock.requests.size());
    }

    @IsTest
    static void aRefusalIsKeptAsTheLastError() {
        User first = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(first.Id);
        g.Core_Id__c = CoreTestData.GROUP_CORE_ID;
        update g;
        new CoreApiMock()
            .reply('PUT', '/client-groups/' + CoreTestData.GROUP_CORE_ID + '/account-owner', 422, '{"error":"invalid","fields":{"accountOwner":"unknown"}}')
            .install();
        Test.startTest();
        new AccountOwnerJob(new Set<Id>{ g.Id }).execute(null);
        Test.stopTest();
        Assert.isTrue(Core_Sync_State__c.getOrgDefaults().Last_Error__c.startsWith('owner:'));
    }

    @IsTest
    static void aRealOwnerIsNeverSent() {
        // Rule 9: the org's administrator (the running user) as owner sends nothing.
        User first = CoreTestData.salesUser();
        Account g = CoreTestData.clientGroup(first.Id);
        g.Core_Id__c = CoreTestData.GROUP_CORE_ID;
        update g;
        CoreApiMock mock = new CoreApiMock().install();
        Test.startTest();
        g.OwnerId = UserInfo.getUserId();
        update g;
        Test.stopTest();
        Assert.areEqual(0, mock.requests.size());
        Assert.isTrue(Core_Sync_State__c.getOrgDefaults().Last_Error__c.contains('not an invented sales user'));
    }
}
