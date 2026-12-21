/** The quick action « Lancer la souscription » (LWC startSubscription). */
public with sharing class StartSubscriptionController {
    @AuraEnabled
    public static StartSubscriptionService.Result start(Id recordId) {
        return StartSubscriptionService.start(recordId);
    }
}
