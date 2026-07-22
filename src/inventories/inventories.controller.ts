import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreateInventoryDto } from './dto/create-inventory.dto';
import {
  InventoriesService,
  type InventoryIngestionResult,
} from './inventories.service';

@ApiTags('Inventories')
@ApiBearerAuth('access-token')
@Controller('inventories')
@UseGuards(JwtAuthGuard)
export class InventoriesController {
  constructor(
    private readonly inventoriesService: InventoriesService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Crear o reemplazar el inventario de un equipo',
  })
  ingest(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateInventoryDto,
  ): Promise<InventoryIngestionResult> {
    return this.inventoriesService.ingest(
      user.tenantId,
      dto,
    );
  }
}