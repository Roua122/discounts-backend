import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { MerchantController } from './merchant.controller';
import { MerchantService } from './merchant.service';

@Module({
  imports: [ReferenceDataModule, MediaModule],
  controllers: [MerchantController],
  providers: [MerchantService],
  exports: [MerchantService],
})
export class MerchantModule {}
