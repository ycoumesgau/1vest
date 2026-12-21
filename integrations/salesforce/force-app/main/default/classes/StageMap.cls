/**
 * The stage of an opportunity for each status of an institutional subscription: foundations
 * 7.2. Table 7.2 has no row for rejected and cancelled; both close the opportunity lost, with
 * the shareable reason only (docs/adr/2026-12-01-salesforce-connector.md).
 */
public with sharing class StageMap {
    public static final String CLOSED_WON = 'Closed Won';
    public static final String CLOSED_LOST = 'Closed Lost';

    private static final Map<String, String> STAGES = new Map<String, String>{
        'initiated' => 'Opportunity created',
        'invited' => 'Invitation sent',
        'vehicle_selected' => 'Vehicle known',
        'kyb_in_progress' => 'KYB in progress',
        'compliance_approved' => 'Compliance approved',
        'signed' => 'Signed',
        'commitment_confirmed' => CLOSED_WON,
        'rejected' => CLOSED_LOST,
        'cancelled' => CLOSED_LOST
    };

    /** The stage, or null for a status this table does not know (left as it is). */
    public static String stageFor(String status) {
        return status == null ? null : STAGES.get(status);
    }

    public static Boolean isTerminal(String status) {
        return status == 'rejected' || status == 'cancelled';
    }
}
