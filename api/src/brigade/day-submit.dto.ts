import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class SubmitRowDto {
  /** ERP project of the line (from the worker's check-in) */
  @IsString()
  @MaxLength(64)
  projectId: string;

  /** "wt:<work type id>" as in the form */
  @IsString()
  @MaxLength(300)
  workType: string;

  /** 0–16, step 0.5 (the day limit per person is checked in the service) */
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(16)
  hours: number;

  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  surchargeIds: string[];

  @IsString()
  @MaxLength(2000)
  note: string;
}

export class SubmitWorkerDto {
  /** Worker key from the form (TMA id) */
  @IsString()
  @MaxLength(64)
  key: string;

  /** Friday rating 1–5 (ISPIK); 0 = none */
  @IsInt()
  @Min(0)
  @Max(5)
  rating: number;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SubmitRowDto)
  rows: SubmitRowDto[];
}

export class SubmitForemanDto {
  @IsString()
  @MaxLength(64)
  projectId: string;

  @IsString()
  @MaxLength(300)
  workType: string;

  /** 0–16, step 0.5 (the day limit per person is checked in the service) */
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(16)
  hours: number;

  @IsString()
  @MaxLength(2000)
  note: string;
}

/** Second step: what was done on a work of a project that day */
export class SubmitWorkDto {
  @IsString()
  @MaxLength(64)
  projectId: string;

  /** Work type id as in the form ("<uuid>" or "pv:<name>" for Serwis) */
  @IsString()
  @MaxLength(300)
  workTypeId: string;

  /** Hours of the work (from the cards, may be corrected); up to a crew's day */
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(10000)
  hours: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1e12)
  quantity: number;

  @IsString()
  @MaxLength(2000)
  note: string;
}

/** «Zapisz» of the day form: the cards and the works of the day */
export class SubmitDayDto {
  /** Made by the app once per day: sending again with the same id does not write twice */
  @IsUUID()
  id: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @ValidateNested()
  @Type(() => SubmitForemanDto)
  foreman: SubmitForemanDto;

  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => SubmitWorkerDto)
  workers: SubmitWorkerDto[];

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => SubmitWorkDto)
  works: SubmitWorkDto[];
}
