-- Telegram «Potwierdzenie robót» of brigade days (one per project × department), with the answer of the recipient
-- CreateTable
CREATE TABLE "brigade_notifications" (
    "id" UUID NOT NULL,
    "day_report_id" UUID NOT NULL,
    "log_id" VARCHAR(20) NOT NULL,
    "project_id" UUID NOT NULL,
    "project_name" VARCHAR(255) NOT NULL,
    "department_id" BIGINT,
    "recipient_id" INTEGER,
    "recipient_name" VARCHAR(255) NOT NULL,
    "recipient_telegram" BIGINT,
    "foreman_name" VARCHAR(255) NOT NULL,
    "foreman_telegram" BIGINT,
    "chat_id" BIGINT,
    "message_id" INTEGER,
    "message" TEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "error" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brigade_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "brigade_notifications_day_report_id_idx" ON "brigade_notifications"("day_report_id");

-- AddForeignKey
ALTER TABLE "brigade_notifications" ADD CONSTRAINT "brigade_notifications_day_report_id_fkey" FOREIGN KEY ("day_report_id") REFERENCES "brigade_day_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brigade_notifications" ADD CONSTRAINT "brigade_notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

