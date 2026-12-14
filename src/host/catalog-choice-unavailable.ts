import { ModelUnavailableError } from '../shared/models.ts'
import type { AuthorizedCatalog } from './authorized-catalog.ts'

// Keep the verified display list available to the Host without serializing
// the private account binding into a Remote or Harness error.
export class CatalogChoiceUnavailable extends ModelUnavailableError {
  #snapshot: AuthorizedCatalog
  constructor(snapshot: AuthorizedCatalog) {
    super()
    this.#snapshot = snapshot
  }
  get snapshot() {
    return this.#snapshot
  }
}
