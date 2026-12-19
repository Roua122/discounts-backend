import {
  MerchantProfileStatus,
  OfferStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { AppException } from '../../common/errors/app-exception';
import {
  computeOfferVisibility,
  validateOfferDates,
  validatePricesAndCalculateDiscount,
} from './offers.constants';

describe('offers.constants (Pricing, Dates & Visibility)', () => {
  describe('validatePricesAndCalculateDiscount', () => {
    it('calculates exact 25% discount for 10000 -> 7500 (AC-04)', () => {
      const result = validatePricesAndCalculateDiscount(10000, 7500);
      expect(result).toEqual({
        originalPrice: 10000,
        discountedPrice: 7500,
        discountPercentage: 25,
      });
    });

    it('rounds repeating percentages to 2 decimal places', () => {
      const result = validatePricesAndCalculateDiscount(300, 200);
      expect(result.discountPercentage).toBe(33.33);
    });

    it('rejects discountedPrice equal to originalPrice (AC-05)', () => {
      expect(() => validatePricesAndCalculateDiscount(5000, 5000)).toThrow(
        AppException,
      );
    });

    it('rejects discountedPrice higher than originalPrice (AC-05)', () => {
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

  describe('validateOfferDates', () => {
    const fixedNow = new Date('2026-12-20T10:00:00.000Z');

    it('accepts valid future range where endsAt > startsAt', () => {
      const { startsAt, endsAt } = validateOfferDates(
        '2026-12-20T12:00:00.000Z',
        '2026-12-25T12:00:00.000Z',
        fixedNow,
      );
      expect(endsAt.getTime()).toBeGreaterThan(startsAt.getTime());
    });

    it('rejects endsAt <= startsAt', () => {
      expect(() =>
        validateOfferDates(
          '2026-12-25T12:00:00.000Z',
          '2026-12-25T12:00:00.000Z',
          fixedNow,
        ),
      ).toThrow(AppException);
    });

    it('rejects endsAt in the past', () => {
      expect(() =>
        validateOfferDates(
          '2026-12-10T12:00:00.000Z',
          '2026-12-19T12:00:00.000Z',
          fixedNow,
        ),
      ).toThrow(AppException);
    });
  });

  describe('computeOfferVisibility', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    const past = new Date('2026-12-19T12:00:00.000Z');
    const future = new Date('2026-12-25T12:00:00.000Z');
    const laterFuture = new Date('2026-12-30T12:00:00.000Z');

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

    it('returns NOT_PUBLISHED for PENDING / REJECTED / STOPPED / EXPIRED (AC-12)', () => {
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
