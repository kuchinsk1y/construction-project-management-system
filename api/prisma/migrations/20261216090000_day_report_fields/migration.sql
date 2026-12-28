-- Brigade app «Zapisz»: a day of a foreman (brigade_day_reports) with its worker lines (work_hours)
-- and the quantities of the works (daily_reports), as ST_BR wrote them to Google Sheets.
-- work_hours: hours with halves, the worker's rate, names of project and work type ("Serwis" has no ERP rows),
-- no check-in on the foreman's own line. daily_reports: remarks and the responsible ERP user.

-- DropForeignKey
ALTER TABLE "work_hours" DROP CONSTRAINT "work_hours_project_id_fkey";

-- DropForeignKey
ALTER TABLE "work_hours" DROP CONSTRAINT "work_hours_work_type_id_fkey";

-- AlterTable
ALTER TABLE "daily_reports" ADD COLUMN     "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "day_report_id" UUID,
ADD COLUMN     "note" VARCHAR(2000) NOT NULL DEFAULT '',
ADD COLUMN     "responsible_id" INTEGER;

-- AlterTable
ALTER TABLE "work_hours" ADD COLUMN     "day_report_id" UUID NOT NULL,
ADD COLUMN     "project_name" VARCHAR(255) NOT NULL,
ADD COLUMN     "rate" DECIMAL(10,2),
ADD COLUMN     "work_type_name" VARCHAR(255) NOT NULL,
ALTER COLUMN "project_id" DROP NOT NULL,
ALTER COLUMN "work_type_id" DROP NOT NULL,
ALTER COLUMN "work_day_event_id" DROP NOT NULL,
ALTER COLUMN "hours" SET DATA TYPE DECIMAL(4,1);

-- CreateTable
CREATE TABLE "brigade_day_reports" (
    "id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "manager_id" INTEGER NOT NULL,
    "manager_name" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sheets_synced_at" TIMESTAMPTZ(6),

    CONSTRAINT "brigade_day_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "brigade_day_reports_manager_id_work_date_key" ON "brigade_day_reports"("manager_id", "work_date");

-- CreateIndex
CREATE INDEX "daily_reports_project_id_report_date_idx" ON "daily_reports"("project_id", "report_date");

-- CreateIndex
CREATE INDEX "daily_reports_day_report_id_idx" ON "daily_reports"("day_report_id");

-- CreateIndex
CREATE INDEX "work_hours_day_report_id_idx" ON "work_hours"("day_report_id");

-- AddForeignKey
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_day_report_id_fkey" FOREIGN KEY ("day_report_id") REFERENCES "brigade_day_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_hours" ADD CONSTRAINT "work_hours_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_hours" ADD CONSTRAINT "work_hours_work_type_id_fkey" FOREIGN KEY ("work_type_id") REFERENCES "project_work_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_hours" ADD CONSTRAINT "work_hours_day_report_id_fkey" FOREIGN KEY ("day_report_id") REFERENCES "brigade_day_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;


COMMENT ON TABLE "brigade_day_reports" IS 'Day sent by a foreman from the brigade app; id comes from the app (resending is safe)';
COMMENT ON COLUMN "daily_reports"."responsible_id" IS 'ERP user responsible for the work: foreman of its department on the project, or the project manager';
COMMENT ON COLUMN "work_hours"."work_day_event_id" IS 'TMA work day event (QR check-in) the hours come from; null on the foreman''s own line';
