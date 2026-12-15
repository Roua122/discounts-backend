import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ok } from '../../common/http/api-response';
import { ReferenceDataService } from './reference-data.service';

@Controller('reference')
export class ReferenceDataController {
  constructor(private readonly referenceDataService: ReferenceDataService) {}

  @Get('categories')
  async listCategories() {
    const data = await this.referenceDataService.listCategories(true);
    return ok(data);
  }

  @Get('governorates')
  async listGovernorates() {
    const data = await this.referenceDataService.listGovernorates(true);
    return ok(data);
  }

  @Get('governorates/:governorateId/districts')
  async listDistrictsByGovernorate(
    @Param('governorateId', new ParseUUIDPipe({ version: '4' }))
    governorateId: string,
  ) {
    const data = await this.referenceDataService.listDistrictsByGovernorate(
      governorateId,
      true,
    );
    return ok(data);
  }
}
