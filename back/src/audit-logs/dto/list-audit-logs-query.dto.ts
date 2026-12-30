import { ApiPropertyOptional } from '@nestjs/swagger';
import { AuditAction } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateBy,
} from 'class-validator';
import { SINGLE_LINE_PATTERN } from 'src/common/dto-fields';
import { MAX_ID } from 'src/common/parse-positive-id.pipe';
import { AUDIT_LOG_MAX_PAGE, AUDIT_LOG_SEARCH_MAX_LENGTH } from 'src/constants';

// O ISO 8601 aceita formas que o Date do JavaScript não lê (a semana 2026-W01,
// a data sem traços), e a data inválida responderia 500 na consulta.
function IsReadableDate() {
  return ValidateBy({
    name: 'isReadableDate',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && !Number.isNaN(Date.parse(value)),
      defaultMessage: (args) =>
        `${args?.property} deve ser uma data como 2026-10-17 ou 2026-10-17T03:00:00.000Z.`,
    },
  });
}

export class ListAuditLogsQueryDto {
  @ApiPropertyOptional({
    description: 'Busca no nome e no e-mail de quem fez, na tabela e na rota.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(AUDIT_LOG_SEARCH_MAX_LENGTH)
  @Matches(SINGLE_LINE_PATTERN)
  search?: string;

  @ApiPropertyOptional({ enum: AuditAction })
  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @ApiPropertyOptional({ description: 'Nome do model, como User ou Comments.' })
  @IsOptional()
  @Matches(/^[A-Za-z]{1,50}$/)
  entity?: string;

  @ApiPropertyOptional({
    description:
      'Id do registro alterado. Cada tabela tem a própria numeração, então use junto com entity.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  entity_id?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  actor_id?: number;

  @ApiPropertyOptional({ description: 'Início do período (ISO 8601).' })
  @IsOptional()
  @IsISO8601({ strict: true })
  @IsReadableDate()
  from?: string;

  @ApiPropertyOptional({ description: 'Fim do período (ISO 8601).' })
  @IsOptional()
  @IsISO8601({ strict: true })
  @IsReadableDate()
  to?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(AUDIT_LOG_MAX_PAGE)
  page?: number;
}
