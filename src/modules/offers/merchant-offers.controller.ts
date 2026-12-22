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
import { PermissionCode } from '../../common/constants/roles';
import {
  CurrentUser,
  RequireApprovedMerchant,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ok } from '../../common/http/api-response';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import {
  CreateOfferDto,
  ListMerchantOffersQueryDto,
  StopOfferDto,
  UpdateOfferDto,
} from './dto/merchant-offers.dto';
import { OffersService } from './offers.service';

@Controller('merchant/offers')
@UseGuards(JwtAuthGuard, RolesGuard)
@RequireApprovedMerchant()
@RequirePermissions(PermissionCode.MERCHANT_OFFERS_MANAGE)
export class MerchantOffersController {
  constructor(private readonly offersService: OffersService) {}

  @Get('defaults')
  async getCreationDefaults(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.offersService.getOfferCreationDefaults(user);
    return ok(data);
  }

  @Post()
  async createOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOfferDto,
  ) {
    const data = await this.offersService.createOffer(user, dto);
    return ok(data, 'تم إنشاء العرض وإرساله للمراجعة الإدارية بنجاح');
  }

  @Get()
  async listOwnOffers(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListMerchantOffersQueryDto,
  ) {
    const { items, total, stats } = await this.offersService.listMerchantOffers(
      user,
      query,
    );
    return ok({
      items,
      stats,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: query.limit > 0 ? Math.ceil(total / query.limit) : 0,
      },
    });
  }

  @Get(':offerId')
  async getOwnOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
  ) {
    const data = await this.offersService.getMerchantOffer(user, offerId);
    return ok(data);
  }

  @Patch(':offerId')
  async updateOwnOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @Body() dto: UpdateOfferDto,
  ) {
    const result = await this.offersService.updateMerchantOffer(
      user,
      offerId,
      dto,
    );
    const message = result.wasApproved
      ? 'تم تعديل العرض وإخفاؤه مؤقتاً لحين اعتماد التعديل من الإدارة'
      : 'تم تحديث العرض وإعادة إرساله للمراجعة الإدارية بنجاح';
    return ok(result.offer, message);
  }

  @Post(':offerId/stop')
  @HttpCode(HttpStatus.OK)
  async stopOwnOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
    @Body() dto: StopOfferDto,
  ) {
    const data = await this.offersService.stopMerchantOffer(user, offerId, dto);
    return ok(data, 'تم إيقاف العرض مؤقتاً بنجاح');
  }

  @Post(':offerId/reactivate')
  @HttpCode(HttpStatus.OK)
  async reactivateOwnOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('offerId', new ParseUUIDPipe({ version: '4' })) offerId: string,
  ) {
    const data = await this.offersService.reactivateMerchantOffer(
      user,
      offerId,
    );
    return ok(data, 'تم إعادة تفعيل العرض بنجاح');
  }
}
