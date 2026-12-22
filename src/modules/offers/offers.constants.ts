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
  SUPPORTED_CURRENCIES: ['YER', 'SAR', 'USD'] as const,
  DEFAULT_MAX_ACTIVE_OFFERS_PER_MERCHANT: 10,
} as const;

export type OfferVisibilityStatus =
  'LIVE' | 'SCHEDULED' | 'HIDDEN_MERCHANT_INACTIVE' | 'NOT_PUBLISHED';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEMEN_OFFSET_MS = 3 * 60 * 60 * 1000;

/**
 * FR-OFF-03 / FR-OFF-04 / BR-03 / OPEN-09:
 * Validates originalPrice & discountedPrice (> 0, discounted < original) and
 * computes integer discountPercentage (1..99, e.g. 25%).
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
  const discountPercentage = Math.max(
    1,
    Math.min(99, Math.round(rawPercentage)),
  );

  return {
    originalPrice: normalizedOriginal,
    discountedPrice: normalizedDiscounted,
    discountPercentage,
  };
}

/**
 * OPEN-11:
 * Parses date-only strings (YYYY-MM-DD) as Yemen local time (UTC+3):
 *   - Start of day: 00:00:00.000+03:00
 *   - End of day:   23:59:59.999+03:00
 * Also accepts full ISO-8601 timestamps for seamless future time-level precision.
 */
export function parseOfferDateInput(
  input: string | Date,
  boundary: 'start' | 'end',
): Date {
  if (input instanceof Date) {
    return input;
  }

  const trimmed = input.trim();
  const match = DATE_ONLY_REGEX.exec(trimmed);
  if (match) {
    const [, yearStr, monthStr, dayStr] = match;
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);

    const suffix =
      boundary === 'start' ? 'T00:00:00.000+03:00' : 'T23:59:59.999+03:00';
    const parsed = new Date(`${trimmed}${suffix}`);

    // Guard against impossible calendar dates like 2026-02-31
    if (Number.isNaN(parsed.getTime())) {
      return new Date(Number.NaN);
    }
    const yemenCheck = formatYemenDate(parsed);
    const expected = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (yemenCheck !== expected) {
      return new Date(Number.NaN);
    }
    return parsed;
  }

  return new Date(trimmed);
}

/**
 * Formats a UTC Date as YYYY-MM-DD in Yemen local time (Asia/Aden, UTC+3).
 */
export function formatYemenDate(date: Date): string {
  const shifted = new Date(date.getTime() + YEMEN_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * FR-OFF-05 / OPEN-11:
 * Normalizes and validates start & end dates.
 */
export function validateOfferDates(
  startsAtInput: string | Date,
  endsAtInput: string | Date,
  now: Date = new Date(),
): { startsAt: Date; endsAt: Date } {
  const startsAt = parseOfferDateInput(startsAtInput, 'start');
  const endsAt = parseOfferDateInput(endsAtInput, 'end');

  if (Number.isNaN(startsAt.getTime())) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'INVALID_START_DATE',
      'تاريخ بداية العرض غير صالح؛ استخدم الصيغة YYYY-MM-DD أو ISO-8601',
    );
  }

  if (Number.isNaN(endsAt.getTime())) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'INVALID_END_DATE',
      'تاريخ نهاية العرض غير صالح؛ استخدم الصيغة YYYY-MM-DD أو ISO-8601',
    );
  }

  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'END_DATE_BEFORE_START_DATE',
      'يجب أن يكون تاريخ نهاية العرض بعد تاريخ بدايته أو في نفس اليوم',
    );
  }

  if (endsAt.getTime() <= now.getTime()) {
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'END_DATE_IN_PAST',
      'يجب أن يكون تاريخ نهاية العرض اليوم أو في المستقبل',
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
