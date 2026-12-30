import {
  ForbiddenException,
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  ParseEnumPipe,
  Query,
  Req,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ApiBody, ApiParam, ApiQuery } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AllowLevels } from 'src/auth/decorators/allow-levels.decorator';
import {
  ParsePositiveIdPipe,
  PositiveIdParam,
} from 'src/common/parse-positive-id.pipe';
import { LEVELS } from 'src/constants';
import { maskUserCpf, maskUsersCpf } from 'src/common/mask-cpf';
import { AuthenticatedRequest } from 'src/comments/types/express';
import { USER_CREATE_THROTTLE } from './users.throttle';
import { AUTH_THROTTLE } from 'src/auth/constants/constants';
import { DeleteUserDto } from './dto/delete-user.dto';
import { hasAnyRole } from 'src/auth/roles';
import { sameRoles } from './roles';
import { USER_SITUATIONS, type UserSituation } from './user-situation';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @AllowLevels(LEVELS.ADMIN)
  @ApiBody({
    type: CreateUserDto,
    description: 'Objeto para criação de um novo usuário por um administrador.',
  })
  @Throttle(USER_CREATE_THROTTLE)
  @Post()
  async create(
    @Body() createUserDto: CreateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!hasAnyRole(req.user?.roles, [LEVELS.ADMIN])) {
      throw new ForbiddenException(
        'Apenas administradores podem cadastrar usuários',
      );
    }

    return maskUserCpf(
      await this.usersService.create({
        ...createUserDto,
        roles: createUserDto.roles ?? [LEVELS.ALUNO_ESTUDANTE],
      }),
    );
  }

  @AllowLevels(LEVELS.PROFISSIONAL_NAPNE)
  @ApiBody({
    type: CreateUserDto,
    description:
      'Objeto para criação de um novo estudante pelo Profissional NAPNE, que cadastra apenas estudantes.',
  })
  @Throttle(USER_CREATE_THROTTLE)
  @Post('students')
  async createStudent(
    @Body() createUserDto: CreateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!hasAnyRole(req.user?.roles, [LEVELS.PROFISSIONAL_NAPNE])) {
      throw new ForbiddenException(
        'Apenas o Profissional NAPNE pode cadastrar estudantes por esta rota',
      );
    }

    const createdRoles = createUserDto.roles ?? [LEVELS.ALUNO_ESTUDANTE];

    if (!sameRoles(createdRoles, [LEVELS.ALUNO_ESTUDANTE])) {
      throw new ForbiddenException(
        'O Profissional NAPNE cadastra apenas estudantes.',
      );
    }

    return maskUserCpf(
      await this.usersService.create({
        ...createUserDto,
        roles: createdRoles,
      }),
    );
  }

  // A lista padrão esconde os desativados; situation=desativados mostra só eles e
  // situation=carencia mostra só quem está nos 7 dias.
  @AllowLevels(LEVELS.ADMIN)
  @ApiQuery({
    name: 'situation',
    required: false,
    enum: Object.values(USER_SITUATIONS),
  })
  @Get()
  async findAll(
    @Query('situation', new ParseEnumPipe(USER_SITUATIONS, { optional: true }))
    situation?: UserSituation,
  ) {
    return maskUsersCpf(await this.usersService.findAll(situation));
  }

  // Diz ao administrador, antes de excluir, se a conta tem dados: com dados ela
  // será desativada no fim da carência, sem dados será apagada.
  @AllowLevels(LEVELS.ADMIN)
  @ApiParam({ name: 'id', type: Number })
  @Get(':id/deletion-preview')
  async deletionPreview(
    @PositiveIdParam('id', ParsePositiveIdPipe) id: number,
  ) {
    return this.usersService.deletionPreview(id);
  }

  @AllowLevels(LEVELS.ADMIN)
  @ApiBody({
    type: UpdateUserDto,
    description: 'Obejto para atualização de informações de um usuário.',
  })
  @Patch(':email')
  async update(
    @Param('email') email: string,
    @Body() updateUserDto: UpdateUserDto,
  ) {
    return maskUserCpf(await this.usersService.update(email, updateUserDto));
  }

  // Marca o usuário para exclusão, sem apagá-lo: a limpeza definitiva e a
  // restauração estão em UsersService. A senha é conferida antes de qualquer
  // outra verificação, para que uma senha errada não revele o estado do alvo.
  @AllowLevels(LEVELS.ADMIN)
  @ApiBody({
    type: DeleteUserDto,
    description:
      'Senha do administrador e pedido para lembrá-la por 10 minutos.',
  })
  @Throttle(AUTH_THROTTLE)
  @ApiParam({ name: 'id', type: Number })
  @Delete(':id')
  async remove(
    @PositiveIdParam('id', ParsePositiveIdPipe) id: number,
    @Body() deleteUserDto: DeleteUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const reauthUntil = await this.usersService.confirmDeletionCredentials(
      req.user,
      deleteUserDto,
    );

    const user = await this.usersService.markForDeletion(id, req.user.sub);

    return { user: maskUserCpf(user), reauth_until: reauthUntil };
  }

  @AllowLevels(LEVELS.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', type: Number })
  @Post(':id/restore')
  async restore(@PositiveIdParam('id', ParsePositiveIdPipe) id: number) {
    return maskUserCpf(await this.usersService.restore(id));
  }
}
