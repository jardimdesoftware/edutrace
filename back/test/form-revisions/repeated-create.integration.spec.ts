import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FormType, ServiceStatus } from '@prisma/client';
import { AnamnesisService } from 'src/anamnesis/anamnesis.service';
import { CreateAnamnesisDto } from 'src/anamnesis/dto/create-anamnesis.dto';
import { LEVELS, PHASES } from 'src/constants';
import { PrismaService } from 'src/database/prisma.service';
import { FormRevisionsService } from 'src/form-revisions/form-revisions.service';
import { CreateScreeningDto } from 'src/screenings/dto/create-screening.dto';
import { ScreeningsService } from 'src/screenings/screenings.service';
import { StudentsService } from 'src/students/students.service';
import { requireIntegrationDatabaseUrl } from '../users/integration-database';

// Roda contra um PostgreSQL real e só quando INTEGRATION_DATABASE_URL existe,
// então o npm test comum pula este arquivo. O envio repetido do mesmo
// formulário (duplo clique em "Salvar") se decide no índice único do banco, que
// os testes unitários não exercitam. O spec apaga só as contas e os formulários
// do domínio de e-mail dele, e o beforeAll recusa rodar num banco cujo nome não
// termine em "_it".
const integrationDatabaseUrl = process.env.INTEGRATION_DATABASE_URL;

const EMAIL_DOMAIN = '@envio-repetido.test';
const AUTHOR = { id: 1, name: 'Autor' };
const ATTEMPTS = 5;

(integrationDatabaseUrl ? describe : describe.skip)(
  'Envio repetido de triagem e anamnese contra o PostgreSQL',
  () => {
    let prisma: PrismaService;
    let screenings: ScreeningsService;
    let anamnesis: AnamnesisService;
    let originalDatabaseUrl: string | undefined;
    let sequence = 0;

    const createStudent = () => {
      const n = ++sequence;
      return prisma.user.create({
        data: {
          full_name: 'Estudante ' + n,
          cpf: '39' + String(n).padStart(9, '0'),
          email: 'estudante' + n + EMAIL_DOMAIN,
          password: 'x',
          roles: [LEVELS.ALUNO_ESTUDANTE],
          id_current_phase: PHASES.TRIAGEM,
          service_status: ServiceStatus.WAITING,
          queued_at: new Date(),
          course: 'Análise e Desenvolvimento de Sistemas',
        },
      });
    };

    const screeningOf = (email: string): CreateScreeningDto => ({
      full_name: 'Estudante',
      email,
      report: '',
      specific_need: {},
      special_service: false,
      physical_disability: {},
      visual_impairment: {},
      hearing_impairment: {},
      global_disorder: {},
      other_disabilities: '',
    });

    const anamnesisOf = (email: string) =>
      ({
        email,
        identification: {},
        family_data: {},
        family_conditions: {},
        mother_background: {},
        verbal_language_three_years: {},
        development: {},
        school_information: {},
        sexuality: {},
        student_assessment: {},
        student_development: {},
      }) as CreateAnamnesisDto;

    const expectOneWinner = (results: PromiseSettledResult<unknown>[]) => {
      const reasons = results.flatMap((result) =>
        result.status === 'rejected' ? [result.reason as unknown] : [],
      );
      expect(reasons).toHaveLength(ATTEMPTS - 1);
      for (const reason of reasons) {
        expect(reason).toBeInstanceOf(ConflictException);
      }
    };

    const deleteFixtures = async () => {
      const where = { email: { endsWith: EMAIL_DOMAIN } };
      await prisma.screening.deleteMany({ where });
      await prisma.anamnesis.deleteMany({ where });
      await prisma.user.deleteMany({ where });
    };

    beforeAll(async () => {
      originalDatabaseUrl = process.env.DATABASE_URL;

      // Antes de qualquer conexão: se a guarda lançar, nada foi aberto.
      process.env.DATABASE_URL = requireIntegrationDatabaseUrl(
        integrationDatabaseUrl,
      );

      const module = await Test.createTestingModule({
        providers: [
          AnamnesisService,
          FormRevisionsService,
          PrismaService,
          ScreeningsService,
          StudentsService,
        ],
      }).compile();

      await module.init();
      prisma = module.get(PrismaService);
      screenings = module.get(ScreeningsService);
      anamnesis = module.get(AnamnesisService);

      await prisma.currentPhases.createMany({
        data: [
          { id: PHASES.TRIAGEM, name: 'Triagem' },
          { id: PHASES.ANAMNESE, name: 'Anamnese' },
        ],
        skipDuplicates: true,
      });
    });

    beforeEach(deleteFixtures);

    afterAll(async () => {
      if (prisma) {
        await deleteFixtures();
      }
      await prisma?.$disconnect();

      if (originalDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDatabaseUrl;
      }
    });

    it('should save one screening and answer 409 to the other sends', async () => {
      const student = await createStudent();

      const results = await Promise.allSettled(
        Array.from({ length: ATTEMPTS }, () =>
          screenings.create(screeningOf(student.email), AUTHOR),
        ),
      );

      expectOneWinner(results);
      expect(
        await prisma.formRevision.count({
          where: { id_student: student.id, form_type: FormType.SCREENING },
        }),
      ).toBe(1);
    });

    it('should save one anamnesis and answer 409 to the other sends', async () => {
      const student = await createStudent();

      const results = await Promise.allSettled(
        Array.from({ length: ATTEMPTS }, () =>
          anamnesis.create(anamnesisOf(student.email), AUTHOR),
        ),
      );

      expectOneWinner(results);
      expect(
        await prisma.formRevision.count({
          where: { id_student: student.id, form_type: FormType.ANAMNESIS },
        }),
      ).toBe(1);
    });
  },
);
