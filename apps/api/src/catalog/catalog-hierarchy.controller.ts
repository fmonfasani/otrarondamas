import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { CategorySearchService } from './category-search.service';
import { CatalogStructureService } from './catalog-structure.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import {
  MoveCategoryDto,
  MoveProductsDto,
  UpdateCategoryDto,
  UpdateSubcategoryDto,
} from './dto/update-category.dto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { BusinessContextService } from '../business-context/business-context.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';

/**
 * Read-only access to the 4 catalog hierarchy tables (Family → Subfamily →
 * Type → Subtype, see schema.prisma). No create/edit from here yet — today
 * the 11 Families and 187 Subfamilies are loaded only from prisma/seed.ts (see
 * seed-data-jerarquia-catalogo.json); a hierarchy CRUD is a separate
 * increment, it does not block being able to pick a level when creating a
 * Product or a LoyaltyRule.
 *
 * Returns the 4 full tables in a single request (11+187+187+187 ≈ 570 rows,
 * lightweight) instead of a nested tree or 4 separate endpoints — the client
 * builds the tree by *Id, like a join. Open to any logged-in user (same
 * criterion as GET /catalogo/productos): choosing where to categorize a
 * product or the scope of a rule is not sensitive business information.
 *
 * S-V1-04: BusinessContext enters through THE ENTRY BOUNDARY of this surface.
 * The effective tenant comes from the actor's Membership, not from the
 * `user.empresaId` of the JWT (which still exists during the transition).
 * The final enforcement remains CompanyScopedPrismaService +
 * companyScopeExtension: without a valid ACTIVE Membership it fails closed
 * before querying the hierarchy.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo/jerarquia')
export class CatalogHierarchyController {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
    private readonly structure: CatalogStructureService,
    private readonly categorySearch: CategorySearchService,
  ) {}

  /**
   * Single point of translation context → empresaId for this surface.
   * Same criterion as CatalogController.resolveCompanyIdFromContext().
   */
  private async resolveCompanyIdFromContext(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query('inactivas') inactivas?: string) {
    const db = this.prismaFactory.forCompany(await this.resolveCompanyIdFromContext(user));
    // F2a: the categories screen also lists the deactivated ones, to bring them back.
    const where = inactivas === 'true' ? {} : { activo: true };
    const [families, subfamilies, types, subtypes] = await Promise.all([
      db.familia.findMany({ where, orderBy: [{ orden: 'asc' }, { nombre: 'asc' }] }),
      db.subfamilia.findMany({ where, orderBy: [{ orden: 'asc' }, { nombre: 'asc' }] }),
      db.tipo.findMany({ where, orderBy: { nombre: 'asc' } }),
      db.subtipo.findMany({ where, orderBy: { nombre: 'asc' } }),
    ]);
    return { familias: families, subfamilias: subfamilies, tipos: types, subtipos: subtypes };
  }

  /** SSD-SRC-001 stage 2: the Categorías screen; the deactivated ones are there too. */
  @CanonicalPermission('CATALOG_VIEW')
  @Get('buscar')
  async search(@CurrentUser() user: AuthenticatedUser, @Query() query: Record<string, unknown>) {
    return this.categorySearch.search(await this.resolveCompanyIdFromContext(user), query);
  }

  /**
   * OR-B4-028 — a category (Familia) with its "General" subcategory, type and subtype,
   * so products can be created right away. Same guards as product creation.
   */
  @UseGuards(ApprovedDossierGuard)
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('categorias')
  async createCategory(@Body() dto: CreateCategoryDto, @CurrentUser() user: AuthenticatedUser) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.structure.createCategory(
      this.prismaFactory.forCompany(companyId),
      companyId,
      dto.nombre,
    );
  }

  /** OR-B4-028 — a subcategory (Subfamilia) inside a category of the actor's company. */
  @UseGuards(ApprovedDossierGuard)
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('categorias/:familiaId/subcategorias')
  async createSubcategory(
    @Param('familiaId', ParseUUIDPipe) familiaId: string,
    @Body() dto: CreateCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.structure.createSubcategory(
      this.prismaFactory.forCompany(companyId),
      companyId,
      familiaId,
      dto.nombre,
    );
  }

  /** F2a — rename and/or (de)activate a category of the actor's company. */
  @UseGuards(ApprovedDossierGuard)
  @CanonicalPermission('CATALOG_MANAGE')
  @Patch('categorias/:familiaId')
  async updateCategory(
    @Param('familiaId', ParseUUIDPipe) familiaId: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.structure.updateCategory(
      this.prismaFactory.forCompany(companyId),
      companyId,
      user.id,
      familiaId,
      dto,
    );
  }

  /** F2a — rename, (de)activate and/or move a subcategory to another category. */
  @UseGuards(ApprovedDossierGuard)
  @CanonicalPermission('CATALOG_MANAGE')
  @Patch('subcategorias/:subfamiliaId')
  async updateSubcategory(
    @Param('subfamiliaId', ParseUUIDPipe) subfamiliaId: string,
    @Body() dto: UpdateSubcategoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.structure.updateSubcategory(
      this.prismaFactory.forCompany(companyId),
      companyId,
      user.id,
      subfamiliaId,
      dto,
    );
  }

  /** F2a — move products (all, or the listed ones) of a subcategory to another one. */
  @UseGuards(ApprovedDossierGuard)
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('subcategorias/:subfamiliaId/mover-productos')
  async moveProducts(
    @Param('subfamiliaId', ParseUUIDPipe) subfamiliaId: string,
    @Body() dto: MoveProductsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.structure.moveProducts(
      this.prismaFactory.forCompany(companyId),
      companyId,
      user.id,
      subfamiliaId,
      dto.destinoSubfamiliaId,
      dto.productoIds,
    );
  }

  /** F1d — one place up or down in the manual order of categories. */
  @UseGuards(ApprovedDossierGuard)
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('categorias/:familiaId/orden')
  async moveCategory(
    @Param('familiaId', ParseUUIDPipe) familiaId: string,
    @Body() dto: MoveCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.structure.move(
      this.prismaFactory.forCompany(companyId),
      companyId,
      user.id,
      'Familia',
      familiaId,
      dto.direccion,
    );
  }

  /** F1d — one place up or down among the subcategories of its category. */
  @UseGuards(ApprovedDossierGuard)
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('subcategorias/:subfamiliaId/orden')
  async moveSubcategory(
    @Param('subfamiliaId', ParseUUIDPipe) subfamiliaId: string,
    @Body() dto: MoveCategoryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.structure.move(
      this.prismaFactory.forCompany(companyId),
      companyId,
      user.id,
      'Subfamilia',
      subfamiliaId,
      dto.direccion,
    );
  }
}
