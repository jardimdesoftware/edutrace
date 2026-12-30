import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateAnamnesisDto } from './create-anamnesis.dto';

export class UpdateAnamnesisDto extends PartialType(
  // O null não conta como campo ausente: ele chegaria ao banco, que o recusa.
  OmitType(CreateAnamnesisDto, ['email'] as const),
  { skipNullProperties: false },
) {}
