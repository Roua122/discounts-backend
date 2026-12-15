import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PermissionCode, RoleCode } from '../../common/constants/roles';
import {
  CurrentUser,
  RequirePermissions,
  Roles,
} from '../../common/decorators/auth.decorators';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ok, paginated } from '../../common/http/api-response';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AdminService } from './admin.service';
import {
  ApproveMerchantDto,
  CreateAdminUserDto,
  ListMerchantsQueryDto,
  ListReviewsQueryDto,
  ReactivateMerchantDto,
  RejectMerchantDto,
  SuspendMerchantDto,
  UpdateUserStatusDto,
} from './dto/admin-merchant.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleCode.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('merchants/stats')
  @RequirePermissions(PermissionCode.ADMIN_MERCHANTS_REVIEW)
  async getMerchantStats() {
    const data = await this.adminService.getMerchantStats();
    return ok(data);
  }

  @Get('merchants')
  @RequirePermissions(PermissionCode.ADMIN_MERCHANTS_REVIEW)
  async listMerchants(@Query() query: ListMerchantsQueryDto) {
    const { items, total } = await this.adminService.listMerchants(query);
    return paginated(items, total, query.page, query.limit);
  }

  @Get('merchants/:merchantProfileId')
  @RequirePermissions(PermissionCode.ADMIN_MERCHANTS_REVIEW)
  async getMerchantDetails(
    @Param('merchantProfileId', new ParseUUIDPipe({ version: '4' }))
    merchantProfileId: string,
  ) {
    const data = await this.adminService.getMerchantDetails(merchantProfileId);
    return ok(data);
  }

  @Post('merchants/:merchantProfileId/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_MERCHANTS_REVIEW)
  async approveMerchant(
    @Param('merchantProfileId', new ParseUUIDPipe({ version: '4' }))
    merchantProfileId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: ApproveMerchantDto,
  ) {
    const data = await this.adminService.approveMerchant(
      merchantProfileId,
      admin,
      dto,
    );
    return ok(data, 'تم اعتماد الملف التجاري بنجاح');
  }

  @Post('merchants/:merchantProfileId/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_MERCHANTS_REVIEW)
  async rejectMerchant(
    @Param('merchantProfileId', new ParseUUIDPipe({ version: '4' }))
    merchantProfileId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: RejectMerchantDto,
  ) {
    const data = await this.adminService.rejectMerchant(
      merchantProfileId,
      admin,
      dto,
    );
    return ok(data, 'تم رفض الملف التجاري مع تسجيل السبب');
  }

  @Post('merchants/:merchantProfileId/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_MERCHANTS_SUSPEND)
  async suspendMerchant(
    @Param('merchantProfileId', new ParseUUIDPipe({ version: '4' }))
    merchantProfileId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: SuspendMerchantDto,
  ) {
    const data = await this.adminService.suspendMerchant(
      merchantProfileId,
      admin,
      dto,
    );
    return ok(data, 'تم تعليق الصلاحيات التجارية للملف بنجاح');
  }

  @Post('merchants/:merchantProfileId/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_MERCHANTS_SUSPEND)
  async reactivateMerchant(
    @Param('merchantProfileId', new ParseUUIDPipe({ version: '4' }))
    merchantProfileId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: ReactivateMerchantDto,
  ) {
    const data = await this.adminService.reactivateMerchant(
      merchantProfileId,
      admin,
      dto,
    );
    return ok(data, 'تم إعادة تفعيل الملف التجاري بنجاح');
  }

  @Get('reviews')
  @RequirePermissions(PermissionCode.ADMIN_REVIEWS_READ)
  async listReviews(@Query() query: ListReviewsQueryDto) {
    const { items, total } = await this.adminService.listReviews(query);
    return paginated(items, total, query.page, query.limit);
  }

  @Get('users')
  @RequirePermissions(PermissionCode.ADMIN_USERS_MANAGE)
  async listAdminUsers() {
    const data = await this.adminService.listAdminUsers();
    return ok(data);
  }

  @Post('users')
  @RequirePermissions(PermissionCode.ADMIN_USERS_MANAGE)
  async createOrGrantAdminUser(@Body() dto: CreateAdminUserDto) {
    const data = await this.adminService.createOrGrantAdminUser(dto);
    return ok(data, 'تم تعيين صلاحية الإدارة بنجاح');
  }

  @Patch('users/:userId/status')
  @RequirePermissions(PermissionCode.ADMIN_USERS_MANAGE)
  async updateUserStatus(
    @Param('userId', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() admin: AuthenticatedUser,
  ) {
    const data = await this.adminService.updateUserStatus(userId, dto, admin);
    return ok(data, 'تم تحديث حالة الحساب بنجاح');
  }
}
