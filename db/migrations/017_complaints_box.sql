-- 017: Buzón de Quejas y Sugerencias, 100 % anónimo (módulo 10).
-- Cumplimiento LFPDPPP: NUNCA guarda ni registra usuario, correo ni dirección IP de quien envía.
-- Solo existen los datos del reporte, su folio aleatorio y el seguimiento interno de RRHH / Ética.

CREATE TABLE complaint_reports (
    id             INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_complaint_reports PRIMARY KEY,
    -- Código aleatorio no secuencial (p. ej. BQ-7K4M-9P2X): permite consultar estatus sin exponer otros casos.
    folio          NVARCHAR(20)      NOT NULL CONSTRAINT UQ_complaint_reports_folio UNIQUE,
    report_type    NVARCHAR(25)      NOT NULL
                   CONSTRAINT CK_complaint_reports_type
                   CHECK (report_type IN ('queja', 'sugerencia', 'denuncia_etica', 'denuncia_seguridad')),
    -- Opcional: «General / Sin especificar» se guarda como NULL.
    department_id  INT               NULL CONSTRAINT FK_complaint_reports_department REFERENCES departments (id),
    description    NVARCHAR(4000)    NOT NULL,
    status         NVARCHAR(20)      NOT NULL CONSTRAINT DF_complaint_reports_status DEFAULT 'pendiente'
                   CONSTRAINT CK_complaint_reports_status
                   CHECK (status IN ('pendiente', 'en_investigacion', 'atendido', 'archivado')),
    -- Respuesta / solución documentada por RRHH o Comité de Ética. Obligatoria al marcar «atendido».
    resolution     NVARCHAR(4000)    NULL,
    created_at     DATETIME2(0)      NOT NULL CONSTRAINT DF_complaint_reports_created DEFAULT SYSUTCDATETIME(),
    updated_at     DATETIME2(0)      NOT NULL CONSTRAINT DF_complaint_reports_updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_complaint_reports_resolution
        CHECK (status <> 'atendido' OR (resolution IS NOT NULL AND LEN(LTRIM(RTRIM(resolution))) > 0))
);

CREATE INDEX IX_complaint_reports_status ON complaint_reports (status, created_at DESC);

-- Historial de atención por RRHH / Comité de Ética (actor_id puede ser NULL si el miembro del Comité aún no tiene ficha).
CREATE TABLE complaint_actions (
    id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_complaint_actions PRIMARY KEY,
    complaint_id  INT               NOT NULL CONSTRAINT FK_complaint_actions_report REFERENCES complaint_reports (id),
    actor_id      INT               NULL CONSTRAINT FK_complaint_actions_actor REFERENCES employees (id),
    actor_name    NVARCHAR(200)     NOT NULL,
    status        NVARCHAR(20)      NOT NULL
                  CONSTRAINT CK_complaint_actions_status
                  CHECK (status IN ('en_investigacion', 'atendido', 'archivado')),
    note          NVARCHAR(4000)    NULL,
    created_at    DATETIME2(0)      NOT NULL CONSTRAINT DF_complaint_actions_created DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_complaint_actions_complaint ON complaint_actions (complaint_id, id);
