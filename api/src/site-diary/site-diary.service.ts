import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser, hasAnyRole, Role } from '../auth/access';
import { PrismaService } from '../prisma/prisma.service';
import {
  AnswerChecklistItemDto,
  ChecklistQuestionDto,
  DiaryDeliveryDto,
  DiaryDocumentDto,
  DiaryEntryDto,
  DiaryMaterialDto,
} from './site-diary.dto';

/** Who writes the diary and answers the check list */
export const DIARY_EDITORS = [Role.OperationalDirector, Role.ProjectManager];
/** Who edits the check list questions, sets the standard list and sees «Budowy» (admin always may) */
export const DIARY_MANAGERS = [Role.OperationalDirector];

/** Statuses of a finished project: no longer on the overview, not given new base questions */
const FINISHED = ['COMPLETED', 'DONE', 'ARCHIVED'];

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
const num = (d: Prisma.Decimal | number) => Number(d);
/** % of the design quantity delivered; null when the design quantity is 0 */
const percentOf = (delivered: number, planned: number) =>
  planned > 0 ? Math.round((delivered / planned) * 1000) / 10 : null;

@Injectable()
export class SiteDiaryService {
  constructor(private readonly prisma: PrismaService) {}

  // ── The whole diary of a project ──

  async get(projectId: string, user: AuthUser) {
    const project = await this.prisma.projects.findFirst({
      where: { id: projectId, deleted_at: null },
      select: {
        id: true,
        name: true,
        city: true,
        country: true,
        status: true,
        start_date_fact: true,
        start_date_contract: true,
        users_projects_manager_idTousers: {
          select: { firstName: true, lastName: true },
        },
      },
    });
    if (!project) throw new NotFoundException('Nie znaleziono projektu');

    const [items, documents, materials, entries] = await Promise.all([
      this.prisma.project_checklist_items.findMany({
        where: { project_id: projectId },
        orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
      }),
      this.prisma.project_diary_documents.findMany({
        where: { project_id: projectId },
        orderBy: [{ created_at: 'asc' }],
      }),
      this.prisma.project_diary_materials.findMany({
        where: { project_id: projectId },
        orderBy: [{ created_at: 'asc' }],
        include: {
          deliveries: {
            orderBy: [{ delivery_date: 'asc' }, { created_at: 'asc' }],
          },
        },
      }),
      this.prisma.project_diary_entries.findMany({
        where: { project_id: projectId },
        orderBy: [{ entry_date: 'desc' }, { created_at: 'desc' }],
      }),
    ]);

    const manager = project.users_projects_manager_idTousers;
    return {
      project: {
        id: project.id,
        name: project.name,
        address: [
          ...new Set([project.city, project.country].filter(Boolean)),
        ].join(', '),
        managerName: manager
          ? `${manager.firstName} ${manager.lastName}`.trim()
          : null,
        startDate: day(project.start_date_fact ?? project.start_date_contract),
      },
      checklist: {
        done: items.filter((i) => i.answer === true).length,
        total: items.length,
        items: items.map((i) => this.mapItem(i)),
      },
      documents: documents.map((d) => this.mapDocument(d)),
      materials: materials.map((m) => this.mapMaterial(m)),
      entries: entries.map((e) => ({
        ...this.mapEntry(e),
        canEdit: this.isAuthor(e.author_id, user),
      })),
      /** What the signed-in user may do here (the API checks it again on every change) */
      access: {
        canWrite: user.isAdmin || hasAnyRole(user, DIARY_EDITORS),
        /** May edit the questions of the check list and set the standard list */
        canEditChecklist: user.isAdmin || hasAnyRole(user, DIARY_MANAGERS),
      },
    };
  }

  // ── Check list of a project (each project manages its own list) ──

