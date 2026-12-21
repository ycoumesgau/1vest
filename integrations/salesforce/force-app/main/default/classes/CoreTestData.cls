/** The records the connector's tests start from: an invented group, its LP contact, an opportunity. */
@IsTest
public class CoreTestData {
    public static final String GROUP_CORE_ID = 'c70c640f-b89b-5f9c-b181-c8006a1601a7';
    public static final String SUBSCRIPTION_ID = '11111111-2222-4333-8444-555555555555';

    public static User salesUser() {
        Profile p = [SELECT Id FROM Profile WHERE PermissionsModifyAllData = TRUE AND UserType = 'Standard' LIMIT 1];
        User u = new User(
            FirstName = 'Grégoire',
            LastName = 'Aubertin-Lesueur',
            Email = 'demo+bo-sales@example.test',
            Username = 'bo-sales.' + Crypto.getRandomInteger() + CoreApi.DEMO_USER_DOMAIN,
            Alias = 'gaubtest',
            Title = 'Relations investisseurs',
            Phone = '+33 1 00 00 00 17',
            ProfileId = p.Id,
            TimeZoneSidKey = 'Europe/Paris',
            LocaleSidKey = 'fr_FR',
            LanguageLocaleKey = 'fr',
            EmailEncodingKey = 'UTF-8'
        );
        insert u;
        return u;
    }

    public static Account clientGroup(Id ownerId) {
        Account a = new Account(Name = 'Groupe Montclar', Organisation_Kind__c = 'client_group', OwnerId = ownerId);
        insert a;
        return a;
    }

    public static Contact contact(Id accountId) {
        Contact c = new Contact(FirstName = 'Paul', LastName = 'Estève', Title = 'Directeur administratif et financier', Email = 'demo+lp@example.test', AccountId = accountId);
        insert c;
        return c;
    }

    public static String shareClass() {
        return Opportunity.Share_Class__c.getDescribe().getPicklistValues()[0].getValue();
    }

    public static Opportunity opportunity(Id accountId, Id contactId) {
        Id rt = Schema.SObjectType.Opportunity.getRecordTypeInfosByDeveloperName()
            .get(StartSubscriptionService.RECORD_TYPE)
            .getRecordTypeId();
        Opportunity o = new Opportunity(
            Name = 'Montclar – Scale-up IV',
            RecordTypeId = rt,
            AccountId = accountId,
            StageName = 'Opportunity created',
            CloseDate = Date.today().addMonths(2),
            Amount = 5000000,
            Share_Class__c = shareClass(),
            Invitee__c = contactId
        );
        insert o;
        return o;
    }

    /** The sales user of the last ready(): the connector's permission set, as deploy.mjs gives it. */
    public static User connectorUser;

    /** Gives a user the connector's permission set, apart from the records' DML. */
    public static void grantConnector(Id userId) {
        PermissionSet ps = [SELECT Id FROM PermissionSet WHERE Name = 'Onevest_Core_Connector'];
        System.runAs(new User(Id = UserInfo.getUserId())) {
            insert new PermissionSetAssignment(AssigneeId = userId, PermissionSetId = ps.Id);
        }
    }

    /** Starts as the group's sales user, who holds the permission set: the start reads in user mode. */
    public static StartSubscriptionService.Result startAs(Id opportunityId) {
        StartSubscriptionService.Result r;
        System.runAs(connectorUser) {
            r = StartSubscriptionController.start(opportunityId);
        }
        return r;
    }

    /** A group, its owner, its contact and an opportunity ready to start. */
    public static Opportunity ready() {
        User owner = salesUser();
        grantConnector(owner.Id);
        connectorUser = owner;
        Account a = clientGroup(owner.Id);
        Contact c = contact(a.Id);
        return opportunity(a.Id, c.Id);
    }

    public static Map<String, Object> started() {
        return new Map<String, Object>{
            'subscriptionId' => SUBSCRIPTION_ID,
            'reference' => 'SOUS-11111111',
            'status' => 'invited',
            'clientGroupId' => GROUP_CORE_ID
        };
    }

    /** One change of the platform for the subscription of `opp`. */
    public static Map<String, Object> change(Opportunity opp, String status, Boolean withVehicle) {
        Map<String, Object> c = new Map<String, Object>{
            'subscriptionId' => SUBSCRIPTION_ID,
            'opportunityId' => opp.Id,
            'reference' => 'SOUS-11111111',
            'status' => status,
            'statusChangedAt' => '2026-12-01T10:00:00.000Z',
            'signatories' => new List<Object>(),
            'beneficialOwners' => new List<Object>()
        };
        if (withVehicle) {
            c.put('vehicle', new Map<String, Object>{
                'coreId' => 'aaaaaaaa-0000-4000-8000-000000000001',
                'legalName' => 'Montclar Participations',
                'entityKind' => 'holding',
                'registrationNumber' => '000000001',
                'jurisdiction' => 'FR'
            });
            c.put('signatories', new List<Object>{
                new Map<String, Object>{
                    'coreId' => 'bbbbbbbb-0000-4000-8000-000000000001',
                    'firstName' => 'Paul',
                    'lastName' => 'Estève',
                    'email' => 'demo+lp@example.test',
                    'signedAt' => '2026-12-01T09:00:00.000Z'
                }
            });
            c.put('beneficialOwners', new List<Object>{
                new Map<String, Object>{
                    'coreId' => 'bbbbbbbb-0000-4000-8000-000000000001',
                    'firstName' => 'Paul',
                    'lastName' => 'Estève',
                    'ownershipPct' => 40.5
                },
                new Map<String, Object>{
                    'coreId' => 'bbbbbbbb-0000-4000-8000-000000000002',
                    'firstName' => 'Inès',
                    'lastName' => 'Morvan',
                    'ownershipPct' => 59.5
                }
            });
        }
        return c;
    }

    public static Map<String, Object> page(List<Object> items, String nextCursor, Boolean resync) {
        return new Map<String, Object>{ 'items' => items, 'nextCursor' => nextCursor, 'resyncRequested' => resync };
    }
}
