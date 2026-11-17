-- 011: solicitudes de baja (módulo 03).
-- El estado y el historial de aprobación (Dirección si es despido -> Controlling y Almacén ->
-- RRHH) los guarda el motor de aprobaciones; aquí van los datos propios de la baja.

CREATE TABLE termination_requests (
    id                   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_termination_requests PRIMARY KEY,
    employee_id          INT               NOT NULL CONSTRAINT FK_termination_requests_employee REFERENCES employees (id),
    -- Quien la creó: el responsable directo o RRHH.
    requested_by         INT               NOT NULL CONSTRAINT FK_termination_requests_requested_by REFERENCES employees (id),
    termination_type     NVARCHAR(20)      NOT NULL
                         CONSTRAINT CK_termination_requests_type
                         CHECK (termination_type IN ('despido', 'renuncia', 'termino_contrato')),
    effective_date       DATE              NOT NULL,
    reason               NVARCHAR(1000)    NOT NULL,
    -- Copia de la ficha al crear la solicitud: si la ficha cambia después, la solicitud no.
    department_id        INT               NULL CONSTRAINT FK_termination_requests_department REFERENCES departments (id),
    project_id           INT               NULL CONSTRAINT FK_termination_requests_project REFERENCES projects (id),
    -- Encuesta de salida: 5 criterios del 1 al 5, todos obligatorios.
    score_quality        TINYINT           NOT NULL CONSTRAINT CK_termination_requests_quality CHECK (score_quality BETWEEN 1 AND 5),
    score_proactivity    TINYINT           NOT NULL CONSTRAINT CK_termination_requests_proactivity CHECK (score_proactivity BETWEEN 1 AND 5),
    score_attendance     TINYINT           NOT NULL CONSTRAINT CK_termination_requests_attendance CHECK (score_attendance BETWEEN 1 AND 5),
    score_teamwork       TINYINT           NOT NULL CONSTRAINT CK_termination_requests_teamwork CHECK (score_teamwork BETWEEN 1 AND 5),
    score_safety         TINYINT           NOT NULL CONSTRAINT CK_termination_requests_safety CHECK (score_safety BETWEEN 1 AND 5),
    approval_request_id  INT               NULL CONSTRAINT FK_termination_requests_approval REFERENCES approval_requests (id),
    -- RRHH: cómo se resolvieron los adeudos (obligatorio si hubo) y cuándo procesó la baja.
    debt_resolution      NVARCHAR(1000)    NULL,
    processed_at         DATETIME2(0)      NULL,
    processed_by         INT               NULL CONSTRAINT FK_termination_requests_processed_by REFERENCES employees (id),
    -- IT: cuentas y equipos atendidos.
    it_done_at           DATETIME2(0)      NULL,
    it_done_by           INT               NULL CONSTRAINT FK_termination_requests_it_done_by REFERENCES employees (id),
    created_at           DATETIME2(0)      NOT NULL CONSTRAINT DF_termination_requests_created DEFAULT SYSUTCDATETIME()
);

CREATE INDEX IX_termination_requests_employee ON termination_requests (employee_id);
CREATE INDEX IX_termination_requests_approval ON termination_requests (approval_request_id);

-- Validación de adeudos: una por área y solicitud.
CREATE TABLE termination_debt_checks (
    termination_id  INT             NOT NULL CONSTRAINT FK_termination_debt_checks_request REFERENCES termination_requests (id),
    area            NVARCHAR(20)    NOT NULL CONSTRAINT CK_termination_debt_checks_area CHECK (area IN ('controlling', 'almacen')),
    has_debt        BIT             NOT NULL,
    -- Si hay adeudo, el detalle es obligatorio.
    detail          NVARCHAR(1000)  NULL,
    checked_by      INT             NOT NULL CONSTRAINT FK_termination_debt_checks_checked_by REFERENCES employees (id),
    checked_at      DATETIME2(0)    NOT NULL CONSTRAINT DF_termination_debt_checks_checked DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_termination_debt_checks PRIMARY KEY (termination_id, area),
    CONSTRAINT CK_termination_debt_checks_detail CHECK (has_debt = 0 OR LEN(LTRIM(RTRIM(detail))) > 0)
);
