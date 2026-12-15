-- 022: formatos y políticas de RRHH para todos los colaboradores (/documentos y resumen en el inicio).
-- Decisión del usuario (2026-12-15): los publica solo RRHH y los ven todos; por ahora son enlaces
-- (documento de SharePoint u OneDrive) hasta tener Azure Blob Storage.

CREATE TABLE hr_documents (
    id           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_hr_documents PRIMARY KEY,
    -- formato: plantilla para llenar y entregar · politica: norma o reglamento para consultar.
    doc_type     NVARCHAR(20)      NOT NULL
        CONSTRAINT CK_hr_documents_type CHECK (doc_type IN ('formato', 'politica')),
    title        NVARCHAR(150)     NOT NULL,
    description  NVARCHAR(500)     NULL,
    -- Solo https://.
    url          NVARCHAR(1000)    NOT NULL,
    -- SET NULL: las cargas de datos (demo, personal real) borran empleados; los documentos se conservan.
    created_by   INT               NULL CONSTRAINT FK_hr_documents_created_by REFERENCES employees (id) ON DELETE SET NULL,
    created_at   DATETIME2(0)      NOT NULL CONSTRAINT DF_hr_documents_created DEFAULT SYSUTCDATETIME(),
    updated_at   DATETIME2(0)      NOT NULL CONSTRAINT DF_hr_documents_updated DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_hr_documents_list ON hr_documents (doc_type, title);
