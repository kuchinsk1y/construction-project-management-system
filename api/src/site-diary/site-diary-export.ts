import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { SiteDiaryService } from './site-diary.service';

/** The diary as the API returns it */
type Diary = Awaited<ReturnType<SiteDiaryService['get']>>;

const FONT = 'Calibri';
const HEAD_FILL = 'D9E2F3';
const SECTION_FILL = 'F2F2F2';
const border = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
const borders = { top: border, bottom: border, left: border, right: border };

const pl = (d: string | null | undefined) =>
  d ? d.split('-').reverse().join('.') : '';
const plNum = (n: number) =>
  new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 3 }).format(n);

function text(
  value: string,
  opts: {
    bold?: boolean;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  } = {},
) {
  // Line breaks in a value become separate lines in Word
  const lines = value.split('\n');
  return new Paragraph({
    alignment: opts.align,
    children: lines.map(
      (line, i) =>
        new TextRun({
          text: line,
          bold: opts.bold,
          size: opts.size ?? 20,
          font: FONT,
          break: i > 0 ? 1 : undefined,
        }),
    ),
  });
}

function cell(
  value: string,
  opts: {
    bold?: boolean;
    fill?: string;
    width?: number;
    center?: boolean;
    span?: number;
  } = {},
) {
  return new TableCell({
    borders,
    columnSpan: opts.span,
    verticalAlign: VerticalAlign.CENTER,
    width: opts.width
      ? { size: opts.width, type: WidthType.PERCENTAGE }
      : undefined,
    shading: opts.fill
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill }
      : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [
      text(value, {
        bold: opts.bold,
        align: opts.center ? AlignmentType.CENTER : undefined,
      }),
    ],
  });
}

function table(
  head: Array<[string, number]>,
  rows: string[][],
  centered: number[] = [],
) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: head.map(([label, width]) =>
          cell(label, { bold: true, fill: HEAD_FILL, width, center: true }),
        ),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            children: r.map((v, i) =>
              cell(v, { width: head[i]?.[1], center: centered.includes(i) }),
            ),
          }),
      ),
    ],
  });
}

/** «Label: value» lines under the title, as in the paper template */
function facts(rows: Array<[string, string]>) {
  return rows.map(
    ([label, value]) =>
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({ text: `${label}: `, bold: true, size: 21, font: FONT }),
          new TextRun({ text: value || '—', size: 21, font: FONT }),
        ],
      }),
  );
}

const title = (value: string) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 80 },
    children: [new TextRun({ text: value, bold: true, size: 32, font: FONT })],
  });

const subtitle = (value: string) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 240 },
    children: [
      new TextRun({ text: value, size: 24, font: FONT, italics: true }),
    ],
  });

const heading = (value: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 320, after: 120 },
    children: [
      new TextRun({
        text: value,
        bold: true,
        size: 26,
        font: FONT,
        color: '1F3864',
      }),
    ],
  });

const yesNo = (v: boolean | null) =>
  v === true ? 'TAK' : v === false ? 'NIE' : '';

