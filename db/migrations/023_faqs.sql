-- 023: preguntas frecuentes de RRHH (/preguntas). Decisión del usuario (2026-12-15): las publica RRHH
-- y las consultan todos con un buscador.

CREATE TABLE faqs (
    id          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_faqs PRIMARY KEY,
    question    NVARCHAR(300)     NOT NULL,
    answer      NVARCHAR(4000)    NOT NULL,
    -- SET NULL: las cargas de datos (demo, personal real) borran empleados; las preguntas se conservan.
    created_by  INT               NULL CONSTRAINT FK_faqs_created_by REFERENCES employees (id) ON DELETE SET NULL,
    created_at  DATETIME2(0)      NOT NULL CONSTRAINT DF_faqs_created DEFAULT SYSUTCDATETIME(),
    updated_at  DATETIME2(0)      NOT NULL CONSTRAINT DF_faqs_updated DEFAULT SYSUTCDATETIME()
);
