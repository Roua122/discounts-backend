import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { PermissionCode } from '../../common/constants/roles';
import {
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ok } from '../../common/http/api-response';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ProfileService } from './profile.service';

@Controller('profile')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get()
  @RequirePermissions(PermissionCode.PROFILE_READ)
  async getOwnProfile(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.profileService.getOwnProfile(user);
    return ok(data);
  }

  @Patch()
  @RequirePermissions(PermissionCode.PROFILE_UPDATE)
  async updateOwnProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ) {
    const data = await this.profileService.updateOwnProfile(user, dto);
    return ok(data, 'تم تحديث الملف الشخصي بنجاح');
  }
}
