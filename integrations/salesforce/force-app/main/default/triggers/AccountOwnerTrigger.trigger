/** A client group's new account owner goes to the platform (AccountOwnerJob). */
trigger AccountOwnerTrigger on Account(after update) {
    AccountOwnerJob.onUpdate(Trigger.new, Trigger.oldMap);
}
