import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { OfferReviewDecision } from '../../generated/prisma/client';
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
import {
  AdminReactivateOfferDto,
  AdminStopOfferDto,
  ApproveOfferDto,
  ListAdminOffersQueryDto,
  ListOfferReviewsQueryDto,
  RejectOfferDto,
  RequestOfferChangesDto,
} from './dto/admin-offers.dto';
import { OffersService } from './offers.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleCode.ADMIN)
export class AdminOffersController {
  constructor(private readonly offersService: OffersService) {}

  @Get('offers/stats')
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async getOfferStats() {
    const data = await this.offersService.getAdminOfferStats();
    return ok(data);
  }

  @Get('offers')
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async listOffers(@Query() query: ListAdminOffersQueryDto) {
    const { items, total } = await this.offersService.listAdminOffers(query);
    return paginated(items, total, query.page, query.limit);
  }

  @Get('offers/:offerId')
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async getOfferDetails(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
  ) {
    const data = await this.offersService.getAdminOfferDetails(offerId);
    return ok(data);
  }

  @Post('offers/:offerId/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async approveOffer(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: ApproveOfferDto,
  ) {
    const result = await this.offersService.approveOffer(offerId, admin, dto);
    const message =
      result.decision === OfferReviewDecision.APPROVE_EDIT
        ? 'تم اعتماد تعديل العرض وتحديث النسخة المنشورة بنجاح'
        : 'تم اعتماد العرض بنجاح';
    return ok(result.offer, message);
  }

  @Post('offers/:offerId/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async rejectOffer(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: RejectOfferDto,
  ) {
    const result = await this.offersService.rejectOffer(offerId, admin, dto);
    const message =
      result.decision === OfferReviewDecision.REJECT_EDIT
        ? 'تم رفض تعديل العرض مع تسجيل السبب وبقيت النسخة المعتمدة سارية'
        : 'تم رفض العرض مع تسجيل السبب';
    return ok(result.offer, message);
  }

  @Post('offers/:offerId/request-changes')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async requestChanges(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: RequestOfferChangesDto,
  ) {
    const result = await this.offersService.requestOfferChanges(
      offerId,
      admin,
      dto,
    );
    const message =
      result.decision === OfferReviewDecision.REQUEST_EDIT_CHANGES
        ? 'تم إرسال ملاحظات التعديل للتاجر وبقيت النسخة المعتمدة سارية'
        : 'تم إرسال طلب تعديل العرض مع الملاحظات للتاجر';
    return ok(result.offer, message);
  }

  @Post('offers/:offerId/stop')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_MODERATE)
  async stopOffer(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: AdminStopOfferDto,
  ) {
    const data = await this.offersService.adminStopOffer(offerId, admin, dto);
    return ok(data, 'تم إيقاف العرض إدارياً بنجاح');
  }

  @Post('offers/:offerId/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_MODERATE)
  async reactivateOffer(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: AdminReactivateOfferDto,
  ) {
    const data = await this.offersService.adminReactivateOffer(
      offerId,
      admin,
      dto,
    );
    return ok(data, 'تم إعادة تفعيل العرض إدارياً بنجاح');
  }

  @Get('offer-reviews')
  @RequirePermissions(PermissionCode.ADMIN_REVIEWS_READ)
  async listOfferReviews(@Query() query: ListOfferReviewsQueryDto) {
    const { items, total } = await this.offersService.listOfferReviews(query);
    return paginated(items, total, query.page, query.limit);
  }
}
