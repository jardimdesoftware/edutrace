import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Request,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AllowLevels } from 'src/auth/decorators/allow-levels.decorator';
import { AuthenticatedRequest } from 'src/comments/types/express';
import { LEVELS } from 'src/constants';
import { AuditLogsService } from './audit-logs.service';
import { DOWNLOAD_REGISTER_THROTTLE } from './audit-logs.throttle';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { RegisterDownloadDto } from './dto/register-download.dto';

@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @AllowLevels(LEVELS.ADMIN)
  @Get()
  list(@Query() query: ListAuditLogsQueryDto) {
    return this.auditLogsService.list(query);
  }

  @AllowLevels(LEVELS.ADMIN)
  @Get('export')
  export(@Query() query: ListAuditLogsQueryDto) {
    return this.auditLogsService.export(query);
  }

  // Quem gera o relatório do estudante (os mesmos papéis de GET
  // /reports/:email) ou a agenda em PDF.
  @AllowLevels(
    LEVELS.PROFISSIONAL_EDUCACAO,
    LEVELS.PROFISSIONAL_SAUDE,
    LEVELS.PROFISSIONAL_NAPNE,
    LEVELS.PROFESSOR_AEE,
  )
  @Throttle(DOWNLOAD_REGISTER_THROTTLE)
  @HttpCode(204)
  @Post('downloads')
  async registerDownload(
    @Body() dto: RegisterDownloadDto,
    @Request() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.auditLogsService.registerDownload(dto, request.user.roles);
  }
}
