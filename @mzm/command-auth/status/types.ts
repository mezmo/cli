/**
 * The credential commands are run with. Both methods have the same fields, so that
 * scripts can read them without checking the method first
 */
export interface CredentialStatus {
  method: 'access_key' | 'sign_in'
  /** Email of the signed in user. An access key does not say who it belongs to */
, user: string | null
  /** The last characters of the access key */
, key_hint: string | null
  /** The host the user signed in with */
, host: string | null
  /** When the user signed in, as an ISO 8601 date */
, since: string | null
}
