import { BadRequestException, Type } from '@nestjs/common';
import { CreateAnamnesisDto } from 'src/anamnesis/dto/create-anamnesis.dto';
import { UpdateAnamnesisDto } from 'src/anamnesis/dto/update-anamnesis.dto';
import {
  FORM_ANSWER_MAX_LENGTH,
  FORM_ANSWERS_MAX_DEPTH,
  FORM_ANSWERS_MAX_KEYS,
} from 'src/common/form-answers';
import { createValidationPipe } from 'src/common/validation-pipe';
import { CreateScreeningDto } from 'src/screenings/dto/create-screening.dto';
import { UpdateScreeningDto } from 'src/screenings/dto/update-screening.dto';

const SCREENING_FIELDS = [
  'specific_need',
  'physical_disability',
  'visual_impairment',
  'hearing_impairment',
  'global_disorder',
];
const ANAMNESIS_FIELDS = [
  'identification',
  'family_data',
  'family_conditions',
  'mother_background',
  'verbal_language_three_years',
  'development',
  'school_information',
  'sexuality',
  'student_assessment',
  'student_development',
];
const FIELDS: [string, Type][] = [
  ...SCREENING_FIELDS.map((field): [string, Type] => [
    field,
    UpdateScreeningDto,
  ]),
  ...ANAMNESIS_FIELDS.map((field): [string, Type] => [
    field,
    UpdateAnamnesisDto,
  ]),
];

const validate = (metatype: Type, value: object) =>
  createValidationPipe().transform(value, { type: 'body', metatype });

const nested = (depth: number): object =>
  depth === 1 ? { resposta: 'Sim' } : { grupo: nested(depth - 1) };

const manyKeys = (count: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`campo${i}`, '']),
  );

describe.each(FIELDS)('answers of the form in %s', (field, dto) => {
  it.each([
    ['the usual answers', { a: true, b: 'Sim', c: { d: { e: 'Não' } } }],
    ['blank answers', { a: '', b: false, c: null, d: 3 }],
    ['the longest text', { a: 'x'.repeat(FORM_ANSWER_MAX_LENGTH) }],
    ['line breaks and emoji', { a: 'linha 1\r\n\tlinha 2 \u{1F600}' }],
    ['the deepest object', nested(FORM_ANSWERS_MAX_DEPTH)],
    ['the largest number of keys', manyKeys(FORM_ANSWERS_MAX_KEYS)],
  ])('should accept %s', async (_, answers) => {
    await expect(validate(dto, { [field]: answers })).resolves.toEqual({
      [field]: answers,
    });
  });

  it.each([
    ['null', null],
    ['an empty object', {}],
    ['a text above the limit', { a: 'x'.repeat(FORM_ANSWER_MAX_LENGTH + 1) }],
    ['an object too deep', nested(FORM_ANSWERS_MAX_DEPTH + 1)],
    ['an object nested hundreds of times', nested(500)],
    ['too many keys', manyKeys(FORM_ANSWERS_MAX_KEYS + 1)],
    ['a key too long', { ['x'.repeat(101)]: true }],
    ['a list', { a: ['Sim'] }],
    ['a null character', { a: 'a\u0000b' }],
    ['a lone surrogate', { a: 'a\ud800b' }],
  ])('should refuse %s', async (_, answers) => {
    await expect(validate(dto, { [field]: answers })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('texts of the screening', () => {
  it.each(['full_name', 'report', 'other_disabilities'])(
    'should limit the size of %s',
    async (field) => {
      await expect(
        validate(UpdateScreeningDto, {
          [field]: 'x'.repeat(FORM_ANSWER_MAX_LENGTH),
        }),
      ).resolves.toBeDefined();
      await expect(
        validate(UpdateScreeningDto, {
          [field]: 'x'.repeat(FORM_ANSWER_MAX_LENGTH + 1),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('should keep accepting the optional texts as null', async () => {
    const body = { report: null, other_disabilities: null };

    await expect(validate(UpdateScreeningDto, body)).resolves.toEqual(body);
  });
});

describe('creation of the forms', () => {
  const answers = { a: 'Sim' };

  it('should apply the same limits when the form is created', async () => {
    const screening = {
      full_name: 'Estudante',
      email: 'aluno@example.test',
      special_service: false,
      ...Object.fromEntries(SCREENING_FIELDS.map((f) => [f, answers])),
    };
    const anamnesis = {
      email: 'aluno@example.test',
      ...Object.fromEntries(ANAMNESIS_FIELDS.map((f) => [f, answers])),
    };

    await expect(
      validate(CreateScreeningDto, screening),
    ).resolves.toBeDefined();
    await expect(
      validate(CreateAnamnesisDto, anamnesis),
    ).resolves.toBeDefined();
    await expect(
      validate(CreateScreeningDto, { ...screening, specific_need: {} }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate(CreateAnamnesisDto, { ...anamnesis, sexuality: nested(500) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
