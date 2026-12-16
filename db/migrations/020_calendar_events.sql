-- 020: fechas del calendario de RRHH que se muestran a todos en el inicio y en /calendario
-- (decisión del usuario, 2026-12-15: las registra RRHH, sin reglas automáticas).
-- Los festivos no van aquí: salen de la tabla holidays.

CREATE TABLE calendar_events (
    id           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_calendar_events PRIMARY KEY,
    event_date   DATE              NOT NULL,
    -- pago_nomina: pago de la nómina · corte_incidencias: corte de incidencias para la nómina ·
    -- evento: cualquier otra fecha importante que RRHH quiera anunciar.
    event_type   NVARCHAR(30)      NOT NULL
        CONSTRAINT CK_calendar_events_type CHECK (event_type IN ('pago_nomina', 'corte_incidencias', 'evento')),
    title        NVARCHAR(120)     NOT NULL,
    description  NVARCHAR(500)     NULL,
    -- SET NULL: las cargas de datos (demo, personal real) borran empleados; el calendario se conserva.
    created_by   INT               NULL CONSTRAINT FK_calendar_events_created_by REFERENCES employees (id) ON DELETE SET NULL,
    created_at   DATETIME2(0)      NOT NULL CONSTRAINT DF_calendar_events_created DEFAULT SYSUTCDATETIME(),
    updated_at   DATETIME2(0)      NOT NULL CONSTRAINT DF_calendar_events_updated DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_calendar_events_date ON calendar_events (event_date);
