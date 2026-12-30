import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateScreeningDto } from './create-screening.dto';

export class UpdateScreeningDto extends PartialType(
  // O null não conta como campo ausente: ele chegaria ao banco, que o recusa.
  OmitType(CreateScreeningDto, ['email'] as const),
  { skipNullProperties: false },
) {}
