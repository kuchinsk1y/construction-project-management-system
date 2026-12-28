-- Construction diary of a project (check list, documents, material deliveries, entries) and the standard check list for new projects
-- CreateTable
CREATE TABLE "checklist_template_items" (
    "id" UUID NOT NULL,
    "section" VARCHAR(200) NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklist_template_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_checklist_items" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "section" VARCHAR(200) NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "answer" BOOLEAN,
    "done_date" DATE,
    "note" TEXT,
    "answered_by" VARCHAR(255),
    "answered_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_diary_documents" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "received_date" DATE,
    "approved" BOOLEAN,
    "note" TEXT,
    "created_by" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_diary_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_diary_materials" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "unit" VARCHAR(30),
    "planned_quantity" DECIMAL(14,3) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_diary_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_diary_deliveries" (
    "id" UUID NOT NULL,
    "material_id" UUID NOT NULL,
    "delivery_date" DATE NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "note" TEXT,
    "created_by" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_diary_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_diary_entries" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "entry_date" DATE NOT NULL,
    "text" TEXT NOT NULL,
    "is_problem" BOOLEAN NOT NULL DEFAULT false,
    "resolved_at" TIMESTAMPTZ(6),
    "resolved_by" VARCHAR(255),
    "author_id" INTEGER,
    "author_name" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_diary_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_checklist_items_project_id_idx" ON "project_checklist_items"("project_id");

-- CreateIndex
CREATE INDEX "project_diary_documents_project_id_idx" ON "project_diary_documents"("project_id");

-- CreateIndex
CREATE INDEX "project_diary_materials_project_id_idx" ON "project_diary_materials"("project_id");

-- CreateIndex
CREATE INDEX "project_diary_deliveries_material_id_idx" ON "project_diary_deliveries"("material_id");

-- CreateIndex
CREATE INDEX "project_diary_entries_project_id_entry_date_idx" ON "project_diary_entries"("project_id", "entry_date");

-- AddForeignKey
ALTER TABLE "project_checklist_items" ADD CONSTRAINT "project_checklist_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_diary_documents" ADD CONSTRAINT "project_diary_documents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_diary_materials" ADD CONSTRAINT "project_diary_materials_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_diary_deliveries" ADD CONSTRAINT "project_diary_deliveries_material_id_fkey" FOREIGN KEY ("material_id") REFERENCES "project_diary_materials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_diary_entries" ADD CONSTRAINT "project_diary_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Standard check list «Check lista dla kierownika robót»
INSERT INTO "checklist_template_items" ("id", "section", "text", "sort_order") VALUES
    (gen_random_uuid(), 'Prace organizacyjne', 'Czy jest utworzony projekt w systemie?', 1),
    (gen_random_uuid(), 'Prace organizacyjne', 'Czy uzupełniłeś dane w systemie?', 2),
    (gen_random_uuid(), 'Prace organizacyjne', 'Czy jest dodany projekt do Saldeo?', 3),
    (gen_random_uuid(), 'Prace organizacyjne', 'Czy jest założony folder na dysku?', 4),
    (gen_random_uuid(), 'Prace organizacyjne', 'Czy jest podpisana Umowa?', 5),
    (gen_random_uuid(), 'Prace organizacyjne', 'Czy jest wystawiona gwarancja należytego wykonania?', 6),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy ustaliłeś sposób wejścia na budowę?', 7),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy wiesz jakie dokumenty należy przygotować i wysłać przed wejściem na budowę?', 8),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy została wysłana struktura ISPIK?', 9),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy są przygotowane i zatwierdzone IBWR?', 10),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy podpisałeś protokół przejęcia placu budowy?', 11),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy zrobiłeś zdjęcia podczas przekazania placu budowy?', 12),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy wrzuciłeś zdjęcia na serwer?', 13),
    (gen_random_uuid(), 'Przed rozpoczęciem prac', 'Czy masz zatwierdzone projekty wykonawcze?', 14);
