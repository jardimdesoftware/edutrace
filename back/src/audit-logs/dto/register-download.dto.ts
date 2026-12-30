import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { MAX_ID } from 'src/common/parse-positive-id.pipe';

// Os PDFs são montados no navegador, então o front avisa o download aqui antes
// de salvar o arquivo.
export const DOWNLOADABLE_DOCUMENTS = ['StudentReport', 'AeeAgenda'] as const;

export class RegisterDownloadDto {
  @ApiProperty({ enum: DOWNLOADABLE_DOCUMENTS })
  @IsIn(DOWNLOADABLE_DOCUMENTS)
  entity: (typeof DOWNLOADABLE_DOCUMENTS)[number];

  @ApiPropertyOptional({
    description:
      'Id do estudante, obrigatório no relatório e ignorado na agenda.',
  })
  @ValidateIf((dto: RegisterDownloadDto) => dto.entity === 'StudentReport')
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ID)
  entity_id: number;
}
