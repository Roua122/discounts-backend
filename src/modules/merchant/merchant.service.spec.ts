import { HttpStatus } from '@nestjs/common';
import {
  MerchantProfileStatus,
  MerchantSubmissionStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { RoleCode } from '../../common/constants/roles';
import { AppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from '../media/media.service';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { MerchantService } from './merchant.service';

describe('MerchantService (FEAT-001 AC-08, AC-11..13, AC-15)', () => {
  let service: MerchantService;
  let prismaMock: {
    role: { findUnique: jest.Mock };
    merchantProfile: { findUnique: jest.Mock; create: jest.Mock };
    merchantSubmission: { findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let txMock: {
    userRole: { upsert: jest.Mock };
    merchantProfile: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    merchantSubmission: {
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };
  let referenceDataMock: { validateReferenceSelection: jest.Mock };
  let mediaMock: { assertOwnedByUser: jest.Mock };

  const merchantUser: AuthenticatedUser = {
    userId: 'user-merchant-1',
    sessionId: 'session-1',
    email: 'merchant@example.com',
    status: UserStatus.ACTIVE,
    selectedRole: RoleCode.MERCHANT,
    roles: [RoleCode.MERCHANT],
    permissions: ['merchant.register', 'merchant.submission.write'],
    merchantProfileId: 'mp-1',
    merchantProfileStatus: MerchantProfileStatus.DRAFT,
  };

  const validSubmissionDto = {
    businessName: 'مطعم الأصالة',
    businessCategoryId: '11111111-1111-4111-8111-111111111111',
    governorateId: '22222222-2222-4222-8222-222222222222',
    districtId: '33333333-3333-4333-8333-333333333333',
    detailedAddress: 'شارع حدة - جولة المصباحي',
    contactPhone: '+967777123456',
    whatsappPhone: '+967777123456',
  };

  beforeEach(() => {
    txMock = {
      userRole: { upsert: jest.fn() },
      merchantProfile: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      merchantSubmission: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };

    prismaMock = {
      role: { findUnique: jest.fn() },
      merchantProfile: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
      merchantSubmission: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(txMock),
      ),
    };

    referenceDataMock = {
      validateReferenceSelection: jest.fn().mockResolvedValue(undefined),
    };

    mediaMock = {
      assertOwnedByUser: jest.fn().mockResolvedValue(undefined),
    };

    service = new MerchantService(
      prismaMock as unknown as PrismaService,
      referenceDataMock as unknown as ReferenceDataService,
      mediaMock as unknown as MediaService,
    );
  });

  it('AC-08: transitions DRAFT merchant profile to PENDING upon valid submission', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue({
      id: 'mp-1',
      userId: merchantUser.userId,
      status: MerchantProfileStatus.DRAFT,
    });
    txMock.merchantSubmission.findFirst
      .mockResolvedValueOnce(null) // no pending
      .mockResolvedValueOnce(null) // no draft
      .mockResolvedValueOnce(null); // nextVersionNo = 1
    txMock.merchantSubmission.create.mockResolvedValue({
      id: 'sub-1',
      versionNo: 1,
      status: MerchantSubmissionStatus.PENDING,
      submittedAt: new Date(),
    });

    const res = await service.submitForReview(merchantUser, validSubmissionDto);

    expect(res.submissionStatus).toBe(MerchantSubmissionStatus.PENDING);
    expect(res.merchantProfileStatus).toBe(MerchantProfileStatus.PENDING);
    expect(txMock.merchantProfile.update).toHaveBeenCalledWith({
      where: { id: 'mp-1' },
      data: { status: MerchantProfileStatus.PENDING },
    });
  });

  it('AC-11 / FR-PRF-07: editing an APPROVED profile creates PENDING submission WITHOUT changing live APPROVED profile', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue({
      id: 'mp-1',
      userId: merchantUser.userId,
      status: MerchantProfileStatus.APPROVED,
    });
    txMock.merchantSubmission.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ versionNo: 1 });
    txMock.merchantSubmission.create.mockResolvedValue({
      id: 'sub-2',
      versionNo: 2,
      status: MerchantSubmissionStatus.PENDING,
      submittedAt: new Date(),
    });

    const res = await service.submitForReview(merchantUser, validSubmissionDto);

    expect(res.submissionStatus).toBe(MerchantSubmissionStatus.PENDING);
    expect(res.merchantProfileStatus).toBe(MerchantProfileStatus.APPROVED);
    expect(res.isEditRequestOnApprovedProfile).toBe(true);
    expect(txMock.merchantProfile.update).not.toHaveBeenCalled();
  });

  it('AC-13: resubmitting a REJECTED profile transitions status back to PENDING', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue({
      id: 'mp-1',
      userId: merchantUser.userId,
      status: MerchantProfileStatus.REJECTED,
    });
    txMock.merchantSubmission.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ versionNo: 1 });
    txMock.merchantSubmission.create.mockResolvedValue({
      id: 'sub-2',
      versionNo: 2,
      status: MerchantSubmissionStatus.PENDING,
      submittedAt: new Date(),
    });

    const res = await service.submitForReview(merchantUser, validSubmissionDto);

    expect(res.merchantProfileStatus).toBe(MerchantProfileStatus.PENDING);
    expect(txMock.merchantProfile.update).toHaveBeenCalledWith({
      where: { id: 'mp-1' },
      data: { status: MerchantProfileStatus.PENDING },
    });
  });

  it('AC-12: rejects submission when district does not belong to selected governorate', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue({
      id: 'mp-1',
      userId: merchantUser.userId,
      status: MerchantProfileStatus.DRAFT,
    });
    referenceDataMock.validateReferenceSelection.mockRejectedValue(
      new AppException(
        HttpStatus.BAD_REQUEST,
        'DISTRICT_GOVERNORATE_MISMATCH',
        'المديرية المختارة لا تتبع المحافظة المحددة',
      ),
    );

    await expect(
      service.submitForReview(merchantUser, validSubmissionDto),
    ).rejects.toMatchObject({
      code: 'DISTRICT_GOVERNORATE_MISMATCH',
    });
  });
});
