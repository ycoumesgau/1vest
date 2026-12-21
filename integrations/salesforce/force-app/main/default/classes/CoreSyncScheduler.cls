/**
 * Runs the pull every two minutes: about 720 calls a day, out of the 15,000 of a Developer
 * Edition. Scheduled Apex fires at most hourly per cron entry, so each run schedules the next
 * one, two minutes later, and removes its own entry.
 */
public with sharing class CoreSyncScheduler implements Schedulable {
    public static final String JOB_PREFIX = '1vest core sync';
    public static final Integer EVERY_MINUTES = 2;

    public void execute(SchedulableContext ctx) {
        System.enqueueJob(new CoreSyncJob());
        if (ctx != null) {
            System.abortJob(ctx.getTriggerId());
        }
        scheduleNext();
    }

    /** Starts the pull: run from anonymous Apex by scripts/deploy.mjs, or by an administrator. */
    public static Id start() {
        stop();
        return scheduleNext();
    }

    /** Stops it: removes every scheduled entry of the pull. */
    public static void stop() {
        for (CronTrigger ct : [
            SELECT Id
            FROM CronTrigger
            WHERE CronJobDetail.Name LIKE :(JOB_PREFIX + '%')
        ]) {
            System.abortJob(ct.Id);
        }
    }

    private static Id scheduleNext() {
        Datetime at = Datetime.now().addMinutes(EVERY_MINUTES);
        String cron = at.second() + ' ' + at.minute() + ' ' + at.hour() + ' ' + at.day() + ' ' + at.month() + ' ? ' + at.year();
        return System.schedule(JOB_PREFIX + ' ' + at.getTime(), cron, new CoreSyncScheduler());
    }
}
