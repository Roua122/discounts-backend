import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PermissionCode, RoleCode } from '../../common/constants/roles';
import {
  RequirePermissions,
  Roles,
} from '../../common/decorators/auth.decorators';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ok } from '../../common/http/api-response';
import {
  CreateCategoryDto,
  CreateDistrictDto,
  CreateGovernorateDto,
  UpdateCategoryDto,
  UpdateDistrictDto,
  UpdateGovernorateDto,
} from './dto/reference-data.dto';
import { ReferenceDataService } from './reference-data.service';

@Controller('admin/reference')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleCode.ADMIN)
@RequirePermissions(PermissionCode.ADMIN_REFERENCE_MANAGE)
export class AdminReferenceDataController {
  constructor(private readonly referenceDataService: ReferenceDataService) {}

  @Get('categories')
  async listAllCategories() {
    const data = await this.referenceDataService.listCategories(false);
    return ok(data);
  }

  @Post('categories')
  async createCategory(@Body() dto: CreateCategoryDto) {
    const data = await this.referenceDataService.createCategory(dto);
    return ok(data, 'تم إضافة التصنيف بنجاح');
  }

  @Patch('categories/:id')
  async updateCategory(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    const data = await this.referenceDataService.updateCategory(id, dto);
    return ok(data, 'تم تحديث التصنيف بنجاح');
  }

  @Get('governorates')
  async listAllGovernorates() {
    const data = await this.referenceDataService.listGovernorates(false);
    return ok(data);
  }

  @Post('governorates')
  async createGovernorate(@Body() dto: CreateGovernorateDto) {
    const data = await this.referenceDataService.createGovernorate(dto);
    return ok(data, 'تم إضافة المحافظة بنجاح');
  }

  @Patch('governorates/:id')
  async updateGovernorate(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateGovernorateDto,
  ) {
    const data = await this.referenceDataService.updateGovernorate(id, dto);
    return ok(data, 'تم تحديث المحافظة بنجاح');
  }

  @Get('governorates/:governorateId/districts')
  async listAllDistrictsByGovernorate(
    @Param('governorateId', new ParseUUIDPipe({ version: '4' }))
    governorateId: string,
  ) {
    const data = await this.referenceDataService.listDistrictsByGovernorate(
      governorateId,
      false,
    );
    return ok(data);
  }

  @Post('districts')
  async createDistrict(@Body() dto: CreateDistrictDto) {
    const data = await this.referenceDataService.createDistrict(dto);
    return ok(data, 'تم إضافة المديرية بنجاح');
  }

  @Patch('districts/:id')
  async updateDistrict(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateDistrictDto,
  ) {
    const data = await this.referenceDataService.updateDistrict(id, dto);
    return ok(data, 'تم تحديث المديرية بنجاح');
  }
}
