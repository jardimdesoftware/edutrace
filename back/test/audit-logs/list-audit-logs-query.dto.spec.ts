import { BadRequestException } from '@nestjs/common';
import { ListAuditLogsQueryDto } from 'src/audit-logs/dto/list-audit-logs-query.dto';
import { createValidationPipe } from 'src/common/validation-pipe';
import { AUDIT_LOG_MAX_PAGE } from 'src/constants';

const validate = (query: object) =>
  createValidationPipe().transform(query, {
    type: 'query',
    metatype: ListAuditLogsQueryDto,
  });

describe('ListAuditLogsQueryDto', () => {
  it.each([
    ['the last page', { page: String(AUDIT_LOG_MAX_PAGE) }],
    ['the largest id', { actor_id: '2147483647' }],
    ['the id of a record', { entity: 'User', entity_id: '3' }],
    ['the dates the screen sends', { from: '2026-01-01T03:00:00.000Z' }],
    ['a date without time', { to: '2026-01-01' }],
  ])('should accept %s', async (_, query) => {
    await expect(validate(query)).resolves.toBeInstanceOf(
      ListAuditLogsQueryDto,
    );
  });

  // Sem o limite, o banco ou o Prisma os recusa e a resposta é 500.
  it.each([
    ['a page above the limit', { page: String(AUDIT_LOG_MAX_PAGE + 1) }],
    ['a page the database cannot skip to', { page: '1e18' }],
    ['an id above the column limit', { actor_id: '2147483648' }],
    ['a record id above the column limit', { entity_id: '2147483648' }],
    ['a record id that is not a number', { entity_id: 'abc' }],
    ['a start written as a week', { from: '2026-W01' }],
    ['a start without separators', { from: '20260101' }],
    ['an end with a decimal comma', { to: '2026-01-01T00:00:00,5Z' }],
  ])('should refuse %s', async (_, query) => {
    await expect(validate(query)).rejects.toBeInstanceOf(BadRequestException);
  });
});
