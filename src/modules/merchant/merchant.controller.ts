import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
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
  SaveMerchantDraftDto,
  SubmitMerchantSubmissionDto,
} from './dto/merchant-submission.dto';
import { MerchantService } from './merchant.service';

@Controller('merchant')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MerchantController {
  constructor(private readonly merchantService: MerchantService) {}

  @Post('register')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionCode.MERCHANT_REGISTER)
  async registerAsMerchant(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.merchantService.registerAsMerchant(user);
    return ok(
      data,
      data.created
        ? 'تم تفعيل مسار التسجيل كتاجر بنجاح، يمكنك الآن إكمال ملفك التجاري'
        : 'الملف التجاري موجود مسبقاً على هذا الحساب',
    );
  }

  @Get('profile')
  async getOwnMerchantProfile(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.merchantService.getOwnMerchantProfile(user);
    return ok(data);
  }

  @Put('submission/draft')
  async saveDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveMerchantDraftDto,
  ) {
    const data = await this.merchantService.saveDraft(user, dto);
    return ok(data, 'تم حفظ مسودة الملف التجاري بنجاح');
  }

  @Post('submission/submit')
  @HttpCode(HttpStatus.OK)
  async submitForReview(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitMerchantSubmissionDto,
  ) {
    const data = await this.merchantService.submitForReview(user, dto);
    return ok(data, 'تم إرسال الملف التجاري للمراجعة الإدارية بنجاح');
  }

  /**
   * UC-11 / FR-ROLE-06 / AC-09 verification endpoint:
   * Confirms whether the authenticated merchant currently holds active commercial permissions.
   */
  @Get('commercial-access')
  @RequireApprovedMerchant()
  checkCommercialAccess(@CurrentUser() user: AuthenticatedUser) {
    return ok({
      eligible: true,
      merchantProfileId: user.merchantProfileId,
      merchantProfileStatus: user.merchantProfileStatus,
    });
  }
}
