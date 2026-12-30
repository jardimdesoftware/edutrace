import { Test, TestingModule } from '@nestjs/testing';
import {
  ExecutionContext,
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JsonWebTokenError, JwtService, TokenExpiredError } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from 'src/auth/auth.guard';
import { ALLOW_PASSWORD_CHANGE_KEY } from 'src/auth/decorators/allow-password-change.decorator';
import { ALLOW_INCOMPLETE_REGISTRATION_KEY } from 'src/auth/decorators/allow-incomplete-registration.decorator';
import {
  ALLOW_LEVELS_KEY,
  ANY_LEVEL,
} from 'src/auth/decorators/allow-levels.decorator';
import { SessionsService } from 'src/sessions/sessions.service';

function createMockExecutionContext(
  headers: Record<string, string> = {},
  handlerMetadata: Record<string, any> = {},
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as any;
}

const sessaoAtiva = {
  id: 1,
  jti: 'sessao-valida',
  id_user: 1,
  ip: null,
  user_agent: null,
  created_at: new Date(),
  last_used_at: new Date(),
  revoked_at: null,
  user: { roles: [2] },
};

describe('AuthGuard', () => {
  let guard: AuthGuard;
  let jwtService: JwtService;
  let reflector: Reflector;
  let sessionsService: SessionsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthGuard,
        {
          provide: JwtService,
          useValue: {
            verifyAsync: jest.fn(),
          },
        },
        {
          provide: Reflector,
          useValue: {
            getAllAndOverride: jest.fn(),
            get: jest.fn(),
          },
        },
        {
          provide: SessionsService,
          useValue: {
            findActive: jest.fn(),
            registerUse: jest.fn(),
          },
        },
      ],
    }).compile();

    guard = module.get<AuthGuard>(AuthGuard);
    jwtService = module.get<JwtService>(JwtService);
    reflector = module.get<Reflector>(Reflector);
    sessionsService = module.get<SessionsService>(SessionsService);

    // Cada teste que chega a validar o token precisa de uma sessão ativa; os
    // casos de sessão encerrada sobrescrevem este retorno.
    jest
      .spyOn(sessionsService, 'findActive')
      .mockResolvedValue(sessaoAtiva as never);

    // O guard nega a rota sem níveis declarados; por padrão, a rota dos testes
    // é aberta a qualquer nível, e os testes de nível sobrescrevem este retorno.
    (reflector.get as jest.Mock).mockImplementation((key: string) =>
      key === ALLOW_LEVELS_KEY ? ANY_LEVEL : undefined,
    );
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  describe('canActivate', () => {
    it('should reject a token whose session was revoked', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, roles: [1], jti: 'sessao-revogada' });
      jest.spyOn(sessionsService, 'findActive').mockResolvedValue(null);

      const context = createMockExecutionContext({
        authorization: 'Bearer token-valido',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        new UnauthorizedException('Sessão encerrada'),
      );
    });

    it('should reject an open session whose owner is marked for deletion', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, jti: 'sessao-valida' });
      jest.spyOn(sessionsService, 'findActive').mockResolvedValue({
        ...sessaoAtiva,
        user: { roles: [1], deleted_at: new Date('2026-11-01T00:00:00.000Z') },
      } as never);

      const context = createMockExecutionContext({
        authorization: 'Bearer token-valido',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        new UnauthorizedException('Sessão encerrada'),
      );
      expect(sessionsService.registerUse).not.toHaveBeenCalled();
    });

    it('should register the use of an active session', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, roles: [1], jti: 'sessao-valida' });

      const context = createMockExecutionContext({
        authorization: 'Bearer token-valido',
      });

      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(sessionsService.findActive).toHaveBeenCalledWith('sessao-valida');
      expect(sessionsService.registerUse).toHaveBeenCalledWith(sessaoAtiva);
    });

    it('should allow access to public routes without token', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
      const context = createMockExecutionContext();

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should throw UnauthorizedException when no token is provided', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const context = createMockExecutionContext({});

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should allow access with a valid token on a route open to any level', async () => {
      const payload = { sub: 1, email: 'user@test.com', roles: [2] };
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);

      const mockRequest: any = {
        headers: { authorization: 'Bearer valid.token' },
      };
      const context = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockRequest.user).toEqual(payload);
    });

    it.each([
      ['declares no levels', undefined],
      ['declares an empty level list', []],
    ])('should deny by default a route that %s', async (_, levels) => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, jti: 'sessao-valida', roles: [1] });
      jest
        .spyOn(sessionsService, 'findActive')
        .mockResolvedValue({ ...sessaoAtiva, user: { roles: [1] } } as never);
      jest.spyOn(reflector, 'get').mockReturnValue(levels);

      const context = createMockExecutionContext({
        authorization: 'Bearer valid.token',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Nível de acesso insuficiente'),
      );
    });

    it('should allow a level created by the administrator on a route open to any level', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, jti: 'sessao-valida', roles: [7] });
      jest
        .spyOn(sessionsService, 'findActive')
        .mockResolvedValue({ ...sessaoAtiva, user: { roles: [7] } } as never);

      const context = createMockExecutionContext({
        authorization: 'Bearer valid.token',
      });

      await expect(guard.canActivate(context)).resolves.toBe(true);
    });

    it('should deny a level created by the administrator on a route that lists the levels', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, jti: 'sessao-valida', roles: [7] });
      jest
        .spyOn(sessionsService, 'findActive')
        .mockResolvedValue({ ...sessaoAtiva, user: { roles: [7] } } as never);
      jest.spyOn(reflector, 'get').mockReturnValue([1, 2, 3, 4]);

      const context = createMockExecutionContext({
        authorization: 'Bearer valid.token',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw UnauthorizedException when token is invalid', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockRejectedValue(new JsonWebTokenError('invalid token'));

      const context = createMockExecutionContext({
        authorization: 'Bearer invalid.token',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        new UnauthorizedException('Token expirado'),
      );
    });

    it('should throw UnauthorizedException when the token is expired', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockRejectedValue(new TokenExpiredError('jwt expired', new Date()));

      const context = createMockExecutionContext({
        authorization: 'Bearer expirado',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        new UnauthorizedException('Token expirado'),
      );
    });

    // A resposta não diz o motivo a quem enviou o token; o log diz a quem opera.
    describe('log of a refused token', () => {
      const PAYLOAD = '{"segredo":"nao-vai-ao-log"}';
      let warn: jest.SpyInstance;
      let error: jest.SpyInstance;

      const refuse = async (failure: Error) => {
        jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
        jest.spyOn(jwtService, 'verifyAsync').mockRejectedValue(failure);
        const context = createMockExecutionContext({
          authorization: 'Bearer token-recusado',
        });

        await expect(guard.canActivate(context)).rejects.toThrow(
          new UnauthorizedException('Token expirado'),
        );
      };

      beforeEach(() => {
        warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
        error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      });

      afterEach(() => {
        warn.mockRestore();
        error.mockRestore();
      });

      it('should say why a forged token was refused, without the token', async () => {
        await refuse(new JsonWebTokenError('invalid signature'));

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain('invalid signature');
        expect(warn.mock.calls[0][0]).not.toContain('token-recusado');
      });

      it('should not log a token that only expired', async () => {
        await refuse(new TokenExpiredError('jwt expired', new Date()));

        expect(warn).not.toHaveBeenCalled();
      });

      // A biblioteca deixa subir o SyntaxError do JSON.parse, que traz um
      // trecho do conteúdo na mensagem.
      it('should answer 401, not 503, to a token whose content is not JSON', async () => {
        await refuse(new SyntaxError(`Unexpected token in ${PAYLOAD}`));

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).not.toContain('segredo');
        expect(error).not.toHaveBeenCalled();
      });
    });

    it('should answer 503, not 401, when the session lookup fails in the database', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, roles: [1], jti: 'sessao-valida' });
      jest
        .spyOn(sessionsService, 'findActive')
        .mockRejectedValue(new Error('connection refused'));

      const context = createMockExecutionContext({
        authorization: 'Bearer token-valido',
      });

      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('should throw ForbiddenException when the level is not in the allowed list', async () => {
      const payload = { sub: 1, email: 'user@test.com', roles: [2] };
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);
      jest.spyOn(reflector, 'get').mockReturnValue([1, 3, 4]);

      const mockRequest: any = {
        headers: { authorization: 'Bearer valid.token' },
      };
      const context = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Nível de acesso insuficiente'),
      );
    });

    it('should answer level restriction with 403, not 401', async () => {
      const payload = { sub: 1, email: 'user@test.com', roles: [2] };
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);
      jest.spyOn(reflector, 'get').mockReturnValue([1]);

      const context = createMockExecutionContext({
        authorization: 'Bearer valid.token',
      });

      // O cliente encerra a sessão em qualquer 401 de chamada autenticada, então
      // o status aqui decide entre mostrar o erro e derrubar o usuário do sistema.
      const erro: ForbiddenException = await guard
        .canActivate(context)
        .then(() => null as never)
        .catch((e: ForbiddenException) => e);

      expect(erro.getStatus()).toBe(403);
      expect(erro).not.toBeInstanceOf(UnauthorizedException);
    });

    it('should allow access when the user level is in the allowed list', async () => {
      const payload = { sub: 1, email: 'user@test.com', roles: [3] };
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);
      jest.spyOn(reflector, 'get').mockReturnValue([1, 3]);
      jest
        .spyOn(sessionsService, 'findActive')
        .mockResolvedValue({ ...sessaoAtiva, user: { roles: [3] } } as never);

      const mockRequest: any = {
        headers: { authorization: 'Bearer valid.token' },
      };
      const context = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockRequest.user).toEqual(payload);
    });

    it('should block any route when the user still must change the password', async () => {
      const payload = {
        sub: 1,
        email: 'user@test.com',
        roles: [2],
        must_change_password: true,
      };
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);
      (reflector.get as jest.Mock).mockImplementation((key: string) =>
        key === ALLOW_LEVELS_KEY ? ANY_LEVEL : undefined,
      );

      const mockRequest: any = {
        headers: { authorization: 'Bearer valid.token' },
      };
      const context = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;

      await expect(guard.canActivate(context)).rejects.toThrow(
        new ForbiddenException('Defina uma nova senha antes de continuar.'),
      );
    });

    it('should allow routes marked with AllowPasswordChange during the first access', async () => {
      const payload = {
        sub: 1,
        email: 'user@test.com',
        roles: [2],
        must_change_password: true,
      };
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);
      (reflector.get as jest.Mock).mockImplementation((key: string) =>
        key === ALLOW_PASSWORD_CHANGE_KEY
          ? true
          : key === ALLOW_LEVELS_KEY
            ? ANY_LEVEL
            : undefined,
      );

      const mockRequest: any = {
        headers: { authorization: 'Bearer valid.token' },
      };
      const context = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should not block when must_change_password is false', async () => {
      const payload = {
        sub: 1,
        email: 'user@test.com',
        roles: [2],
        must_change_password: false,
      };
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);
      (reflector.get as jest.Mock).mockImplementation((key: string) =>
        key === ALLOW_LEVELS_KEY ? ANY_LEVEL : undefined,
      );

      const mockRequest: any = {
        headers: { authorization: 'Bearer valid.token' },
      };
      const context = {
        switchToHttp: () => ({ getRequest: () => mockRequest }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    describe('cadastro pendente da conta criada pelo Google', () => {
      const payload = {
        sub: 1,
        email: 'aluno@discente.ifpe.edu.br',
        roles: [2],
        must_change_password: false,
        must_complete_registration: true,
      };

      const contextWith = (metadata: Record<string, unknown>) => {
        jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
        jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue(payload);
        (reflector.get as jest.Mock).mockImplementation((key: string) =>
          key in metadata
            ? metadata[key]
            : key === ALLOW_LEVELS_KEY
              ? ANY_LEVEL
              : undefined,
        );

        const mockRequest: any = {
          headers: { authorization: 'Bearer valid.token' },
        };
        return {
          switchToHttp: () => ({ getRequest: () => mockRequest }),
          getHandler: () => ({}),
          getClass: () => ({}),
        } as any;
      };

      it('should block any route until the CPF and the password are registered', async () => {
        await expect(guard.canActivate(contextWith({}))).rejects.toThrow(
          new ForbiddenException(
            'Cadastre o CPF e a senha antes de continuar.',
          ),
        );
      });

      it('should not open the routes reserved for the first password change', async () => {
        await expect(
          guard.canActivate(contextWith({ [ALLOW_PASSWORD_CHANGE_KEY]: true })),
        ).rejects.toThrow(ForbiddenException);
      });

      it('should allow routes marked with AllowIncompleteRegistration', async () => {
        await expect(
          guard.canActivate(
            contextWith({ [ALLOW_INCOMPLETE_REGISTRATION_KEY]: true }),
          ),
        ).resolves.toBe(true);
      });
    });

    it('should throw UnauthorizedException when authorization scheme is not Bearer', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const context = createMockExecutionContext({
        authorization: 'Basic c29tZXRva2Vu',
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('session cookie', () => {
    const originalNodeEnv = process.env.NODE_ENV;

    function contextWithRequest(
      request: Record<string, any>,
    ): ExecutionContext {
      return {
        switchToHttp: () => ({ getRequest: () => request }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;
    }

    beforeEach(() => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      jest
        .spyOn(jwtService, 'verifyAsync')
        .mockResolvedValue({ sub: 1, roles: [1], jti: 'sessao-valida' });
    });

    afterEach(() => {
      process.env.NODE_ENV = originalNodeEnv;
    });

    it('should read the token from the session cookie', async () => {
      const request = {
        headers: {},
        cookies: { edutrace_session: 'token.do.cookie' },
      };

      await expect(
        guard.canActivate(contextWithRequest(request)),
      ).resolves.toBe(true);
      expect(jwtService.verifyAsync).toHaveBeenCalledWith(
        'token.do.cookie',
        expect.any(Object),
      );
      expect(request).toHaveProperty('user.jti', 'sessao-valida');
    });

    it('should read the __Host- cookie in production', async () => {
      process.env.NODE_ENV = 'production';
      const request = {
        headers: {},
        cookies: { '__Host-edutrace_session': 'token.de.producao' },
      };

      await expect(
        guard.canActivate(contextWithRequest(request)),
      ).resolves.toBe(true);
      expect(jwtService.verifyAsync).toHaveBeenCalledWith(
        'token.de.producao',
        expect.any(Object),
      );
    });

    it('should prefer the cookie over the Authorization header', async () => {
      const request = {
        headers: { authorization: 'Bearer token.do.header' },
        cookies: { edutrace_session: 'token.do.cookie' },
      };

      await guard.canActivate(contextWithRequest(request));

      expect(jwtService.verifyAsync).toHaveBeenCalledWith(
        'token.do.cookie',
        expect.any(Object),
      );
    });

    it('should still accept the Bearer header when there is no session cookie', async () => {
      const request = {
        headers: { authorization: 'Bearer token.do.header' },
        cookies: {},
      };

      await expect(
        guard.canActivate(contextWithRequest(request)),
      ).resolves.toBe(true);
      expect(jwtService.verifyAsync).toHaveBeenCalledWith(
        'token.do.header',
        expect.any(Object),
      );
    });

    it('should reject a request whose only cookie has another name', async () => {
      const request = { headers: {}, cookies: { token: 'token.antigo' } };

      await expect(
        guard.canActivate(contextWithRequest(request)),
      ).rejects.toThrow(UnauthorizedException);
      expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    });
  });

  // A autorização usa os papéis gravados no banco, e não o claim do token: com o
  // SECRET_KEY conhecido, um token reassinado com papéis inventados e o jti de
  // uma sessão válida passaria como administrador.
  describe('identidade da sessão', () => {
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer token-valido' },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;

    beforeEach(() => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    });

    it('should put the level stored in the database in request.user', async () => {
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
        sub: 1,
        jti: 'sessao-valida',
        email: 'estudante@test.com',
        roles: [1],
      });

      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(request.user).toEqual(
        expect.objectContaining({ sub: 1, roles: [2] }),
      );
    });

    it('should check the allowed levels against the level stored in the database', async () => {
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
        sub: 1,
        jti: 'sessao-valida',
        roles: [1],
      });
      jest
        .spyOn(reflector, 'get')
        .mockImplementation((key: unknown) =>
          key === ALLOW_LEVELS_KEY ? [1] : undefined,
        );

      await expect(guard.canActivate(context)).rejects.toThrow(
        ForbiddenException,
      );
    });

    describe('papéis combinados', () => {
      const allow = (levels: number[]) =>
        jest
          .spyOn(reflector, 'get')
          .mockImplementation((key: unknown) =>
            key === ALLOW_LEVELS_KEY ? levels : undefined,
          );

      beforeEach(() => {
        jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
          sub: 1,
          jti: 'sessao-valida',
          roles: [1],
        });
        jest.spyOn(sessionsService, 'findActive').mockResolvedValue({
          ...sessaoAtiva,
          user: { roles: [3, 6] },
        } as never);
      });

      it.each([[[6]], [[3]], [[1, 5, 6]]])(
        'should allow an account with roles 3 and 6 on a route that lists %j, by the intersection',
        async (levels) => {
          allow(levels);

          await expect(guard.canActivate(context)).resolves.toBe(true);
          expect(request.user).toEqual(
            expect.objectContaining({ roles: [3, 6] }),
          );
        },
      );

      it.each([[[1]], [[4, 5]], [[2]]])(
        'should deny an account with roles 3 and 6 on a route that lists %j, with no intersection',
        async (levels) => {
          allow(levels);

          await expect(guard.canActivate(context)).rejects.toThrow(
            ForbiddenException,
          );
        },
      );

      it('should deny an account whose stored roles are empty', async () => {
        jest.spyOn(sessionsService, 'findActive').mockResolvedValue({
          ...sessaoAtiva,
          user: { roles: [] },
        } as never);
        allow([1, 2, 3, 4, 5, 6]);

        await expect(guard.canActivate(context)).rejects.toThrow(
          ForbiddenException,
        );
      });
    });

    it('should refuse a token whose sub is not the owner of the session', async () => {
      jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
        sub: 99,
        jti: 'sessao-valida',
        roles: [1],
      });

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
