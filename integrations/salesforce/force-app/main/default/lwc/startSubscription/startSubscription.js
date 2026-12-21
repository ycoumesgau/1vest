import start from '@salesforce/apex/StartSubscriptionController.start'
import failedLabel from '@salesforce/label/c.Onevest_Start_Unreachable'
import { ShowToastEvent } from 'lightning/platformShowToastEvent'
import { notifyRecordUpdateAvailable } from 'lightning/uiRecordApi'
import { api, LightningElement } from 'lwc'

/** « Lancer la souscription »: a headless quick action; every text is a custom label. */
export default class StartSubscription extends LightningElement {
  @api recordId

  @api async invoke() {
    try {
      const result = await start({ recordId: this.recordId })
      const message = result.reference ? `${result.message} (${result.reference})` : result.message
      this.dispatchEvent(new ShowToastEvent({ message, variant: result.ok ? 'success' : 'error' }))
      await notifyRecordUpdateAvailable([{ recordId: this.recordId }])
    } catch {
      this.dispatchEvent(new ShowToastEvent({ message: failedLabel, variant: 'error' }))
    }
  }
}
