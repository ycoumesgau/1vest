@IsTest
private class CoreSyncSchedulerTest {
    @IsTest
    static void startSchedulesOneEntryAndStopRemovesIt() {
        Test.startTest();
        CoreSyncScheduler.start();
        CoreSyncScheduler.start(); // starting twice keeps one entry
        Assert.areEqual(1, [SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name LIKE '1vest core sync%']);
        CoreSyncScheduler.stop();
        Assert.areEqual(0, [SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name LIKE '1vest core sync%']);
        Test.stopTest();
    }

    @IsTest
    static void eachRunQueuesThePullAndSchedulesTheNext() {
        new CoreApiMock().reply('GET', '/changes', 200, CoreTestData.page(new List<Object>(), 'c1', false)).install();
        Test.startTest();
        new CoreSyncScheduler().execute(null);
        Assert.areEqual(1, [SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name LIKE '1vest core sync%']);
        Test.stopTest();
        Assert.areEqual('c1', Core_Sync_State__c.getOrgDefaults().Cursor__c);
    }
}
