/**
 * « Lancer la souscription »: an opportunity of the record type « Souscription institutionnelle »
 * starts the institutional subscription in the platform (scenario S-C, issue #376). The
 * platform is idempotent on the opportunity id, so a second click answers the subscription
 * already made and never makes a second one.
 */
public with sharing class StartSubscriptionService {
    public static final String RECORD_TYPE = 'Institutional_Subscription';
    @TestVisible
    private static final Integer TITLE_MAX = 120;

    /** What the quick action shows: a label name (a key, never a sentence in code), and the reference. */
    public class Result {
        @AuraEnabled public Boolean ok;
        @AuraEnabled public String label;
        @AuraEnabled public String reference;
        @AuraEnabled public String detail;
        /** The label's text in the user's language. */
        @AuraEnabled public String message;
        Result(Boolean ok, String label) {
            this.ok = ok;
            this.label = label;
            this.message = System.Label.get('', label);
        }
    }

    public static Result start(Id opportunityId) {
        // The user starts it only on an opportunity they may edit; the connector's own fields,
        // read only for users, are then written in system mode.
        UserRecordAccess access = [
            SELECT RecordId, HasEditAccess
            FROM UserRecordAccess
            WHERE UserId = :UserInfo.getUserId() AND RecordId = :opportunityId
        ];
        if (!access.HasEditAccess) {
            return new Result(false, 'Onevest_Start_No_Access');
        }
        Opportunity opp = load(opportunityId);
        // The LP started it from the portal (#573): the platform holds it already, and its id
        // may not be written back yet, so a start would open a second subscription.
        if (opp.Started_By_Lp__c == true) {
            return new Result(false, 'Onevest_Start_By_Lp');
        }
        String missing = missing(opp);
        if (missing != null) {
            return new Result(false, missing);
        }
        Map<String, Object> body = payload(opp);
        CoreApi.StartResult started;
        try {
            started = CoreApi.startSubscription(body);
        } catch (CoreApi.CoreApiException e) {
            opp.Core_Error__c = e.code == null ? null : e.code.left(255);
            update opp;
            Result failed = new Result(false, labelFor(e));
            failed.detail = e.code;
            return failed;
        } catch (CalloutException e) {
            Result failed = new Result(false, 'Onevest_Start_Unreachable');
            failed.detail = e.getMessage();
            return failed;
        }
        apply(opp, started);
        Result done = new Result(true, started.existing ? 'Onevest_Start_Already' : 'Onevest_Start_Done');
        done.reference = started.reference;
        return done;
    }

    private static Opportunity load(Id opportunityId) {
        return [
            SELECT Id, Name, Amount, StageName, Share_Class__c, Invite_Name__c, Core_Subscription_Id__c, Started_By_Lp__c,
                RecordType.DeveloperName, AccountId, Account.Name, Account.Core_Id__c,
                Account.Organisation_Kind__c, Account.OwnerId, Account.Owner.Username, Invitee__c, Invitee__r.AccountId, Invitee__r.FirstName,
                Invitee__r.LastName, Invitee__r.Email, Invitee__r.Title, Invitee__r.Name
            FROM Opportunity
            WHERE Id = :opportunityId
            WITH USER_MODE
        ];
    }

    /** The first thing the opportunity lacks, as the label that says it; null when complete. */
    @TestVisible
    private static String missing(Opportunity opp) {
        if (opp.RecordType?.DeveloperName != RECORD_TYPE) {
            return 'Onevest_Start_Not_Institutional';
        }
        if (opp.AccountId == null) {
            return 'Onevest_Start_No_Account';
        }
        if (opp.Account.Organisation_Kind__c != 'client_group') {
            return 'Onevest_Start_Not_Client_Group';
        }
        if (String.isBlank(opp.Share_Class__c)) {
            return 'Onevest_Start_No_Share_Class';
        }
        if (opp.Amount == null || opp.Amount <= 0) {
            return 'Onevest_Start_No_Amount';
        }
        if (opp.Invitee__c == null || String.isBlank(opp.Invitee__r.Email)) {
            return 'Onevest_Start_No_Invitee';
        }
        if (opp.Invitee__r.AccountId != opp.AccountId) {
            return 'Onevest_Start_Invitee_Elsewhere';
        }
        if (String.isBlank(opp.Invitee__r.Title) || opp.Invitee__r.Title.trim().length() > TITLE_MAX) {
            // The platform invites a contact with their function, of at most 120 characters
            // (#451, as BO-23); Salesforce allows 128.
            return 'Onevest_Start_No_Invitee_Title';
        }
        // Rule 9: only the invented sales user leaves for the platform, never a real person
        // such as the org's administrator; nothing is sent for another owner.
        if (!CoreApi.isDemoSalesUser(opp.Account.Owner.Username)) {
            return 'Onevest_Start_Owner_Unknown';
        }
        return null;
    }

    @TestVisible
    private static Map<String, Object> payload(Opportunity opp) {
        User owner = [SELECT Id, Email, FirstName, LastName, Title, Phone FROM User WHERE Id = :opp.Account.OwnerId];
        String inviteName = String.isBlank(opp.Invite_Name__c) ? opp.Invitee__r.Name : opp.Invite_Name__c;
        return new Map<String, Object>{
            'opportunityId' => opp.Id,
            'clientGroup' => new Map<String, Object>{
                'coreId' => opp.Account.Core_Id__c,
                'salesforceId' => opp.AccountId,
                'legalName' => opp.Account.Name
            },
            'accountOwner' => CoreApi.ownerOf(owner),
            'shareClassId' => opp.Share_Class__c,
            // Minor units, as the platform counts them (BO-23).
            'amount' => (opp.Amount * 100).setScale(0, RoundingMode.HALF_UP).longValue(),
            'currency' => currencyOf(opp),
            'contact' => new Map<String, Object>{
                'salesforceId' => opp.Invitee__c,
                'email' => opp.Invitee__r.Email,
                'title' => opp.Invitee__r.Title,
                'firstName' => opp.Invitee__r.FirstName,
                'lastName' => opp.Invitee__r.LastName
            },
            'inviteName' => inviteName
        };
    }

    /**
     * The funds' currency: every share class the platform offers is in euros (funds.json), and
     * the amount is read as euros, whatever the org's own currency (a Developer Edition starts
     * in US dollars).
     */
    private static String currencyOf(Opportunity opp) {
        return 'EUR';
    }

    private static void apply(Opportunity opp, CoreApi.StartResult started) {
        opp.Core_Subscription_Id__c = started.subscriptionId;
        opp.Core_Reference__c = started.reference;
        opp.Core_Status__c = started.status;
        opp.Core_Error__c = null;
        String stage = StageMap.stageFor(started.status);
        if (stage != null) {
            opp.StageName = stage;
        }
        update opp;
        if (started.clientGroupId != null && opp.Account.Core_Id__c != started.clientGroupId) {
            update new Account(
                Id = opp.AccountId,
                Core_Id__c = started.clientGroupId,
                Organisation_Kind__c = 'client_group'
            );
        }
    }

    /** The label for a refusal of the platform. */
    @TestVisible
    private static String labelFor(CoreApi.CoreApiException e) {
        if (e.status == 401 || e.status == 403) {
            return 'Onevest_Start_Not_Allowed';
        }
        if (e.code != null && e.code.contains('accountOwner')) {
            return 'Onevest_Start_Owner_Unknown';
        }
        if (e.status == 400 || e.status == 404 || e.status == 409 || e.status == 422) {
            return 'Onevest_Start_Refused';
        }
        if (e.status == 429) {
            return 'Onevest_Start_Cap';
        }
        return 'Onevest_Start_Unreachable';
    }
}
