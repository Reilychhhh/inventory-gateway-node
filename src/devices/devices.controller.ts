import {
  Controller,
  Get,
  Query,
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
import {
  DevicesService,
  type DeviceListResponse,
} from './devices.service';
import { ListDevicesQueryDto } from './dto/list-devices-query.dto';

@ApiTags('Devices')
@ApiBearerAuth('access-token')
@Controller('devices')
@UseGuards(JwtAuthGuard)
export class DevicesController {
  constructor(
    private readonly devicesService: DevicesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Consultar equipos y software del tenant autenticado',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDevicesQueryDto,
  ): Promise<DeviceListResponse> {
    return this.devicesService.list(
      user.tenantId,
      query,
    );
  }
}