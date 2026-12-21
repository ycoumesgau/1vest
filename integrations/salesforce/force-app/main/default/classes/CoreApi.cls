/**
 * The platform's API as the connector sees it: the routes of /v1/machine/salesforce/ (issue
 * #390), through the named credential Onevest_Core, which adds the service key. Salesforce
 * calls the platform; the platform never calls Salesforce.
 */
public with sharing class CoreApi {
    public static final String BASE = 'callout:Onevest_Core/v1/machine/salesforce';
    public static final Integer PAGE_SIZE = 50;

    /** A refusal of the platform: its HTTP status and its error code, never a stack. */
    public class CoreApiException extends Exception {
        public Integer status;
        public String code;
        public CoreApiException(Integer status, String code) {
            this.status = status;
            this.code = code;
            this.setMessage('core answered ' + status + ' ' + code);
        }
    }

    public class StartResult {
        public String subscriptionId;
        public String reference;
        public String status;
        public String clientGroupId;
        /** True when the platform already held a subscription for this opportunity (200). */
        public Boolean existing;
    }

    public class Person {
        public String coreId;
        public String salesforceId;
        public String firstName;
        public String lastName;
        public String email;
        public String signedAt;
        public Decimal ownershipPct;
    }

    public class Vehicle {
        public String coreId;
        public String salesforceId;
        public String legalName;
        public String entityKind;
        public String registrationNumber;
        public String jurisdiction;
    }

    public class ClientGroup {
        public String coreId;
        public String salesforceId;
        public String legalName;
    }

    public class Change {
        public String subscriptionId;
        /** Blank for a subscription an LP started, until the connector writes its opportunity back. */
        public String opportunityId;
        /** 'salesforce' or 'lp' (#573): an LP's subscription has its opportunity made here. */
        public String startedBy;
        public String reference;
        public String status;
        public String statusChangedAt;
        public String shareableReason;
        public ClientGroup clientGroup;
        /** The platform's share class id: Share_Class__c's API value. */
        public String shareClassId;
        /** Minor units, in euros (every class offered is; `currency` is a reserved word here). */
        public Long amount;
        /** The LP who started it; null when Salesforce did. */
        public Person initiator;
        public Vehicle vehicle;
        public List<Person> signatories;
        public List<Person> beneficialOwners;
    }

    public class ChangesPage {
        public List<Change> items;
        public String nextCursor;
        public Boolean resyncRequested;
    }

    /** A contact request of the platform (INV-105) not yet linked to a case. */
    public class ContactRequest {
        public String id;
        public String reference;
        public String subject;
        /** The subject's French text: Salesforce keeps no list of subjects that could drift. */
        public String subjectLabel;
        public String message;
        public String documentName;
        public String createdAt;
        public String personId;
        public String clientGroupId;
        public String holderOrganisationId;
    }

    public class ContactRequestsPage {
        public List<ContactRequest> items;
    }

    public class Link {
        public String type;
        public String coreId;
        public String salesforceId;
        public Link(String type, String coreId, String salesforceId) {
            this.type = type;
            this.coreId = coreId;
            this.salesforceId = salesforceId;
        }
    }

    /** POST /subscriptions: idempotent on the opportunity id (201 made, 200 already made). */
    public static StartResult startSubscription(Map<String, Object> body) {
        HttpResponse res = send('POST', '/subscriptions', JSON.serialize(body));
        StartResult result = (StartResult) JSON.deserialize(res.getBody(), StartResult.class);
        result.existing = res.getStatusCode() == 200;
        return result;
    }

    /** GET /changes since a cursor; no cursor reads from the start. */
    public static ChangesPage changes(String cursor) {
        String path = '/changes?limit=' + PAGE_SIZE;
        if (String.isNotBlank(cursor)) {
            path += '&cursor=' + EncodingUtil.urlEncode(cursor, 'UTF-8');
        }
        HttpResponse res = send('GET', path, null);
        ChangesPage page = (ChangesPage) JSON.deserialize(res.getBody(), ChangesPage.class);
        if (page.items == null) {
            page.items = new List<Change>();
        }
        page.resyncRequested = page.resyncRequested == true;
        return page;
    }

    /** GET /contact-requests: the requests whose case is not yet written back, oldest first. */
    public static List<ContactRequest> contactRequests() {
        HttpResponse res = send('GET', '/contact-requests', null);
        ContactRequestsPage page = (ContactRequestsPage) JSON.deserialize(res.getBody(), ContactRequestsPage.class);
        return page.items == null ? new List<ContactRequest>() : page.items;
    }

    /** PUT /links: the ids of the records the connector made, written back. */
    public static void putLinks(List<Link> links) {
        send('PUT', '/links', JSON.serialize(new Map<String, Object>{ 'links' => links }));
    }

    /** PUT /client-groups/{id}/account-owner: the card « Votre contact 1vest ». */
    public static void putAccountOwner(String clientGroupCoreId, Map<String, Object> owner) {
        send(
            'PUT',
            '/client-groups/' + EncodingUtil.urlEncode(clientGroupCoreId, 'UTF-8') + '/account-owner',
            JSON.serialize(owner)
        );
    }

    /** The invented sales users' domain (scripts/lib.mjs salesUser): the only owners sent. */
    public static final String DEMO_USER_DOMAIN = '@1vest.invalid';

    /** True for an invented sales user, never for the org's real administrator (rule 9). */
    public static Boolean isDemoSalesUser(String username) {
        return username != null && username.endsWith(DEMO_USER_DOMAIN);
    }

    /** The account owner as the platform matches it: by e-mail, to a sales user (#390). */
    public static Map<String, Object> ownerOf(User u) {
        return new Map<String, Object>{
            'salesforceId' => u.Id,
            'email' => u.Email,
            'firstName' => u.FirstName,
            'lastName' => u.LastName,
            'title' => u.Title,
            'phone' => u.Phone
        };
    }

    private static HttpResponse send(String method, String path, String body) {
        HttpRequest req = new HttpRequest();
        req.setEndpoint(BASE + path);
        req.setMethod(method);
        req.setTimeout(20000);
        req.setHeader('Accept', 'application/json');
        if (body != null) {
            req.setHeader('Content-Type', 'application/json');
            req.setBody(body);
        }
        HttpResponse res = new Http().send(req);
        Integer status = res.getStatusCode();
        if (status < 200 || status >= 300) {
            throw new CoreApiException(status, errorCode(res));
        }
        return res;
    }

    /** The platform answers `{ error, fields? }`; the code, plus the first field when there is one. */
    @TestVisible
    private static String errorCode(HttpResponse res) {
        try {
            Map<String, Object> payload = (Map<String, Object>) JSON.deserializeUntyped(res.getBody());
            String code = String.valueOf(payload.get('error'));
            Object fields = payload.get('fields');
            if (fields instanceof Map<String, Object>) {
                for (String key : ((Map<String, Object>) fields).keySet()) {
                    return code + ':' + key + '=' + ((Map<String, Object>) fields).get(key);
                }
            }
            return code;
        } catch (Exception e) {
            return 'http_' + res.getStatusCode();
        }
    }
}
