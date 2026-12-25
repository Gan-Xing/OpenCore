import { Module } from '@nestjs/common';
import { DatabaseModule } from '@opencore/database';
import { SupplyController } from './supply.controller';
import { SupplyService } from './supply.service';

@Module({
  imports: [DatabaseModule],
  controllers: [SupplyController],
  providers: [SupplyService],
})
export class BusinessSupplyModule {}
