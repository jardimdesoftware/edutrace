import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Query,
  Request,
} from '@nestjs/common';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { ListCommentsQueryDto } from './dto/list-comments-query.dto';
import { AllowLevels } from 'src/auth/decorators/allow-levels.decorator';
import {
  ParsePositiveIdPipe,
  PositiveIdParam,
} from 'src/common/parse-positive-id.pipe';
import { LEVELS } from 'src/constants';
import { ApiBody, ApiParam } from '@nestjs/swagger';
import { AuthenticatedRequest } from './types/express';

@Controller('comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @AllowLevels(
    LEVELS.PROFISSIONAL_EDUCACAO,
    LEVELS.PROFISSIONAL_SAUDE,
    LEVELS.PROFISSIONAL_NAPNE,
    LEVELS.PROFESSOR_AEE,
  )
  @ApiBody({
    type: CreateCommentDto,
    description: 'Objeto para criação de uma nova anotação.',
  })
  @Post()
  async create(
    @Body() createCommentDto: CreateCommentDto,
    @Request() request: AuthenticatedRequest,
  ) {
    const idUser = request.user.sub;
    const userName = request.user.name;
    const roles = request.user.roles;

    return this.commentsService.create(
      createCommentDto,
      idUser,
      userName,
      roles,
    );
  }

  @AllowLevels(
    LEVELS.PROFISSIONAL_EDUCACAO,
    LEVELS.PROFISSIONAL_SAUDE,
    LEVELS.PROFISSIONAL_NAPNE,
    LEVELS.PROFESSOR_AEE,
  )
  @ApiBody({
    type: UpdateCommentDto,
    description: 'Objeto para edição de uma anotação existente.',
  })
  @ApiParam({ name: 'id', type: Number })
  @Patch(':id')
  async update(
    @PositiveIdParam('id', ParsePositiveIdPipe) id: number,
    @Body() updateCommentDto: UpdateCommentDto,
    @Request() request: AuthenticatedRequest,
  ) {
    return this.commentsService.update(id, updateCommentDto, request);
  }

  @AllowLevels(
    LEVELS.ALUNO_ESTUDANTE,
    LEVELS.PROFISSIONAL_EDUCACAO,
    LEVELS.PROFISSIONAL_SAUDE,
    LEVELS.PROFISSIONAL_NAPNE,
    LEVELS.PROFESSOR_AEE,
  )
  @ApiParam({ name: 'id_user', type: Number })
  @Get(':id_user')
  findAllByIdUser(
    @PositiveIdParam('id_user', ParsePositiveIdPipe) id_user: number,
    @Query() query: ListCommentsQueryDto,
    @Request() request: AuthenticatedRequest,
  ) {
    return this.commentsService.findAllByIdUser(id_user, query, request);
  }
}
