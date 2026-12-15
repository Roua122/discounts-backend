import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/auth.decorators';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ok } from '../../common/http/api-response';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { AuthService } from './auth.service';
import { GoogleAuthDto, LinkGoogleDto } from './dto/google-auth.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import {
  RequestAdminEmailAuthDto,
  RequestEmailAuthDto,
} from './dto/request-email-auth.dto';
import { VerifyEmailAuthDto } from './dto/verify-email-auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('email/request')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async requestEmailAuth(@Body() dto: RequestEmailAuthDto) {
    const data = await this.authService.requestEmailAuth(dto);
    return ok(data);
  }

  @Post('admin/email/request')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async requestAdminEmailAuth(@Body() dto: RequestAdminEmailAuthDto) {
    const data = await this.authService.requestAdminEmailAuth(dto);
    return ok(data);
  }

  @Post('email/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyEmailAuth(@Body() dto: VerifyEmailAuthDto) {
    const data = await this.authService.verifyEmailAuth(dto);
    return ok(data, 'تمت المصادقة بنجاح');
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async authenticateWithGoogle(@Body() dto: GoogleAuthDto) {
    const data = await this.authService.authenticateWithGoogle(dto);
    return ok(data, 'تمت المصادقة عبر Google بنجاح');
  }

  @Post('google/link')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async linkGoogleIdentity(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: LinkGoogleDto,
  ) {
    const data = await this.authService.linkGoogleIdentity(user, dto);
    return ok(data, 'تم ربط حساب Google بنجاح');
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async refreshTokens(@Body() dto: RefreshTokenDto) {
    const data = await this.authService.refreshTokens(dto);
    return ok(data, 'تم تجديد الجلسة بنجاح');
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logout(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.authService.logout(user);
    return ok(data, 'تم تسجيل الخروج بنجاح');
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.authService.getMe(user);
    return ok(data);
  }
}
