import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { AdminOffersController } from './admin-offers.controller';
import { MerchantOffersController } from './merchant-offers.controller';
import { OffersService } from './offers.service';

@Module({
  imports: [MediaModule, ReferenceDataModule],
  controllers: [MerchantOffersController, AdminOffersController],
  providers: [OffersService],
  exports: [OffersService],
})
export class OffersModule {}
