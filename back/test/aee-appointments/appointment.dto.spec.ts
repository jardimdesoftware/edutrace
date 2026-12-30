import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from 'src/aee-appointments/dto/appointment.dto';
import { MAX_ID } from 'src/common/parse-positive-id.pipe';

const PERIOD = {
  starts_at: '2026-11-23T13:00:00.000Z',
  ends_at: '2026-11-23T14:00:00.000Z',
};

// A coluna id_student é um int4: um id maior passaria pelo DTO e só seria
// recusado pelo banco, como erro 500.
describe('id_student do atendimento', () => {
  it('should accept the largest id the column holds', async () => {
    const dto = plainToInstance(CreateAppointmentDto, {
      ...PERIOD,
      id_student: MAX_ID,
    });

    expect(await validate(dto)).toEqual([]);
  });

  it.each([
    ['create', CreateAppointmentDto],
    ['update', UpdateAppointmentDto],
  ])('should refuse an id above the column limit on %s', async (_, Dto) => {
    const dto = plainToInstance(Dto as typeof CreateAppointmentDto, {
      ...PERIOD,
      id_student: MAX_ID + 1,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.constraints)).toEqual([
      { max: 'O campo id_student deve ser um id válido.' },
    ]);
  });
});