/** The diary as a Word file in the layout of «Dziennik budowy ISPIK» + «Check lista dla kierownika robót» */
export async function diaryToDocx(diary: Diary): Promise<Buffer> {
  const p = diary.project;

  const documents = diary.documents.map((d, i) => [
    String(i + 1),
    d.name,
    pl(d.receivedDate),
    yesNo(d.approved),
  ]);

  const materials = diary.materials.map((m, i) => [
    String(i + 1),
    m.unit ? `${m.name} [${m.unit}]` : m.name,
    plNum(m.plannedQuantity),
    plNum(m.deliveredQuantity),
    m.deliveries.map((d) => `${pl(d.date)} – ${plNum(d.quantity)}`).join('\n'),
    m.percent === null ? '' : `${plNum(m.percent)}%`,
  ]);

  // In the paper diary entries go from the oldest
  const entries = [...diary.entries]
    .sort(
      (a, b) =>
        (a.date ?? '').localeCompare(b.date ?? '') ||
        String(a.createdAt).localeCompare(String(b.createdAt)),
    )
    .map((e, i) => {
      const flag = e.isProblem
        ? e.resolvedAt
          ? `[PROBLEM – rozwiązany ${new Date(e.resolvedAt).toLocaleDateString('pl-PL')}] `
          : '[PROBLEM] '
        : '';
      return [String(i + 1), pl(e.date), `${flag}${e.text}\n— ${e.authorName}`];
    });

  // Check list: only the questions of this project, numbered by group
  const checklistRows: TableRow[] = [];
  const groups: string[] = [];
  const counter = new Map<string, number>();
  for (const item of diary.checklist.items) {
    if (!groups.includes(item.section)) {
      groups.push(item.section);
      checklistRows.push(
        new TableRow({
          children: [
            cell(`${groups.length}. ${item.section}`, {
              bold: true,
              fill: SECTION_FILL,
              span: 5,
            }),
          ],
        }),
      );
    }
    const n = (counter.get(item.section) ?? 0) + 1;
    counter.set(item.section, n);
    checklistRows.push(
      new TableRow({
        children: [
          cell(`${groups.indexOf(item.section) + 1}.${n}`, { width: 8 }),
          cell(item.text, { width: 56 }),
          cell(item.answer === true ? 'X' : '', { width: 9, center: true }),
          cell(item.answer === false ? 'X' : '', { width: 9, center: true }),
          cell(pl(item.doneDate), { width: 18, center: true }),
        ],
      }),
    );
  }

  const checklistTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          cell('Lp.', { bold: true, fill: HEAD_FILL, width: 8, center: true }),
          cell('Punkt kontrolny', {
            bold: true,
            fill: HEAD_FILL,
            width: 56,
            center: true,
          }),
          cell('TAK', { bold: true, fill: HEAD_FILL, width: 9, center: true }),
          cell('NIE', { bold: true, fill: HEAD_FILL, width: 9, center: true }),
          cell('Data wykonania', {
            bold: true,
            fill: HEAD_FILL,
            width: 18,
            center: true,
          }),
        ],
      }),
      ...checklistRows,
    ],
  });

  const empty = (cols: number) => [Array.from({ length: cols }, () => '')];

  const doc = new Document({
    creator: 'ERP',
    title: `Dziennik budowy – ${p.name}`,
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 },
          },
        },
        children: [
          title('DZIENNIK BUDOWY – WEWNĘTRZNY'),
          subtitle('Dziennik kierownika budowy'),
          ...facts([
            ['Nazwa budowy / inwestycji', p.name],
            ['Kierownik budowy', p.managerName ?? ''],
            ['Adres budowy', p.address],
            ['Data rozpoczęcia budowy', pl(p.startDate)],
          ]),

          heading('1. Projekty i dokumenty'),
          table(
            [
              ['Lp.', 8],
              ['Typ projektu', 52],
              ['Data otrzymania', 20],
              ['Czy zatwierdzony (TAK / NIE)', 20],
            ],
            documents.length ? documents : empty(4),
            [0, 2, 3],
          ),

          heading('2. Dostawy materiałów'),
          table(
            [
              ['Lp.', 6],
              ['Typ materiału', 30],
              ['Ilość zgodnie z projektem', 15],
              ['Dostarczona ilość', 15],
              ['Data dostawy', 20],
              ['% dostarczonego materiału', 14],
            ],
            materials.length ? materials : empty(6),
            [0, 2, 3, 5],
          ),

          heading('3. Roboty budowlane'),
          table(
            [
              ['Lp.', 6],
              ['Data wpisu', 16],
              ['WPIS', 78],
            ],
            entries.length ? entries : empty(3),
            [0, 1],
          ),

          new Paragraph({ children: [new PageBreak()] }),
          title('CHECK LISTA'),
          subtitle('DLA KIEROWNIKA ROBÓT'),
          ...facts([
            ['Nazwa projektu / inwestycji', p.name],
            ['Kierownik projektu', p.managerName ?? ''],
            ['Data rozpoczęcia', pl(p.startDate)],
          ]),
          new Paragraph({ spacing: { after: 120 }, children: [] }),
          checklistTable,
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