  async answer(
    projectId: string,
    itemId: string,
    dto: AnswerChecklistItemDto,
    user: AuthUser,
  ) {
    await this.checklistItem(projectId, itemId);
    const data: Prisma.project_checklist_itemsUpdateInput = {};
    if (dto.answer !== undefined) data.answer = dto.answer;
    if (dto.doneDate !== undefined)
      data.done_date = dto.doneDate ? toDate(dto.doneDate) : null;
    if (dto.note !== undefined) data.note = dto.note?.trim() || null;
    data.answered_by = await this.actorName(user);
    data.answered_at = new Date();
    const saved = await this.prisma.project_checklist_items.update({
      where: { id: itemId },
      data,
    });
    return this.mapItem(saved);
  }

  /** New question at the end of its group (a new group goes to the end of the list) */
  async addQuestion(projectId: string, dto: ChecklistQuestionDto) {
    await this.assertProject(projectId);
    const section = dto.section.trim();
    const saved = await this.prisma.$transaction(async (tx) => {
      const sortOrder = await this.makeRoom(tx, projectId, section);
      return tx.project_checklist_items.create({
        data: {
          project_id: projectId,
          section,
          text: dto.text.trim(),
          sort_order: sortOrder,
        },
      });
    });
    return this.mapItem(saved);
  }

  private async makeRoom(
    tx: Prisma.TransactionClient,
    projectId: string,
    section: string,
  ) {
    const last = await tx.project_checklist_items.findFirst({
      where: { project_id: projectId, section },
      orderBy: { sort_order: 'desc' },
    });
    if (last) {
      await tx.project_checklist_items.updateMany({
        where: { project_id: projectId, sort_order: { gt: last.sort_order } },
        data: { sort_order: { increment: 1 } },
      });
      return last.sort_order + 1;
    }
    const end = await tx.project_checklist_items.aggregate({
      where: { project_id: projectId },
      _max: { sort_order: true },
    });
    return (end._max.sort_order ?? 0) + 1;
  }

  async rewordQuestion(projectId: string, itemId: string, text: string) {
    await this.checklistItem(projectId, itemId);
    const saved = await this.prisma.project_checklist_items.update({
      where: { id: itemId },
      data: { text: text.trim() },
    });
    return this.mapItem(saved);
  }

  async removeQuestion(projectId: string, itemId: string) {
    await this.checklistItem(projectId, itemId);
    await this.prisma.project_checklist_items.delete({ where: { id: itemId } });
    return { ok: true };
  }

  /** New order of the whole list (moving a question or a group) */
  async reorderQuestions(projectId: string, ids: string[]) {
    const all = await this.prisma.project_checklist_items.findMany({
      where: { project_id: projectId },
      select: { id: true },
    });
    if (
      ids.length !== all.length ||
      new Set(ids).size !== ids.length ||
      !all.every((i) => ids.includes(i.id))
    ) {
      throw new BadRequestException(
        'Lista pytań się zmieniła — odśwież stronę',
      );
    }
    await this.prisma.$transaction(
      ids.map((id, i) =>
        this.prisma.project_checklist_items.update({
          where: { id },
          data: { sort_order: i + 1 },
        }),
      ),
    );
    return { ok: true };
  }

  async renameSection(projectId: string, from: string, to: string) {
    const name = to.trim();
    const res = await this.prisma.project_checklist_items.updateMany({
      where: { project_id: projectId, section: from },
      data: { section: name },
    });
    if (!res.count) throw new NotFoundException('Nie znaleziono grupy');
    return { ok: true };
  }

