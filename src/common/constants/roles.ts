export const RoleCode = {
  CONSUMER: 'CONSUMER',
  MERCHANT: 'MERCHANT',
  ADMIN: 'ADMIN',
} as const;

export type RoleCodeValue = (typeof RoleCode)[keyof typeof RoleCode];

export const PublicRoleCode = {
  CONSUMER: 'CONSUMER',
  MERCHANT: 'MERCHANT',
} as const;

export type PublicRoleCodeValue =
  (typeof PublicRoleCode)[keyof typeof PublicRoleCode];

export const PermissionCode = {
  PROFILE_READ: 'profile.read',
  PROFILE_UPDATE: 'profile.update',
  MERCHANT_REGISTER: 'merchant.register',
  MERCHANT_PROFILE_READ: 'merchant.profile.read',
  MERCHANT_SUBMISSION_WRITE: 'merchant.submission.write',
  MERCHANT_OFFERS_MANAGE: 'merchant.offers.manage',
  ADMIN_MERCHANTS_REVIEW: 'admin.merchants.review',
  ADMIN_MERCHANTS_SUSPEND: 'admin.merchants.suspend',
  ADMIN_OFFERS_REVIEW: 'admin.offers.review',
  ADMIN_OFFERS_MODERATE: 'admin.offers.moderate',
  ADMIN_REFERENCE_MANAGE: 'admin.reference.manage',
  ADMIN_REVIEWS_READ: 'admin.reviews.read',
  ADMIN_USERS_MANAGE: 'admin.users.manage',
} as const;

export type PermissionCodeValue =
  (typeof PermissionCode)[keyof typeof PermissionCode];
