import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ServiceStatus } from '@prisma/client';
import { AeeAppointmentsService } from 'src/aee-appointments/aee-appointments.service';
import { LEVELS, PHASES } from 'src/constants';
import { PrismaService } from 'src/database/prisma.service';
import { requireIntegrationDatabaseUrl } from '../users/integration-database';

// Roda contra um PostgreSQL real e só quando INTEGRATION_DATABASE_URL existe,
// então o npm test comum pula este arquivo. A disputa por um mesmo horário se
// decide na trava de linha do banco, que um Prisma mockado não exercita. O spec
// apaga só as contas do domínio de e-mail dele (os horários vão junto, por
// CASCADE), e o beforeAll recusa rodar num banco cujo nome não termine em "_it".
const integrationDatabaseUrl = process.env.INTEGRATION_DATABASE_URL;

const EMAIL_DOMAIN = '@agenda.test';
const ATTEMPTS = 5;

const at = (hour: number) => new Date(Date.UTC(2026, 10, 23, hour));
const period = (hour: number) => ({
  starts_at: at(hour).toISOString(),
  ends_at: at(hour + 1).toISOString(),
});

(integrationDatabaseUrl ? describe : describe.skip)(
  'AeeAppointmentsService contra o PostgreSQL',
  () => {
    let prisma: PrismaService;
    let service: AeeAppointmentsService;
    let originalDatabaseUrl: string | undefined;
    let sequence = 0;

    const createAccount = (roles: number[], extra: object = {}) => {
      const n = ++sequence;
      return prisma.user.create({
        data: {
          full_name: 'Conta ' + n,
          cpf: '33' + String(n).padStart(9, '0'),
          email: 'conta' + n + EMAIL_DOMAIN,
          password: 'x',
          roles,
          id_current_phase: PHASES.TRIAGEM,
          ...extra,
        },
      });
    };

    const createTeacher = () => createAccount([LEVELS.PROFESSOR_AEE]);
    const createStudentOf = (teacherId: number) =>
      createAccount([LEVELS.ALUNO_ESTUDANTE], {
        service_status: ServiceStatus.IN_SERVICE,
        queued_at: new Date(),
        service_started_at: new Date(),
        aee_responsible_id: teacherId,
      });

    const expectOneWinner = (results: PromiseSettledResult<unknown>[]) => {
      const refused = results.flatMap((result) =>
        result.status === 'rejected' ? [result.reason as unknown] : [],
      );
      expect(refused).toHaveLength(ATTEMPTS - 1);
      for (const reason of refused) {
        expect(reason).toBeInstanceOf(ConflictException);
      }
    };

    const deleteFixtures = async () => {
      const where = { email: { endsWith: EMAIL_DOMAIN } };
      // O CHECK do banco exige professor para quem está em atendimento: o
      // estudante é apagado antes do professor.
      await prisma.user.deleteMany({
        where: { ...where, roles: { has: LEVELS.ALUNO_ESTUDANTE } },
      });
      await prisma.user.deleteMany({ where });
    };

    beforeAll(async () => {
      originalDatabaseUrl = process.env.DATABASE_URL;

      // Antes de qualquer conexão: se a guarda lançar, nada foi aberto.
      process.env.DATABASE_URL = requireIntegrationDatabaseUrl(
        integrationDatabaseUrl,
      );

      const module = await Test.createTestingModule({
        providers: [AeeAppointmentsService, PrismaService],
      }).compile();

      await module.init();
      prisma = module.get(PrismaService);
      service = module.get(AeeAppointmentsService);

      await prisma.currentPhases.createMany({
        data: [{ id: PHASES.TRIAGEM, name: 'Triagem' }],
        skipDuplicates: true,
      });
    });

    beforeEach(async () => {
      await deleteFixtures();
      // Abre as conexões do pool antes da disputa: sem elas, os pedidos sairiam
      // um a um, à medida que cada conexão abre.
      await Promise.all(
        Array.from({ length: ATTEMPTS }, () => prisma.$queryRaw`SELECT 1`),
      );
    });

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

    it('should book the time only once when it is requested several times at once', async () => {
      const teacher = await createTeacher();
      const student = await createStudentOf(teacher.id);

      const results = await Promise.allSettled(
        Array.from({ length: ATTEMPTS }, () =>
          service.create(teacher.id, { id_student: student.id, ...period(13) }),
        ),
      );

      expectOneWinner(results);
      expect(
        await prisma.aeeAppointment.count({
          where: { id_teacher: teacher.id },
        }),
      ).toBe(1);
    });

    it('should move only one appointment to the same time', async () => {
      const teacher = await createTeacher();
      const student = await createStudentOf(teacher.id);
      const appointments = await Promise.all(
        Array.from({ length: ATTEMPTS }, (_, i) =>
          service.create(teacher.id, {
            id_student: student.id,
            ...period(i),
          }),
        ),
      );

      const results = await Promise.allSettled(
        appointments.map(({ id }) =>
          service.update(teacher.id, id, period(20)),
        ),
      );

      expectOneWinner(results);
      expect(
        await prisma.aeeAppointment.count({
          where: { id_teacher: teacher.id, starts_at: at(20) },
        }),
      ).toBe(1);
    });

    it('should let different teachers book the same time at once', async () => {
      const teachers = await Promise.all([createTeacher(), createTeacher()]);
      const students = await Promise.all(
        teachers.map((teacher) => createStudentOf(teacher.id)),
      );

      const booked = await Promise.all(
        teachers.map((teacher, i) =>
          service.create(teacher.id, {
            id_student: students[i].id,
            ...period(13),
          }),
        ),
      );

      expect(booked).toHaveLength(2);
    });
  },
);
