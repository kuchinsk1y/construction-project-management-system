import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = 'Data musi mieć format RRRR-MM-DD';

// ── Check list ──

/** The manager's answer to one question: TAK / NIE / none, the date it was done, a note */
export class AnswerChecklistItemDto {
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsBoolean()
  answer?: boolean | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @Matches(DATE, { message: DATE_MESSAGE })
  doneDate?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

/** A base question (template) or a question added only for one project */
export class ChecklistQuestionDto {
  @IsString()
  @IsNotEmpty({ message: 'Podaj nazwę grupy' })
  @MaxLength(200)
  section: string;

  @IsString()
  @IsNotEmpty({ message: 'Podaj treść pytania' })
  @MaxLength(500)
  text: string;
}

export class ReorderDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('all', { each: true })
  ids: string[];
}

export class RewordQuestionDto {
  @IsString()
  @IsNotEmpty({ message: 'Podaj treść pytania' })
  @MaxLength(500)
  text: string;
}

export class RenameSectionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  from: string;

  @IsString()
  @IsNotEmpty({ message: 'Podaj nazwę grupy' })
  @MaxLength(200)
  to: string;
}

/** Copy questions: from another project, or (without it) from the standard list */
export class ImportQuestionsDto {
  @IsOptional()
  @IsUUID()
  fromProjectId?: string;
}

// ── Documents ──

export class DiaryDocumentDto {
  @IsString()
  @IsNotEmpty({ message: 'Podaj typ projektu / dokumentu' })
  @MaxLength(255)
  name: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @Matches(DATE, { message: DATE_MESSAGE })
  receivedDate?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsBoolean()
  approved?: boolean | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

// ── Materials ──

export class DiaryMaterialDto {
  @IsString()
  @IsNotEmpty({ message: 'Podaj typ materiału' })
  @MaxLength(255)
  name: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(30)
  unit?: string | null;

  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: 'Ilość musi być liczbą (maks. 3 miejsca po przecinku)' },
  )
  @Min(0, { message: 'Ilość nie może być ujemna' })
  @Max(99999999999)
  plannedQuantity: number;
}

export class DiaryDeliveryDto {
  @Matches(DATE, { message: DATE_MESSAGE })
  date: string;

  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: 'Ilość musi być liczbą (maks. 3 miejsca po przecinku)' },
  )
  @Min(0.001, { message: 'Podaj dostarczoną ilość' })
  @Max(99999999999)
  quantity: number;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

// ── Entries ──

export class DiaryEntryDto {
  @Matches(DATE, { message: DATE_MESSAGE })
  date: string;

  @IsString()
  @IsNotEmpty({ message: 'Napisz, co się wydarzyło' })
  @MaxLength(5000)
  text: string;

  @IsOptional()
  @IsBoolean()
  isProblem?: boolean;
}

export class ResolveEntryDto {
  @IsBoolean()
  resolved: boolean;
}
