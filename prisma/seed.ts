import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { AuthProvider, PrismaClient, UserStatus } from '../src/generated/prisma/client';
import { normalizeEmail } from '../src/common/email/email-normalizer';

const ROLES = [
  { code: 'CONSUMER', name: 'مستهلك' },
  { code: 'MERCHANT', name: 'تاجر' },
  { code: 'ADMIN', name: 'مدير النظام' },
] as const;

const PERMISSIONS = [
  { code: 'profile.read', description: 'Read own personal profile' },
  { code: 'profile.update', description: 'Update own personal profile' },
  { code: 'merchant.register', description: 'Register as a merchant on the same account' },
  { code: 'merchant.profile.read', description: 'Read own merchant profile and submission status' },
  { code: 'merchant.submission.write', description: 'Create, update, and submit merchant profile drafts' },
  { code: 'merchant.offers.manage', description: 'Manage commercial offers (requires APPROVED merchant profile)' },
  { code: 'admin.merchants.review', description: 'Review, approve, or reject merchant submissions' },
  { code: 'admin.merchants.suspend', description: 'Suspend or reactivate merchant profiles' },
  { code: 'admin.offers.review', description: 'Review, approve, reject, or request changes on merchant offers and edits' },
  { code: 'admin.offers.moderate', description: 'Administratively stop or reactivate merchant offers' },
  { code: 'admin.reference.manage', description: 'Manage categories, governorates, and districts' },
  { code: 'admin.reviews.read', description: 'Read administrative review audit log' },
  { code: 'admin.users.manage', description: 'Manage admin accounts and user account status' },
] as const;

const ROLE_PERMISSIONS: Record<(typeof ROLES)[number]['code'], readonly string[]> = {
  CONSUMER: ['profile.read', 'profile.update', 'merchant.register'],
  MERCHANT: [
    'profile.read',
    'profile.update',
    'merchant.register',
    'merchant.profile.read',
    'merchant.submission.write',
    'merchant.offers.manage',
  ],
  ADMIN: PERMISSIONS.map((p) => p.code),
};

const BUSINESS_CATEGORIES = [
  'مطاعم وكافيهات',
  'سوبرماركت ومواد غذائية',
  'ملابس وأزياء',
  'إلكترونيات وهواتف',
  'صيدليات ومستلزمات طبية',
  'عطور ومستحضرات تجميل',
  'أثاث ومفروشات',
  'خدمات صيانة وتقنية',
  'تعليم ودورات',
  'صحة ولياقة بدنية',
] as const;

