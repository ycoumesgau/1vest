@IsTest
private class StageMapTest {
    @IsTest
    static void everyStatusOfTable72HasItsStage() {
        Assert.areEqual('Opportunity created', StageMap.stageFor('initiated'));
        Assert.areEqual('Invitation sent', StageMap.stageFor('invited'));
        Assert.areEqual('Vehicle known', StageMap.stageFor('vehicle_selected'));
        Assert.areEqual('KYB in progress', StageMap.stageFor('kyb_in_progress'));
        Assert.areEqual('Compliance approved', StageMap.stageFor('compliance_approved'));
        Assert.areEqual('Signed', StageMap.stageFor('signed'));
        Assert.areEqual('Closed Won', StageMap.stageFor('commitment_confirmed'));
    }

    @IsTest
    static void rejectedAndCancelledCloseLost() {
        Assert.areEqual('Closed Lost', StageMap.stageFor('rejected'));
        Assert.areEqual('Closed Lost', StageMap.stageFor('cancelled'));
        Assert.isTrue(StageMap.isTerminal('rejected'));
        Assert.isFalse(StageMap.isTerminal('signed'));
    }

    @IsTest
    static void aRetailOrUnknownStatusLeavesTheStage() {
        Assert.isNull(StageMap.stageFor('units_issued'));
        Assert.isNull(StageMap.stageFor(null));
    }

    @IsTest
    static void everyStageIsInTheBusinessProcess() {
        Set<String> active = new Set<String>();
        for (Schema.PicklistEntry e : Opportunity.StageName.getDescribe().getPicklistValues()) {
            active.add(e.getValue());
        }
        for (String s : new List<String>{ 'initiated', 'invited', 'vehicle_selected', 'kyb_in_progress', 'compliance_approved', 'signed', 'commitment_confirmed', 'rejected' }) {
            Assert.isTrue(active.contains(StageMap.stageFor(s)), s);
        }
    }
}
