/**
 * Keeps the platform's account owner of a client group current, when it changes here: the
 * card « Votre contact 1vest » (INV-70, BO-32) reads it. Salesforce is the source of the
 * account owner (foundations 13); the back office may correct it (BO-32).
 */
public with sharing class AccountOwnerJob implements Queueable, Database.AllowsCallouts {
    private final Set<Id> accountIds;

    public AccountOwnerJob(Set<Id> accountIds) {
        this.accountIds = accountIds;
    }

    /** From the trigger: the client groups the platform knows whose owner changed. */
    public static void onUpdate(List<Account> rows, Map<Id, Account> before) {
        Set<Id> changed = new Set<Id>();
        for (Account a : rows) {
            if (
                a.OwnerId != before.get(a.Id).OwnerId &&
                a.Core_Id__c != null &&
                a.Organisation_Kind__c == 'client_group'
            ) {
                changed.add(a.Id);
            }
        }
        if (!changed.isEmpty() && Limits.getQueueableJobs() < Limits.getLimitQueueableJobs()) {
            System.enqueueJob(new AccountOwnerJob(changed));
        }
    }

    public void execute(QueueableContext ctx) {
        List<String> failures = new List<String>();
        for (Account a : [
            SELECT Id, Core_Id__c, Owner.Id, Owner.Username, Owner.Email, Owner.FirstName, Owner.LastName, Owner.Title, Owner.Phone
            FROM Account
            WHERE Id IN :accountIds
        ]) {
            if (!CoreApi.isDemoSalesUser(a.Owner.Username)) {
                // Rule 9: a real person (the org's administrator) is never sent.
                failures.add(a.Core_Id__c + ' owner is not an invented sales user');
                continue;
            }
            User owner = new User(
                Id = a.Owner.Id,
                Email = a.Owner.Email,
                FirstName = a.Owner.FirstName,
                LastName = a.Owner.LastName,
                Title = a.Owner.Title,
                Phone = a.Owner.Phone
            );
            try {
                CoreApi.putAccountOwner(a.Core_Id__c, CoreApi.ownerOf(owner));
            } catch (Exception e) {
                failures.add(a.Core_Id__c + ' ' + e.getMessage());
            }
        }
        if (!failures.isEmpty()) {
            Core_Sync_State__c state = CoreSyncJob.state();
            state.Last_Error__c = ('owner: ' + String.join(failures, '; ')).left(255);
            upsert state;
        }
    }
}
