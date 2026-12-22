import {
  MerchantProfileStatus,
  OfferStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { AppException } from '../../common/errors/app-exception';
import {
  computeOfferVisibility,
  formatYemenDate,
  parseOfferDateInput,
  validateOfferDates,
  validatePricesAndCalculateDiscount,
} from './offers.constants';

describe('offers.constants (Pricing, Dates & Visibility)', () => {
  describe('validatePricesAndCalculateDiscount (OPEN-09)', () => {
    it('calculates exact integer 25% discount for 10000 -> 7500 (AC-04)', () => {
      const result = validatePricesAndCalculateDiscount(10000, 7500);
      expect(result).toEqual({
        originalPrice: 10000,
        discountedPrice: 7500,
        discountPercentage: 25,
      });
    });

    it('rounds discountPercentage to nearest integer (OPEN-09)', () => {
      expect(
        validatePricesAndCalculateDiscount(300, 200).discountPercentage,
      ).toBe(33);
      expect(
        validatePricesAndCalculateDiscount(300, 100).discountPercentage,
      ).toBe(67);
    });

    it('rejects discountedPrice equal to or higher than originalPrice (AC-05)', () => {
      expect(() => validatePricesAndCalculateDiscount(5000, 5000)).toThrow(
        AppException,
      );
      expect(() => validatePricesAndCalculateDiscount(5000, 6000)).toThrow(
        AppException,
      );
    });

    it('rejects zero or negative prices (OPEN-09)', () => {
      expect(() => validatePricesAndCalculateDiscount(0, 0)).toThrow(
        AppException,
      );
      expect(() => validatePricesAndCalculateDiscount(5000, 0)).toThrow(
        AppException,
      );
      expect(() => validatePricesAndCalculateDiscount(-100, -200)).toThrow(
        AppException,
      );
    });
  });

  describe('parseOfferDateInput & validateOfferDates (OPEN-11)', () => {
    const fixedNow = new Date('2026-12-23T09:00:00.000Z'); // 12:00 Yemen time (UTC+3)

    it('normalizes YYYY-MM-DD start to 00:00+03:00 and end to 23:59:59.999+03:00', () => {
      const start = parseOfferDateInput('2026-12-23', 'start');
      const end = parseOfferDateInput('2026-12-23', 'end');

      expect(start.toISOString()).toBe('2026-12-22T21:00:00.000Z');
      expect(end.toISOString()).toBe('2026-12-23T20:59:59.999Z');
      expect(formatYemenDate(start)).toBe('2026-12-23');
      expect(formatYemenDate(end)).toBe('2026-12-23');
    });

    it('accepts same-day offer when using YYYY-MM-DD (00:00 -> 23:59 Yemen time)', () => {
      const { startsAt, endsAt } = validateOfferDates(
        '2026-12-23',
        '2026-12-23',
        fixedNow,
      );
      expect(endsAt.getTime()).toBeGreaterThan(startsAt.getTime());
    });

    it('rejects end date earlier than start date', () => {
      expect(() =>
        validateOfferDates('2026-12-25', '2026-12-24', fixedNow),
      ).toThrow(AppException);
    });

    it('rejects end date already in the past', () => {
      expect(() =>
        validateOfferDates('2026-12-10', '2026-12-22', fixedNow),
      ).toThrow(AppException);
    });

    it('rejects impossible calendar date like 2026-02-31', () => {
      expect(() =>
        validateOfferDates('2026-02-31', '2026-12-30', fixedNow),
      ).toThrow(AppException);
    });
  });

  describe('computeOfferVisibility', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    const past = new Date('2026-12-22T21:00:00.000Z');
    const future = new Date('2026-12-25T20:59:59.999Z');
    const laterFuture = new Date('2026-12-30T20:59:59.999Z');

    it('returns LIVE for APPROVED active offer of an APPROVED merchant', () => {
      expect(
        computeOfferVisibility(
          {
            status: OfferStatus.APPROVED,
            startsAt: past,
            endsAt: future,
            merchantProfileStatus: MerchantProfileStatus.APPROVED,
            merchantUserStatus: UserStatus.ACTIVE,
          },
          now,
        ),
      ).toEqual({ isPublished: true, visibilityStatus: 'LIVE' });
    });

    it('returns SCHEDULED when startsAt is in the future (OPEN-02)', () => {
      expect(
        computeOfferVisibility(
          {
            status: OfferStatus.APPROVED,
            startsAt: future,
            endsAt: laterFuture,
            merchantProfileStatus: MerchantProfileStatus.APPROVED,
            merchantUserStatus: UserStatus.ACTIVE,
          },
          now,
        ),
      ).toEqual({ isPublished: false, visibilityStatus: 'SCHEDULED' });
    });

    it('returns HIDDEN_MERCHANT_INACTIVE when merchant is SUSPENDED (OPEN-07)', () => {
      expect(
        computeOfferVisibility(
          {
            status: OfferStatus.APPROVED,
            startsAt: past,
            endsAt: future,
            merchantProfileStatus: MerchantProfileStatus.SUSPENDED,
            merchantUserStatus: UserStatus.ACTIVE,
          },
          now,
        ),
      ).toEqual({
        isPublished: false,
        visibilityStatus: 'HIDDEN_MERCHANT_INACTIVE',
      });
    });

    it('returns NOT_PUBLISHED for non-APPROVED statuses (AC-12)', () => {
      for (const status of [
        OfferStatus.PENDING,
        OfferStatus.REJECTED,
        OfferStatus.CHANGES_REQUESTED,
        OfferStatus.STOPPED,
        OfferStatus.EXPIRED,
      ]) {
        expect(
          computeOfferVisibility(
            {
              status,
              startsAt: past,
              endsAt: future,
              merchantProfileStatus: MerchantProfileStatus.APPROVED,
              merchantUserStatus: UserStatus.ACTIVE,
            },
            now,
          ),
        ).toEqual({ isPublished: false, visibilityStatus: 'NOT_PUBLISHED' });
      }
    });
  });
});