const GOVERNORATES_WITH_DISTRICTS: ReadonlyArray<{
  nameAr: string;
  districts: readonly string[];
}> = [
  {
    nameAr: 'أمانة العاصمة (صنعاء)',
    districts: [
      'السبعين',
      'الوحدة',
      'التحرير',
      'الصافية',
      'معين',
      'آزال',
      'شعوب',
      'بني الحارث',
      'الثورة',
      'صنعاء القديمة',
    ],
  },
  {
    nameAr: 'عدن',
    districts: [
      'صيرة (كريتر)',
      'المعلا',
      'التواهي',
      'خور مكسر',
      'الشيخ عثمان',
      'المنصورة',
      'دار سعد',
      'البريقة',
    ],
  },
  {
    nameAr: 'تعز',
    districts: ['القاهرة', 'المظفر', 'صالة', 'التعزية'],
  },
  {
    nameAr: 'حضرموت',
    districts: ['المكلا', 'سيئون', 'الشحر', 'تريم'],
  },
  {
    nameAr: 'إب',
    districts: ['الظهار', 'المشنة', 'جبلة', 'يريم'],
  },
  {
    nameAr: 'الحديدة',
    districts: ['الحوك', 'الحالي', 'الميناء'],
  },
  {
    nameAr: 'مأرب',
    districts: ['مدينة مأرب', 'الوادي'],
  },
];

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'];
  if (!connectionString) {
    throw new Error('DATABASE_URL is not defined');
  }

  const useSsl =
    process.env['DB_SSL'] === 'true' ||
    connectionString.includes('render.com') ||
    connectionString.includes('sslmode=require');

  const adapter = new PrismaPg({
    connectionString,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  const prisma = new PrismaClient({ adapter });

  try {
    // 1. Seed Roles
    const roleMap = new Map<string, string>();
    for (const role of ROLES) {
      const saved = await prisma.role.upsert({
        where: { code: role.code },
        update: { name: role.name },
        create: { code: role.code, name: role.name },
      });
      roleMap.set(role.code, saved.id);
    }

    // 2. Seed Permissions
    const permMap = new Map<string, string>();
    for (const perm of PERMISSIONS) {
      const saved = await prisma.permission.upsert({
        where: { code: perm.code },
        update: { description: perm.description },
        create: { code: perm.code, description: perm.description },
      });
      permMap.set(perm.code, saved.id);
    }

    // 3. Seed RolePermissions
    for (const [roleCode, permCodes] of Object.entries(ROLE_PERMISSIONS)) {
      const roleId = roleMap.get(roleCode);
      if (!roleId) continue;

      for (const permCode of permCodes) {
        const permissionId = permMap.get(permCode);
        if (!permissionId) continue;

        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId, permissionId } },
          update: {},
          create: { roleId, permissionId },
        });
      }
    }

    // 4. Seed Business Categories
    for (const nameAr of BUSINESS_CATEGORIES) {
      await prisma.businessCategory.upsert({
        where: { nameAr },
        update: { isActive: true },
        create: { nameAr, isActive: true },
      });
    }

    // 5. Seed Governorates & Districts
    for (const gov of GOVERNORATES_WITH_DISTRICTS) {
      const savedGov = await prisma.governorate.upsert({
        where: { nameAr: gov.nameAr },
        update: { isActive: true },
        create: { nameAr: gov.nameAr, isActive: true },
      });

      for (const distName of gov.districts) {
        await prisma.district.upsert({
          where: {
            governorateId_nameAr: {
              governorateId: savedGov.id,
              nameAr: distName,
            },
          },
          update: { isActive: true },
          create: {
            governorateId: savedGov.id,
            nameAr: distName,
            isActive: true,
          },
        });
      }
    }

    // 6. Seed Default Admin User (internal authorized bootstrap per FR-ADM-04)
    const rawAdminEmail = process.env['SEED_ADMIN_EMAIL'] ?? 'admin@discounts.ye';
    const normalizedAdminEmail = normalizeEmail(rawAdminEmail);
    const adminRoleId = roleMap.get('ADMIN');

    if (adminRoleId) {
      const adminUser = await prisma.user.upsert({
        where: { emailNormalized: normalizedAdminEmail },
        update: { status: UserStatus.ACTIVE },
        create: {
          email: normalizedAdminEmail,
          emailNormalized: normalizedAdminEmail,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      });

      await prisma.userProfile.upsert({
        where: { userId: adminUser.id },
        update: {},
        create: {
          userId: adminUser.id,
          fullName: 'مدير النظام',
        },
      });

      await prisma.authIdentity.upsert({
        where: {
          provider_providerSubject: {
            provider: AuthProvider.EMAIL,
            providerSubject: normalizedAdminEmail,
          },
        },
        update: {},
        create: {
          userId: adminUser.id,
          provider: AuthProvider.EMAIL,
          providerSubject: normalizedAdminEmail,
        },
      });

      await prisma.userRole.upsert({
        where: {
          userId_roleId: {
            userId: adminUser.id,
            roleId: adminRoleId,
          },
        },
        update: {},
        create: {
          userId: adminUser.id,
          roleId: adminRoleId,
        },
      });

      console.log(`Seeded admin account: ${normalizedAdminEmail}`);
    }

    console.log('Database seed completed successfully.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});
