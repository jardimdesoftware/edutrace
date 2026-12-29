import { INestApplication, NotFoundException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuditAction } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { AuditContextInterceptor } from 'src/audit-logs/audit-context.interceptor';
import { AuditLogsController } from 'src/audit-logs/audit-logs.controller';
import { DOWNLOAD_REGISTER_RATE_LIMIT } from 'src/audit-logs/audit-logs.throttle';
import { AuditLogsService } from 'src/audit-logs/audit-logs.service';
import { ALLOW_LEVELS_KEY } from 'src/auth/decorators/allow-levels.decorator';
import { UserThrottlerGuard } from 'src/common/user-throttler.guard';
import { createValidationPipe } from 'src/common/validation-pipe';
import { LEVELS } from 'src/constants';
import { PrismaService } from 'src/database/prisma.service';
import { StudentsService } from 'src/students/students.service';

const STUDENT_ID = 3;

// Monta a rota com o controller, o service, o ValidationPipe, o interceptor da
// auditoria e o limite de requisições de verdade. O banco é o que fica de fora.
describe('POST /audit-logs/downloads', () => {
  let app: INestApplication;
  let roles: number[];
  let sub: number;
  let createMany: jest.Mock;

  const post = (body: object) =>
    request(app.getHttpServer()).post('/audit-logs/downloads').send(body);

  beforeEach(async () => {
    roles = [LEVELS.PROFISSIONAL_SAUDE];
    sub = 1;
    createMany = jest.fn().mockResolvedValue({ count: 1 });

    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ limit: 10_000, ttl: 60_000 }])],
      controllers: [AuditLogsController],
      providers: [
        AuditLogsService,
        { provide: PrismaService, useValue: { auditLog: { createMany } } },
        {
          provide: StudentsService,
          useValue: {
            findOneOrFail: jest.fn(({ id }: { id: number }) =>
              id === STUDENT_ID
                ? Promise.resolve({ id })
                : Promise.reject(
                    new NotFoundException('Estudante não encontrado'),
                  ),
            ),
          },
        },
        { provide: APP_GUARD, useClass: UserThrottlerGuard },
      ],
    }).compile();

    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, {
        user: { sub, name: 'Quem pede', email: 'quem@example.com', roles },
      });
      next();
    });
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalInterceptors(
      new AuditContextInterceptor(module.get(PrismaService)),
    );
    await app.init();
  });

  afterEach(() => app.close());

  it('should record the report of an existing student', async () => {
    const response = await post({
      entity: 'StudentReport',
      entity_id: STUDENT_ID,
    });

    expect(response.status).toBe(204);
    expect(createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          action: AuditAction.DOWNLOAD,
          entity: 'StudentReport',
          entity_id: STUDENT_ID,
          actor_id: 1,
        }),
      ],
    });
  });

  it('should answer 404 and record nothing for a student that does not exist', async () => {
    const response = await post({ entity: 'StudentReport', entity_id: 999 });

    expect(response.status).toBe(404);
    expect(createMany).not.toHaveBeenCalled();
  });

  it.each([
    ['without the student', {}],
    ['with an id above the column limit', { entity_id: 2147483648 }],
  ])('should refuse the report %s', async (_, extra) => {
    const response = await post({ entity: 'StudentReport', ...extra });

    expect(response.status).toBe(400);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('should record the agenda only for the AEE teacher, without an id', async () => {
    const refused = await post({ entity: 'AeeAgenda' });
    roles = [LEVELS.PROFESSOR_AEE];
    const accepted = await post({ entity: 'AeeAgenda', entity_id: 999 });

    expect(refused.status).toBe(403);
    expect(accepted.status).toBe(204);
    expect(createMany).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ entity: 'AeeAgenda', entity_id: null })],
    });
  });

  it('should be open only to who reads the report or has an agenda', () => {
    const levels = Reflect.getMetadata(
      ALLOW_LEVELS_KEY,
      AuditLogsController.prototype.registerDownload,
    ) as number[];

    expect([...levels].sort()).toEqual(
      [
        LEVELS.PROFISSIONAL_EDUCACAO,
        LEVELS.PROFISSIONAL_SAUDE,
        LEVELS.PROFISSIONAL_NAPNE,
        LEVELS.PROFESSOR_AEE,
      ].sort(),
    );
  });

  it('should limit the records of each user', async () => {
    const report = { entity: 'StudentReport', entity_id: STUDENT_ID };
    for (let i = 0; i < DOWNLOAD_REGISTER_RATE_LIMIT; i++) {
      await post(report).expect(204);
    }

    await post(report).expect(429);
    sub = 2;
    await post(report).expect(204);
  });
});
