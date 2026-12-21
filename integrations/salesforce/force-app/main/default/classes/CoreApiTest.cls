@IsTest
private class CoreApiTest {
    @IsTest
    static void callsGoThroughTheNamedCredentialWithJson() {
        CoreApiMock mock = new CoreApiMock().reply('POST', '/subscriptions', 201, CoreTestData.started()).install();
        Test.startTest();
        CoreApi.StartResult r = CoreApi.startSubscription(new Map<String, Object>{ 'opportunityId' => '006000000000001AAA' });
        Test.stopTest();
        HttpRequest req = mock.requests[0];
        Assert.isTrue(req.getEndpoint().startsWith('callout:Onevest_Core/v1/machine/salesforce/'));
        Assert.areEqual('application/json', req.getHeader('Content-Type'));
        Assert.isNull(req.getHeader('Authorization'), 'the named credential adds the key, never the code');
        Assert.areEqual(CoreTestData.SUBSCRIPTION_ID, r.subscriptionId);
        Assert.isFalse(r.existing);
    }

    @IsTest
    static void a200IsTheSubscriptionAlreadyMade() {
        new CoreApiMock().reply('POST', '/subscriptions', 200, CoreTestData.started()).install();
        Test.startTest();
        Assert.isTrue(CoreApi.startSubscription(new Map<String, Object>()).existing);
        Test.stopTest();
    }

    @IsTest
    static void aRefusalCarriesItsStatusAndCode() {
        new CoreApiMock()
            .reply('POST', '/subscriptions', 422, '{"error":"invalid","fields":{"accountOwner":"unknown"}}')
            .install();
        Test.startTest();
        try {
            CoreApi.startSubscription(new Map<String, Object>());
            Assert.fail('a 422 throws');
        } catch (CoreApi.CoreApiException e) {
            Assert.areEqual(422, e.status);
            Assert.areEqual('invalid:accountOwner=unknown', e.code);
        }
        Test.stopTest();
    }

    @IsTest
    static void aBodyThatIsNotJsonGivesTheHttpStatus() {
        new CoreApiMock().reply('GET', '/changes', 502, '<html>bad gateway</html>').install();
        Test.startTest();
        try {
            CoreApi.changes(null);
            Assert.fail('a 502 throws');
        } catch (CoreApi.CoreApiException e) {
            Assert.areEqual('http_502', e.code);
        }
        Test.stopTest();
    }

    @IsTest
    static void changesCarryTheCursorEncoded() {
        CoreApiMock mock = new CoreApiMock().reply('GET', '/changes', 200, '{"nextCursor":"b"}').install();
        Test.startTest();
        CoreApi.ChangesPage page = CoreApi.changes('a b');
        Test.stopTest();
        Assert.isTrue(mock.requests[0].getEndpoint().endsWith('/changes?limit=50&cursor=a+b'));
        Assert.areEqual(0, page.items.size());
        Assert.isFalse(page.resyncRequested);
    }

    @IsTest
    static void linksAndOwnerArePut() {
        CoreApiMock mock = new CoreApiMock()
            .reply('PUT', '/links', 200, '{}')
            .reply('PUT', '/client-groups/' + CoreTestData.GROUP_CORE_ID + '/account-owner', 200, '{}')
            .install();
        Test.startTest();
        CoreApi.putLinks(new List<CoreApi.Link>{ new CoreApi.Link('person', 'x', '003000000000001AAA') });
        CoreApi.putAccountOwner(CoreTestData.GROUP_CORE_ID, new Map<String, Object>{ 'email' => 'a@b.test' });
        Test.stopTest();
        Map<String, Object> body = (Map<String, Object>) JSON.deserializeUntyped(mock.sent('PUT', '/links')[0].getBody());
        Assert.areEqual(1, ((List<Object>) body.get('links')).size());
        Assert.areEqual(1, mock.sent('PUT', '/client-groups/' + CoreTestData.GROUP_CORE_ID + '/account-owner').size());
    }
}
