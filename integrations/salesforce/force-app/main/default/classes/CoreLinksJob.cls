/** Writes back to the platform the ids of the records the pull made (PUT /links, #451). */
// Without sharing: the pull writes the platform's records (foundations 13) for the whole org,
// whoever queued it (« Synchroniser » runs as the user who clicked); its cursor is org-wide.
public without sharing class CoreLinksJob implements Queueable, Database.AllowsCallouts {
    @TestVisible
    private static final Integer MAX_PER_CALL = 100;
    private final List<CoreApi.Link> links;

    public CoreLinksJob(List<CoreApi.Link> links) {
        this.links = links;
    }

    public void execute(QueueableContext ctx) {
        // A refused call is harmless: records are matched on Core_Id__c, and the platform
        // writes a call's links all or none. Each chunk is tried, so one refused link does not
        // stop the others; the first refusal is said in Last_Error__c.
        String error;
        // The platform takes at most 100 links a call (#451). The cases' links go in calls of
        // their own: a refused one never holds back a subscription's records.
        List<CoreApi.Link> records = new List<CoreApi.Link>();
        List<CoreApi.Link> cases = new List<CoreApi.Link>();
        for (CoreApi.Link l : links) {
            if (l.type == CoreCaseApplier.LINK_TYPE) {
                cases.add(l);
            } else {
                records.add(l);
            }
        }
        for (List<CoreApi.Link> kind : new List<List<CoreApi.Link>>{ records, cases }) {
            for (Integer i = 0; i < kind.size(); i += MAX_PER_CALL) {
                List<CoreApi.Link> chunk = new List<CoreApi.Link>();
                for (Integer j = i; j < Math.min(i + MAX_PER_CALL, kind.size()); j++) {
                    chunk.add(kind[j]);
                }
                try {
                    CoreApi.putLinks(chunk);
                } catch (Exception e) {
                    error = error == null ? e.getMessage() : error;
                }
            }
        }
        if (error != null) {
            Core_Sync_State__c state = CoreSyncJob.state();
            state.Last_Error__c = ('links: ' + error).left(255);
            upsert state;
        }
    }
}
