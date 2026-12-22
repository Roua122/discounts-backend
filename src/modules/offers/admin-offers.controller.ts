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
    const data = await this.offersService.approveOffer(offerId, admin, dto);
    return ok(data, 'تم اعتماد العرض بنجاح');
  }

  @Post('offers/:offerId/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async rejectOffer(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: RejectOfferDto,
  ) {
    const data = await this.offersService.rejectOffer(offerId, admin, dto);
    return ok(data, 'تم رفض العرض مع تسجيل السبب');
  }

  @Post('offers/:offerId/request-changes')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.ADMIN_OFFERS_REVIEW)
  async requestChanges(
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body() dto: RequestOfferChangesDto,
  ) {
    const data = await this.offersService.requestOfferChanges(
      offerId,
      admin,
      dto,
    );
    return ok(data, 'تم إرسال طلب تعديل العرض مع الملاحظات للتاجر');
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
    return ok(data, 'تم إيقاف العرض نهائياً بقرار إداري بنجاح');
  }

  @Get('offer-reviews')
  @RequirePermissions(PermissionCode.ADMIN_REVIEWS_READ)
  async listOfferReviews(@Query() query: ListOfferReviewsQueryDto) {
    const { items, total } = await this.offersService.listOfferReviews(query);
    return paginated(items, total, query.page, query.limit);
  }
}
