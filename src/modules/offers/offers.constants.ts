import { HttpStatus } from '@nestjs/common';
import {
  MerchantProfileStatus,
  OfferStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { AppException } from '../../common/errors/app-exception';

export const OFFER_LIMITS = {
  MIN_IMAGES: 1,
  MAX_IMAGES: 5,
  MAX_IMAGE_SIZE_BYTES: 5 * 1024 * 1024,
  ALLOWED_IMAGE_MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'] as const,
  TITLE_MIN_LENGTH: 3,
  TITLE_MAX_LENGTH: 120,
  DESCRIPTION_MIN_LENGTH: 10,
  DESCRIPTION_MAX_LENGTH: 1500,
  TERMS_MAX_LENGTH: 1000,
  ADDRESS_MIN_LENGTH: 3,
  ADDRESS_MAX_LENGTH: 250,
  REASON_MIN_LENGTH: 3,
  REASON_MAX_LENGTH: 500,
  DEFAULT_TIMEZONE: 'Asia/Aden',
  DEFAULT_CURRENCY: 'YER',
} as const;

export type OfferVisibilityStatus =
  'LIVE' | 'SCHEDULED' | 'HIDDEN_MERCHANT_INACTIVE' | 'NOT_PUBLISHED';

/**
 * FR-OFF-03 / FR-OFF-04 / BR-03 / OPEN-09:
 * Validates originalPrice & discountedPrice on the server and computes discountPercentage.
 */
export function validatePricesAndCalculateDiscount(
  originalPrice: number,
  discountedPrice: number,
): {
  originalPrice: number;
  discountedPrice: number;
  discountPercentage: number;
} {
  if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'INVALID_ORIGINAL_PRICE',
      'يجب أن يكون السعر السابق رقماً موجباً أكبر من الصفر',
    );
  }

  if (!Number.isFinite(discountedPrice) || discountedPrice <= 0) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'INVALID_DISCOUNTED_PRICE',
      'يجب أن يكون السعر الجديد رقماً موجباً أكبر من الصفر',
    );
  }

  if (discountedPrice >= originalPrice) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'DISCOUNTED_PRICE_MUST_BE_LOWER',
      'يجب أن يكون السعر الجديد أقل من السعر السابق',
    );
  }

  const normalizedOriginal = roundToTwoDecimals(originalPrice);
  const normalizedDiscounted = roundToTwoDecimals(discountedPrice);

  if (normalizedDiscounted >= normalizedOriginal) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'DISCOUNTED_PRICE_MUST_BE_LOWER',
      'يجب أن يكون السعر الجديد أقل من السعر السابق',
    );
  }

  const rawPercentage =
    ((normalizedOriginal - normalizedDiscounted) / normalizedOriginal) * 100;
  const discountPercentage = roundToTwoDecimals(rawPercentage);

  return {
    originalPrice: normalizedOriginal,
    discountedPrice: normalizedDiscounted,
    discountPercentage,
  };
}

/**
 * FR-OFF-05 / OPEN-11:
 * Validates ISO-8601 start & end dates.
 */
export function validateOfferDates(
  startsAtInput: string | Date,
  endsAtInput: string | Date,
  now: Date = new Date(),
): { startsAt: Date; endsAt: Date } {
  const startsAt =
    startsAtInput instanceof Date ? startsAtInput : new Date(startsAtInput);
  const endsAt =
    endsAtInput instanceof Date ? endsAtInput : new Date(endsAtInput);

  if (Number.isNaN(startsAt.getTime())) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'INVALID_START_DATE',
      'تاريخ بداية العرض غير صالح',
    );
  }

  if (Number.isNaN(endsAt.getTime())) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'INVALID_END_DATE',
      'تاريخ نهاية العرض غير صالح',
    );
  }

  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'END_DATE_BEFORE_START_DATE',
      'يجب أن يكون تاريخ نهاية العرض بعد تاريخ بدايته',
    );
  }

  if (endsAt.getTime() <= now.getTime()) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'END_DATE_IN_PAST',
      'يجب أن يكون تاريخ نهاية العرض في المستقبل',
    );
  }

  return { startsAt, endsAt };
}

/**
 * FR-PUB-01 / FR-PUB-03 / OPEN-02 / OPEN-07:
 * Determines whether an offer is currently live/visible to consumers.
 */
export function computeOfferVisibility(
  params: {
    status: OfferStatus;
    startsAt: Date;
    endsAt: Date;
    merchantProfileStatus: MerchantProfileStatus;
    merchantUserStatus: UserStatus;
  },
  now: Date = new Date(),
): { isPublished: boolean; visibilityStatus: OfferVisibilityStatus } {
  if (params.status !== OfferStatus.APPROVED) {
    return { isPublished: false, visibilityStatus: 'NOT_PUBLISHED' };
  }

  if (params.endsAt.getTime() <= now.getTime()) {
    return { isPublished: false, visibilityStatus: 'NOT_PUBLISHED' };
  }

  if (
    params.merchantProfileStatus !== MerchantProfileStatus.APPROVED ||
    params.merchantUserStatus !== UserStatus.ACTIVE
  ) {
    return {
      isPublished: false,
      visibilityStatus: 'HIDDEN_MERCHANT_INACTIVE',
    };
  }

  if (params.startsAt.getTime() > now.getTime()) {
    return { isPublished: false, visibilityStatus: 'SCHEDULED' };
  }

  return { isPublished: true, visibilityStatus: 'LIVE' };
}

export function roundToTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
