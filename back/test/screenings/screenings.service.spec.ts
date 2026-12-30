import { Prisma } from '@prisma/client';
import { StudentsService } from 'src/students/students.service';
import { AuthenticatedRequest } from 'src/comments/types/express';
import { CreateScreeningDto } from 'src/screenings/dto/create-screening.dto';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from 'src/database/prisma.service';
import { ScreeningsService } from 'src/screenings/screenings.service';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LEVELS } from 'src/constants';
import { FormRevisionsService } from 'src/form-revisions/form-revisions.service';
const AUTHOR = { id: 7, name: 'Autor' };

// Formato do P2002 com o @prisma/adapter-pg (Prisma 7): sem meta.target.
const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.0',
  });

describe('ScreeningsService', () => {
  let service: ScreeningsService;
  let prisma: PrismaService;
  let formRevisions: {
    recordCreation: jest.Mock;
    recordEdit: jest.Mock;
    removeAll: jest.Mock;
  };
  let studentsService: StudentsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScreeningsService,
        {
          provide: FormRevisionsService,
          useValue: {
            recordCreation: jest.fn(),
            recordEdit: jest.fn(),
            removeAll: jest.fn(),
          },
        },
        {
          provide: StudentsService,
          useValue: {
            findOneOrFail: jest
              .fn()
              .mockResolvedValue({ id: 2, email: 'estudante@example.com' }),
            findAllEmails: jest
              .fn()
              .mockResolvedValue(['estudante@example.com']),
          },
        },
        {
          provide: PrismaService,
          useValue: {
            screening: {
              create: jest.fn(),
              findMany: jest.fn(),
              findUnique: jest.fn(),
              update: jest.fn(),
              delete: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<ScreeningsService>(ScreeningsService);
    prisma = module.get<PrismaService>(PrismaService);
    formRevisions = module.get(FormRevisionsService);
    Object.assign(prisma, {
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback(prisma),
      ),
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 2 }),
        update: jest.fn(),
      },
    });
    studentsService = module.get<StudentsService>(StudentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should answer 409 when the student already has a screening', async () => {
      jest
        .spyOn(prisma.screening, 'create')
        .mockRejectedValue(uniqueViolation());

      await expect(
        service.create(
          { email: 'joao@example.com' } as CreateScreeningDto,
          AUTHOR,
        ),
      ).rejects.toThrow(
        new ConflictException('Este estudante já tem uma triagem.'),
      );
      expect(formRevisions.recordCreation).not.toHaveBeenCalled();
    });

    it('should not turn another database error into a 409', async () => {
      const failure = new Error('connection lost');
      jest.spyOn(prisma.screening, 'create').mockRejectedValue(failure);

      await expect(
        service.create(
          { email: 'joao@example.com' } as CreateScreeningDto,
          AUTHOR,
        ),
      ).rejects.toBe(failure);
    });

    it('should create a screening', async () => {
      const createScreeningDto = {
        full_name: 'João Silva',
        email: 'joao@example.com',
        report: 'Link do Relatório Médico',
        specific_need: {
          deficiencia_fisica: true,
          deficiencia_auditiva: true,
          baixa_visao: true,
          cegueira: true,
          surdocegueira: true,
          transtornos_globais_de_desenvolvimento: true,
          superdotacao: true,
          disturbio_de_aprendizagem: true,
          outros: 'Algum outro tipo',
        },
        special_service: true,
        physical_disability: {
          necessita_de_transcritor: true,
          acesso_para_cadeirante: true,
          outros: 'Algum outro tipo',
        },
        visual_impairment: {
          necessita_de_braille: true,
          material_com_fonte_aumentada: true,
          necessita_de_transcritor: true,
          outros: 'Algum outro tipo',
        },
        hearing_impairment: {
          necessita_de_interprete_de_lingua_de_sinais: true,
          necessita_de_interprete_oralizador: true,
          outros: 'Algum outro tipo',
        },
        global_disorder: {
          necessita_de_ledor: true,
          necessita_de_transcritor: true,
          outros: 'Algum outro tipo',
        },
        other_disabilities: 'Descrição de outras deficiências não listadas',
      };
      const createdScreening = {
        id: 1,
        created_at: new Date(),
        updated_at: new Date(),
        deleted_at: null,
        ...createScreeningDto,
      };

      jest
        .spyOn(prisma.screening, 'create')
        .mockResolvedValue(createdScreening);

      const result = await service.create(createScreeningDto, AUTHOR);

      expect(prisma.screening.create).toHaveBeenCalledWith({
        data: createScreeningDto,
      });
      expect(result).toEqual(createdScreening);
    });
  });

  describe('findAll', () => {
    it('should return an array of screenings', async () => {
      const screeningsList = [
        {
          id: 1,
          full_name: 'João Silva',
          email: 'joao@example.com',
          report: 'Link do Relatório Médico',
          specific_need: {
            deficiencia_fisica: true,
            deficiencia_auditiva: true,
            baixa_visao: true,
            cegueira: true,
            surdocegueira: true,
            transtornos_globais_de_desenvolvimento: true,
            superdotacao: true,
            disturbio_de_aprendizagem: true,
            outros: 'Algum outro tipo',
          },
          special_service: true,
          physical_disability: {
            necessita_de_transcritor: true,
            acesso_para_cadeirante: true,
            outros: 'Algum outro tipo',
          },
          visual_impairment: {
            necessita_de_braille: true,
            material_com_fonte_aumentada: true,
            necessita_de_transcritor: true,
            outros: 'Algum outro tipo',
          },
          hearing_impairment: {
            necessita_de_interprete_de_lingua_de_sinais: true,
            necessita_de_interprete_oralizador: true,
            outros: 'Algum outro tipo',
          },
          global_disorder: {
            necessita_de_ledor: true,
            necessita_de_transcritor: true,
            outros: 'Algum outro tipo',
          },
          other_disabilities: 'Descrição de outras deficiências não listadas',
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null,
        },
        {
          id: 2,
          full_name: 'João Silva',
          email: 'joao@example.com',
          report: 'Link do Relatório Médico',
          specific_need: {
            deficiencia_fisica: true,
            deficiencia_auditiva: true,
            baixa_visao: true,
            cegueira: true,
            surdocegueira: true,
            transtornos_globais_de_desenvolvimento: true,
            superdotacao: true,
            disturbio_de_aprendizagem: true,
            outros: 'Algum outro tipo',
          },
          special_service: true,
          physical_disability: {
            necessita_de_transcritor: true,
            acesso_para_cadeirante: true,
            outros: 'Algum outro tipo',
          },
          visual_impairment: {
            necessita_de_braille: true,
            material_com_fonte_aumentada: true,
            necessita_de_transcritor: true,
            outros: 'Algum outro tipo',
          },
          hearing_impairment: {
            necessita_de_interprete_de_lingua_de_sinais: true,
            necessita_de_interprete_oralizador: true,
            outros: 'Algum outro tipo',
          },
          global_disorder: {
            necessita_de_ledor: true,
            necessita_de_transcritor: true,
            outros: 'Algum outro tipo',
          },
          other_disabilities: 'Descrição de outras deficiências não listadas',
          created_at: new Date(),
          updated_at: new Date(),
          deleted_at: null,
        },
      ];
      jest
        .spyOn(prisma.screening, 'findMany')
        .mockResolvedValue(screeningsList);

      const result = await service.findAll();

      expect(prisma.screening.findMany).toHaveBeenCalled();
      expect(result).toEqual(screeningsList);
    });
  });

  describe('findOne', () => {
    it('should return the student own screening', async () => {
      const email = 'test@example.com';
      const request = {
        user: { email, roles: [LEVELS.ALUNO_ESTUDANTE] },
      } as any;
      const screening = {
        id: 1,
        full_name: 'João Silva',
        email: 'joao@example.com',
        report: 'Link do Relatório Médico',
        specific_need: {
          deficiencia_fisica: true,
          deficiencia_auditiva: true,
          baixa_visao: true,
          cegueira: true,
          surdocegueira: true,
          transtornos_globais_de_desenvolvimento: true,
          superdotacao: true,
          disturbio_de_aprendizagem: true,
          outros: 'Algum outro tipo',
        },
        special_service: true,
        physical_disability: {
          necessita_de_transcritor: true,
          acesso_para_cadeirante: true,
          outros: 'Algum outro tipo',
        },
        visual_impairment: {
          necessita_de_braille: true,
          material_com_fonte_aumentada: true,
          necessita_de_transcritor: true,
          outros: 'Algum outro tipo',
        },
        hearing_impairment: {
          necessita_de_interprete_de_lingua_de_sinais: true,
          necessita_de_interprete_oralizador: true,
          outros: 'Algum outro tipo',
        },
        global_disorder: {
          necessita_de_ledor: true,
          necessita_de_transcritor: true,
          outros: 'Algum outro tipo',
        },
        other_disabilities: 'Descrição de outras deficiências não listadas',
        created_at: new Date(),
        updated_at: new Date(),
        deleted_at: null,
      };
      jest.spyOn(prisma.screening, 'findUnique').mockResolvedValue(screening);

      const result = await service.findOne(email, request);

      expect(prisma.screening.findUnique).toHaveBeenCalledWith({
        where: { email: email },
      });
      expect(result).toEqual(screening);
    });

    it("should throw ForbiddenException if student views another student's screening", async () => {
      const request = {
        user: {
          email: 'student@example.com',
          roles: [LEVELS.ALUNO_ESTUDANTE],
        },
      } as any;

      await expect(
        service.findOne('other@example.com', request),
      ).rejects.toThrow(
        new ForbiddenException(
          'Você não tem permissão para visualizar esta triagem',
        ),
      );
      expect(prisma.screening.findUnique).not.toHaveBeenCalled();
      expect(studentsService.findOneOrFail).not.toHaveBeenCalled();
    });

    it("should throw ForbiddenException if a level outside the readers views another student's screening", async () => {
      const request = {
        user: { email: 'nivel7@example.com', roles: [7] },
      } as any;

      await expect(
        service.findOne('other@example.com', request),
      ).rejects.toThrow(
        new ForbiddenException(
          'Você não tem permissão para visualizar esta triagem',
        ),
      );
      expect(prisma.screening.findUnique).not.toHaveBeenCalled();
    });

    it.each([
      LEVELS.PROFISSIONAL_EDUCACAO,
      LEVELS.PROFISSIONAL_SAUDE,
      LEVELS.PROFISSIONAL_NAPNE,
    ])(
      'should allow level %s to read any student screening',
      async (id_level) => {
        const email = 'other@example.com';
        const request = {
          user: { email: 'professional@example.com', roles: [id_level] },
        } as any;
        const screening = { id: 1, email } as any;
        jest.spyOn(prisma.screening, 'findUnique').mockResolvedValue(screening);

        const result = await service.findOne(email, request);

        expect(prisma.screening.findUnique).toHaveBeenCalledWith({
          where: { email },
        });
        expect(result).toEqual(screening);
      },
    );
  });

  describe('update', () => {
    it('should update a screening when it exists', async () => {
      const email = 'joao@example.com';
      const updateDto = { full_name: 'João Atualizado' };
      const existingScreening = {
        id: 1,
        email,
        full_name: 'João Silva',
      } as any;
      const updatedScreening = { ...existingScreening, ...updateDto };

      jest
        .spyOn(prisma.screening, 'findUnique')
        .mockResolvedValue(existingScreening);
      jest
        .spyOn(prisma.screening, 'update')
        .mockResolvedValue(updatedScreening);

      const result = await service.update(email, updateDto, AUTHOR);

      expect(prisma.screening.findUnique).toHaveBeenCalledWith({
        where: { email },
      });
      expect(prisma.screening.update).toHaveBeenCalledWith({
        where: { email },
        data: updateDto,
      });
      expect(result).toEqual(updatedScreening);
    });

    it('should throw NotFoundException when screening does not exist', async () => {
      jest.spyOn(prisma.screening, 'findUnique').mockResolvedValue(null);

      await expect(
        service.update('notfound@example.com', {}, AUTHOR),
      ).rejects.toThrow(
        'Triagem com email notfound@example.com não encontrada',
      );
      expect(prisma.screening.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should delete a screening when it exists', async () => {
      const email = 'joao@example.com';
      const existingScreening = { id: 1, email } as any;

      jest
        .spyOn(prisma.screening, 'findUnique')
        .mockResolvedValue(existingScreening);
      jest
        .spyOn(prisma.screening, 'delete')
        .mockResolvedValue(existingScreening);

      const result = await service.remove(email);

      expect(prisma.screening.delete).toHaveBeenCalledWith({
        where: { email },
      });
      expect(result).toEqual({
        message: `Triagem com email ${email} foi removida com sucesso`,
      });
    });

    it('should throw NotFoundException when screening does not exist', async () => {
      jest.spyOn(prisma.screening, 'findUnique').mockResolvedValue(null);

      await expect(service.remove('notfound@example.com')).rejects.toThrow(
        'Triagem com email notfound@example.com não encontrada',
      );
      expect(prisma.screening.delete).not.toHaveBeenCalled();
    });
  });

  // Os profissionais trabalham com registros de estudantes: titular que não é
  // estudante responde 404.
  describe('titular estudante', () => {
    // O PATCH devolve o registro inteiro: sem a conferência, seria um caminho
    // de leitura e de alteração da ficha de quem não é estudante.
    it('should not update nor return the record of someone who is not a student', async () => {
      jest
        .spyOn(studentsService, 'findOneOrFail')
        .mockRejectedValue(new NotFoundException('Estudante não encontrado'));

      await expect(
        service.update(
          'profissional@example.com',
          { full_name: 'Outro nome' },
          AUTHOR,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(studentsService.findOneOrFail).toHaveBeenCalledWith({
        email: 'profissional@example.com',
      });
      expect(prisma.screening.findUnique).not.toHaveBeenCalled();
      expect(prisma.screening.update).not.toHaveBeenCalled();
    });

    it('should not create a screening for someone who is not a student', async () => {
      jest
        .spyOn(studentsService, 'findOneOrFail')
        .mockRejectedValue(new NotFoundException('Estudante não encontrado'));

      await expect(
        service.create(
          {
            email: 'profissional@example.com',
          } as CreateScreeningDto,
          AUTHOR,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(studentsService.findOneOrFail).toHaveBeenCalledWith({
        email: 'profissional@example.com',
      });
      expect(prisma.screening.create).not.toHaveBeenCalled();
    });

    it('should answer 404 when reading the screening of someone who is not a student', async () => {
      jest
        .spyOn(studentsService, 'findOneOrFail')
        .mockRejectedValue(new NotFoundException('Estudante não encontrado'));
      const request = {
        user: {
          sub: 3,
          roles: [LEVELS.PROFISSIONAL_SAUDE],
          email: 'saude@example.com',
          name: 'Saúde',
        },
      } as unknown as AuthenticatedRequest;

      await expect(
        service.findOne('profissional@example.com', request),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.screening.findUnique).not.toHaveBeenCalled();
    });

    it('should list only the screenings of students', async () => {
      jest
        .spyOn(studentsService, 'findAllEmails')
        .mockResolvedValue(['a@example.com', 'b@example.com']);
      jest.spyOn(prisma.screening, 'findMany').mockResolvedValue([]);

      await service.findAll();

      expect(prisma.screening.findMany).toHaveBeenCalledWith({
        where: { email: { in: ['a@example.com', 'b@example.com'] } },
      });
    });
  });

  describe('histórico de versões', () => {
    const email = 'estudante@example.com';
    const existing = {
      id: 1,
      email,
      created_at: new Date('2026-01-01T00:00:00Z'),
      updated_at: null,
    };

    it('should record the version 1 when the form is created', async () => {
      jest
        .spyOn(prisma.screening, 'create')
        .mockResolvedValue({ id: 1 } as never);

      await service.create({ email } as any, AUTHOR);

      expect(formRevisions.recordCreation).toHaveBeenCalledWith(
        expect.anything(),
        { formType: 'SCREENING', idStudent: 2 },
        { id: 1 },
        AUTHOR,
      );
    });

    it('should record the edit with the previous and the new content', async () => {
      jest
        .spyOn(prisma.screening, 'findUnique')
        .mockResolvedValue(existing as never);
      jest
        .spyOn(prisma.screening, 'update')
        .mockResolvedValue({ id: 1, novo: true } as never);

      await service.update(email, {}, AUTHOR);

      expect(formRevisions.recordEdit).toHaveBeenCalledWith(
        expect.anything(),
        { formType: 'SCREENING', idStudent: 2 },
        {
          before: existing,
          beforeAt: existing.created_at,
          after: { id: 1, novo: true },
        },
        AUTHOR,
      );
    });

    it('should let the 409 of the version limit through', async () => {
      jest
        .spyOn(prisma.screening, 'findUnique')
        .mockResolvedValue(existing as never);
      jest
        .spyOn(prisma.screening, 'update')
        .mockResolvedValue({ id: 1 } as never);
      formRevisions.recordEdit.mockRejectedValue(
        new ConflictException('limite'),
      );

      await expect(service.update(email, {}, AUTHOR)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should delete the history together with the form', async () => {
      jest
        .spyOn(prisma.screening, 'findUnique')
        .mockResolvedValue(existing as never);
      jest
        .spyOn(prisma.screening, 'delete')
        .mockResolvedValue(existing as never);

      await service.remove(email);

      expect(formRevisions.removeAll).toHaveBeenCalledWith(expect.anything(), {
        formType: 'SCREENING',
        idStudent: 2,
      });
    });
  });
});
