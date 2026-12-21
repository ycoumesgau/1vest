import syncNow from '@salesforce/apex/CoreSyncController.syncNow'
import failedLabel from '@salesforce/label/c.Onevest_Start_Unreachable'
import { ShowToastEvent } from 'lightning/platformShowToastEvent'
import { api, LightningElement } from 'lwc'

/** « Synchroniser »: the pull of the platform, now (headless quick action). */
export default class SyncNow extends LightningElement {
  @api recordId

  @api async invoke() {
    try {
      const message = await syncNow()
      this.dispatchEvent(new ShowToastEvent({ message, variant: 'success' }))
    } catch {
      this.dispatchEvent(new ShowToastEvent({ message: failedLabel, variant: 'error' }))
    }
  }
}
