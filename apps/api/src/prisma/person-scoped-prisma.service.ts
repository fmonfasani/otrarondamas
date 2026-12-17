import { Injectable } from '@nestjs/common';
import { TenantPrismaService } from './tenant-prisma.service';
import { forPersonWithRls } from './person-context';

/**
 * SSD-PRF-001 — clients limited to one person (`User.id`) by row-level security, for the person
 * tables of Wapsell Red. Same role as CompanyScopedPrismaService (`wapsell_app`, never the system
 * role); the caller passes the userId of the authenticated person, never one from the request body.
 */
@Injectable()
export class PersonScopedPrismaService {
  constructor(private readonly prisma: TenantPrismaService) {}

  forPerson(userId: string) {
    return forPersonWithRls(this.prisma, userId);
  }
}
