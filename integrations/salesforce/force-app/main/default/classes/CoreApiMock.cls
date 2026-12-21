/** The platform, mocked: answers by method and path, and keeps the requests it received. */
@IsTest
public class CoreApiMock implements HttpCalloutMock {
    public class Answer {
        public Integer status;
        public String body;
        Answer(Integer status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private final Map<String, List<Answer>> answers = new Map<String, List<Answer>>();
    public final List<HttpRequest> requests = new List<HttpRequest>();

    /** Queues an answer for `METHOD /path` (the path without its query); the last one repeats. */
    public CoreApiMock reply(String method, String path, Integer status, Object body) {
        String key = method + ' ' + path;
        if (!answers.containsKey(key)) {
            answers.put(key, new List<Answer>());
        }
        answers.get(key).add(new Answer(status, body instanceof String ? (String) body : JSON.serialize(body)));
        return this;
    }

    public HttpResponse respond(HttpRequest req) {
        requests.add(req);
        String path = req.getEndpoint().removeStart(CoreApi.BASE).substringBefore('?');
        List<Answer> queued = answers.get(req.getMethod() + ' ' + path);
        HttpResponse res = new HttpResponse();
        res.setHeader('Content-Type', 'application/json');
        if (queued == null || queued.isEmpty()) {
            res.setStatusCode(404);
            res.setBody('{"error":"not_found"}');
            return res;
        }
        Answer a = queued.size() > 1 ? queued.remove(0) : queued[0];
        res.setStatusCode(a.status);
        res.setBody(a.body);
        return res;
    }

    public List<HttpRequest> sent(String method, String path) {
        List<HttpRequest> found = new List<HttpRequest>();
        for (HttpRequest r : requests) {
            if (r.getMethod() == method && r.getEndpoint().removeStart(CoreApi.BASE).substringBefore('?') == path) {
                found.add(r);
            }
        }
        return found;
    }

    public CoreApiMock install() {
        Test.setMock(HttpCalloutMock.class, this);
        return this;
    }
}
