export enum ProfessionalVerificationStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

/** Status exposed to clients; `none` means no request was ever submitted. */
export type ProfessionalVerificationPublicStatus =
  | 'none'
  | `${ProfessionalVerificationStatus}`;
