import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { AeeAppointmentsController } from 'src/aee-appointments/aee-appointments.controller';
import { AeeAppointmentsService } from 'src/aee-appointments/aee-appointments.service';
import { CommentsController } from 'src/comments/comments.controller';
import { CommentsService } from 'src/comments/comments.service';
import { createValidationPipe } from 'src/common/validation-pipe';
import { LEVELS } from 'src/constants';
import { FormRevisionsController } from 'src/form-revisions/form-revisions.controller';
import { FormRevisionsService } from 'src/form-revisions/form-revisions.service';
import { UsersController } from 'src/users/users.controller';
import { UsersService } from 'src/users/users.service';

type Method = 'get' | 'post' | 'patch' | 'delete';

const ROUTES: [Method, string, object?][] = [
  ['get', '/comments/:id'],
  ['patch', '/comments/:id', { comment: 'Texto' }],
  ['patch', '/aee-appointments/:id', { notes: 'Texto' }],
  ['delete', '/aee-appointments/:id'],
  ['get', '/users/:id/deletion-preview'],
  ['delete', '/users/:id', { currentPassword: 'x' }],
  ['post', '/users/:id/restore'],
  ['get', '/form-revisions/SCREENING/joao@example.com/:id'],
];

// O + e o ParseIntPipe aceitam várias escritas do mesmo id, e o id acima do
// INTEGER do PostgreSQL só seria recusado pelo banco, como erro 500.
const REFUSED = [
  '51.0',
  '%2051',
  '051',
  '5e1',
  '0x33',
  '0',
  '-1',
  '2147483648',
];

describe('ids numéricos nas rotas', () => {
  let app: INestApplication;
  let calls: jest.Mock;

  beforeAll(async () => {
    calls = jest.fn().mockResolvedValue({});
    const service = new Proxy(
      {},
      {
        get: (_target, name) =>
          // O Nest procura then e os hooks de ciclo de vida no provider.
          name === 'then' ||
          typeof name === 'symbol' ||
          /^(on|before)[A-Z]/.test(name)
            ? undefined
            : calls,
      },
    );

    const module = await Test.createTestingModule({
      controllers: [
        AeeAppointmentsController,
        CommentsController,
        FormRevisionsController,
        UsersController,
      ],
      providers: [
        AeeAppointmentsService,
        CommentsService,
        FormRevisionsService,
        UsersService,
      ].map((provide) => ({ provide, useValue: service })),
    }).compile();

    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, {
        user: { sub: 1, name: 'Quem pede', roles: [LEVELS.ADMIN] },
      });
      next();
    });
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  beforeEach(() => calls.mockClear());

  afterAll(() => app.close());

  describe.each(ROUTES)('%s %s', (method, path, body) => {
    it.each(REFUSED)('should refuse the id %s', async (id) => {
      const response = await request(app.getHttpServer())
        [method](path.replace(':id', id))
        .send(body);

      expect(response.status).toBe(400);
      expect(calls).not.toHaveBeenCalled();
    });

    it.each(['51', '2147483647'])('should accept the id %s', async (id) => {
      const response = await request(app.getHttpServer())
        [method](path.replace(':id', id))
        .send(body);

      expect(response.status).toBeLessThan(300);
      expect(calls.mock.calls.flat()).toContain(Number(id));
    });
  });
});
