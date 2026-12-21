/** The quick action « Synchroniser » on an opportunity: the pull, now. */
public with sharing class CoreSyncController {
    @AuraEnabled
    public static String syncNow() {
        System.enqueueJob(new CoreSyncJob());
        return System.Label.get('', 'Onevest_Sync_Queued');
    }
}
