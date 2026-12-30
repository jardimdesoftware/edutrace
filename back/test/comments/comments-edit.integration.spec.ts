import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ServiceStatus } from '@prisma/client';
import { CommentsService } from 'src/comments/comments.service';
import { AuthenticatedRequest } from 'src/comments/types/express';
import { COMMENT_EDIT_LIMIT, LEVELS, PHASES } from 'src/constants';
import { PrismaService } from 'src/database/prisma.service';
import { MailService } from 'src/mail/mail.service';
import { StudentsService } from 'src/students/students.service';
import { requireIntegrationDatabaseUrl } from '../users/integration-database';

// Roda contra um PostgreSQL real e só quando INTEGRATION_DATABASE_URL existe,
// então o npm test comum pula este arquivo. Duas edições simultâneas se
// enfileiram na trava de linha do banco, que um Prisma mockado não exercita. O
// spec apaga só as contas do domínio de e-mail dele e as anotações delas, e o
// beforeAll recusa rodar num banco cujo nome não termine em "_it".
const integrationDatabaseUrl = process.env.INTEGRATION_DATABASE_URL;

const EMAIL_DOMAIN = '@edicao-simultanea.test';
const ORIGINAL = 'Texto original';
const NEW_TEXTS = ['Texto 1', 'Texto 2', 'Texto 3', 'Texto 4', 'Texto 5'];

(integrationDatabaseUrl ? describe : describe.skip)(
  'Edições simultâneas de uma anotação contra o PostgreSQL',
  () => {
    let prisma: PrismaService;
    let service: CommentsService;
    let originalDatabaseUrl: string | undefined;
    let sequence = 0;

    const createAccount = (level: number) => {
      const n = ++sequence;
      return prisma.user.create({
        data: {
          full_name: 'Conta ' + n,
          cpf: '32' + String(n).padStart(9, '0'),
          email: 'conta' + n + EMAIL_DOMAIN,
          password: 'x',
          roles: [level],
          id_current_phase: PHASES.TRIAGEM,
          ...(level === LEVELS.ALUNO_ESTUDANTE
            ? { service_status: ServiceStatus.WAITING, queued_at: new Date() }
            : {}),
        },
      });
    };

    const createComment = async (previousEdits: number) => {
      const student = await createAccount(LEVELS.ALUNO_ESTUDANTE);
      const author = await createAccount(LEVELS.PROFISSIONAL_SAUDE);
      const comment = await prisma.comments.create({
        data: {
          comment: ORIGINAL,
          id_user: student.id,
          id_author: author.id,
          author_name: author.full_name,
          edits: {
            create: Array.from({ length: previousEdits }, (_, i) => ({
              comment: 'Versão anterior ' + (i + 1),
            })),
          },
        },
      });
      const request = {
        user: {
          sub: author.id,
          roles: author.roles,
          email: author.email,
          name: author.full_name,
        },
      } as AuthenticatedRequest;

      return { id: comment.id, request };
    };

    const stateOf = (id: number) =>
      prisma.comments.findUniqueOrThrow({
        where: { id },
        include: { edits: true },
      });

    const deleteFixtures = async () => {
      await prisma.comments.deleteMany({
        where: { user: { email: { endsWith: EMAIL_DOMAIN } } },
      });
      await prisma.user.deleteMany({
        where: { email: { endsWith: EMAIL_DOMAIN } },
      });
    };

    beforeAll(async () => {
      originalDatabaseUrl = process.env.DATABASE_URL;

      // Antes de qualquer conexão: se a guarda lançar, nada foi aberto.
      process.env.DATABASE_URL = requireIntegrationDatabaseUrl(
        integrationDatabaseUrl,
      );

      const module = await Test.createTestingModule({
        providers: [
          CommentsService,
          StudentsService,
          PrismaService,
          { provide: MailService, useValue: {} },
        ],
      }).compile();

      await module.init();
      prisma = module.get(PrismaService);
      service = module.get(CommentsService);

      await prisma.currentPhases.createMany({
        data: [{ id: PHASES.TRIAGEM, name: 'Triagem' }],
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

    it('should keep every replaced text once in the history', async () => {
      const { id, request } = await createComment(0);

      await Promise.all(
        NEW_TEXTS.map((comment) => service.update(id, { comment }, request)),
      );

      const { comment, edits } = await stateOf(id);
      expect([...edits.map((edit) => edit.comment), comment].sort()).toEqual(
        [ORIGINAL, ...NEW_TEXTS].sort(),
      );
    });

    it('should not pass the edit limit', async () => {
      const { id, request } = await createComment(COMMENT_EDIT_LIMIT - 1);

      const results = await Promise.allSettled(
        NEW_TEXTS.map((comment) => service.update(id, { comment }, request)),
      );

      const refused = results.flatMap((result) =>
        result.status === 'rejected' ? [result.reason as unknown] : [],
      );
      expect(refused).toHaveLength(NEW_TEXTS.length - 1);
      for (const reason of refused) {
        expect(reason).toBeInstanceOf(ForbiddenException);
      }
      expect((await stateOf(id)).edits).toHaveLength(COMMENT_EDIT_LIMIT);
    });

    it('should record a repeated send of the same text only once', async () => {
      const { id, request } = await createComment(0);

      await Promise.all(
        NEW_TEXTS.map(() =>
          service.update(id, { comment: 'Texto novo' }, request),
        ),
      );

      const { comment, edits } = await stateOf(id);
      expect(comment).toBe('Texto novo');
      expect(edits.map((edit) => edit.comment)).toEqual([ORIGINAL]);
    });
  },
);
