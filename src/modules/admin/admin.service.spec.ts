import {
  MerchantProfileStatus,
  MerchantReviewDecision,
  MerchantSubmissionStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { RoleCode } from '../../common/constants/roles';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminService } from './admin.service';

describe('AdminService (FEAT-001 UC-07, UC-12, FR-ADM-01..05)', () => {
  let service: AdminService;
  let prismaMock: {
    $transaction: jest.Mock;
  };
  let txMock: {
    merchantProfile: { findUnique: jest.Mock; update: jest.Mock };
    merchantSubmission: { findFirst: jest.Mock; update: jest.Mock };
    merchantReview: { create: jest.Mock };
    user: { findUnique: jest.Mock; update: jest.Mock };
    userSession: { findMany: jest.Mock; updateMany: jest.Mock };
    refreshToken: { updateMany: jest.Mock };
  };

  const adminUser: AuthenticatedUser = {
    userId: 'admin-1',
    sessionId: 'session-admin',
    email: 'admin@discounts.ye',
    status: UserStatus.ACTIVE,
    selectedRole: RoleCode.ADMIN,
    roles: [RoleCode.ADMIN],
    permissions: [
      'admin.merchants.review',
      'admin.merchants.suspend',
      'admin.reviews.read',
      'admin.users.manage',
    ],
    merchantProfileId: null,
    merchantProfileStatus: null,
  };

  beforeEach(() => {
    txMock = {
      merchantProfile: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      merchantSubmission: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      merchantReview: {
        create: jest.fn().mockResolvedValue({
          id: 'rev-1',
          decidedAt: new Date(),
          reason: null,
        }),
      },
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      userSession: {
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      refreshToken: {
        updateMany: jest.fn(),
      },
    };

    prismaMock = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(txMock),
      ),
    };

    service = new AdminService(prismaMock as unknown as PrismaService);
  });

  it('UC-07: approves PENDING submission, promotes fields to MerchantProfile, and writes audit log', async () => {
    txMock.merchantProfile.findUnique.mockResolvedValue({
      id: 'mp-1',
      status: MerchantProfileStatus.PENDING,
    });
    txMock.merchantSubmission.findFirst.mockResolvedValue({
      id: 'sub-1',
      status: MerchantSubmissionStatus.PENDING,
      businessName: 'متجر النخبة',
      businessCategoryId: 'cat-1',
      governorateId: 'gov-1',
      districtId: 'dist-1',
      detailedAddress: 'الزبيري',
      contactPhone: '+967771112223',
      whatsappPhone: null,
      businessImageAssetId: null,
      websiteUrl: null,
    });
    txMock.merchantProfile.update.mockResolvedValue({
      id: 'mp-1',
      status: MerchantProfileStatus.APPROVED,
    });

    const res = await service.approveMerchant('mp-1', adminUser, {});

    expect(res.newStatus).toBe(MerchantProfileStatus.APPROVED);
    expect(txMock.merchantReview.create).toHaveBeenCalledWith({
      data: {
        merchantProfileId: 'mp-1',
        submissionId: 'sub-1',
        reviewerUserId: adminUser.userId,
        decision: MerchantReviewDecision.APPROVE,
        previousStatus: MerchantProfileStatus.PENDING,
        newStatus: MerchantProfileStatus.APPROVED,
        reason: null,
      },
    });
  });

  it('FR-ADM-02 / BR-09: rejects PENDING submission with mandatory reason without suspending personal account', async () => {
    txMock.merchantProfile.findUnique.mockResolvedValue({
      id: 'mp-1',
      status: MerchantProfileStatus.PENDING,
    });
    txMock.merchantSubmission.findFirst.mockResolvedValue({
      id: 'sub-1',
      status: MerchantSubmissionStatus.PENDING,
    });

    const res = await service.rejectMerchant('mp-1', adminUser, {
      reason: 'يرجى توضيح العنوان التفصيلي',
    });

    expect(res.newStatus).toBe(MerchantProfileStatus.REJECTED);
    expect(res.reason).toBe('يرجى توضيح العنوان التفصيلي');
    expect(txMock.user.update).not.toHaveBeenCalled();
  });

  it('UC-12: suspends APPROVED merchant profile and records SUSPEND audit log', async () => {
    txMock.merchantProfile.findUnique.mockResolvedValue({
      id: 'mp-1',
      status: MerchantProfileStatus.APPROVED,
    });

    const res = await service.suspendMerchant('mp-1', adminUser, {
      reason: 'مخالفة شروط النشر',
    });

    expect(res.newStatus).toBe(MerchantProfileStatus.SUSPENDED);
    expect(txMock.merchantReview.create).toHaveBeenCalledWith({
      data: {
        merchantProfileId: 'mp-1',
        submissionId: null,
        reviewerUserId: adminUser.userId,
        decision: MerchantReviewDecision.SUSPEND,
        previousStatus: MerchantProfileStatus.APPROVED,
        newStatus: MerchantProfileStatus.SUSPENDED,
        reason: 'مخالفة شروط النشر',
      },
    });
  });

  it('NFR-05: suspending a user account immediately revokes all active sessions', async () => {
    txMock.user.findUnique.mockResolvedValue({
      id: 'user-target',
      email: 'target@example.com',
      status: UserStatus.ACTIVE,
    });
    txMock.user.update.mockResolvedValue({
      id: 'user-target',
      email: 'target@example.com',
      status: UserStatus.SUSPENDED,
      updatedAt: new Date(),
    });
    txMock.userSession.findMany.mockResolvedValue([
      { id: 'sess-1' },
      { id: 'sess-2' },
    ]);

    const res = await service.updateUserStatus(
      'user-target',
      { status: UserStatus.SUSPENDED },
      adminUser,
    );

    expect(res.status).toBe(UserStatus.SUSPENDED);
    expect(txMock.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['sess-1', 'sess-2'] } },
      }),
    );
  });
});
