/**
 * The pull: reads what changed in the platform since the stored cursor and brings each
 * institutional subscription's opportunity up to date (foundations 7.2 and 13): its stage,
 * the vehicle as a child account of the group, the signatories and beneficial owners as its
 * contacts. Each change is the whole state of a subscription and records are upserted on
 * Core_Id__c, so replaying a page is harmless.
 *
 * Apex allows no callout after a write in the same transaction: the pages are read first,
 * written next, and the ids of the records made are written back by CoreLinksJob.
 */
// Without sharing: the pull writes the platform's records (foundations 13) for the whole org,
// whoever queued it (« Synchroniser » runs as the user who clicked); its cursor is org-wide.
public without sharing class CoreSyncJob implements Queueable, Database.AllowsCallouts {
    /** Pages read per run: 5 × 50 changes, far under the 100 callouts of a transaction. */
    public static final Integer MAX_PAGES = 5;

    public void execute(QueueableContext ctx) {
        run();
    }

    public static void run() {
        Core_Sync_State__c state = state();
        String cursor = state.Cursor__c;
        Datetime startedAt = Datetime.now();
        List<CoreApi.Change> changes = new List<CoreApi.Change>();
        String error;
        Boolean reset = false;
        try {
            for (Integer i = 0; i < MAX_PAGES; i++) {
                CoreApi.ChangesPage page = CoreApi.changes(cursor);
                if (page.resyncRequested && String.isNotBlank(cursor)) {
                    // « Resynchroniser » (BO-93): read everything again, from the start.
                    cursor = null;
                    reset = true;
                    changes.clear();
                    continue;
                }
                changes.addAll(page.items);
                Boolean moved = page.nextCursor != null && page.nextCursor != cursor;
                cursor = page.nextCursor == null ? cursor : page.nextCursor;
                if (!moved || page.items.size() < CoreApi.PAGE_SIZE) {
                    break;
                }
            }
        } catch (Exception e) {
            error = e.getMessage();
        }
        // The contact requests (INV-105), once turned on, read before any write: Apex refuses a
        // callout after one. Their failure is said, but holds no cursor: the list is what is not
        // yet linked, read again by the next run.
        List<CoreApi.ContactRequest> requests = new List<CoreApi.ContactRequest>();
        String requestsError;
        if (state.Read_Contact_Requests__c == true) {
            try {
                requests = CoreApi.contactRequests();
            } catch (Exception e) {
                requestsError = 'requests: ' + e.getMessage();
            }
        }
        List<CoreApi.Link> links = new List<CoreApi.Link>();
        if (!changes.isEmpty()) {
            // A write the org refuses (a validation rule, a required field left empty)
            // undoes the whole batch and is said in Last_Error__c; the cursor stays.
            Savepoint beforeApply = Database.setSavepoint();
            try {
                CoreSyncApplier applier = new CoreSyncApplier();
                links = applier.apply(changes);
                // Said, but holding no cursor: only that subscription waits for its next change.
                if (applier.lpError != null) {
                    requestsError = requestsError == null ? applier.lpError : requestsError + ' | ' + applier.lpError;
                }
            } catch (Exception e) {
                Database.rollback(beforeApply);
                links = new List<CoreApi.Link>();
                error = error == null ? e.getMessage() : error;
            }
        }
        if (!requests.isEmpty()) {
            // Each case is saved on its own: one the org refuses never holds back the others.
            CoreCaseApplier cases = new CoreCaseApplier();
            try {
                links.addAll(cases.apply(requests));
            } catch (Exception e) {
                requestsError = 'requests: ' + e.getMessage();
            }
            if (requestsError == null && cases.firstError != null) {
                requestsError = 'requests: ' + cases.firstError;
            }
        }
        state.Last_Run_At__c = startedAt;
        if (error == null) {
            state.Cursor__c = cursor;
            state.Last_Success_At__c = startedAt;
            state.Last_Error__c = requestsError == null ? null : requestsError.left(255);
        } else {
            // What was read before the failure is applied, but the cursor stays where it was:
            // the next run reads those changes again, harmlessly.
            state.Last_Error__c = (requestsError == null ? error : error + ' | ' + requestsError).left(255);
            if (reset) {
                // The platform serves a resync once: a read failing after it starts the next
                // run from the start, so the request is not lost.
                state.Cursor__c = null;
            }
        }
        upsert state;
        lastLinks = links;
        if (!links.isEmpty() && !Test.isRunningTest()) {
            System.enqueueJob(new CoreLinksJob(links));
        }
    }

    /** The links of the last run, for the tests: a test cannot chain a second job. */
    @TestVisible
    private static List<CoreApi.Link> lastLinks = new List<CoreApi.Link>();

    public static Core_Sync_State__c state() {
        Core_Sync_State__c state = Core_Sync_State__c.getOrgDefaults();
        if (state == null) {
            state = new Core_Sync_State__c(SetupOwnerId = UserInfo.getOrganizationId());
        }
        return state;
    }
}