  /**
   * Adds questions (without answers) from the standard list or from another project, at the end of the list.
   * Questions the project already has (same group and wording) are skipped.
   */
  async importQuestions(projectId: string, source: { fromProjectId?: string }) {
    await this.assertProject(projectId);
    if (source.fromProjectId === projectId)
      throw new BadRequestException('Wybierz inny projekt');
    const questions = source.fromProjectId
      ? await this.prisma.project_checklist_items.findMany({
          where: { project_id: source.fromProjectId },
          orderBy: { sort_order: 'asc' },
          select: { section: true, text: true },
        })
      : await this.prisma.checklist_template_items.findMany({
          orderBy: { sort_order: 'asc' },
          select: { section: true, text: true },
        });
    if (!questions.length)
      throw new BadRequestException('Brak pytań do skopiowania');

    const added = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.project_checklist_items.findMany({
        where: { project_id: projectId },
        select: { section: true, text: true },
      });
      const key = (q: { section: string; text: string }) =>
        `${q.section}\u0000${q.text}`.toLowerCase();
      const have = new Set(existing.map(key));
      const fresh = questions.filter((q) => !have.has(key(q)));
      const end = await tx.project_checklist_items.aggregate({
        where: { project_id: projectId },
        _max: { sort_order: true },
      });
      const start = end._max.sort_order ?? 0;
      await tx.project_checklist_items.createMany({
        data: fresh.map((q, i) => ({
          project_id: projectId,
          section: q.section,
          text: q.text,
          sort_order: start + i + 1,
        })),
      });
      return fresh.length;
    });
    return { added };
  }

  /** Projects whose list can be copied, and the size of the standard list */
  async importSources(projectId: string) {
    const [counts, standard] = await Promise.all([
      this.prisma.project_checklist_items.groupBy({
        by: ['project_id'],
        where: {
          project_id: { not: projectId },
          project: { deleted_at: null },
        },
        _count: { _all: true },
      }),
      this.prisma.checklist_template_items.count(),
    ]);
    const projects = await this.prisma.projects.findMany({
      where: { id: { in: counts.map((c) => c.project_id) } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return {
      standard,
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        questions: counts.find((c) => c.project_id === p.id)?._count._all ?? 0,
      })),
    };
  }

  /** Ready lists for the new project form, with their questions for the preview */
  async checklistChoices() {
    const question = { section: true, text: true } as const;
    const [standard, projects] = await Promise.all([
      this.prisma.checklist_template_items.findMany({
        orderBy: { sort_order: 'asc' },
        select: question,
      }),
      this.prisma.projects.findMany({
        where: { deleted_at: null, checklist_items: { some: {} } },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          checklist_items: { orderBy: { sort_order: 'asc' }, select: question },
        },
      }),
    ]);
    return {
      standard,
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        questions: p.checklist_items,
      })),
    };
  }

  /** The director makes this project's list the standard new projects can start with */
  async saveAsStandard(projectId: string) {
    const items = await this.prisma.project_checklist_items.findMany({
      where: { project_id: projectId },
      orderBy: { sort_order: 'asc' },
      select: { section: true, text: true },
    });
    if (!items.length) throw new BadRequestException('Lista jest pusta');
    await this.prisma.$transaction([
      this.prisma.checklist_template_items.deleteMany({}),
      this.prisma.checklist_template_items.createMany({
        data: items.map((q, i) => ({
          section: q.section,
          text: q.text,
          sort_order: i + 1,
        })),
      }),
    ]);
    return { standard: items.length };
  }

  private async checklistItem(projectId: string, itemId: string) {
    const item = await this.prisma.project_checklist_items.findFirst({
      where: { id: itemId, project_id: projectId },
    });
    if (!item) throw new NotFoundException('Nie znaleziono pytania');
    return item;
  }

  // ── Documents ──

  async addDocument(projectId: string, dto: DiaryDocumentDto, user: AuthUser) {
    await this.assertProject(projectId);
    const saved = await this.prisma.project_diary_documents.create({
      data: {
        project_id: projectId,
        ...this.documentData(dto),
        created_by: await this.actorName(user),
      },
    });
    return this.mapDocument(saved);
  }

  async updateDocument(projectId: string, id: string, dto: DiaryDocumentDto) {
    await this.findOwned('project_diary_documents', projectId, id);
    const saved = await this.prisma.project_diary_documents.update({
      where: { id },
      data: this.documentData(dto),
    });
    return this.mapDocument(saved);
  }

  async removeDocument(projectId: string, id: string) {
    await this.findOwned('project_diary_documents', projectId, id);
    await this.prisma.project_diary_documents.delete({ where: { id } });
    return { ok: true };
  }

  private documentData(dto: DiaryDocumentDto) {
    return {
      name: dto.name.trim(),
      received_date: dto.receivedDate ? toDate(dto.receivedDate) : null,
      approved: dto.approved ?? null,
      note: dto.note?.trim() || null,
    };
  }

  // ── Materials and deliveries ──

  async addMaterial(projectId: string, dto: DiaryMaterialDto) {
    await this.assertProject(projectId);
    const saved = await this.prisma.project_diary_materials.create({
      data: { project_id: projectId, ...this.materialData(dto) },
      include: { deliveries: true },
    });
    return this.mapMaterial(saved);
  }

  async updateMaterial(projectId: string, id: string, dto: DiaryMaterialDto) {
    await this.findOwned('project_diary_materials', projectId, id);
    const saved = await this.prisma.project_diary_materials.update({
      where: { id },
      data: this.materialData(dto),
      include: {
        deliveries: {
          orderBy: [{ delivery_date: 'asc' }, { created_at: 'asc' }],
        },
      },
    });
    return this.mapMaterial(saved);
  }

  async removeMaterial(projectId: string, id: string) {
    await this.findOwned('project_diary_materials', projectId, id);
    await this.prisma.project_diary_materials.delete({ where: { id } });
    return { ok: true };
  }

  async addDelivery(
    projectId: string,
    materialId: string,
    dto: DiaryDeliveryDto,
    user: AuthUser,
  ) {
    await this.findOwned('project_diary_materials', projectId, materialId);
    await this.prisma.project_diary_deliveries.create({
      data: {
        material_id: materialId,
        delivery_date: toDate(dto.date),
        quantity: dto.quantity,
        note: dto.note?.trim() || null,
        created_by: await this.actorName(user),
      },
    });
    return this.material(materialId);
  }

  async removeDelivery(projectId: string, deliveryId: string) {
    const delivery = await this.prisma.project_diary_deliveries.findFirst({
      where: { id: deliveryId, material: { project_id: projectId } },
    });
    if (!delivery) throw new NotFoundException('Nie znaleziono dostawy');
    await this.prisma.project_diary_deliveries.delete({
      where: { id: deliveryId },
    });
    return this.material(delivery.material_id);
  }

  private async material(id: string) {
    const m = await this.prisma.project_diary_materials.findUniqueOrThrow({
      where: { id },
      include: {
        deliveries: {
          orderBy: [{ delivery_date: 'asc' }, { created_at: 'asc' }],
        },
      },
    });
    return this.mapMaterial(m);
  }

  private materialData(dto: DiaryMaterialDto) {
    return {
      name: dto.name.trim(),
      unit: dto.unit?.trim() || null,
      planned_quantity: dto.plannedQuantity,
    };
  }

  // ── Entries ──

  async addEntry(projectId: string, dto: DiaryEntryDto, user: AuthUser) {
    await this.assertProject(projectId);
    const saved = await this.prisma.project_diary_entries.create({
      data: {
        project_id: projectId,
        entry_date: toDate(dto.date),
        text: dto.text.trim(),
        is_problem: dto.isProblem ?? false,
        author_id: user.id,
        author_name: await this.actorName(user),
      },
    });
    return this.mapEntry(saved);
  }

  async updateEntry(
    projectId: string,
    id: string,
    dto: DiaryEntryDto,
    user: AuthUser,
  ) {
    const entry = await this.entry(projectId, id);
    this.assertAuthor(entry.author_id, user);
    const isProblem = dto.isProblem ?? entry.is_problem;
    const saved = await this.prisma.project_diary_entries.update({
      where: { id },
      data: {
        entry_date: toDate(dto.date),
        text: dto.text.trim(),
        is_problem: isProblem,
        // No longer a problem → nothing to solve
        ...(isProblem ? {} : { resolved_at: null, resolved_by: null }),
      },
    });
    return this.mapEntry(saved);
  }

  async resolveEntry(
    projectId: string,
    id: string,
    resolved: boolean,
    user: AuthUser,
  ) {
    const entry = await this.entry(projectId, id);
    if (!entry.is_problem)
      throw new BadRequestException('Ten wpis nie jest problemem');
    const saved = await this.prisma.project_diary_entries.update({
      where: { id },
      data: resolved
        ? { resolved_at: new Date(), resolved_by: await this.actorName(user) }
        : { resolved_at: null, resolved_by: null },
    });
    return this.mapEntry(saved);
  }

  async removeEntry(projectId: string, id: string, user: AuthUser) {
    const entry = await this.entry(projectId, id);
    this.assertAuthor(entry.author_id, user);
    await this.prisma.project_diary_entries.delete({ where: { id } });
    return { ok: true };
  }

  private async entry(projectId: string, id: string) {
    const entry = await this.prisma.project_diary_entries.findFirst({
      where: { id, project_id: projectId },
    });
    if (!entry) throw new NotFoundException('Nie znaleziono wpisu');
    return entry;
  }

  /** An entry is changed by its author; the director and the admin may change any */
  private assertAuthor(authorId: number | null, user: AuthUser) {
    if (!this.isAuthor(authorId, user))
      throw new ForbiddenException('Wpis może zmienić tylko jego autor');
  }

  private isAuthor(authorId: number | null, user: AuthUser) {
    if (user.isAdmin || hasAnyRole(user, DIARY_MANAGERS)) return true;
    return authorId === user.id && hasAnyRole(user, DIARY_EDITORS);
  }

  // ── Overview for the operational director (menu «Budowy») ──

  async overview() {
    const projects = await this.prisma.projects.findMany({
      where: { deleted_at: null, NOT: { status: { in: FINISHED } } },
      select: {
        id: true,
        name: true,
        city: true,
        status: true,
        users_projects_manager_idTousers: {
          select: { firstName: true, lastName: true },
        },
      },
      orderBy: { name: 'asc' },
    });
    const ids = projects.map((p) => p.id);
    if (!ids.length) return { projects: [], problems: [] };

    const [answers, lastEntries, recent, problems] = await Promise.all([
      this.prisma.project_checklist_items.groupBy({
        by: ['project_id', 'answer'],
        where: { project_id: { in: ids } },
        _count: { _all: true },
      }),
      this.prisma.project_diary_entries.groupBy({
        by: ['project_id'],
        where: { project_id: { in: ids } },
        _max: { entry_date: true },
        _count: { _all: true },
      }),
      this.prisma.project_diary_entries.groupBy({
        by: ['project_id'],
        where: {
          project_id: { in: ids },
          entry_date: { gte: toDate(this.daysAgo(6)) },
        },
        _count: { _all: true },
      }),
      this.prisma.project_diary_entries.findMany({
        where: {
          project_id: { in: ids },
          is_problem: true,
          resolved_at: null,
        },
        orderBy: [{ entry_date: 'asc' }, { created_at: 'asc' }],
      }),
    ]);

    const names = new Map(projects.map((p) => [p.id, p.name]));
    const today = toDate(this.daysAgo(0)).getTime();

    return {
      projects: projects.map((p) => {
        const mine = answers.filter((a) => a.project_id === p.id);
        const total = mine.reduce((s, a) => s + a._count._all, 0);
        const yes = mine.find((a) => a.answer === true)?._count._all ?? 0;
        const no = mine.find((a) => a.answer === false)?._count._all ?? 0;
        const last = lastEntries.find((e) => e.project_id === p.id);
        const lastDate = last?._max.entry_date ?? null;
        const manager = p.users_projects_manager_idTousers;
        return {
          id: p.id,
          name: p.name,
          city: p.city,
          status: p.status,
          managerName: manager
            ? `${manager.firstName} ${manager.lastName}`.trim()
            : null,
          checklist: { done: yes, no, total },
          entries: {
            total: last?._count._all ?? 0,
            lastWeek:
              recent.find((r) => r.project_id === p.id)?._count._all ?? 0,
            lastDate: day(lastDate),
            daysSinceLast: lastDate
              ? Math.round((today - lastDate.getTime()) / 86_400_000)
              : null,
          },
          openProblems: problems.filter((e) => e.project_id === p.id).length,
        };
      }),
      problems: problems.map((e) => ({
        ...this.mapEntry(e),
        projectId: e.project_id,
        projectName: names.get(e.project_id) ?? '',
      })),
    };
  }

  private daysAgo(n: number) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Warsaw',
    }).format(new Date());
    const d = toDate(today);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  }

  // ── Helpers ──

  private async assertProject(projectId: string) {
    const found = await this.prisma.projects.findFirst({
      where: { id: projectId, deleted_at: null },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Nie znaleziono projektu');
  }

  private async findOwned(
    model: 'project_diary_documents' | 'project_diary_materials',
    projectId: string,
    id: string,
  ) {
    const where = { id, project_id: projectId };
    const found =
      model === 'project_diary_documents'
        ? await this.prisma.project_diary_documents.findFirst({
            where,
            select: { id: true },
          })
        : await this.prisma.project_diary_materials.findFirst({
            where,
            select: { id: true },
          });
    if (!found)
      throw new NotFoundException(
        model === 'project_diary_documents'
          ? 'Nie znaleziono dokumentu'
          : 'Nie znaleziono materiału',
      );
  }

  /** «Imię Nazwisko» of the signed-in user, kept on what he wrote */
  private async actorName(user: AuthUser) {
    const u = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { firstName: true, lastName: true },
    });
    return u ? `${u.firstName} ${u.lastName}`.trim() : `Użytkownik #${user.id}`;
  }

  private mapItem(i: Prisma.project_checklist_itemsGetPayload<object>) {
    return {
      id: i.id,
      section: i.section,
      text: i.text,
      sortOrder: i.sort_order,
      answer: i.answer,
      doneDate: day(i.done_date),
      note: i.note,
      answeredBy: i.answered_by,
      answeredAt: i.answered_at,
    };
  }

  private mapDocument(d: Prisma.project_diary_documentsGetPayload<object>) {
    return {
      id: d.id,
      name: d.name,
      receivedDate: day(d.received_date),
      approved: d.approved,
      note: d.note,
      createdBy: d.created_by,
    };
  }

  private mapMaterial(
    m: Prisma.project_diary_materialsGetPayload<{
      include: { deliveries: true };
    }>,
  ) {
    const planned = num(m.planned_quantity);
    const delivered = m.deliveries.reduce((s, d) => s + num(d.quantity), 0);
    return {
      id: m.id,
      name: m.name,
      unit: m.unit,
      plannedQuantity: planned,
      deliveredQuantity: Math.round(delivered * 1000) / 1000,
      percent: percentOf(delivered, planned),
      lastDeliveryDate: day(m.deliveries.at(-1)?.delivery_date ?? null),
      deliveries: m.deliveries.map((d) => ({
        id: d.id,
        date: day(d.delivery_date),
        quantity: num(d.quantity),
        note: d.note,
        createdBy: d.created_by,
      })),
    };
  }

  private mapEntry(e: Prisma.project_diary_entriesGetPayload<object>) {
    return {
      id: e.id,
      date: day(e.entry_date),
      text: e.text,
      isProblem: e.is_problem,
      resolvedAt: e.resolved_at,
      resolvedBy: e.resolved_by,
      authorId: e.author_id,
      authorName: e.author_name,
      createdAt: e.created_at,
    };
  }
}
